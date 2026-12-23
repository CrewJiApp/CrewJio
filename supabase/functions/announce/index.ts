// An announcement from the CrewJio owner to everyone who has notifications switched on ("1.0.2 is
// out"). Not callable by the app or by users: it needs the ANNOUNCE_SECRET Edge Function secret as
// the bearer token. Add "dryRun": true to count who would get it without sending anything.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { sendPush } from '../_shared/expo-push.ts';

const enc = new TextEncoder();

/** Compares without stopping at the first difference. */
function sameSecret(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const secret = Deno.env.get('ANNOUNCE_SECRET');
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || secret.length < 20 || !url || !serviceKey) return reply(500, { error: 'not_set_up' });
  const given = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!sameSecret(given, secret)) return reply(401, { error: 'not_allowed' });

  let body: { title?: unknown; body?: unknown; dryRun?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!title || title.length > 60 || !text || text.length > 178) return reply(400, { error: 'bad_request', hint: 'title up to 60 characters, body up to 178' });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const tokens: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('push_tokens').select('token').order('token').range(from, from + 999);
    if (error) return reply(500, { error: 'send_failed' });
    tokens.push(...(data ?? []).map((t) => t.token as string));
    if (!data || data.length < 1000) break;
  }
  if (body.dryRun === true) return reply(200, { ok: true, dryRun: true, wouldSendTo: tokens.length });

  const result = await sendPush(tokens.map((to) => ({ to, title, body: text, data: { screen: 'home' } })));
  if (result.deadTokens.length > 0) await admin.from('push_tokens').delete().in('token', result.deadTokens);
  return reply(200, { ok: true, sent: result.sent, failed: result.failed });
});
