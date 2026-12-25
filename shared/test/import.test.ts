// Screenshot import end to end without the network: the November 2026 sample as Claude would
// return it, cleaned by the Edge Function's code, turned into duties, checked against the code
// list, and ranked. Plus the review step.
import { describe, expect, it } from 'vitest';
import roster from '../../samples/nov-2026-roster.json';
import expected from '../../samples/nov-2026-days.json';
import { sanitizeRows } from '../../supabase/functions/roster-import/parse';
import {
  classifyPersonDays,
  dayBadge,
  finalDuties,
  hasUnresolved,
  importLabel,
  importedDays,
  rowsToDuties,
  summariseImport,
  type PersonRoster,
  type RosterRow,
} from '../src';

const cleaned = sanitizeRows(roster.rows);

describe('the sample roster through the whole import', () => {
  it('survives cleaning with every row, and without aircraft or acting rank', () => {
    expect(cleaned.dropped).toBe(0);
    expect(cleaned.rows).toHaveLength(roster.rows.length);
    const text = JSON.stringify(cleaned.rows);
    expect(text).not.toMatch(/7M8|35U|actingRank|"ac"/);
  });

  it('becomes exactly the days in samples/nov-2026-days.json', () => {
    const duties = rowsToDuties(cleaned.rows as RosterRow[]);
    expect(duties.some((d) => d.needsReview)).toBe(false);
    const days = classifyPersonDays({ userId: 'me', duties, holidays: [] } as PersonRoster, '2026-11-01', '2026-11-30');
    expect(days.map(({ date, status, note }) => ({ date, status, note }))).toEqual(expected.map(({ date, status, note }) => ({ date, status, note })));
  });
});

describe('pink training days', () => {
  it('a pink day with no code is training 09:00 to 17:00', () => {
    const [d] = rowsToDuties([{ date: '2026-11-12', duty: '', highlight: 'pink' }]);
    expect(d).toMatchObject({ kind: 'training', category: 'training', code: null, friendsLabel: 'Training', reportTime: '0900', arriveTime: '1700', source: 'import', needsReview: false });
    expect(importLabel(d!).title).toBe('Training');
  });

  it('a pink day that does show a code keeps that code', () => {
    const [d] = rowsToDuties([{ date: '2026-11-12', duty: 'OFFD', highlight: 'pink' }]);
    expect(d).toMatchObject({ code: 'OFFD', kind: 'off' });
  });
});

describe('the review step', () => {
  const found = rowsToDuties([
    { date: '2026-11-02', duty: 'OFFD' },
    { date: '2026-11-03', duty: 'QX7Q' },
    { date: '2026-11-04', duty: 'FLY', flight: 'SQ 34', sector: 'SIN-SFO', rpt: '1755', std: '1955', sta: '1835' },
    { date: '2026-11-05', duty: 'STBY', sector: 'SFO', rpt: '2005', std: '2005' },
    { date: '2026-11-06', duty: 'ZZ9Z' },
  ]);

  it('summarises what was found', () => {
    expect(summariseImport(found)).toEqual({ duties: 5, needsReview: 2, from: '2026-11-02', to: '2026-11-06' });
    expect(summariseImport([])).toEqual({ duties: 0, needsReview: 0, from: null, to: null });
  });

  it('describes duties in plain words', () => {
    expect(importLabel(found[2]!)).toEqual({ title: 'SQ 34 · SIN → SFO', detail: 'Report 17:55 · Departs 19:55 · Lands 18:35' });
    expect(importLabel(found[0]!).title).toMatch(/^OFFD · /);
    expect(importLabel(found[1]!)).toEqual({ title: 'QX7Q · not in the code list', detail: 'Needs a look. We would save it as Busy.' });
    // Standby away from base says where; at base it does not.
    expect(importLabel(found[3]!).detail).toContain('In SFO');
    const [atBase] = rowsToDuties([{ date: '2026-11-12', duty: 'SS60', sector: 'SIN', rpt: '0600', sta: '2359' }]);
    expect(importLabel(atBase!).detail).not.toContain('In SIN');
  });

  it('never saves a code that needs a look until it is confirmed, then as plain Busy', () => {
    const none = { removed: new Set<number>(), confirmed: new Set<number>() };
    expect(hasUnresolved(found, none)).toBe(true);
    expect(finalDuties(found, none).map((d) => d.code)).toEqual(['OFFD', 'FLY', 'STBY']);

    const some = { removed: new Set([4]), confirmed: new Set([1]) };
    expect(hasUnresolved(found, some)).toBe(false);
    const final = finalDuties(found, some);
    expect(final.map((d) => d.code)).toEqual(['OFFD', 'QX7Q', 'FLY', 'STBY']);
    expect(final[1]).toMatchObject({ kind: 'other', category: 'busy', friendsLabel: 'Busy', needsReview: false });
  });

  it('removing a duty leaves it out', () => {
    expect(finalDuties(found, { removed: new Set([0, 1, 4]), confirmed: new Set() }).map((d) => d.code)).toEqual(['FLY', 'STBY']);
  });

  it('knows which days it covers', () => {
    expect(importedDays(found)).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']);
    expect(importedDays([])).toEqual([]);
  });
});

