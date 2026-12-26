// Runs notify-partner and announce for real in Deno, with fetch stubbed for Supabase and Expo's push
// service. Run from the repo root:
//   npx deno run --node-modules-dir=none --no-lock --allow-env --allow-net --allow-read --allow-import supabase/tests/functions/notify.e2e.ts
const ME = '22222222-2222-2222-2222-222222222222';
const PARTNER = '33333333-3333-3333-3333-333333333333';
const calls: { method: string; url: string; body?: string }[] = [];
let user: unknown = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a@b.co', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
let links: unknown[] = [{ requester_id: ME, addressee_id: PARTNER }];
let tokens: { token: string }[] = [{ token: 'ExponentPushToken[partnerphone1]' }];
let allowed = true;
let displayName: string | null = 'Aisha Rahman';
let expoTickets: unknown = null;
let expoStatus = 200;
let due: unknown[] = [];
let testTokens: { token: string }[] = [];
let cancelRows: unknown[] = [{ id: '44444444-4444-4444-4444-444444444444' }];

const realFetch = globalThis.fetch;
globalThis.fetch = async (input: Request | URL | string, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = req.url;
  const body = req.method !== 'GET' ? await req.clone().text() : undefined;
  calls.push({ method: req.method, url, body });
  if (url.startsWith('https://example.supabase.co/auth/v1/user')) return user ? Response.json(user) : Response.json({ msg: 'bad jwt' }, { status: 401 });
  if (url.includes('/rest/v1/partners')) return Response.json(links);
  if (url.includes('/rest/v1/push_tokens') && req.method === 'GET') return Response.json(tokens);
  if (url.includes('/rest/v1/push_tokens') && req.method === 'DELETE') return new Response(null, { status: 204 });
  if (url.includes('/rest/v1/rpc/claim_due_notification')) return Response.json(due.length ? [due.shift()] : []);
  if (url.includes('/rest/v1/rpc/push_tokens_for_email')) return Response.json(testTokens);
  if (url.includes('/rest/v1/scheduled_notifications')) {
    if (req.method === 'POST') return Response.json({ id: '44444444-4444-4444-4444-444444444444', send_at: JSON.parse(body!).send_at });
    if (req.method === 'PATCH') return Response.json(cancelRows);
    return Response.json([{ id: 'x', title: 't', status: 'scheduled' }]);
  }
  if (url.includes('/rest/v1/rpc/claim_push_send')) return Response.json(allowed);
  if (url.includes('/rest/v1/profiles')) return displayName === null ? new Response(null, { status: 406 }) : Response.json({ display_name: displayName });
  if (url === 'https://exp.host/--/api/v2/push/send') {
    if (expoTickets) return Response.json(expoTickets, { status: expoStatus });
    const sent = JSON.parse(body!);
    return Response.json({ data: sent.map(() => ({ status: 'ok', id: 'x' })) }, { status: expoStatus });
  }
  return realFetch(input, init);
};

Deno.env.set('SUPABASE_URL', 'https://example.supabase.co');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-key');
Deno.env.set('ANNOUNCE_SECRET', 'a-long-secret-for-the-test-1234');
const handlers: Record<string, (r: Request) => Promise<Response>> = {};
let current = '';
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: (r: Request) => Promise<Response>) => { handlers[current] = h; };
current = 'notify'; await import('../../functions/notify-partner/index.ts');
current = 'announce'; await import('../../functions/announce/index.ts');

const notify = (b: unknown, headers: Record<string, string> = { Authorization: 'Bearer user-jwt' }) =>
  handlers.notify!(new Request('http://fn/notify-partner', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) }));
