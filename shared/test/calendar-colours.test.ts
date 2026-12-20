import { describe, expect, it } from 'vitest';
import { COLOUR_KEYS, colourKey, dayBadge, type NewDuty } from '../src';

const duty = (over: Partial<NewDuty>): NewDuty =>
  ({ date: '2027-01-10', kind: 'flight', category: 'flight', code: null, friendsLabel: null, flightNumber: null, sector: 'SIN-NRT', reportTime: null, departTime: null, arriveTime: null, arriveDate: null, note: null, source: 'manual', needsReview: false, ...over }) as NewDuty;

describe('calendar colour keys', () => {
  it('gives flights, layovers, training, standby and off their own keys', () => {
    expect(colourKey(dayBadge('2027-01-10', [duty({})], []))).toBe('flight');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'layover', category: 'layover' })], []))).toBe('flight');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'training', category: 'training', sector: null })], []))).toBe('training');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'standby', category: 'standby', sector: null })], []))).toBe('standby');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'off', category: 'off', sector: null })], []))).toBe('off');
  });

  it('tells annual leave, holiday and reservist apart, whether typed as a code or a date range', () => {
    const range = (kind: 'holiday' | 'annual_leave' | 'reservist' | 'busy_personal') => [{ kind, startDate: '2027-01-10', endDate: '2027-01-12' }];
    expect(colourKey(dayBadge('2027-01-11', [], range('annual_leave')))).toBe('annual_leave');
    expect(colourKey(dayBadge('2027-01-11', [], range('holiday')))).toBe('holiday');
    expect(colourKey(dayBadge('2027-01-11', [], range('reservist')))).toBe('reservist');
    expect(colourKey(dayBadge('2027-01-11', [], range('busy_personal')))).toBe('busy');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'other', category: 'leave', code: 'AALV', sector: null })], []))).toBe('annual_leave');
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'other', category: 'national_service', code: 'NTSV', sector: null })], []))).toBe('reservist');
  });

  it('work and busy time share a key, and an empty day has none', () => {
    expect(colourKey(dayBadge('2027-01-10', [duty({ kind: 'other', category: 'busy', code: null, friendsLabel: 'Working', sector: null })], []))).toBe('busy');
    expect(colourKey(dayBadge('2027-01-10', [], []))).toBeNull();
    expect(new Set(COLOUR_KEYS).size).toBe(8);
  });
});