describe('standby imported without times', () => {
  const one = (row: RosterRow) => rowsToDuties([row])[0]!;

  it('uses the hours the code states when the row shows none (SS60 is 06:00 to 23:59)', () => {
    expect(one({ date: '2026-12-16', duty: 'SS60' })).toMatchObject({ kind: 'standby', reportTime: '0600', arriveTime: '2359' });
    expect(one({ date: '2026-12-16', duty: 'SN15' })).toMatchObject({ reportTime: '0000', arriveTime: '1500' });
  });

  it('keeps the times on the row when it has them', () => {
    expect(one({ date: '2026-12-16', duty: 'SS60', rpt: '0900', sta: '1700' })).toMatchObject({ reportTime: '0900', arriveTime: '1700' });
    expect(one({ date: '2026-12-16', duty: 'SS60', rpt: '0900' })).toMatchObject({ reportTime: '0900' });
  });

  it('leaves the time empty for a standby code that states none, never guessing', () => {
    expect(one({ date: '2026-12-16', duty: 'SS55' })).toMatchObject({ kind: 'standby', reportTime: null, arriveTime: null });
  });

  it('does not touch flights, training or days off', () => {
    expect(one({ date: '2026-12-16', duty: 'OFFD' })).toMatchObject({ reportTime: null });
  });

  it('so the evening before a 06:00 standby is no longer offered, even from a calendar-view import', () => {
    const duties = rowsToDuties([{ date: '2026-12-15', duty: 'OFFD' }, { date: '2026-12-16', duty: 'SS60' }]);
    const roster: PersonRoster = { userId: 'megs', duties, holidays: [] };
    expect(classifyPersonDays(roster, '2026-12-15', '2026-12-15')[0]).toMatchObject({ status: 'Daytime', note: 'Off, but reports 0600 next morning' });
  });
});

describe('January 2027 training days', () => {
  const rows = [
    { date: '2027-01-14', duty: 'R737', rpt: '0831', std: '0831', sta: '0931' },
    { date: '2027-01-18', duty: '787C', rpt: '0831', std: '0831', sta: '0931' },
    { date: '2027-01-19', duty: 'S781', rpt: '0845', std: '0845', sta: '1730' },
    { date: '2027-01-20', duty: 'S782', rpt: '0845', std: '0845', sta: '1730' },
  ] as RosterRow[];
  const duties = rowsToDuties(rows);

  it('knows all three training days, none needing a look', () => {
    expect(duties.map((d) => d.category)).toEqual(['training', 'training', 'training', 'training']);
    expect(duties.some((d) => d.needsReview)).toBe(false);
  });

  it('R737 recency is 08:30 to 10:00 (back to STC)', () => {
    expect(duties[0]).toMatchObject({ reportTime: '0830', arriveTime: '1000' });
    expect(duties[1]).toMatchObject({ reportTime: '0845', arriveTime: '1730' });
  });
});

describe('codes from the January 2027 roster key', () => {
  it('knows TVL, AALV, ATDO, OFFD, LO and FLY', () => {
    const duties = rowsToDuties(['TVL', 'AALV', 'ATDO', 'OFFD', 'LO'].map((duty, i) => ({ date: `2027-01-0${i + 1}`, duty })) as RosterRow[]);
    expect(duties.some((d) => d.needsReview)).toBe(false);
    expect(duties.map((d) => d.category)).toEqual(['busy', 'leave', 'off', 'off', 'layover']);
  });

  it('a flight landing at 00:20 lands the next day', () => {
    const [d] = rowsToDuties([{ date: '2026-12-05', duty: 'FLY', flight: 'SQ 321', sector: 'LHR-SIN', rpt: '2100', std: '2300', sta: '0020' }] as RosterRow[]);
    expect(d).toMatchObject({ date: '2026-12-05', arriveDate: '2026-12-06', arriveTime: '0020' });
  });
});

