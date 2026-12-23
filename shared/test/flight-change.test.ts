import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS helper shared with the database tests
import { createDb } from '../../supabase/tests/harness.mjs';
import {
  DutyInputError,
  appendHistory,
  buildFlightDuties,
  buildOffDuty,
  buildTimedDuty,
  changeHistory,
  noteWithoutHistory,
  changeMessage,
  classifyPersonDays,
  dayBadge,
  dutyToRow,
  planFlightChange,
  rowToDuty,
  type Duty,
  type FlightChangeInput,
  type FlightChangePlan,
  type NewDuty,
} from '../src';

const ME = '00000000-0000-0000-0000-0000000000c3';
let seq = 0;
/** Gives a built duty an id and an owner, like a duty loaded from the roster. */
const own = (d: NewDuty): Duty => ({ ...d, id: `d${++seq}`, userId: ME });
const TODAY = '2026-12-20';
const change = (input: Partial<FlightChangeInput> & Pick<FlightChangeInput, 'kind'>): FlightChangeInput => ({ today: TODAY, ...input });

/** Applies a plan to a roster the way the app does: add, update, then delete. */
function apply(roster: Duty[], plan: FlightChangePlan): Duty[] {
  const out = roster.map((d) => {
    const u = plan.updates.find((x) => x.id === d.id);
    return u ? { ...u.duty, id: d.id, userId: d.userId } : d;
  });
  const added = plan.inserts.map(own);
  return [...out, ...added].filter((d) => !plan.deletes.includes(d.id));
}
const toPerson = (duties: Duty[]) => ({ userId: ME, duties, holidays: [] });

// A three-day trip: SIN to BKK on the 22nd, a layover on the 23rd, back on the 24th, days off after.
function bangkokTrip() {
  const trip = buildFlightDuties({
    date: '2026-12-22',
    flightNumber: 'TR 868',
    to: 'BKK',
    reportTime: '0700',
    departTime: '0830',
    arriveTime: '0950',
    returnFlight: { date: '2026-12-24', flightNumber: 'TR 869', departTime: '1100', arriveTime: '1430' },
  }).map(own);
  const off25 = own(buildOffDuty('2026-12-25'));
  const off26 = own(buildOffDuty('2026-12-26'));
  const training = own(buildTimedDuty({ kind: 'training', date: '2026-12-28', start: '0900', end: '1700' }));
  return { trip, out: trip[0]!, layover: trip[1]!, back: trip[2]!, off25, off26, training, roster: [...trip, off25, off26, training] };
}

