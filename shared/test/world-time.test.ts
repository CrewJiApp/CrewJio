import { describe, expect, it } from 'vitest';
import { CITIES, HOME_ZONE, clockDate, clockTime, dayShift, differenceLabel, nearestOccurrence, offsetLabel, parseHHMM, restPeriod, searchCities, zonedToMs } from '../src';

const at = (iso: string) => Date.parse(iso);

describe('world clock', () => {
  it('shows the same moment in different zones', () => {
    const t = at('2026-12-11T06:00:00Z'); // 14:00 in Singapore
    expect(clockTime(t, 'Asia/Singapore')).toBe('14:00');
    expect(clockTime(t, 'Europe/London')).toBe('06:00');
    expect(clockTime(t, 'Australia/Sydney')).toBe('17:00'); // summer time, UTC+11
    expect(clockTime(t, 'Asia/Kolkata')).toBe('11:30');
    expect(clockDate(t, 'Asia/Singapore')).toBe('Fri 11 Dec');
  });

  it('follows daylight saving in each zone, not a fixed offset', () => {
    expect(offsetLabel(at('2026-12-11T06:00:00Z'), 'Europe/London')).toBe('UTC+0');
    expect(offsetLabel(at('2026-07-11T06:00:00Z'), 'Europe/London')).toBe('UTC+1');
    expect(offsetLabel(at('2026-07-11T06:00:00Z'), 'Australia/Sydney')).toBe('UTC+10');
    expect(offsetLabel(at('2026-12-11T06:00:00Z'), 'Australia/Sydney')).toBe('UTC+11');
    expect(offsetLabel(at('2026-12-11T06:00:00Z'), 'Asia/Kolkata')).toBe('UTC+5:30');
    expect(offsetLabel(at('2026-12-11T06:00:00Z'), 'America/New_York')).toBe('UTC-5');
  });

  it('says how far a city is from Singapore and which day it is there', () => {
    const t = at('2026-12-11T20:00:00Z'); // 04:00 Sat in Singapore
    expect(differenceLabel(t, 'Europe/London')).toBe('-8h');
    expect(differenceLabel(t, 'Asia/Kolkata')).toBe('-2:30h');
    expect(differenceLabel(t, 'Asia/Singapore')).toBe('same time');
    expect(differenceLabel(t, 'Australia/Sydney')).toBe('+3h');
    expect(dayShift(t, 'Europe/London')).toBe(-1);
    expect(dayShift(t, 'Australia/Sydney')).toBe(0);
    expect(dayShift(at('2026-12-11T15:00:00Z'), 'Australia/Sydney')).toBe(1);
  });

  it('finds a city by name, country or code, ignoring accents', () => {
    expect(searchCities('lhr')[0]!.city).toBe('London');
    expect(searchCities('sao')[0]!.city).toBe('São Paulo');
    expect(searchCities('south africa').map((c) => c.code)).toEqual(['JNB', 'CPT', 'DUR']);
    expect(searchCities('')).toHaveLength(CITIES.length);
    expect(searchCities('zzzz')).toEqual([]);
  });

  it('only uses zones the runtime knows', () => {
    const t = at('2026-12-11T06:00:00Z');
    for (const c of CITIES) expect(() => clockTime(t, c.tz), c.tz).not.toThrow();
  });
});

describe('crew rest timer', () => {
  it('turns a wall-clock time in a zone into the right moment, across daylight saving', () => {
    expect(zonedToMs(2026, 12, 11, 14, 0, 'Asia/Singapore')).toBe(at('2026-12-11T06:00:00Z'));
    expect(zonedToMs(2026, 7, 11, 14, 0, 'Europe/London')).toBe(at('2026-07-11T13:00:00Z'));
    expect(zonedToMs(2026, 12, 11, 9, 0, 'Australia/Sydney')).toBe(at('2026-12-10T22:00:00Z'));
  });

  it('adds hours and minutes of rest and shows the end in both zones', () => {
    // Rest starts 09:00 in London (17:00 Singapore), 6 h 30 min long.
    const start = zonedToMs(2026, 12, 11, 9, 0, 'Europe/London');
    const rest = restPeriod(start, 6, 30)!;
    expect(rest.totalMinutes).toBe(390);
    expect(clockTime(rest.endMs, 'Europe/London')).toBe('15:30');
    expect(clockTime(rest.endMs, HOME_ZONE)).toBe('23:30');
    expect(dayShift(rest.endMs, 'Europe/London', HOME_ZONE)).toBe(0);
  });

  it('shows rest that ends the next day in Singapore as a different date', () => {
    const start = zonedToMs(2026, 12, 11, 20, 0, 'Asia/Singapore');
    const rest = restPeriod(start, 8, 0)!;
    expect(clockTime(rest.endMs, 'Asia/Singapore')).toBe('04:00');
    expect(clockDate(rest.endMs, 'Asia/Singapore')).toBe('Sat 12 Dec');
    expect(clockDate(rest.endMs, 'Europe/London')).toBe('Fri 11 Dec');
  });

  it('refuses an empty, negative, half-hour-of-90 or over-24-hour rest', () => {
    expect(restPeriod(0, 0, 0)).toBeNull();
    expect(restPeriod(0, -1, 30)).toBeNull();
    expect(restPeriod(0, 2, 90)).toBeNull();
    expect(restPeriod(0, 25, 0)).toBeNull();
    expect(restPeriod(0, 1.5, 0)).toBeNull();
    expect(restPeriod(0, 24, 0)).not.toBeNull();
  });

  it('reads a start time in either clock and picks the nearest day', () => {
    expect(parseHHMM('0930')).toBe(570);
    expect(parseHHMM('9:30')).toBe(570);
    expect(parseHHMM('24:00')).toBeNull();
    const now = at('2026-12-11T20:30:00Z'); // 04:30 Sat in Singapore, 20:30 Fri in London
    // "23:00 in Singapore" means last night (5.5 h ago), not tomorrow night.
    expect(nearestOccurrence(now, '23:00', 'Asia/Singapore')).toBe(zonedToMs(2026, 12, 11, 23, 0, 'Asia/Singapore'));
    // "21:00 in London" is the next half hour (tonight).
    expect(nearestOccurrence(now, '21:00', 'Europe/London')).toBe(at('2026-12-11T21:00:00Z'));
    expect(nearestOccurrence(now, 'nope', 'Europe/London')).toBeNull();
  });
});