// The Scoot "Personal Crew Schedule Report" for January 2027, as Claude is asked to return it:
// bare flight numbers, one row per flight, and staNextDay where the roster marks a next-day landing.
const scootJanuary = [
  { date: '2027-01-01', duty: 'FLY', flight: '894', sector: 'SIN-NRT', rpt: '22:00', std: '23:30', sta: '07:10', staNextDay: true },
  { date: '2027-01-02', duty: 'OOFF', sector: 'NRT' },
  { date: '2027-01-03', duty: 'FLY', flight: '895', sector: 'NRT-SIN', rpt: '07:50', std: '08:50', sta: '15:30' },
  { date: '2027-01-04', duty: 'FLY', flight: '740', sector: 'SIN-CJB', rpt: '19:35', std: '20:45', sta: '22:40' },
  { date: '2027-01-04', duty: 'FLY', flight: '741', sector: 'CJB-SIN', std: '23:40', sta: '06:45', staNextDay: true },
  { date: '2027-01-06', duty: 'OFF' },
  { date: '2027-01-10', duty: 'DS24' },
  { date: '2027-01-11', duty: 'FLY', flight: '38', sector: 'SIN-MEL', rpt: '09:25', std: '10:55', sta: '21:20' },
  { date: '2027-01-12', duty: 'OOFF', sector: 'MEL' },
  { date: '2027-01-13', duty: 'FLY', flight: '59', sector: 'MEL-SIN', rpt: '12:25', std: '13:25', sta: '18:20' },
  { date: '2027-01-14', duty: 'OFFU' },
  { date: '2027-01-19', duty: 'FLY', flight: '156', sector: 'SIN-SHE', rpt: '01:15', std: '02:45', sta: '09:35' },
  { date: '2027-01-30', duty: 'FLY', flight: '893', sector: 'TPE-SIN', rpt: '22:20', std: '23:20', sta: '04:00', staNextDay: true },
];

describe('a Scoot roster', () => {
  const { rows, dropped } = sanitizeRows(scootJanuary);
  const duties = rowsToDuties(rows as RosterRow[]);
  const on = (date: string, flight?: string) => duties.find((d) => d.date === date && (!flight || d.flightNumber === flight))!;

  it('keeps every row and gives bare flight numbers the TR prefix', () => {
    expect(dropped).toBe(0);
    expect(rows).toHaveLength(scootJanuary.length);
    expect(on('2027-01-01').flightNumber).toBe('TR 894');
    expect(on('2027-01-11').flightNumber).toBe('TR 38');
  });

  it('knows every Scoot code, so nothing needs a look', () => {
    expect(duties.some((d) => d.needsReview)).toBe(false);
    expect(on('2027-01-06').category).toBe('off');
    expect(on('2027-01-14').category).toBe('off');
    expect(on('2027-01-10')).toMatchObject({ category: 'standby', kind: 'standby', reportTime: '0000', arriveTime: '2359' });
    expect(on('2027-01-12')).toMatchObject({ category: 'layover', kind: 'layover', sector: 'MEL' });
  });

  it('puts a landing the roster marks as next day on the next day, even after 06:00', () => {
    expect(on('2027-01-01')).toMatchObject({ departTime: '2330', arriveTime: '0710', arriveDate: '2027-01-02' });
    expect(on('2027-01-04', 'TR 741')).toMatchObject({ departTime: '2340', arriveTime: '0645', arriveDate: '2027-01-05' });
    expect(on('2027-01-30')).toMatchObject({ arriveDate: '2027-01-31' });
  });

  it('keeps a same-day landing on its own day and gives the second flight no report time', () => {
    expect(on('2027-01-03').arriveDate).toBeNull();
    expect(on('2027-01-04', 'TR 740').reportTime).toBe('1935');
    expect(on('2027-01-04', 'TR 741').reportTime).toBeNull();
    expect(on('2027-01-19')).toMatchObject({ reportTime: '0115', departTime: '0245', arriveDate: null });
  });

  it('never carries crew names or staff numbers, even if they are sent', () => {
    const dirty = sanitizeRows([{ ...scootJanuary[0], crew: 'CPT - 3899 - Romien Chandrasegaran', staffNo: '5874', name: 'Lee Chi Kei' }]);
    expect(JSON.stringify(dirty.rows)).not.toMatch(/3899|5874|Romien|Lee Chi Kei/);
  });
});

