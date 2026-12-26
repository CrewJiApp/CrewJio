// My Roster calendar: month grid, what each day cell shows, and the "next duty" card.
import { addDays, dateRange, daysBetween, shortDate, weekdayIndex } from './dates';
import { BASE_AIRPORT, HOLIDAY_LABELS, displayTime, type NewDuty } from './duty-entry';
import type { Holiday, IsoDate } from './duty';

/** Weeks of a month, Monday first. Days outside the month are null. */
export function monthGrid(year: number, month: number): (IsoDate | null)[][] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const days = dateRange(first, addDays(next, -1));
  const cells: (IsoDate | null)[] = [...Array(weekdayIndex(first)).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks: (IsoDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Colour family of a day cell. Matches the legend under the calendar. */
export type DayTone = 'flight' | 'training' | 'standby' | 'leave' | 'busy' | 'off' | 'empty';

/** The short code on a calendar cell for work or busy time: WORK, BUSY, or the first four letters of the person's own tag. */
export function busyCode(label: string | null | undefined): string {
  if (!label || label === 'Busy') return 'BUSY';
  if (label === 'Working') return 'WORK';
  return label.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 4).toUpperCase() || 'BUSY';
}

export interface DayBadge {
  tone: DayTone;
  /** Short code under the date: destination (LHR), SBY, RSV, TRG, SIM, GND, AL, HOL, NS... */
  code: string | null;
}

type DutyLike = Pick<NewDuty, 'date' | 'kind' | 'sector'> & Partial<Pick<NewDuty, 'category' | 'code' | 'friendsLabel' | 'arriveDate' | 'reportTime' | 'departTime'>>;
type HolidayLike = Pick<Holiday, 'kind' | 'startDate' | 'endDate'>;

const HOLIDAY_CODE: Record<Holiday['kind'], string> = { holiday: 'HOL', annual_leave: 'AL', busy_personal: 'BUSY', reservist: 'NS' };

/** The airport away from base on a sector: SIN-LHR -> LHR, LHR-SIN -> LHR, LHR -> LHR. */
export function awayAirport(sector: string | null): string | null {
  if (!sector) return null;
  const ends = sector.split('-');
  return ends.find((a) => a !== BASE_AIRPORT) ?? ends[0] ?? null;
}

/**
 * The airports away from base that a day touches, in the order they happen, at most two:
 * "JNB CPT" for a layover in Johannesburg with a Cape Town shuttle, "BKK" for a turnaround.
 */
export function dayAirports(legs: DutyLike[]): string | null {
  // A layover has no time, so it comes first; flights follow in the order they report or depart.
  const when = (d: DutyLike) => d.reportTime ?? d.departTime ?? '';
  const out: string[] = [];
  for (const d of [...legs].sort((a, b) => when(a).localeCompare(when(b)))) {
    for (const airport of (d.sector ?? '').split('-')) if (airport && airport !== BASE_AIRPORT && !out.includes(airport)) out.push(airport);
  }
  return out.length > 0 ? out.slice(0, 2).join(' ') : awayAirport(legs[0]?.sector ?? null);
}

/**
 * What a day cell shows. Leave always wins (it blocks matching even on a roster day), then
 * flying and layovers, then a flight that lands on this day, then training, then standby or
 * reserve, then a day off. A trip home that lands in the early hours still counts as a flight
 * day, like the airline's own roster: the cell shows the airport she lands at.
 */
export function dayBadge(date: IsoDate, duties: DutyLike[], holidays: HolidayLike[]): DayBadge {
  const leave = holidays.find((h) => h.startDate <= date && date <= h.endDate);
  if (leave) return { tone: 'leave', code: HOLIDAY_CODE[leave.kind] };
  const today = duties.filter((d) => d.date === date);
  // Leave and reservist typed as roster codes are duties, but they win the same way.
  if (today.some((d) => d.category === 'national_service')) return { tone: 'leave', code: 'NS' };
  if (today.some((d) => d.category === 'leave')) return { tone: 'leave', code: 'AL' };
  const legs = today.filter((d) => d.kind === 'flight' || d.kind === 'layover');
  if (legs.length > 0) return { tone: 'flight', code: dayAirports(legs) };
  const landing = duties.find((d) => d.kind === 'flight' && d.arriveDate === date && d.date !== date);
  if (landing) return { tone: 'flight', code: landing.sector?.split('-')[1] ?? null };
  const training = today.find((d) => d.kind === 'training' || d.kind === 'sim' || d.kind === 'ground_school');
  if (training) return { tone: 'training', code: training.kind === 'sim' ? 'SIM' : training.kind === 'ground_school' ? 'GND' : 'TRG' };
  const standby = today.find((d) => d.kind === 'standby' || d.kind === 'reserve');
  if (standby) return { tone: 'standby', code: standby.kind === 'reserve' ? 'RSV' : 'SBY' };
  if (today.some((d) => d.kind === 'holiday' || d.kind === 'annual_leave' || d.kind === 'busy_personal')) return { tone: 'leave', code: 'AL' };
  // Work, busy time, private codes and unknown codes. The owner sees their own code.
  // Two things on one day (BFT in the morning, SG7S at night): both codes, earliest first, separated by a
  // space. Screens show them on two lines.
  const busies = today.filter((d) => d.kind === 'other').sort((a, b) => (a.reportTime ?? '').localeCompare(b.reportTime ?? ''));
  if (busies.length > 0) {
    const codes = [...new Set(busies.map((b) => (b.code ? b.code.slice(0, 4) : busyCode(b.friendsLabel))))].slice(0, 2);
    return { tone: 'busy', code: codes.join(' ') };
  }
  if (today.some((d) => d.kind === 'off')) return { tone: 'off', code: null };
  return { tone: 'empty', code: null };
}

export interface NextDuty {
  date: IsoDate;
  /** Badge on the card: NEXT, SIM, TRG, SBY... */
  tag: string;
  title: string;
  detail: string;
  /** Title uses the flight-code font. */
  mono: boolean;
}

/** The next thing on the roster from today: a flight, training or standby. Leave and off days are skipped. */
export function nextDuty(today: IsoDate, duties: NewDuty[], holidays: HolidayLike[] = []): NextDuty | null {
  const upcoming = duties
    .filter((d) => d.date >= today && d.kind !== 'off' && d.kind !== 'layover' && d.category !== 'leave' && d.category !== 'national_service')
    // Same day: earliest time first. Entries without a time keep their order (outbound before return).
    .sort((a, b) => {
      const ta = a.reportTime ?? a.departTime;
      const tb = b.reportTime ?? b.departTime;
      return a.date.localeCompare(b.date) || (ta && tb ? ta.localeCompare(tb) : 0);
    });
  const next = upcoming[0];
  if (!next) return null;
  const when = shortDate(next.date);

  if (next.kind === 'flight') {
    const [from, to] = (next.sector ?? '').split('-');
    const tripEnd = duties
      .filter((d) => d !== next && d.date >= next.date && d.kind === 'flight' && d.sector === `${to}-${from}`)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    const blockedByLeave = holidays.some((h) => h.startDate <= next.date && next.date <= h.endDate);
    const parts = [when];
    if (next.reportTime) parts.push(`Report ${displayTime(next.reportTime)}`);
    else if (next.departTime) parts.push(`Departs ${displayTime(next.departTime)}`);
    if (tripEnd) {
      const days = daysBetween(next.date, tripEnd.date) + 1;
      parts.push(days === 1 ? 'Turnaround' : `${days}-day trip`);
    }
    if (blockedByLeave) parts.push('On leave');
    return { date: next.date, tag: 'NEXT', title: `${next.flightNumber ?? 'Flight'} · ${from} → ${to}`, detail: parts.join(' · '), mono: true };
  }

  const names: Record<string, [string, string]> = {
    training: ['TRG', 'Training'],
    sim: ['SIM', 'Sim session'],
    ground_school: ['GND', 'Ground school'],
    standby: ['SBY', 'Standby'],
    reserve: ['RSV', 'Reserve'],
  };
  // Work or busy time (people who are not crew, phone calendar) and other typed codes.
  const busyTag = next.code ? next.code.slice(0, 4) : busyCode(next.friendsLabel);
  const busyTitle = next.category === 'private' ? 'Private' : next.friendsLabel || HOLIDAY_LABELS.busy_personal;
  const [tag, title] = names[next.kind] ?? [busyTag, busyTitle];
  const hours = next.reportTime && next.arriveTime ? `${displayTime(next.reportTime)} to ${displayTime(next.arriveTime)}` : next.reportTime ? `From ${displayTime(next.reportTime)}` : null;
  const free = next.arriveTime && next.arriveTime <= '1800' && !next.arriveDate ? 'free after' : null;
  return { date: next.date, tag, title: next.note && next.kind !== 'standby' && next.kind !== 'reserve' ? next.note : title, detail: [when, hours, free].filter(Boolean).join(' · '), mono: false };
}

/**
 * The kinds of day a person can give their own calendar colour to. Finer than `DayTone`:
 * annual leave, holiday and reservist share the leave tone but can each get a colour.
 */
export type ColourKey = 'flight' | 'training' | 'standby' | 'annual_leave' | 'holiday' | 'reservist' | 'busy' | 'off';

export const COLOUR_KEYS: ColourKey[] = ['flight', 'training', 'standby', 'annual_leave', 'holiday', 'reservist', 'busy', 'off'];

/** Which colour a day cell uses. A day with nothing added has no colour of its own. */
export function colourKey(badge: DayBadge): ColourKey | null {
  switch (badge.tone) {
    case 'flight':
    case 'training':
    case 'standby':
    case 'busy':
    case 'off':
      return badge.tone;
    case 'leave':
      return badge.code === 'HOL' ? 'holiday' : badge.code === 'NS' ? 'reservist' : badge.code === 'BUSY' ? 'busy' : 'annual_leave';
    default:
      return null;
  }
}

/** Prefix of a colour pick for one work or busy tag ("tag:working", "tag:gym"). */
export const TAG_KEY_PREFIX = 'tag:';

/** The colour-pick key for a work or busy tag: lower case, spaces collapsed. "Gym  class" and "gym class" are the same tag. */
export function tagKey(label: string): string {
  return `${TAG_KEY_PREFIX}${label.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

type TagDutyLike = Pick<NewDuty, 'date' | 'kind'> & Partial<Pick<NewDuty, 'category' | 'code' | 'friendsLabel'>>;

/**
 * The tag on a work or busy day ("Working", "Busy", or the person's own like "Gym"), so each tag can have its
 * own colour. Null for any other kind of day, and for a day with a roster code (private codes and codes the app
 * did not know are Busy, and nobody should be able to tell them apart by colour).
 */
export function busyTagOn(date: IsoDate, duties: TagDutyLike[], holidays: HolidayLike[]): string | null {
  const badge = dayBadge(date, duties as DutyLike[], holidays);
  if (colourKey(badge) !== 'busy') return null;
  if (badge.tone === 'leave') return 'Busy';
  // With two on one day the earliest decides the colour.
  const busy = duties.filter((d) => d.date === date && d.kind === 'other').sort((a, b) => ((a as { reportTime?: string | null }).reportTime ?? '').localeCompare((b as { reportTime?: string | null }).reportTime ?? ''))[0];
  if (!busy || busy.code || busy.category === 'private') return null;
  return busy.friendsLabel?.trim() || 'Busy';
}

/** Every work or busy tag in use on a roster, "Working" and "Busy" first, then the person's own in the order met. */
export function busyTagsIn(duties: TagDutyLike[]): string[] {
  const seen = new Map<string, string>();
  for (const d of duties) {
    if (d.kind !== 'other' || d.code || d.category === 'private' || (d.category && d.category !== 'busy')) continue;
    const label = d.friendsLabel?.trim() || 'Busy';
    if (!seen.has(tagKey(label))) seen.set(tagKey(label), label);
  }
  const first = ['Working', 'Busy'].filter((t) => seen.has(tagKey(t)));
  return [...first, ...[...seen.values()].filter((t) => !first.includes(t))];
}
