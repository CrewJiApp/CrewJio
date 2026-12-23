import { describe, expect, it } from 'vitest';
import { dayBadge, dayLines, placeName, placeOf, sectorPlaces, sharedEntriesToRoster, type PersonRoster } from '../src';

const duty = (over: Record<string, unknown>) =>
  ({ date: '2026-12-22', kind: 'flight', category: 'flight', friendsLabel: '', flightNumber: null, sector: null, reportTime: null, departTime: null, arriveTime: null, arriveDate: null, ...over }) as PersonRoster['duties'][number];
const roster = (duties: PersonRoster['duties'], holidays: PersonRoster['holidays'] = []): PersonRoster => ({ userId: 'p', duties, holidays });

describe('place names', () => {
  it('gives city and country, and just the name when they are the same', () => {
    expect(placeName('BKK')).toBe('Bangkok, Thailand');
    expect(placeName('sin')).toBe('Singapore');
    expect(placeName('NRT')).toBe('Tokyo (Narita), Japan');
    expect(sectorPlaces('SIN-NRT')).toBe('Singapore to Tokyo (Narita), Japan');
    expect(sectorPlaces('SFO')).toBe('San Francisco, United States');
  });

  it('knows the Scoot and SIA stations from the rosters we have seen', () => {
    for (const c of ['HKT', 'TRZ', 'VTE', 'TAO', 'SHE', 'KBR', 'MYY', 'CJB', 'CTS', 'TPE', 'SYD', 'MEL', 'DPS', 'BKK']) expect(placeOf(c), c).not.toBeNull();
  });

  it('shows an unknown code as the code, never a guess', () => {
    expect(placeOf('ZZZ')).toBeNull();
    expect(placeName('zzz')).toBe('ZZZ');
    expect(sectorPlaces('SIN-ZZZ')).toBe('Singapore to ZZZ');
    expect(sectorPlaces(null)).toBeNull();
  });
});

describe('what a person has on a day', () => {
  it('lists a flight with its times and the places in words', () => {
    const [l] = dayLines('2026-12-22', roster([duty({ flightNumber: 'TR 894', sector: 'SIN-NRT', reportTime: '2200', departTime: '2330', arriveTime: '0710', arriveDate: '2026-12-23' })]));
    expect(l).toMatchObject({
      title: 'TR 894 · SIN → NRT',
      place: 'Singapore to Tokyo (Narita), Japan',
      times: 'Report 22:00 · Departs 23:30 · Lands 07:10 next day',
      mono: true,
    });
  });

  it('shows a turnaround as two flights in time order, and the landing on the day after', () => {
    const r = roster([
      duty({ flightNumber: 'TR 645', sector: 'HKT-SIN', departTime: '1415', arriveTime: '1725' }),
      duty({ flightNumber: 'TR 644', sector: 'SIN-HKT', reportTime: '1100', departTime: '1210', arriveTime: '1315' }),
      duty({ date: '2026-12-21', flightNumber: 'TR 741', sector: 'CJB-SIN', departTime: '2320', arriveTime: '0635', arriveDate: '2026-12-22' }),
    ]);
    const lines = dayLines('2026-12-22', r);
    expect(lines.map((l) => l.title)).toEqual(['TR 644 · SIN → HKT', 'TR 645 · HKT → SIN', 'TR 741 · CJB → SIN']);
    expect(lines[2]).toMatchObject({ times: 'Landed 06:35, flew yesterday', place: 'Coimbatore, India to Singapore' });
  });

  it('names a layover, a standby on a layover, training hours and leave', () => {
    const r = roster(
      [
        duty({ kind: 'layover', category: 'layover', sector: 'MEL' }),
        duty({ kind: 'standby', category: 'standby', sector: 'MEL', reportTime: '0600', arriveTime: '2359' }),
        duty({ kind: 'training', category: 'training', reportTime: '0900', arriveTime: '1700' }),
      ],
      [{ kind: 'annual_leave', startDate: '2026-12-20', endDate: '2026-12-24' }],
    );
    const lines = dayLines('2026-12-22', r);
    expect(lines).toEqual(
      expect.arrayContaining([
        { title: 'Annual leave', place: null, times: null, mono: false },
        { title: 'Layover · MEL', place: 'Melbourne, Australia', times: null, mono: false },
        { title: 'Standby', place: 'In Melbourne, Australia', times: '06:00 to 23:59', mono: false },
        { title: 'Training', place: null, times: '09:00 to 17:00', mono: false },
      ]),
    );
  });

  it('keeps private days private and says Day off for a rest day', () => {
    const r = roster([duty({ kind: 'other', category: 'private', friendsLabel: 'Medical secret' }), duty({ date: '2026-12-23', kind: 'off', category: 'off' })]);
    expect(dayLines('2026-12-22', r)).toEqual([{ title: 'Unavailable', place: null, times: null, mono: false }]);
    expect(dayLines('2026-12-23', r)).toEqual([{ title: 'Day off', place: null, times: null, mono: false }]);
    expect(dayLines('2026-12-24', r)).toEqual([]);
    expect(dayLines('2026-12-22', undefined)).toEqual([]);
  });
});

describe('place names in summaries', () => {
  it('names the layover city, and leaves unknown codes and other text alone', async () => {
    const { placeSummary, routePlaces } = await import('../src');
    expect(placeSummary('Both on layover in MAN', 'MAN')).toBe('Both on layover in Manchester, United Kingdom');
    expect(placeSummary('Both off', undefined)).toBe('Both off');
    expect(placeSummary('Both on layover in ZZZ', 'ZZZ')).toBe('Both on layover in ZZZ');
    expect(routePlaces('TR 869 · BKK → SIN')).toBe('Bangkok, Thailand to Singapore');
    expect(routePlaces('Training')).toBeNull();
  });
});

describe('a partner reads the tag the other person chose', () => {
  const entries = [
    { day: '2026-12-10', status: 'away', kind: 'other', label: 'Gym class', sector: null, flightNumber: null, reportTime: '1800', departTime: null, arriveTime: '1900', arriveDate: null },
    { day: '2026-12-11', status: 'away', kind: 'other', label: 'Dinner', sector: null, flightNumber: null, reportTime: null, departTime: null, arriveTime: null, arriveDate: null },
    { day: '2026-12-12', status: 'away', kind: 'other', label: 'Working', sector: null, flightNumber: null, reportTime: '0900', departTime: null, arriveTime: '1800', arriveDate: null },
  ] as never;
  const roster = sharedEntriesToRoster('lee', entries);

  it('shows the tag on the calendar cell and in words with hours', () => {
    expect(dayBadge('2026-12-10', roster.duties, [])).toEqual({ tone: 'busy', code: 'GYMC' });
    expect(dayBadge('2026-12-11', roster.duties, [])).toEqual({ tone: 'busy', code: 'DINN' });
    expect(dayBadge('2026-12-12', roster.duties, [])).toEqual({ tone: 'busy', code: 'WORK' });
    expect(dayLines('2026-12-10', roster)[0]).toMatchObject({ title: 'Gym class', times: '18:00 to 19:00' });
    expect(dayLines('2026-12-11', roster)[0]).toMatchObject({ title: 'Dinner', times: 'All day' });
  });
});