describe('delayed', () => {
  it('moves the times, keeps the original in the private note, and changes nothing else', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '1500', arriveTime: '1830' }));
    expect(plan.inserts).toEqual([]);
    expect(plan.deletes).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(plan.updates).toHaveLength(1);
    const { duty } = plan.updates[0]!;
    expect(duty).toMatchObject({ date: '2026-12-24', departTime: '1500', arriveTime: '1830', arriveDate: null, flightNumber: 'TR 869', sector: 'BKK-SIN', needsReview: false });
    expect(changeHistory(duty.note)).toEqual(['Changed 2026-12-20 · Delayed · was TR 869 BKK-SIN 12-24 dep 11:00 lands 14:30 · now TR 869 BKK-SIN 12-24 dep 15:00 lands 18:30']);
    expect(plan.summary[0]).toContain('Times: departs 15:00, lands 18:30');
  });

  it('a delay past midnight lands the next day, and says so', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '2250', arriveTime: '0220' }));
    expect(plan.updates[0]!.duty).toMatchObject({ arriveTime: '0220', arriveDate: '2026-12-25' });
    expect(plan.summary.join(' ')).toContain('Fri 25 Dec');
  });

  it('lets the person say it lands the next day even after 06:00', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '2000', arriveTime: '2330', landsDayOffset: 1 }));
    expect(plan.updates[0]!.duty.arriveDate).toBe('2026-12-25');
  });

  it('marks the next duty "to confirm" when there is too little rest, and never touches other days', () => {
    const t = bangkokTrip();
    // Landing at 23:30 on the 24th, then a 06:00 report the next day in Singapore.
    const early = own(buildFlightDuties({ date: '2026-12-25', flightNumber: 'TR 100', to: 'HKT', reportTime: '0600', departTime: '0730', arriveTime: '0900' })[0]!);
    const roster = [...t.roster, early];
    const plan = planFlightChange(t.back, roster, change({ kind: 'delayed', departTime: '2000', arriveTime: '2330' }));
    expect(plan.warnings).toEqual(['Only 6 h 30 min between landing and TR 100 on Fri 25 Dec. Crew control may change it.']);
    const flagged = plan.updates.find((u) => u.id === early.id)!;
    expect(flagged.duty.needsReview).toBe(true);
    // Only the report time of the flagged duty is untouched.
    expect(flagged.duty).toMatchObject({ reportTime: '0600', flightNumber: 'TR 100' });
  });

  it('says the next duty starts before the flight lands when they overlap', () => {
    const t = bangkokTrip();
    const early = own(buildTimedDuty({ kind: 'training', date: '2026-12-25', start: '0700', end: '1500' }));
    const plan = planFlightChange(t.back, [...t.roster, early], change({ kind: 'delayed', departTime: '2300', arriveTime: '0900', landsDayOffset: 1 }));
    expect(plan.warnings[0]).toMatch(/starts before this flight now lands/);
  });

  it('does not compare clock times between different cities', () => {
    const t = bangkokTrip();
    // The outbound flight lands in BKK; the next duty is the return flight leaving BKK, so it counts...
    const sameCity = planFlightChange(t.out, t.roster, change({ kind: 'delayed', departTime: '0830', arriveTime: '0950', reportTime: '0700', landsDayOffset: 2 }));
    expect(sameCity.warnings.length).toBeGreaterThan(0);
    // ...but a training in Singapore the day after landing in BKK is a different clock, so it is left alone.
    const training = own(buildTimedDuty({ kind: 'training', date: '2026-12-23', start: '0600', end: '1400' }));
    const other = planFlightChange(t.out, [t.out, training], change({ kind: 'delayed', departTime: '2330', arriveTime: '0220', landsDayOffset: 1 }));
    expect(other.warnings).toEqual([]);
  });

  it('refuses a change that changes nothing, bad times, and a wrong day count', () => {
    const t = bangkokTrip();
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '11:00' }))).toThrow(/Nothing has changed/);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '2575' }))).toThrow(DutyInputError);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '1300', landsDayOffset: 3 }))).toThrow(/same day, the next day/);
  });

  it('only changes flights', () => {
    const t = bangkokTrip();
    expect(() => planFlightChange(t.layover, t.roster, change({ kind: 'delayed', departTime: '1300' }))).toThrow(/Only a flight/);
  });
});

