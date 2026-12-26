import { describe, expect, it } from 'vitest';
import { COLOUR_KEYS, busyTagOn, busyTagsIn, colourKey, dayBadge, tagKey, type NewDuty } from '../src';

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

describe('work and busy tags', () => {
  const tagged = (label: string | null, over: Partial<NewDuty> = {}) => duty({ kind: 'other', category: 'busy', code: null, friendsLabel: label, sector: null, ...over });

  it('finds the tag of a day, whatever case or spacing it was typed in', () => {
    expect(busyTagOn('2027-01-10', [tagged('Working')], [])).toBe('Working');
    expect(busyTagOn('2027-01-10', [tagged('Gym class')], [])).toBe('Gym class');
    expect(busyTagOn('2027-01-10', [tagged(null)], [])).toBe('Busy');
    expect(tagKey(' Gym   Class ')).toBe(tagKey('gym class'));
    expect(tagKey('Gym')).toBe('tag:gym');
  });

  it('a busy period typed as a date range is Busy', () => {
    expect(busyTagOn('2027-01-11', [], [{ kind: 'busy_personal', startDate: '2027-01-10', endDate: '2027-01-12' }])).toBe('Busy');
  });

  it('has no tag on other days, or on a day with a roster code, so private codes cannot be told apart by colour', () => {
    expect(busyTagOn('2027-01-10', [duty({})], [])).toBeNull();
    expect(busyTagOn('2027-01-10', [], [])).toBeNull();
    expect(busyTagOn('2027-01-10', [tagged('Busy', { code: 'ZZ99', needsReview: true })], [])).toBeNull();
    expect(busyTagOn('2027-01-10', [tagged('Unavailable', { category: 'private', code: 'MCFP' })], [])).toBeNull();
  });

  it('lists the tags in use, Working and Busy first', () => {
    const list = busyTagsIn([tagged('Gym'), tagged('Busy'), tagged('gym'), tagged('Working'), tagged('Dinner'), tagged('Busy', { code: 'ZZ99' }), duty({})]);
    expect(list).toEqual(['Working', 'Busy', 'Gym', 'Dinner']);
  });
});

describe('two work or busy things on one day', () => {
  const at = (label: string, reportTime: string | null, over: Partial<NewDuty> = {}) =>
    duty({ kind: 'other', category: 'busy', code: null, friendsLabel: label, sector: null, reportTime, ...over });

  it('shows both codes, earliest first', () => {
    expect(dayBadge('2027-01-10', [at('Dinner', '1900'), at('Gym', '0700')], [])).toEqual({ tone: 'busy', code: 'GYM DINN' });
    expect(dayBadge('2027-01-10', [at('Working', '0900'), at('Busy', '1800')], [])).toEqual({ tone: 'busy', code: 'WORK BUSY' });
  });

  it('shows one code when both are the same, and at most two', () => {
    expect(dayBadge('2027-01-10', [at('Working', '0900'), at('Working', '1400')], []).code).toBe('WORK');
    expect(dayBadge('2027-01-10', [at('Gym', '0700'), at('Study', '1000'), at('Dinner', '1900')], []).code).toBe('GYM STUD');
  });

  it('a day with one thing is unchanged', () => {
    expect(dayBadge('2027-01-10', [at('Gym', null)], []).code).toBe('GYM');
  });
});
