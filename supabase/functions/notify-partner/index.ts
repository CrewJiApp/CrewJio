// Tell the signed-in person's partner that something changed. The only recipient is the caller's own
// active partner, found here from the caller's token: the request can say what happened but never
// who to tell. The words come from message.ts (first name and kind of event only, no flights, places
// or times). At most 20 alerts per person per day. A partner with notifications switched off has no
// token and simply gets nothing.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush } from '../_shared/expo-push.ts';
import { firstName, isChangeKind, partnerMessage, type PartnerEvent } from './message.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const DAILY_LIMIT = Number(Deno.env.get('PUSH_DAILY_LIMIT') ?? '20');

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: CORS });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return reply(500, { error: 'not_set_up' });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, { error: 'not_signed_in' });
  const me = auth.user.id;

  let body: { event?: unknown; change?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const event = body.event as PartnerEvent;
  if (event !== 'flight_changed' && event !== 'partner_connected') return reply(400, { error: 'bad_request' });
  if (event === 'flight_changed' && !isChangeKind(body.change)) return reply(400, { error: 'bad_request' });

  // The caller's active partner, if any.
  const { data: links, error: linkError } = await admin
    .from('partners')
    .select('requester_id, addressee_id')
    .eq('status', 'active')
    .or(`requester_id.eq.${me},addressee_id.eq.${me}`)
    .limit(1);
  if (linkError) return reply(500, { error: 'send_failed' });
  const link = links?.[0];
  if (!link) return reply(200, { ok: true, sent: 0 });
  const partnerId = link.requester_id === me ? link.addressee_id : link.requester_id;

  const { data: tokens, error: tokenError } = await admin.from('push_tokens').select('token').eq('user_id', partnerId).eq('partner_alerts', true);
  if (tokenError) return reply(500, { error: 'send_failed' });
  if (!tokens || tokens.length === 0) return reply(200, { ok: true, sent: 0 });

  const { data: allowed, error: claimError } = await admin.rpc('claim_push_send', { p_sender: me, p_kind: event, p_limit: DAILY_LIMIT });
  if (claimError) return reply(500, { error: 'send_failed' });
  if (allowed !== true) return reply(429, { error: 'daily_limit' });

  const { data: profile } = await admin.from('profiles').select('display_name').eq('id', me).maybeSingle();
  const text = partnerMessage(event, firstName(profile?.display_name), event === 'flight_changed' ? (body.change as never) : undefined);
  const result = await sendPush(tokens.map((t) => ({ to: t.token as string, ...text, data: { screen: 'partner' } })));
  if (result.deadTokens.length > 0) await admin.from('push_tokens').delete().in('token', result.deadTokens);
  return reply(200, { ok: true, sent: result.sent });
});