const announce = (b: unknown, secret = 'a-long-secret-for-the-test-1234') =>
  handlers.announce!(new Request('http://fn/announce', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${secret}` }, body: JSON.stringify(b) }));
const expoCalls = () => calls.filter((c) => c.url.includes('exp.host'));
let failures = 0;
const check = (name: string, ok: boolean, extra?: unknown) => { console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(extra)); if (!ok) failures++; };

// 1. happy path: a flight change reaches the partner, and only the words we chose
let r = await notify({ event: 'flight_changed', change: 'delayed' });
let j = await r.json();
const sent = JSON.parse(expoCalls().at(-1)!.body!);
check('200 and one notification sent', r.status === 200 && j.sent === 1 && sent.length === 1, [r.status, j]);
check('it goes to the partner token, with the sender first name only', sent[0].to === 'ExponentPushToken[partnerphone1]' && sent[0].body === 'Aisha has a delayed flight. Open CrewJio to see the updated days.' && !JSON.stringify(sent).includes('Rahman'), sent);
const tokenLookup = calls.find((c) => c.url.includes('/rest/v1/push_tokens'))!;
check('the partner was found from the token, and their tokens were read', tokenLookup.url.includes(`user_id=eq.${PARTNER}`), tokenLookup.url);
const claim = JSON.parse(calls.find((c) => c.url.includes('claim_push_send'))!.body!);
check('the daily cap was claimed for the caller (20 a day)', claim.p_sender === ME && claim.p_limit === 20 && claim.p_kind === 'flight_changed', claim);

// 2. the request cannot choose who is told, or what is said
calls.length = 0;
r = await notify({ event: 'flight_changed', change: 'cancelled', to: '99999999-9999-9999-9999-999999999999', userId: '99999999-9999-9999-9999-999999999999', title: 'Free money', body: 'click here', message: 'x' });
const s2 = JSON.parse(expoCalls().at(-1)!.body!);
check('an id or text in the request changes nothing', r.status === 200 && s2.length === 1 && s2[0].to === 'ExponentPushToken[partnerphone1]' && s2[0].body.startsWith('Aisha has a cancelled flight') && !JSON.stringify(calls).includes('9999'), s2);

// 3. partner connected
calls.length = 0;
r = await notify({ event: 'partner_connected' });
check('connected says so', JSON.parse(expoCalls().at(-1)!.body!)[0].body === 'Aisha connected with you as partners.');

// 4. nothing to send: no partner, no tokens, pending only
calls.length = 0; links = [];
r = await notify({ event: 'flight_changed', change: 'delayed' });
check('no active partner: 200, nothing sent, no cap used', r.status === 200 && (await r.json()).sent === 0 && expoCalls().length === 0 && !calls.some((c) => c.url.includes('claim_push_send')));
links = [{ requester_id: PARTNER, addressee_id: ME }]; tokens = []; calls.length = 0;
r = await notify({ event: 'flight_changed', change: 'delayed' });
check('partner with notifications off: nothing sent, no cap used', r.status === 200 && (await r.json()).sent === 0 && expoCalls().length === 0 && !calls.some((c) => c.url.includes('claim_push_send')));
check('the partner link is only ever read as active', calls.find((c) => c.url.includes('/rest/v1/partners'))!.url.includes('status=eq.active'));
tokens = [{ token: 'ExponentPushToken[partnerphone1]' }, { token: 'ExponentPushToken[partnerphone2]' }];

// 5. the cap
calls.length = 0; allowed = false;
r = await notify({ event: 'flight_changed', change: 'delayed' });
check('429 daily_limit and nothing is sent', r.status === 429 && (await r.json()).error === 'daily_limit' && expoCalls().length === 0);
allowed = true;

// 6. bad input and no sign-in
calls.length = 0;
for (const [name, body] of [['no event', {}], ['unknown event', { event: 'hello' }], ['change without a kind', { event: 'flight_changed' }], ['unknown change', { event: 'flight_changed', change: 'party' }]] as const) {
  r = await notify(body);
  check(`400 for ${name}`, r.status === 400, r.status);
}
check('bad input sent nothing', expoCalls().length === 0);
user = null;
r = await notify({ event: 'partner_connected' });
check('401 when the token is not valid', r.status === 401);
r = await notify({ event: 'partner_connected' }, {});
check('401 with no token', r.status === 401);
user = { id: ME, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
check('405 for GET', (await handlers.notify!(new Request('http://fn/notify-partner'))).status === 405);

// 7. names: odd or missing display names never leak odd text
for (const [name, expected] of [[null, 'Your partner'], ['  <b>Eve</b> Smith ', 'bEveb'], ['Zoë-Ann Lee', 'Zoë-Ann'], ['A'.repeat(40), 'A'.repeat(20)]] as const) {
  displayName = name; calls.length = 0;
  await notify({ event: 'partner_connected' });
  const b = JSON.parse(expoCalls().at(-1)!.body!)[0].body as string;
  check(`display name ${JSON.stringify(name)} reads "${expected}"`, b.startsWith(`${expected} connected`), b);
}
displayName = 'Aisha Rahman';

// 8. a phone that no longer exists is forgotten
calls.length = 0; expoTickets = { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'ok', id: 'y' }] };
r = await notify({ event: 'partner_connected' });
const del = calls.find((c) => c.method === 'DELETE' && c.url.includes('push_tokens'));
check('a dead token is deleted and the rest still counts', r.status === 200 && (await r.json()).sent === 1 && !!del && decodeURIComponent(del.url).includes('partnerphone1'), del?.url);
expoTickets = null;
calls.length = 0; expoStatus = 503;
r = await notify({ event: 'partner_connected' });
check('Expo being down is not an error for the person: sent 0', r.status === 200 && (await r.json()).sent === 0);
expoStatus = 200;

// 9. announce
calls.length = 0; tokens = Array.from({ length: 3 }, (_, i) => ({ token: `ExponentPushToken[everyone${i}xxxx]` }));
r = await announce({ title: 'CrewJio 1.0.2 is out', body: 'Flight changes, place names and notifications. Update in the App Store.' });
j = await r.json();
const a = JSON.parse(expoCalls().at(-1)!.body!);
check('announce sends to everyone with notifications on', r.status === 200 && j.sent === 3 && a.length === 3 && a[0].title === 'CrewJio 1.0.2 is out', [r.status, j]);
calls.length = 0;
r = await announce({ title: 'x', body: 'y', dryRun: true });
check('dryRun counts and sends nothing', (await r.json()).wouldSendTo === 3 && expoCalls().length === 0);
for (const secret of ['', 'wrong', 'a-long-secret-for-the-test-123', 'a-long-secret-for-the-test-12345']) {
  r = await announce({ title: 'x', body: 'y' }, secret);
  check(`401 for the secret ${JSON.stringify(secret)}`, r.status === 401);
}
r = await handlers.announce!(new Request('http://fn/announce', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer user-jwt' }, body: '{}' }));
check('a signed-in user token is not the secret', r.status === 401);
r = await announce({ title: '', body: 'y' });
check('400 with no title', r.status === 400);
r = await announce({ title: 'x'.repeat(61), body: 'y' });
check('400 with a long title', r.status === 400);
r = await announce({ title: 'x', body: 'y'.repeat(179) });
check('400 with a long body', r.status === 400);

// 10. news only: announcements go to phones with news on, partner alerts only to phones with partner alerts on
calls.length = 0;
await announce({ title: 'x', body: 'y' });
check('announce reads only phones with news on', calls.some((c) => c.url.includes('/rest/v1/push_tokens') && c.url.includes('news=eq.true')));
calls.length = 0;
await notify({ event: 'partner_connected' });
check('partner alerts read only phones with partner alerts on', calls.some((c) => c.url.includes('/rest/v1/push_tokens') && c.url.includes('partner_alerts=eq.true')));

// 11. scheduling
const inAnHour = new Date(Date.now() + 3600_000).toISOString();
calls.length = 0;
r = await announce({ title: 'Later', body: 'Soon', sendAt: inAnHour });
j = await r.json();
const ins = calls.find((c) => c.method === 'POST' && c.url.includes('scheduled_notifications'));
check('a future time is queued, not sent', r.status === 200 && j.scheduled === true && !!ins && JSON.parse(ins.body!).title === 'Later' && expoCalls().length === 0, [r.status, j]);
r = await announce({ title: 'Later', body: 'Soon', sendAt: inAnHour, dryRun: true });
check('dryRun with a time queues nothing', (await r.json()).wouldSchedule === inAnHour);
for (const bad of ['yesterday', new Date(Date.now() - 3600_000).toISOString(), new Date(Date.now() + 30_000).toISOString(), new Date(Date.now() + 200 * 86400_000).toISOString(), 12345]) {
  r = await announce({ title: 'x', body: 'y', sendAt: bad });
  check(`400 for the time ${JSON.stringify(bad)}`, r.status === 400, r.status);
}
calls.length = 0; due = [{ id: 'a1', title: 'Due now', body: 'Hello' }, { id: 'a2', title: 'Due too', body: 'Hello' }];
tokens = [{ token: 'ExponentPushToken[everyone0xxxx]' }, { token: 'ExponentPushToken[everyone1xxxx]' }];
r = await announce({ action: 'run_due' });
j = await r.json();
const due1 = expoCalls().map((c) => JSON.parse(c.body!));
check('run_due sends every due message once and records it', r.status === 200 && j.ran === 2 && due1.length === 2 && due1[0][0].title === 'Due now' && due1[1][0].title === 'Due too' && calls.filter((c) => c.method === 'PATCH').length === 2, [r.status, j]);
calls.length = 0;
r = await announce({ action: 'run_due' });
check('run_due with nothing due sends nothing', (await r.json()).ran === 0 && expoCalls().length === 0);
r = await announce({ action: 'run_due' }, 'wrong');
check('run_due needs the secret', r.status === 401);
r = await announce({ action: 'cancel', id: '44444444-4444-4444-4444-444444444444' });
check('cancel works on a queued message', r.status === 200);
cancelRows = [];
r = await announce({ action: 'cancel', id: '44444444-4444-4444-4444-444444444444' });
check('cancel of one already sending gives 409', r.status === 409);
r = await announce({ action: 'cancel', id: 'nope' });
check('cancel with a bad id gives 400', r.status === 400);
r = await announce({ action: 'list' });
check('list works', r.status === 200 && Array.isArray((await r.json()).items));
r = await announce({ action: 'delete everything' });
check('an unknown action is 400', r.status === 400);

// 12. test to one person
calls.length = 0; testTokens = [{ token: 'ExponentPushToken[mytestphonexx]' }];
r = await announce({ action: 'test', title: 'Test', body: 'Only me', email: 'nick@example.com' });
j = await r.json();
const t = JSON.parse(expoCalls().at(-1)!.body!);
check('test goes only to that person\'s phones', r.status === 200 && j.sent === 1 && t.length === 1 && t[0].to === 'ExponentPushToken[mytestphonexx]', [r.status, j]);
testTokens = []; calls.length = 0;
r = await announce({ action: 'test', title: 'Test', body: 'Only me', email: 'nobody@example.com' });
check('test with no phone sends nothing and says why', (await r.json()).sent === 0 && expoCalls().length === 0);
r = await announce({ action: 'test', title: 'Test', body: 'x', email: 'not an email' });
check('test with a bad email is 400', r.status === 400);

Deno.env.set('ANNOUNCE_SECRET', 'short');
r = await announce({ title: 'x', body: 'y' }, 'short');
check('500 when the secret is too short to trust', r.status === 500);

console.log(failures === 0 ? 'ALL PASSED' : `${failures} FAILED`);
if (failures) Deno.exit(1);
