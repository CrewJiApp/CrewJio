import { describe, expect, it } from 'vitest';
import { isOfflineError, mergeRoster, parseRosterCache, readRoster, type Duty, type Holiday } from '../src';

const duty = (id: string, date: string): Duty =>
  ({ id, userId: 'u1', date, kind: 'flight', category: 'flight', code: null, friendsLabel: 'Flying', flightNumber: 'SQ 1', sector: 'SIN-LHR', reportTime: null, departTime: null, arriveTime: null, arriveDate: null, note: null, source: 'manual', needsReview: false }) as Duty;
const holiday = (id: string, startDate: string, endDate: string): Holiday => ({ id, userId: 'u1', startDate, endDate, kind: 'annual_leave', note: null });
const now = new Date('2026-12-26T10:00:00Z');
const empty = { duties: [], holidays: [] };

describe('the roster kept for offline use', () => {
  it('returns nothing when nothing was ever saved, or it belongs to someone else', () => {
    expect(readRoster(null, 'u1', '2026-12-01', '2026-12-31')).toBeNull();
    const c = mergeRoster(null, 'u1', '2026-12-01', '2026-12-31', { duties: [duty('a', '2026-12-05')], holidays: [] }, now);
    expect(readRoster(c, 'u2', '2026-12-01', '2026-12-31')).toBeNull();
    expect(readRoster(mergeRoster(null, 'u1', '2026-12-01', '2026-12-31', empty, now), 'u1', '2026-12-01', '2026-12-31')).toBeNull();
  });

  it('reads back the days asked for, with leave that overlaps them', () => {
    const c = mergeRoster(null, 'u1', '2026-12-01', '2027-01-31', { duties: [duty('a', '2026-12-05'), duty('b', '2027-01-10')], holidays: [holiday('h', '2026-12-28', '2027-01-02')] }, now);
    expect(readRoster(c, 'u1', '2026-12-01', '2026-12-31')!.duties.map((d) => d.id)).toEqual(['a']);
    expect(readRoster(c, 'u1', '2027-01-01', '2027-01-31')!.holidays.map((h) => h.id)).toEqual(['h']);
  });

  it('a fresh answer replaces its own range, so deleted days disappear, and keeps the other months', () => {
    let c = mergeRoster(null, 'u1', '2026-12-01', '2026-12-31', { duties: [duty('a', '2026-12-05'), duty('b', '2026-12-06')], holidays: [] }, now);
    c = mergeRoster(c, 'u1', '2027-01-01', '2027-01-31', { duties: [duty('c', '2027-01-03')], holidays: [] }, now);
    c = mergeRoster(c, 'u1', '2026-12-01', '2026-12-31', { duties: [duty('a', '2026-12-05')], holidays: [] }, now);
    expect(c.duties.map((d) => d.id)).toEqual(['a', 'c']);
  });

  it('another person signing in on the phone starts from nothing', () => {
    const c = mergeRoster(null, 'u1', '2026-12-01', '2026-12-31', { duties: [duty('a', '2026-12-05')], holidays: [] }, now);
    expect(mergeRoster(c, 'u2', '2026-12-01', '2026-12-31', empty, now).duties).toEqual([]);
  });

  it('only a missing connection counts as offline, not a refusal from the server', () => {
    expect(isOfflineError(new TypeError('Network request failed'))).toBe(true);
    expect(isOfflineError(new Error('Failed to fetch'))).toBe(true);
    expect(isOfflineError(new Error('new row violates row-level security policy'))).toBe(false);
    expect(isOfflineError(new Error('JWT expired'))).toBe(false);
  });

  it('ignores a damaged file', () => {
    expect(parseRosterCache(null)).toBeNull();
    expect(parseRosterCache({ userId: 'u1', duties: 'x', holidays: [] })).toBeNull();
    expect(parseRosterCache({ userId: 'u1', duties: [{ id: 1 }, duty('a', '2026-12-05')], holidays: [] })!.duties).toHaveLength(1);
  });
});