describe('AOG (stuck)', () => {
  it('adds a layover night for each extra day, replaces the days off in between, and moves the flight', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'bkk', newDate: '2026-12-26', departTime: '0900', arriveTime: '1230' }));
    expect(plan.inserts.map((d) => [d.date, d.kind, d.sector])).toEqual([
      ['2026-12-24', 'layover', 'BKK'],
      ['2026-12-25', 'layover', 'BKK'],
    ]);
    expect(plan.deletes.sort()).toEqual([t.off25.id, t.off26.id].sort());
    expect(plan.warnings).toEqual([]);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]!.duty).toMatchObject({ date: '2026-12-26', departTime: '0900', arriveTime: '1230', arriveDate: null });
    expect(changeHistory(plan.updates[0]!.duty.note)[0]).toContain('AOG / stuck at BKK · was TR 869 BKK-SIN 12-24');
    expect(plan.summary.join('\n')).toMatch(/2 extra nights added as a layover in BKK, Bangkok, Thailand \(Thu 24 Dec, Fri 25 Dec\)/);

    // The roster after the change: away in BKK on the 24th and 25th, flying home on the 26th.
    const after = apply(t.roster, plan);
    expect(dayBadge('2026-12-24', after, [])).toEqual({ tone: 'flight', code: 'BKK' });
    expect(dayBadge('2026-12-25', after, [])).toEqual({ tone: 'flight', code: 'BKK' });
    expect(dayBadge('2026-12-26', after, []).tone).toBe('flight');
    expect(dayBadge('2026-12-27', after, []).tone).toBe('empty');
  });

  it('friends stop seeing the stuck days as free', () => {
    const t = bangkokTrip();
    const before = classifyPersonDays(toPerson(t.roster), '2026-12-24', '2026-12-26');
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-26', departTime: '0900', arriveTime: '1230' }));
    const after = classifyPersonDays(toPerson(apply(t.roster, plan)), '2026-12-24', '2026-12-26');
    expect(before[1]!.status).toBe('Great');
    expect(after[1]).toMatchObject({ status: 'Away', layover: 'BKK' });
    expect(after[0]!.status).toBe('Away');
  });

  it('does not add a night twice when the person already has a layover there', () => {
    const t = bangkokTrip();
    const existing = own({ ...t.layover, date: '2026-12-25' });
    const plan = planFlightChange(t.back, [...t.roster.filter((d) => d.id !== t.off25.id), existing], change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-26', departTime: '0900' }));
    expect(plan.inserts.map((d) => d.date)).toEqual(['2026-12-24']);
  });

  it('marks anything else on a stuck day "to confirm" and does not bury it under a layover', () => {
    const t = bangkokTrip();
    const standby = own(buildTimedDuty({ kind: 'standby', date: '2026-12-25', start: '0600', end: '1400' }));
    const plan = planFlightChange(t.back, [...t.roster, standby], change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-26', departTime: '0900' }));
    expect(plan.inserts.map((d) => d.date)).toEqual(['2026-12-24']);
    expect(plan.warnings).toEqual(['Standby on Fri 25 Dec is on a day you are now stuck in BKK. Check it with crew control.']);
    expect(plan.updates.find((u) => u.id === standby.id)!.duty.needsReview).toBe(true);
  });

  it('marks a duty on the day it now flies, and the next report if rest is short', () => {
    const t = bangkokTrip();
    // Back on the 27th at 23:00; training reports at 09:00 on the 28th.
    const plan = planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-27', departTime: '1900', arriveTime: '2300' }));
    expect(plan.warnings).toEqual(['Only 10 h 00 min between landing and Training on Mon 28 Dec. Crew control may change it.']);
    const sameDay = own(buildTimedDuty({ kind: 'training', date: '2026-12-27', start: '0900', end: '1700' }));
    const clash = planFlightChange(t.back, [...t.roster, sameDay], change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-27', departTime: '1900', arriveTime: '2300' }));
    expect(clash.warnings).toContain('Training on Sun 27 Dec is on the day the flight now operates. Check it with crew control.');
  });

  it('stuck at home (Singapore) marks the days Busy instead of a layover', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.out, t.roster, change({ kind: 'aog', stuckAt: 'SIN', newDate: '2026-12-23', reportTime: '0700', departTime: '0830', arriveTime: '0950' }));
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ date: '2026-12-22', kind: 'other', category: 'busy', friendsLabel: 'Busy', sector: null });
    expect(plan.inserts[0]!.note).toContain('Waiting for TR 868');
    // The 23rd already has the layover from the old plan, so it is flagged as something to look at.
    expect(plan.warnings[0]).toMatch(/Layover in BKK on Wed 23 Dec is on the day the flight now operates/);
  });

  it('needs a later day, a place, and no more than two weeks', () => {
    const t = bangkokTrip();
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-24' }))).toThrow(/later day/);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'aog', newDate: '2026-12-26' }))).toThrow(/where you are stuck/);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BANGKOK', newDate: '2026-12-26' }))).toThrow(/3-letter/);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: '2027-02-01' }))).toThrow(/up to 14 days/);
    expect(() => planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: 'tomorrow' }))).toThrow(/Pick a date/);
  });
});

