// Date finding and ranking across month and year ends, and the January 2027 roster.
import { describe, expect, it } from 'vitest';
import { bestDays, buildFlightDuties, buildLeave, buildOffDuty, buildTimedDuty, dateRange, rankDays, rowsToDuties, shortDate, type PersonRoster, type RosterRow } from '../src';

const me: PersonRoster = {
  userId: 'me',
  duties: [
    buildOffDuty('2026-12-30'),
    buildOffDuty('2026-12-31'),
    buildOffDuty('2027-01-01'),
    buildOffDuty('2027-01-02'),
    buildOffDuty('2027-01-06'),
  ],
  holidays: [],
};
const partner: PersonRoster = {
  userId: 'partner',
  duties: [
    buildOffDuty('2026-12-30'),
    buildOffDuty('2026-12-31'),
    buildOffDuty('2027-01-01'),
    // Lands 00:20 on 2 January after a 23:00 departure on the 1st: not home on the 1st evening, tired on the 2nd
    buildTimedDuty({ kind: 'standby', date: '2027-01-02', start: '0600', end: '1800' }),
    buildOffDuty('2027-01-06'),
  ],
  holidays: [],
};

describe('days across the year end', () => {
  const days = rankDays([me, partner], '2026-12-28', '2027-01-08');

  it('covers every date in order, with no gap at 31 December', () => {
    expect(days.map((d) => d.date)).toEqual(dateRange('2026-12-28', '2027-01-08'));
    expect(days.map((d) => d.date)).toContain('2027-01-01');
    expect(days).toHaveLength(12);
  });

  it('finds the shared days in both years', () => {
    const on = (d: string) => days.find((x) => x.date === d)!;
    expect(on('2026-12-31').status).toBe('Great');
    // 1 January: free, but the partner starts a 06:00 standby the next morning, so the day only
    expect(on('2027-01-01')).toMatchObject({ status: 'Daytime' });
    expect(on('2027-01-06').status).toBe('Great');
  });

  it('a standby from 06:00 to 18:00 leaves the evening only', () => {
    const day = days.find((d) => d.date === '2027-01-02')!;
    expect(['Evening', 'Almost', 'NoMatch', 'Blocked']).toContain(day.status);
    expect(day.status).not.toBe('Great');
  });

  it('best days lists Great days first, then by date, across the year end', () => {
    const best = bestDays(days, 10).filter((d) => d.status === 'Great').map((d) => d.date);
    expect(best).toEqual([...best].sort());
    expect(best).toContain('2026-12-31');
    expect(best).toContain('2027-01-06');
    expect(best).not.toContain('2027-01-01');
  });

  it('short dates carry the month, so 6 January never reads as December', () => {
    expect(shortDate('2027-01-06')).toBe('Wed 6 Jan');
    expect(shortDate('2026-12-31')).toBe('Thu 31 Dec');
  });
});

describe('a flight landing after midnight on New Year', () => {
  const crew: PersonRoster = {
    userId: 'crew',
    duties: [...buildFlightDuties({ date: '2026-12-31', flightNumber: 'SQ 321', from: 'LHR', to: 'SIN', departTime: '2300', arriveTime: '0020' } as never)],
    holidays: [],
  };
  it('has its arrival on 1 January', () => {
    expect(crew.duties[0]).toMatchObject({ date: '2026-12-31', arriveDate: '2027-01-01', arriveTime: '0020' });
  });
});

describe('time of day across months', () => {
  const evening: PersonRoster = { userId: 'a', duties: [buildOffDuty('2027-01-06')], holidays: [] };
  it('a fully free day fits every part of the day', () => {
    for (const part of ['any', 'morning', 'afternoon', 'evening'] as const) {
      expect(rankDays([evening], '2027-01-06', '2027-01-06', part)[0]!.status).toBe('Great');
    }
  });
  it('leave blocks the day whatever part is chosen', () => {
    const away: PersonRoster = { userId: 'b', duties: [], holidays: [buildLeave({ kind: 'annual_leave', startDate: '2027-01-04', endDate: '2027-01-08' })] };
    for (const part of ['any', 'morning', 'afternoon', 'evening'] as const) {
      expect(rankDays([evening, away], '2027-01-06', '2027-01-06', part)[0]!.status).toBe('Blocked');
    }
  });
});

