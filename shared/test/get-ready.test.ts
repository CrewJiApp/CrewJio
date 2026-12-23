import { describe, expect, it } from 'vitest';
import { GET_READY_DEFAULTS, nextReport, parseMinutes, planGetReady, settingsProblem, type GetReadySettings } from '../src';

const s: GetReadySettings = { wakeBuffer: 15, getReady: 45, journey: 40, arriveBefore: 30 };
const times = (r: ReturnType<typeof planGetReady>) => r!.map((x) => `${x.key} ${x.time}${x.dayOffset ? ` (${x.dayOffset})` : ''}`);

describe('get ready planner', () => {
  it('works back from the report time', () => {
    // Report 07:20: at the airport 06:50, leave 06:10, start 05:25, wake 05:10.
    expect(times(planGetReady({ report: '0720' }, s))).toEqual(['wake 05:10', 'ready 05:25', 'leave 06:10', 'airport 06:50', 'report 07:20']);
  });

  it('works forward from the time the person wants to reach the airport', () => {
    expect(times(planGetReady({ airport: '0650' }, s))).toEqual(['wake 05:10', 'ready 05:25', 'leave 06:10', 'airport 06:50', 'report 07:20']);
  });

  it('puts the evening before on the day before for a very early report', () => {
    const r = planGetReady({ report: '0030' }, s)!;
    expect(r.map((x) => x.time)).toEqual(['22:20', '22:35', '23:20', '00:00', '00:30']);
    expect(r.map((x) => x.dayOffset)).toEqual([-1, -1, -1, 0, 0]);
  });

  it('can run past midnight when starting from the airport time', () => {
    const r = planGetReady({ airport: '2350' }, s)!;
    expect(r.at(-1)).toMatchObject({ key: 'report', time: '00:20', dayOffset: 1 });
  });

  it('takes the time typed any usual way, and refuses a wrong one', () => {
    expect(planGetReady({ report: '7:20' }, s)![4]!.time).toBe('07:20');
    expect(planGetReady({ report: '07.20' }, s)![4]!.time).toBe('07:20');
    expect(planGetReady({ report: '2560' }, s)).toBeNull();
    expect(planGetReady({ report: '' }, s)).toBeNull();
    expect(planGetReady({}, s)).toBeNull();
  });

  it('zero minutes everywhere gives the same time on every line', () => {
    const zero = { wakeBuffer: 0, getReady: 0, journey: 0, arriveBefore: 0 };
    expect(new Set(planGetReady({ report: '1000' }, zero)!.map((x) => x.time))).toEqual(new Set(['10:00']));
  });

  it('checks the settings', () => {
    expect(settingsProblem(s)).toBeNull();
    expect(settingsProblem({ ...s, journey: -5 })).toMatch(/Journey to the airport/);
    expect(settingsProblem({ ...s, getReady: 241 })).toMatch(/Time to get ready/);
    expect(settingsProblem({ ...s, wakeBuffer: 4.5 })).toMatch(/wake up/);
    expect(planGetReady({ report: '0720' }, { ...s, journey: 999 })).toBeNull();
    expect(settingsProblem(GET_READY_DEFAULTS.short)).toBeNull();
    expect(settingsProblem(GET_READY_DEFAULTS.long)).toBeNull();
  });

  it('reads minutes typed in', () => {
    expect(parseMinutes('45', 240)).toBe(45);
    expect(parseMinutes(' 5 ', 240)).toBe(5);
    expect(parseMinutes('', 240)).toBeNull();
    expect(parseMinutes('4.5', 240)).toBeNull();
    expect(parseMinutes('241', 240)).toBeNull();
    expect(parseMinutes('-1', 240)).toBeNull();
    expect(parseMinutes('abc', 240)).toBeNull();
  });
});

describe('next report time', () => {
  const longHaul = new Set(['LHR', 'SFO']);
  const d = (date: string, kind: string, extra: Record<string, unknown> = {}) => ({ date, kind, ...extra });
  it('picks the next duty that has a report time, and guesses the haul from where it goes', () => {
    const duties = [
      d('2026-12-22', 'flight', { reportTime: '0600', sector: 'SIN-BKK' }),
      d('2026-12-24', 'off'),
      d('2026-12-25', 'flight', { reportTime: '2120', sector: 'SIN-LHR', flightNumber: 'SQ 318' }),
      d('2026-12-25', 'flight', { reportTime: '0720', sector: 'SIN-CGK', flightNumber: 'SQ 956' }),
    ];
    expect(nextReport('2026-12-23', duties, longHaul)).toEqual({ date: '2026-12-25', time: '0720', label: 'SQ 956 · SIN to CGK', haul: 'short' });
    expect(nextReport('2026-12-25', duties.slice(2, 3), longHaul)).toMatchObject({ time: '2120', haul: 'long' });
    expect(nextReport('2026-12-26', duties, longHaul)).toBeNull();
  });
  it('does not use a standby or duty without a report time', () => {
    expect(nextReport('2026-12-23', [d('2026-12-24', 'standby', { reportTime: null })], longHaul)).toBeNull();
  });
});