describe('cancelled', () => {
  it('turns the flight into a Busy day (never a free one) and marks the trip days after it', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.out, t.roster, change({ kind: 'cancelled' }));
    const { duty } = plan.updates[0]!;
    expect(duty).toMatchObject({ kind: 'other', category: 'busy', friendsLabel: 'Busy', flightNumber: null, sector: null, departTime: null, arriveTime: null, arriveDate: null, needsReview: false });
    expect(changeHistory(duty.note)[0]).toBe('Changed 2026-12-20 · Cancelled · was TR 868 SIN-BKK 12-22 rpt 07:00 dep 08:30 lands 09:50');
    expect(plan.warnings).toEqual(['Layover in BKK on Wed 23 Dec: the flight before it is cancelled, so check this day.']);
    expect(plan.updates.find((u) => u.id === t.layover.id)!.duty.needsReview).toBe(true);
    const day = classifyPersonDays(toPerson(apply(t.roster, plan)), '2026-12-22', '2026-12-22')[0]!;
    expect(day.status).not.toBe('Off');
  });

  it('the busy day passes the database rules', () => {
    const t = bangkokTrip();
    const { duty } = planFlightChange(t.out, t.roster, change({ kind: 'cancelled' })).updates[0]!;
    expect(dutyToRow(duty).friends_label).toBe('Busy');
  });
});

describe('re-routed and swapped', () => {
  it('re-routes the flight and marks layovers at the old destination', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.out, t.roster, change({ kind: 'rerouted', to: 'hkt', departTime: '0830', arriveTime: '1115' }));
    expect(plan.updates[0]!.duty).toMatchObject({ sector: 'SIN-HKT', flightNumber: 'TR 868', arriveTime: '1115' });
    expect(plan.warnings).toEqual(['Layover in BKK on Wed 23 Dec: the flight now goes to HKT, so check this day.']);
    expect(plan.summary[0]).toBe('The route is now SIN to HKT (Singapore to Phuket, Thailand).');
  });

  it('is refused when the route has not changed', () => {
    const t = bangkokTrip();
    expect(() => planFlightChange(t.out, t.roster, change({ kind: 'rerouted', to: 'BKK' }))).toThrow(/route is the same/);
    expect(() => planFlightChange(t.out, t.roster, change({ kind: 'rerouted', to: 'SIN' }))).toThrow(/same/);
  });

  it('swaps to a different flight, day and route, replacing a day off', () => {
    const t = bangkokTrip();
    const plan = planFlightChange(t.out, t.roster, change({ kind: 'swapped', flightNumber: 'tr 741', from: 'SIN', to: 'CJB', newDate: '2026-12-25', reportTime: '2000', departTime: '2130', arriveTime: '0030' }));
    expect(plan.updates[0]!.duty).toMatchObject({ date: '2026-12-25', flightNumber: 'TR 741', sector: 'SIN-CJB', arriveDate: '2026-12-26' });
    expect(plan.deletes).toEqual([t.off25.id]);
    expect(plan.summary.join(' ')).toContain('TR 868 moves from Tue 22 Dec to Fri 25 Dec.');
    expect(() => planFlightChange(t.out, t.roster, change({ kind: 'swapped', flightNumber: '', newDate: '2026-12-25' }))).toThrow(/Flight number/);
  });
});

describe('other', () => {
  it('needs a note, and keeps it in the history', () => {
    const t = bangkokTrip();
    expect(() => planFlightChange(t.out, t.roster, change({ kind: 'other' }))).toThrow(/Say what changed/);
    const plan = planFlightChange(t.out, t.roster, change({ kind: 'other', note: 'Crew control moved my report time', reportTime: '0600' }));
    expect(plan.updates[0]!.duty.reportTime).toBe('0600');
    expect(changeHistory(plan.updates[0]!.duty.note)[0]).toContain('Crew control moved my report time');
  });
});

describe('history in the private note', () => {
  it('keeps earlier notes, and trims the oldest history to fit 500 characters', () => {
    let note: string | null = 'My own reminder';
    for (let i = 0; i < 12; i++) note = appendHistory(note, `Changed 2026-12-${10 + i} · Delayed · ${'x'.repeat(80)}`);
    expect(note!.length).toBeLessThanOrEqual(500);
    expect(changeHistory(note).length).toBeGreaterThan(2);
    expect(changeHistory(note).at(-1)).toContain('2026-12-21');
    expect(changeHistory('Some other note\nChanged 2026-12-01 · Delayed')).toEqual(['Changed 2026-12-01 · Delayed']);
    expect(changeHistory(null)).toEqual([]);
    expect(noteWithoutHistory('Recurrent SEP\nChanged 2026-12-01 · Delayed')).toBe('Recurrent SEP');
    expect(noteWithoutHistory('Changed 2026-12-01 · Cancelled')).toBeNull();
  });

  it('two changes in a row keep both lines', () => {
    const t = bangkokTrip();
    const first = planFlightChange(t.back, t.roster, change({ kind: 'delayed', departTime: '1300', arriveTime: '1630' }));
    const afterFirst = apply(t.roster, first);
    const second = planFlightChange(afterFirst.find((d) => d.id === t.back.id)!, afterFirst, change({ kind: 'delayed', departTime: '1500', arriveTime: '1830' }));
    expect(changeHistory(second.updates[0]!.duty.note)).toHaveLength(2);
  });
});