describe('the January 2027 roster', () => {
  const rows: RosterRow[] = [
    { date: '2027-01-14', duty: 'R737', rpt: '0831', std: '0831', sta: '0931' },
    { date: '2027-01-15', duty: 'OFFD' },
    { date: '2027-01-18', duty: '787C', rpt: '0845', std: '0845', sta: '1730' },
    { date: '2027-01-19', duty: 'S781', rpt: '0845', std: '0845', sta: '1730' },
    { date: '2027-01-20', duty: 'S782', rpt: '0845', std: '0845', sta: '1730' },
    { date: '2027-01-21', duty: 'OFFD' },
    { date: '2027-01-24', duty: 'ATDO' },
  ];
  const jan: PersonRoster = { userId: 'jan', duties: rowsToDuties(rows), holidays: [] };
  const days = rankDays([jan], '2027-01-14', '2027-01-24');
  const on = (d: string) => days.find((x) => x.date === d)!;

  it('training days are not free all day, but the evening after training is', () => {
    for (const d of ['2027-01-14', '2027-01-18', '2027-01-19', '2027-01-20']) expect(on(d).status).toBe('Evening');
  });
  it('days off are Great', () => {
    expect(on('2027-01-15').status).toBe('Great');
    expect(on('2027-01-21').status).toBe('Great');
    expect(on('2027-01-24').status).toBe('Great');
  });
  it('R737 ends at 10:00: the day counts as free from the evening, never claiming the morning', () => {
    expect(rankDays([jan], '2027-01-14', '2027-01-14', 'evening')[0]!.status).toBe('Evening');
    expect(rankDays([jan], '2027-01-14', '2027-01-14', 'morning')[0]!.status).toBe('NoMatch');
  });
});

describe('landing at night (AKL to SIN 15:15 to 20:45 on 30 December)', () => {
  // The day also has a layover row at AKL, because the trip started on the 28th.
  const trip = buildFlightDuties({ date: '2026-12-28', to: 'AKL', flightNumber: 'SQ 285', departTime: '2330', arriveTime: '1000', arrivesNextDay: true, returnFlight: { flightNumber: 'SQ 286', date: '2026-12-30', departTime: '1515', arriveTime: '2045' } });
  const vera: PersonRoster = { userId: 'vera', duties: [...trip, buildOffDuty('2026-12-31')], holidays: [] };
  const free = (id: string): PersonRoster => ({ userId: id, duties: [buildOffDuty('2026-12-30')], holidays: [] });

  it('is a busy day, not "free from evening"', () => {
    const day = rankDays([free('a'), free('b'), vera], '2026-12-30', '2026-12-30')[0]!;
    const v = day.people.find((p) => p.userId === 'vera');
    expect(v).toMatchObject({ status: 'Busy', note: 'Lands 2045' });
    expect(day.status).toBe('Almost');
    expect(day.busyUserId).toBe('vera');
  });

  it('is not a match for the evening when two people ask for it', () => {
    const day = rankDays([free('a'), vera], '2026-12-30', '2026-12-30', 'evening')[0]!;
    expect(day.status).toBe('NoMatch');
  });

  it('a landing in the afternoon still leaves the evening free', () => {
    const early = buildFlightDuties({ date: '2026-12-28', to: 'AKL', flightNumber: 'SQ 285', departTime: '2330', arriveTime: '1000', arrivesNextDay: true, returnFlight: { flightNumber: 'SQ 286', date: '2026-12-30', departTime: '0615', arriveTime: '1445' } });
    const day = rankDays([free('a'), { userId: 'vera', duties: early, holidays: [] }], '2026-12-30', '2026-12-30')[0]!;
    expect(day.status).toBe('Evening');
    expect(day.people.find((p) => p.userId === 'vera')!.note).toBe('Lands 1445');
  });

  it('the next day, off, is free again', () => {
    const day = rankDays([free('a'), vera], '2026-12-31', '2026-12-31')[0]!;
    expect(day.status).toBe('Great');
  });
});
