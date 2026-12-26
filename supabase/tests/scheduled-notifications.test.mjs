// News choice, scheduled announcements and the test lookup (supabase/migrations/20261019000000_news_and_scheduled_notifications.sql).
// Run from the repo root: npm run test:db
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './harness.mjs';

const ANA = '00000000-0000-0000-0000-0000000000e1';
const BEN = '00000000-0000-0000-0000-0000000000e2';
const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';

let db;
let as;

before(async () => {
  ({ db, as } = await createDb());
  await db.query(`insert into auth.users (id, email) values ($1, 'Ana@Example.com'), ($2, 'ben@example.com')`, [ANA, BEN]);
  for (const [id, name] of [[ANA, 'Ana'], [BEN, 'Ben']]) {
    await as(id, `insert into public.profiles (id, display_name, role, airline) values ($1, $2, 'cabin_crew', 'SIA')`, [id, name]);
  }
});

test('news is off until the person switches it on, and partner alerts keep working as before', async () => {
  await as(ANA, `select public.register_push_token($1, 'ios')`, [T1]);
  let [row] = await as(ANA, 'select partner_alerts, news from public.push_tokens');
  assert.deepEqual(row, { partner_alerts: true, news: false });
  await as(ANA, `select public.set_push_choices($1, 'ios', true, true)`, [T1]);
  [row] = await as(ANA, 'select partner_alerts, news from public.push_tokens');
  assert.deepEqual(row, { partner_alerts: true, news: true });
  // An older app registering again does not undo the choice.
  await as(ANA, `select public.register_push_token($1, 'ios')`, [T1]);
  [row] = await as(ANA, 'select partner_alerts, news from public.push_tokens');
  assert.deepEqual(row, { partner_alerts: true, news: true });
});

test('news only, partner alerts only, and neither (which forgets the phone)', async () => {
  await as(ANA, `select public.set_push_choices($1, 'ios', false, true)`, [T1]);
  assert.deepEqual((await as(ANA, 'select partner_alerts, news from public.push_tokens'))[0], { partner_alerts: false, news: true });
  await as(ANA, `select public.set_push_choices($1, 'ios', false, false)`, [T1]);
  assert.deepEqual(await as(ANA, 'select * from public.push_tokens'), []);
});

test('a phone that changes hands starts from the defaults, and nobody can change someone else\'s phone', async () => {
  await as(ANA, `select public.set_push_choices($1, 'ios', false, true)`, [T2]);
  await as(BEN, `select public.register_push_token($1, 'ios')`, [T2]);
  assert.deepEqual((await as(BEN, 'select partner_alerts, news from public.push_tokens'))[0], { partner_alerts: true, news: false });
  // Ana can no longer see or delete it by switching both off.
  await as(ANA, `select public.set_push_choices($1, 'ios', false, false)`, [T2]);
  assert.equal((await as(BEN, 'select * from public.push_tokens')).length, 1);
  await assert.rejects(() => as(null, `select public.set_push_choices($1, 'ios', true, true)`, [T2]));
  await assert.rejects(() => as(BEN, `select public.set_push_choices('not-a-token', 'ios', true, true)`));
});

test('scheduled notifications are closed to the app and have row-level security on', async () => {
  const [{ relrowsecurity }] = (await db.query(`select relrowsecurity from pg_class where oid = 'public.scheduled_notifications'::regclass`)).rows;
  assert.equal(relrowsecurity, true);
  await assert.rejects(() => as(ANA, 'select * from public.scheduled_notifications'));
  await assert.rejects(() => as(ANA, `insert into public.scheduled_notifications (title, body, send_at) values ('x', 'y', now())`));
  await assert.rejects(() => as(null, 'select * from public.scheduled_notifications'));
  await assert.rejects(() => as(ANA, 'select * from public.claim_due_notification()'));
  await assert.rejects(() => as(ANA, `select * from public.push_tokens_for_email('ana@example.com')`));
});

test('the title and text have the same limits as an announcement', async () => {
  await assert.rejects(() => db.query(`insert into public.scheduled_notifications (title, body, send_at) values ('${'t'.repeat(61)}', 'y', now())`));
  await assert.rejects(() => db.query(`insert into public.scheduled_notifications (title, body, send_at) values ('t', '${'b'.repeat(179)}', now())`));
  await assert.rejects(() => db.query(`insert into public.scheduled_notifications (title, body, send_at) values ('', 'y', now())`));
});

test('only a message that is due is claimed, oldest first, and only once', async () => {
  await db.query(`delete from public.scheduled_notifications`);
  await db.query(`insert into public.scheduled_notifications (title, body, send_at) values
    ('later', 'x', now() + interval '1 hour'),
    ('second', 'x', now() - interval '1 minute'),
    ('first', 'x', now() - interval '1 hour')`);
  const a = (await db.query('select * from public.claim_due_notification()')).rows;
  assert.deepEqual(a.map((r) => [r.title, r.status]), [['first', 'sending']]);
  const b = (await db.query('select * from public.claim_due_notification()')).rows;
  assert.deepEqual(b.map((r) => r.title), ['second']);
  assert.deepEqual((await db.query('select * from public.claim_due_notification()')).rows, []);
  // A cancelled one is never claimed.
  await db.query(`insert into public.scheduled_notifications (title, body, send_at, status) values ('cancelled', 'x', now() - interval '1 hour', 'cancelled')`);
  assert.deepEqual((await db.query('select * from public.claim_due_notification()')).rows, []);
});

test('the test lookup finds the phones of one email, ignoring capitals', async () => {
  await as(ANA, `select public.set_push_choices($1, 'ios', true, false)`, [T1]);
  const rows = (await db.query(`select * from public.push_tokens_for_email('  ANA@example.COM ')`)).rows;
  assert.deepEqual(rows, [{ token: T1 }]);
  assert.deepEqual((await db.query(`select * from public.push_tokens_for_email('nobody@example.com')`)).rows, []);
});