describe('what the person can send their crew', () => {
  it('words the message without claiming the airline did anything', () => {
    const before = { flightNumber: 'TR 869', date: '2026-12-24', sector: 'BKK-SIN' };
    expect(changeMessage('delayed', before, { date: '2026-12-24', arriveDate: '2026-12-25', arriveTime: '0220', sector: 'BKK-SIN' })).toBe('Heads up: TR 869 is delayed. I now land Fri 25 Dec 2026 at 02:20. My roster may change again.');
    expect(changeMessage('aog', before, { date: '2026-12-26', arriveDate: null, arriveTime: null, sector: 'BKK-SIN' }, 'BKK')).toContain('stuck in Bangkok, Thailand');
    expect(changeMessage('cancelled', before, null)).toContain('is cancelled');
  });
});

describe('the database accepts what a change writes', () => {
  let db: { as: (user: string | null, sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>; addUser: (id: string) => Promise<void> };
  beforeAll(async () => {
    db = await createDb();
    await db.addUser(ME);
  }, 30_000);

  it('inserts, updates and deletes every part of an AOG and a cancellation, with the history note intact', async () => {
    const t = bangkokTrip();
    const insert = async (d: NewDuty) => {
      const r = dutyToRow(d);
      const cols = Object.keys(r);
      const rows = await db.as(ME, `insert into public.duties (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(r));
      return rows[0]!.id as string;
    };
    const ids = new Map<string, string>();
    for (const d of t.roster) ids.set(d.id, await insert(d));

    const plan = planFlightChange(t.back, t.roster, change({ kind: 'aog', stuckAt: 'BKK', newDate: '2026-12-26', departTime: '0900', arriveTime: '1230' }));
    for (const d of plan.inserts) await insert(d);
    for (const u of plan.updates) {
      const r = dutyToRow(u.duty);
      const cols = Object.keys(r);
      await db.as(ME, `update public.duties set ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} where id = $${cols.length + 1}`, [...Object.values(r), ids.get(u.id)]);
    }
    for (const id of plan.deletes) await db.as(ME, 'delete from public.duties where id = $1', [ids.get(id)]);

    const rows = await db.as(ME, `select id, user_id, kind, category, code, friends_label, flight_number, sector, note, source, needs_review, duty_date::text as duty_date, arrive_date::text as arrive_date, report_time::text as report_time, depart_time::text as depart_time, arrive_time::text as arrive_time from public.duties where user_id = $1 order by duty_date`, [ME]);
    const back = rows.map((r) => rowToDuty(r as never));
    expect(back.map((d) => `${d.date} ${d.kind}`)).toEqual(['2026-12-22 flight', '2026-12-23 layover', '2026-12-24 layover', '2026-12-25 layover', '2026-12-26 flight', '2026-12-28 training']);
    const flight = back.find((d) => d.date === '2026-12-26')!;
    expect(flight).toMatchObject({ flightNumber: 'TR 869', departTime: '0900', arriveTime: '1230' });
    expect(changeHistory(flight.note)).toHaveLength(1);

    // A cancellation: the flight row becomes a Busy day and its layover is marked to confirm.
    const cancel = planFlightChange(back.find((d) => d.date === '2026-12-22')!, back, change({ kind: 'cancelled' }));
    for (const u of cancel.updates) {
      const r = dutyToRow(u.duty);
      const cols = Object.keys(r);
      await db.as(ME, `update public.duties set ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} where id = $${cols.length + 1}`, [...Object.values(r), u.id]);
    }
    const flagged = await db.as(ME, `select kind, needs_review from public.duties where user_id = $1 and duty_date = '2026-12-23'`, [ME]);
    expect(flagged).toEqual([{ kind: 'layover', needs_review: true }]);
  });
});