// A second Scoot report, June 2026: night trips where the take-off itself is after midnight (marked
// next day), the same flight number on both legs, standby and the two off codes.
const scootJune = [
  { date: '2026-06-01', duty: 'OFF' },
  { date: '2026-06-02', duty: 'OFFU' },
  { date: '2026-06-03', duty: 'DS24' },
  { date: '2026-06-04', duty: 'FLY', flight: '644', sector: 'SIN-HKT', rpt: '11:00', std: '12:10', sta: '13:15' },
  { date: '2026-06-04', duty: 'FLY', flight: '645', sector: 'HKT-SIN', std: '14:15', sta: '17:25' },
  { date: '2026-06-05', duty: 'FLY', flight: '766', sector: 'SIN-TRZ', rpt: '21:45', std: '22:55', sta: '00:30', staNextDay: true },
  { date: '2026-06-05', duty: 'FLY', flight: '767', sector: 'TRZ-SIN', std: '01:30', sta: '08:35', staNextDay: true, stdNextDay: true },
  { date: '2026-06-13', duty: 'FLY', flight: '186', sector: 'SIN-TAO', rpt: '00:00', std: '01:30', sta: '07:35' },
  { date: '2026-06-15', duty: 'FLY', flight: '866', sector: 'SIN-TPE', rpt: '23:30', std: '01:00', sta: '05:45', staNextDay: true, stdNextDay: true },
  { date: '2026-06-15', duty: 'FLY', flight: '866', sector: 'TPE-NRT', std: '06:45', sta: '11:15', staNextDay: true, stdNextDay: true },
  { date: '2026-06-17', duty: 'FLY', flight: '867', sector: 'NRT-TPE', rpt: '11:30', std: '12:30', sta: '15:10' },
  { date: '2026-06-17', duty: 'FLY', flight: '867', sector: 'TPE-SIN', std: '16:15', sta: '20:45' },
  { date: '2026-06-21', duty: 'FLY', flight: '740', sector: 'SIN-CJB', rpt: '19:20', std: '20:30', sta: '22:20' },
  { date: '2026-06-21', duty: 'FLY', flight: '741', sector: 'CJB-SIN', std: '23:20', sta: '06:35', staNextDay: true },
  { date: '2026-06-27', duty: 'FLY', flight: '15', sector: 'SYD-SIN', rpt: '19:35', std: '20:35', sta: '03:05', staNextDay: true },
  { date: '2026-06-30', duty: 'DS24' },
];

describe('a second Scoot roster (June 2026)', () => {
  const { rows, dropped } = sanitizeRows(scootJune);
  const duties = rowsToDuties(rows as RosterRow[]);
  const leg = (flight: string, sector: string) => duties.find((d) => d.flightNumber === flight && d.sector === sector)!;

  it('reads every row and needs no review', () => {
    expect(dropped).toBe(0);
    expect(duties).toHaveLength(scootJune.length);
    expect(duties.some((d) => d.needsReview)).toBe(false);
    expect(duties.filter((d) => d.category === 'standby').map((d) => d.date)).toEqual(['2026-06-03', '2026-06-30']);
    expect(duties.filter((d) => d.category === 'off').map((d) => d.date)).toEqual(['2026-06-01', '2026-06-02']);
  });

  it('a night trip that takes off after midnight keeps the report day and lands the next day', () => {
    expect(leg('TR 866', 'SIN-TPE')).toMatchObject({ date: '2026-06-15', reportTime: '2330', departTime: '0100', arriveTime: '0545', arriveDate: '2026-06-16' });
  });

  it('the second leg of a night trip sits on the day it really flies', () => {
    expect(leg('TR 866', 'TPE-NRT')).toMatchObject({ date: '2026-06-16', departTime: '0645', arriveTime: '1115', arriveDate: null });
    expect(leg('TR 767', 'TRZ-SIN')).toMatchObject({ date: '2026-06-06', departTime: '0130', arriveTime: '0835', arriveDate: null });
  });

  it('keeps ordinary landings and next-day landings straight', () => {
    expect(leg('TR 766', 'SIN-TRZ')).toMatchObject({ date: '2026-06-05', arriveDate: '2026-06-06' });
    expect(leg('TR 741', 'CJB-SIN')).toMatchObject({ date: '2026-06-21', arriveTime: '0635', arriveDate: '2026-06-22' });
    expect(leg('TR 15', 'SYD-SIN')).toMatchObject({ date: '2026-06-27', arriveDate: '2026-06-28' });
    expect(leg('TR 644', 'SIN-HKT').arriveDate).toBeNull();
    expect(leg('TR 186', 'SIN-TAO')).toMatchObject({ date: '2026-06-13', reportTime: '0000', arriveDate: null });
  });
});

