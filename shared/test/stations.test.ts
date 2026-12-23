import { describe, expect, it } from 'vitest';
import { AIRPORTS, CITIES, buildFlightDuties, buildTimedDuty, currentStation, placeOf, type PersonRoster } from '../src';

const duties = (d: ReturnType<typeof buildFlightDuties>) => d as unknown as PersonRoster['duties'];

describe('stations', () => {
  it('every airport we can name also has a time zone for the rest timer and world clock', () => {
    const tz = new Map(CITIES.map((c) => [c.code, c.tz]));
    const missing = Object.keys(AIRPORTS).filter((c) => !tz.has(c));
    expect(missing).toEqual([]);
    for (const c of CITIES) expect(() => new Intl.DateTimeFormat('en', { timeZone: c.tz })).not.toThrow();
  });

  it('has no duplicate airport codes in the city list', () => {
    const codes = CITIES.map((c) => c.code);
    expect(codes.filter((c, i) => codes.indexOf(c) !== i)).toEqual([]);
  });

  it('names the stations Scoot and SIA crew mentioned', () => {
    expect(placeOf('HKT')).toEqual({ city: 'Phuket', country: 'Thailand' });
    expect(placeOf('CTS')?.country).toBe('Japan');
  });
});

describe('where the person is today', () => {
  const trip = duties(
    buildFlightDuties({ date: '2026-12-22', flightNumber: 'TR 868', to: 'BKK', departTime: '0830', arriveTime: '0950', returnFlight: { date: '2026-12-24', flightNumber: 'TR 869', departTime: '1100', arriveTime: '1430' } }),
  );
  it('is the layover city on a layover day, and the landing city on the day out', () => {
    expect(currentStation('2026-12-23', trip)).toBe('BKK');
    expect(currentStation('2026-12-22', trip)).toBe('BKK');
  });
  it('is nothing at home', () => {
    expect(currentStation('2026-12-24', trip)).toBeNull();
    expect(currentStation('2026-12-30', trip)).toBeNull();
  });
  it('follows a night flight that lands after midnight, and a standby away', () => {
    const night = duties(buildFlightDuties({ date: '2026-12-22', flightNumber: 'SQ 322', to: 'LHR', departTime: '2335', arriveTime: '0620', arrivesNextDay: true }));
    expect(currentStation('2026-12-23', night)).toBe('LHR');
    const standby = [buildTimedDuty({ kind: 'standby', date: '2026-12-25', start: '0600', end: '1400', where: 'SFO' })] as unknown as PersonRoster['duties'];
    expect(currentStation('2026-12-25', standby)).toBe('SFO');
  });
});
