// Push tokens and the daily alert cap (supabase/migrations/20261017000000_push_notifications.sql).
// Run from the repo root: npm run test:db
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './harness.mjs';

const ANA = '00000000-0000-0000-0000-0000000000d1';
const BEN = '00000000-0000-0000-0000-0000000000d2';
const TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]';

let db;
let as;

before(async () => {
  ({ db, as } = await createDb());
  await db.query('insert into auth.users (id) values ($1), ($2)', [ANA, BEN]);
  for (const [id, name] of [[ANA, 'Ana'], [BEN, 'Ben']]) {
    await as(id, `insert into public.profiles (id, display_name, role, airline) values ($1, $2, 'cabin_crew', 'SIA')`, [id, name]);
  }
});

test('row-level security is on for both tables, and the log is closed to the app', async () => {
  for (const t of ['push_tokens', 'push_sends']) {
    const [{ relrowsecurity }] = (await db.query(`select relrowsecurity from pg_class where oid = 'public.${t}'::regclass`)).rows;
    assert.equal(relrowsecurity, true, t);
  }
  await assert.rejects(() => as(ANA, 'select * from public.push_sends'));
  await assert.rejects(() => as(ANA, `insert into public.push_sends (sender_id, kind) values ($1, 'x')`, [ANA]));
});

test('a person registers their own phone, and only they can see or remove it', async () => {
  await as(ANA, `select public.register_push_token($1, 'ios')`, [TOKEN]);
  assert.equal((await as(ANA, 'select * from public.push_tokens')).length, 1);
  // Ben, even as Ana's partner or group-mate, sees nothing.
  assert.deepEqual(await as(BEN, 'select * from public.push_tokens'), []);
  await as(BEN, 'delete from public.push_tokens');
  assert.equal((await as(ANA, 'select * from public.push_tokens')).length, 1);
  await as(ANA, 'delete from public.push_tokens');
  assert.deepEqual(await as(ANA, 'select * from public.push_tokens'), []);
});

test('nobody can add a token any other way, or a token that is not an Expo token', async () => {
  await assert.rejects(() => as(ANA, `insert into public.push_tokens (token, user_id, platform) values ($1, $2, 'ios')`, [TOKEN, ANA]));
  await assert.rejects(() => as(null, `select public.register_push_token($1, 'ios')`, [TOKEN]));
  await assert.rejects(() => as(ANA, `select public.register_push_token('not-a-token', 'ios')`));
  await assert.rejects(() => as(ANA, `select public.register_push_token($1, 'windows')`, [TOKEN]));
  await assert.rejects(() => as(ANA, `update public.push_tokens set user_id = $1`, [BEN]));
});

test('a phone that changes hands moves its token to the new person', async () => {
  await as(ANA, `select public.register_push_token($1, 'ios')`, [TOKEN]);
  await as(BEN, `select public.register_push_token($1, 'ios')`, [TOKEN]);
  assert.deepEqual(await as(ANA, 'select * from public.push_tokens'), []);
  const rows = await as(BEN, 'select token from public.push_tokens');
  assert.equal(rows.length, 1);
  // Registering again is harmless.
  await as(BEN, `select public.register_push_token($1, 'ios')`, [TOKEN]);
  assert.equal((await as(BEN, 'select * from public.push_tokens')).length, 1);
});

test('the daily cap: only the service role can claim, and it stops at the limit', async () => {
  for (const user of [ANA, null]) {
    await assert.rejects(() => as(user, `select public.claim_push_send($1, 'flight_changed', 3)`, [ANA]));
    await assert.rejects(() => as(user, 'select public.prune_push_sends()'));
  }
  const claim = async (user, limit = 3) => (await db.query(`select public.claim_push_send($1, 'flight_changed', $2) as ok`, [user, limit])).rows[0].ok;
  assert.deepEqual([await claim(ANA), await claim(ANA), await claim(ANA), await claim(ANA)], [true, true, true, false]);
  // Someone else has their own allowance.
  assert.equal(await claim(BEN), true);
  // After a day it is open again.
  await db.query(`update public.push_sends set created_at = now() - interval '25 hours' where sender_id = $1`, [ANA]);
  assert.equal(await claim(ANA), true);
  await db.query('select public.prune_push_sends()');
});

test('deleting an account removes its tokens and its log', async () => {
  await db.query('delete from public.profiles where id = $1', [BEN]);
  assert.equal((await db.query('select * from public.push_tokens where user_id = $1', [BEN])).rows.length, 0);
  assert.equal((await db.query('select * from public.push_sends where sender_id = $1', [BEN])).rows.length, 0);
});