describe('what was read, in words', () => {
  it('counts each kind once, in a fixed order', async () => {
    const { importBreakdown, buildFlightDuties, buildOffDuty, buildTimedDuty } = await import('../src');
    const trip = buildFlightDuties({ date: '2026-12-22', flightNumber: 'TR 868', to: 'BKK', returnFlight: { date: '2026-12-24', flightNumber: 'TR 869' } });
    const duties = [...trip, buildOffDuty('2026-12-25'), buildOffDuty('2026-12-26'), buildTimedDuty({ kind: 'standby', date: '2026-12-27' }), buildTimedDuty({ kind: 'training', date: '2026-12-28' })];
    expect(importBreakdown(duties)).toBe('2 flights, 1 layover day, 2 days off, 1 standby or reserve, 1 training day');
    expect(importBreakdown([])).toBe('');
    expect(importBreakdown(duties.slice(0, 1))).toBe('1 flight');
  });
});

// A flight deck "Crew Roster Report" (December 2026, an SQ first officer on the A350 and the 359): the
// continuation row of a flight has no flight number, a standby can sit on a layover, travel as a
// passenger home from Barcelona is a flight in the air, and EBT training prints one row per session.
const pilotDecember = [
  { date: '2026-12-01', duty: 'ATDO', sector: 'SIN' },
  { date: '2026-12-03', duty: 'FLY', flight: 'SQ245', sector: 'SIN-BNE', rpt: '0855', std: '0956', sta: '1920' },
  { date: '2026-12-03', duty: 'LO', sector: 'BNE' },
  { date: '2026-12-04', duty: 'LO', sector: 'BNE' },
  { date: '2026-12-04', duty: 'STBY', sector: 'BNE', rpt: '1330', std: '1330', sta: '1630' },
  { date: '2026-12-04', duty: 'STBY', sector: 'BNE', rpt: '1700', std: '1700', sta: '2000' },
  { date: '2026-12-04', duty: 'FLY', flight: 'SQ246', sector: 'BNE-SIN', rpt: '2225', std: '2342' },
  { date: '2026-12-05', duty: 'FLY', sector: 'BNE-SIN', sta: '0551' },
  { date: '2026-12-07', duty: 'FLY', flight: 'SQ388', sector: 'SIN-BCN', rpt: '2230', std: '2329' },
  { date: '2026-12-08', duty: 'FLY', sector: 'SIN-BCN', sta: '0655' },
  { date: '2026-12-08', duty: 'LO', sector: 'BCN' },
  { date: '2026-12-09', duty: 'LO', sector: 'BCN' },
  { date: '2026-12-10', duty: 'LO', sector: 'BCN' },
  { date: '2026-12-10', duty: 'TVL', flight: 'SQ387', sector: 'BCN-SIN', rpt: '1135', std: '1517' },
  { date: '2026-12-11', duty: 'TVL', sector: 'BCN-SIN', sta: '1011' },
  { date: '2026-12-12', duty: 'ATDO', sector: 'SIN' },
  { date: '2026-12-14', duty: 'LOFF', sector: 'SIN' },
  { date: '2026-12-15', duty: 'FLY', flight: 'SQ952', sector: 'SIN-CGK', rpt: '0640', std: '0752', sta: '0830' },
  { date: '2026-12-15', duty: 'FLY', flight: 'SQ955', sector: 'CGK-SIN', std: '0927', sta: '1159' },
  { date: '2026-12-16', duty: 'FLY', flight: 'SQ312', sector: 'SIN-LGW', rpt: '2255', std: '2357' },
  { date: '2026-12-17', duty: 'FLY', sector: 'SIN-LGW', sta: '0712' },
  { date: '2026-12-17', duty: 'LO', sector: 'LGW' },
  { date: '2026-12-18', duty: 'STBY', sector: 'LGW', rpt: '0845', std: '0845', sta: '1100' },
  { date: '2026-12-19', duty: 'FLY', flight: 'SQ309', sector: 'LGW-SIN', rpt: '0820', std: '0920' },
  { date: '2026-12-20', duty: 'FLY', sector: 'LGW-SIN', sta: '0617' },
  { date: '2026-12-23', duty: 'EBT1D1', sector: 'SIN', rpt: '1400', std: '1500', sta: '1900' },
  { date: '2026-12-24', duty: 'MCFP', sector: 'SIN' },
  { date: '2026-12-25', duty: 'FLY', flight: 'SQ712', sector: 'SIN-BKK', rpt: '1425', std: '1525', sta: '1700' },
  { date: '2026-12-25', duty: 'FLY', flight: 'SQ711', sector: 'BKK-SIN', std: '1810', sta: '2140' },
  { date: '2026-12-27', duty: 'AALV', sector: 'SIN' },
  { date: '2026-12-31', duty: 'FLY', flight: 'SQ632', sector: 'SIN-HND', rpt: '0705', std: '0805', sta: '1535' },
  { date: '2026-12-31', duty: 'LO', sector: 'HND' },
];

