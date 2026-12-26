// Announcements from the CrewJio owner: send now, schedule for later, send a test to yourself, list
// and cancel scheduled ones. Not callable by the app or by users: every request needs the
// ANNOUNCE_SECRET Edge Function secret as the bearer token (verify_jwt = false, so it checks itself).
//
// Only phones whose owner switched on "News from CrewJio" (push_tokens.news) are ever sent an
// announcement, because Apple only allows promotional notifications to people who opted in.
//
// Body: { action?: 'send' | 'test' | 'list' | 'cancel' | 'run_due', title, body, sendAt?, dryRun?, email?, id? }
//   send (default)  title + body; with sendAt (ISO time, 2 minutes to 90 days ahead) it is queued instead of sent.
//   test            title + body + email: sends only to the phones of that one person, news choice or not.
//   list            the latest 20 queued messages.
//   cancel          id of a queued message.
//   run_due         sends every queued message whose time has come. A schedule (Supabase Cron) calls this every minute.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { sendPush } from '../_shared/expo-push.ts';

const enc = new TextEncoder();
const MIN_AHEAD_MS = 2 * 60 * 1000;
const MAX_AHEAD_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_PER_RUN = 5;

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

async function newsTokens(admin: SupabaseClient): Promise<string[] | null> {
  const tokens: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('push_tokens').select('token').eq('news', true).order('token').range(from, from + 999);
    if (error) return null;
    tokens.push(...(data ?? []).map((t) => t.token as string));
    if (!data || data.length < 1000) break;
  }
  return tokens;
}

async function deliver(admin: SupabaseClient, tokens: string[], title: string, body: string) {
  const result = await sendPush(tokens.map((to) => ({ to, title, body, data: { screen: 'home' } })));
  if (result.deadTokens.length > 0) await admin.from('push_tokens').delete().in('token', result.deadTokens);
  return result;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const secret = Deno.env.get('ANNOUNCE_SECRET');
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || secret.length < 20 || !url || !serviceKey) return reply(500, { error: 'not_set_up' });
  const given = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!sameSecret(given, secret)) return reply(401, { error: 'not_allowed' });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  const action = body.action === undefined ? 'send' : body.action;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  if (action === 'list') {
    const { data, error } = await admin
      .from('scheduled_notifications')
      .select('id, title, body, send_at, status, sent_count, failed_count, finished_at')
      .order('send_at', { ascending: false })
      .limit(20);
    if (error) return reply(500, { error: 'failed' });
    return reply(200, { ok: true, items: data });
  }

  if (action === 'cancel') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: 'bad_request' });
    const { data, error } = await admin.from('scheduled_notifications').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id).eq('status', 'scheduled').select('id');
    if (error) return reply(500, { error: 'failed' });
    if (!data || data.length === 0) return reply(409, { error: 'not_cancellable', hint: 'Only a message that has not started sending can be cancelled.' });
    return reply(200, { ok: true, cancelled: true });
  }

  if (action === 'run_due') {
    const done: { id: string; status: string; sent: number; failed: number }[] = [];
    for (let n = 0; n < MAX_PER_RUN; n++) {
      const { data, error } = await admin.rpc('claim_due_notification');
      if (error) return reply(500, { error: 'failed', done });
      const item = (data as { id: string; title: string; body: string }[] | null)?.[0];
      if (!item) break;
      const tokens = await newsTokens(admin);
      if (tokens === null) {
        await admin.from('scheduled_notifications').update({ status: 'failed', finished_at: new Date().toISOString() }).eq('id', item.id);
        done.push({ id: item.id, status: 'failed', sent: 0, failed: 0 });
        continue;
      }
      const result = await deliver(admin, tokens, item.title, item.body);
      const status = result.sent === 0 && result.failed > 0 ? 'failed' : 'sent';
      await admin.from('scheduled_notifications').update({ status, sent_count: result.sent, failed_count: result.failed, finished_at: new Date().toISOString() }).eq('id', item.id);
      done.push({ id: item.id, status, sent: result.sent, failed: result.failed });
    }
    return reply(200, { ok: true, ran: done.length, done });
  }

  if (action !== 'send' && action !== 'test') return reply(400, { error: 'bad_request' });

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!title || title.length > 60 || !text || text.length > 178) return reply(400, { error: 'bad_request', hint: 'title up to 60 characters, body up to 178' });

  if (action === 'test') {
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!/^\S+@\S+\.\S+$/.test(email)) return reply(400, { error: 'bad_request', hint: 'email of the person to test on' });
    const { data, error } = await admin.rpc('push_tokens_for_email', { p_email: email });
    if (error) return reply(500, { error: 'send_failed' });
    const tokens = ((data ?? []) as { token: string }[]).map((t) => t.token);
    if (tokens.length === 0) return reply(200, { ok: true, test: true, sent: 0, hint: 'No phone is registered for that email. Switch on News from CrewJio in the app first.' });
    const result = await deliver(admin, tokens, title, text);
    return reply(200, { ok: true, test: true, sent: result.sent, failed: result.failed });
  }

  if (body.sendAt !== undefined && body.sendAt !== null && body.sendAt !== '') {
    const when = typeof body.sendAt === 'string' ? new Date(body.sendAt) : new Date(NaN);
    const ahead = when.getTime() - Date.now();
    if (Number.isNaN(when.getTime()) || ahead < MIN_AHEAD_MS || ahead > MAX_AHEAD_MS) {
      return reply(400, { error: 'bad_time', hint: 'sendAt must be an ISO time between 2 minutes and 90 days from now' });
    }
    if (body.dryRun === true) return reply(200, { ok: true, dryRun: true, wouldSchedule: when.toISOString() });
    const { data, error } = await admin.from('scheduled_notifications').insert({ title, body: text, send_at: when.toISOString() }).select('id, send_at').single();
    if (error) return reply(500, { error: 'failed' });
    return reply(200, { ok: true, scheduled: true, id: data.id, sendAt: data.send_at });
  }

  const tokens = await newsTokens(admin);
  if (tokens === null) return reply(500, { error: 'send_failed' });
  if (body.dryRun === true) return reply(200, { ok: true, dryRun: true, wouldSendTo: tokens.length });
  const result = await deliver(admin, tokens, title, text);
  return reply(200, { ok: true, sent: result.sent, failed: result.failed });
});
