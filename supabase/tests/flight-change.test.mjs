// Flight changes (delayed, AOG, cancelled...): the history note and the "to confirm" flag stay with
// the owner, and nobody else can edit someone's flight.
// Run from the repo root: npm run test:db
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './harness.mjs';

const KIM = '00000000-0000-0000-0000-0000000000a1'; // cabin crew
const LEE = '00000000-0000-0000-0000-0000000000a2'; // Kim's partner
const MAX = '00000000-0000-0000-0000-0000000000a3'; // stranger

let db;
let as;

before(async () => {
  ({ db, as } = await createDb());
  for (const [id, name, role] of [[KIM, 'Kim', 'cabin_crew'], [LEE, 'Lee', 'partner'], [MAX, 'Max', 'cabin_crew']]) {
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await as(id, `insert into public.profiles (id, display_name, role, airline, open_to_swaps) values ($1, $2, $3, 'other', false)`, [id, name, role]);
  }
  const [{ create_partner_invite: code }] = await as(KIM, 'select public.create_partner_invite()');
  await as(LEE, 'select public.accept_partner_invite($1)', [code]);
});

test('the change history and the to-confirm flag never leave the owner, even to the partner', async () => {
  const [flight] = await as(
    KIM,
    `insert into public.duties (duty_date, kind, category, friends_label, flight_number, sector, depart_time, arrive_time)
     values ('2026-12-24', 'flight', 'flight', 'Flying', 'TR 869', 'BKK-SIN', '11:00', '14:30') returning id`,
  );
  await as(
    KIM,
    `update public.duties set duty_date = '2026-12-26', depart_time = '09:00', arrive_time = '12:30', needs_review = true,
       note = 'Changed 2026-12-23 · AOG / stuck at BKK · was TR 869 BKK-SIN 12-24 dep 11:00' where id = $1`,
    [flight.id],
  );
  const rows = await as(LEE, `select * from public.get_shared_roster($1, '2026-12-01', '2026-12-31')`, [KIM]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].day.toISOString().slice(0, 10), '2026-12-26');
  assert.equal(rows[0].flight_number, 'TR 869');
  assert.ok(!('note' in rows[0]));
  assert.ok(!('needs_review' in rows[0]));
  // Nobody but the owner can read the duty row itself.
  assert.deepEqual(await as(LEE, 'select * from public.duties where user_id = $1', [KIM]), []);
});

test('nobody else can change or delete someone\'s flight', async () => {
  const [flight] = await as(
    KIM,
    `insert into public.duties (duty_date, kind, category, friends_label, flight_number, sector) values ('2026-12-30', 'flight', 'flight', 'Flying', 'TR 100', 'SIN-HKT') returning id`,
  );
  for (const who of [LEE, MAX]) {
    await as(who, `update public.duties set sector = 'SIN-NRT' where id = $1`, [flight.id]);
    await as(who, 'delete from public.duties where id = $1', [flight.id]);
  }
  const [still] = await as(KIM, 'select sector from public.duties where id = $1', [flight.id]);
  assert.equal(still.sector, 'SIN-HKT');
});

test('the database still refuses a flight that lands before it leaves', async () => {
  await assert.rejects(() =>
    as(KIM, `insert into public.duties (duty_date, arrive_date, kind, category, friends_label) values ('2026-12-26', '2026-12-25', 'flight', 'flight', 'Flying')`),
  );
});