describe('a flight deck roster (December 2026)', () => {
  // The reader repeats the same four EBT rows: sanitizeRows drops the repeats.
  const { rows, dropped } = sanitizeRows([...pilotDecember, pilotDecember.find((r) => r.duty === 'EBT1D1')!, pilotDecember.find((r) => r.duty === 'EBT1D1')!]);
  const duties = rowsToDuties(rows as RosterRow[]);
  const leg = (flight: string) => duties.find((d) => d.flightNumber === flight)!;
  const on = (date: string, code: string) => duties.find((d) => d.date === date && d.code === code)!;

  it('knows every code on the roster, so nothing needs a look', () => {
    expect(dropped).toBe(2);
    expect(duties.some((d) => d.needsReview)).toBe(false);
    expect(on('2026-12-14', 'LOFF').category).toBe('off');
    expect(on('2026-12-01', 'ATDO').category).toBe('off');
    expect(on('2026-12-27', 'AALV').category).toBe('leave');
    expect(on('2026-12-24', 'MCFP')).toMatchObject({ category: 'private', friendsLabel: 'Unavailable' });
    expect(on('2026-12-23', 'EBT1D1')).toMatchObject({ category: 'training', kind: 'training', reportTime: '1400', arriveTime: '1900' });
  });

  it('joins a flight with its second row, which has no flight number', () => {
    expect(leg('SQ 246')).toMatchObject({ date: '2026-12-04', reportTime: '2225', departTime: '2342', arriveTime: '0551', arriveDate: '2026-12-05' });
    expect(leg('SQ 388')).toMatchObject({ date: '2026-12-07', arriveTime: '0655', arriveDate: '2026-12-08' });
    expect(leg('SQ 312')).toMatchObject({ date: '2026-12-16', arriveTime: '0712', arriveDate: '2026-12-17' });
    expect(duties.filter((d) => d.kind === 'flight')).toHaveLength(11);
  });

  it('keeps same-day landings and a second flight with no report time', () => {
    expect(leg('SQ 245')).toMatchObject({ arriveTime: '1920', arriveDate: null });
    expect(leg('SQ 955')).toMatchObject({ reportTime: null, departTime: '0927', arriveTime: '1159', arriveDate: null });
    expect(leg('SQ 711')).toMatchObject({ reportTime: null, arriveDate: null });
  });

  it('travels home as a passenger is a flight in the air that lands on the 11th', () => {
    expect(leg('SQ 387')).toMatchObject({ kind: 'flight', category: 'flight', code: 'TVL', date: '2026-12-10', sector: 'BCN-SIN', departTime: '1517', arriveTime: '1011', arriveDate: '2026-12-11' });
    expect(dayBadge('2026-12-11', duties, [])).toMatchObject({ tone: 'flight', code: 'SIN' });
  });

  it('a standby on a layover keeps the airport and its hours', () => {
    expect(duties.filter((d) => d.kind === 'standby' && d.date === '2026-12-04').map((d) => [d.sector, d.reportTime, d.arriveTime])).toEqual([
      ['BNE', '1330', '1630'],
      ['BNE', '1700', '2000'],
    ]);
    expect(on('2026-12-18', 'STBY')).toMatchObject({ sector: 'LGW', reportTime: '0845', arriveTime: '1100' });
  });

  it('travel by road with no flight number stays Busy', () => {
    const road = rowsToDuties([{ date: '2026-12-02', duty: 'TVL', sector: 'SIN' }]);
    expect(road[0]).toMatchObject({ kind: 'other', category: 'busy' });
  });
});
