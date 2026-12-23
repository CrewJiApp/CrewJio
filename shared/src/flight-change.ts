// Flight changes: delayed, AOG (stuck), cancelled, re-routed, swapped, other. The person tells us
// what their roster now says; this works out which days to rewrite, keeps the original in the
// duty's private note as history, and marks anything the change may have knocked over as
// "to confirm". It never claims the airline changed anything: it only records what the person
// entered, and crew control may still change it.
//
// Pure functions. The app applies the plan: it adds first, then updates, then deletes, so a failed
// save never loses a day.
import { addDays, daysBetween, longDate, shortDate } from './dates';
import { landsAfterMidnight } from './duty-times';
import { placeName } from './airports';
import { BASE_AIRPORT, DutyInputError, KIND_FRIENDS_LABEL, displayTime, normaliseAirport, normaliseFlightNumber, normaliseTime, type NewDuty } from './duty-entry';
import { KIND_CATEGORY, type Duty, type HHMM, type IsoDate } from './duty';

export const FLIGHT_CHANGE_KINDS = ['delayed', 'aog', 'cancelled', 'rerouted', 'swapped', 'other'] as const;
export type FlightChangeKind = (typeof FLIGHT_CHANGE_KINDS)[number];

export const FLIGHT_CHANGE_LABELS: Record<FlightChangeKind, string> = {
  delayed: 'Delayed',
  aog: 'AOG / stuck',
  cancelled: 'Cancelled',
  rerouted: 'Re-routed',
  swapped: 'Swapped',
  other: 'Other',
};

const DUTY_NAME: Record<Duty['kind'], string> = {
  flight: 'Flight',
  layover: 'Layover',
  standby: 'Standby',
  reserve: 'Reserve',
  training: 'Training',
  sim: 'Sim',
  ground_school: 'Ground school',
  off: 'Day off',
  holiday: 'Holiday',
  annual_leave: 'Annual leave',
  busy_personal: 'Busy',
  other: 'Busy',
};

/** Less rest than this between landing and the next report is marked "to confirm". */
export const MIN_REST_MINUTES = 12 * 60;
/** How far a flight can move in one change. */
export const MAX_MOVE_DAYS = 14;
/** The private note holds at most 500 characters (database limit). */
const NOTE_MAX = 500;
/** Every history line starts with this, so the app can show them and nothing else. */
export const HISTORY_PREFIX = 'Changed ';

/** What the person typed on the change screen. Times may be "HH:MM" or "HHMM"; empty clears a time. */
export interface FlightChangeInput {
  kind: FlightChangeKind;
  /** Today, for the history line. */
  today: IsoDate;
  /** AOG and swapped: the day the flight now operates (the report day). */
  newDate?: string;
  /** Swapped: the new flight number. Re-routed: optional. */
  flightNumber?: string;
  /** Re-routed and swapped: the new route. */
  from?: string;
  to?: string;
  /** AOG: where the person is stuck (the airport the flight leaves from). */
  stuckAt?: string;
  /** Left out = keep what is there. Empty string = clear it. */
  reportTime?: string;
  departTime?: string;
  arriveTime?: string;
  /** 0 = lands the same day, 1 = the next day, 2 = two days later. Left out = worked out from the times. */
  landsDayOffset?: number;
  /** Other: what happened (required). Optional for the rest. */
  note?: string;
}

export interface PlannedUpdate {
  id: string;
  /** The whole duty as it should be saved. */
  duty: NewDuty;
}

export interface FlightChangePlan {
  /** Rows to change: the flight itself first, then any duty marked "to confirm". */
  updates: PlannedUpdate[];
  /** New days, for example extra layover nights. */
  inserts: NewDuty[];
  /** Placeholder days the change replaces (a day off while stuck abroad). */
  deletes: string[];
  /** Plain-language list of what will happen, shown before saving. */
  summary: string[];
  /** Things that may now clash. Each one is also marked "to confirm" on its day. */
  warnings: string[];
}

type Roster = Pick<Duty, 'id' | 'date' | 'kind' | 'category' | 'sector' | 'flightNumber' | 'reportTime' | 'departTime' | 'arriveTime' | 'arriveDate' | 'needsReview' | 'friendsLabel' | 'note' | 'code' | 'source'>[];

/** A saved duty without its id and owner, ready to be saved again with changes. */
export const dutyToNew = (d: Duty): NewDuty => {
  const { id: _id, userId: _userId, ...rest } = d;
  return rest;
};

/** Minutes since the start of a day number: a comparable instant for roster-local times. */
function instant(date: IsoDate, time: HHMM): number {
  return daysBetween('2000-01-01', date) * 1440 + Number(time.slice(0, 2)) * 60 + Number(time.slice(2));
}

const dayOffset = (d: Pick<Duty, 'date' | 'arriveDate'>) => (d.arriveDate ? daysBetween(d.date, d.arriveDate) : 0);

function clock(t: HHMM | null) {
  return t ? displayTime(t) : '--:--';
}

/** "TR 644 SIN-HKT 11 Dec rpt 11:00 dep 12:10 lands 13:15 +1" */
function describeFlight(d: Pick<Duty, 'flightNumber' | 'sector' | 'date' | 'reportTime' | 'departTime' | 'arriveTime' | 'arriveDate'>): string {
  const parts = [d.flightNumber ?? 'Flight', d.sector ?? '', d.date.slice(5)];
  if (d.reportTime) parts.push(`rpt ${clock(d.reportTime)}`);
  if (d.departTime) parts.push(`dep ${clock(d.departTime)}`);
  if (d.arriveTime) parts.push(`lands ${clock(d.arriveTime)}${dayOffset(d) ? ` +${dayOffset(d)}` : ''}`);
  return parts.filter(Boolean).join(' ');
}

/** The change history lines kept in the private note (newest last). */
export function changeHistory(note: string | null | undefined): string[] {
  return (note ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith(HISTORY_PREFIX));
}

/** The note without its change-history lines: what the person typed themselves. */
export function noteWithoutHistory(note: string | null | undefined): string | null {
  const plain = (note ?? '')
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith(HISTORY_PREFIX))
    .join('\n');
  return plain || null;
}

/** Adds a history line to a note, dropping the oldest lines first when it would not fit. */
export function appendHistory(note: string | null | undefined, line: string): string {
  const lines = (note ?? '').split('\n').filter((l) => l.trim());
  lines.push(line.slice(0, NOTE_MAX));
  while (lines.join('\n').length > NOTE_MAX && lines.length > 1) lines.shift();
  return lines.join('\n').slice(-NOTE_MAX);
}

function optionalTime(input: string | undefined, field: string, fallback: HHMM | null): HHMM | null {
  if (input === undefined) return fallback;
  if (!input.trim()) return null;
  const t = normaliseTime(input);
  if (!t) throw new DutyInputError(field, 'Use 24-hour time, like 2105 or 21:05.');
  return t;
}

function checkNewDate(input: string | undefined, field: string): IsoDate {
  if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(input) || Number.isNaN(Date.parse(input))) throw new DutyInputError(field, 'Pick a date.');
  return input;
}

function station(d: Pick<Duty, 'kind' | 'sector'>, end: 'from' | 'to'): string | null {
  const [a, b] = (d.sector ?? '').split('-');
  if (d.kind === 'flight') return (end === 'from' ? a : b) ?? null;
  return d.sector ?? BASE_AIRPORT;
}

/**
 * Works out everything a flight change does. `flight` is the flight being changed; `roster` is the
 * person's duties around it (a few days before and about three weeks after is enough).
 * Throws DutyInputError with the field name when the input is not usable.
 */
export function planFlightChange(flight: Duty, roster: Roster, input: FlightChangeInput): FlightChangePlan {
  if (flight.kind !== 'flight') throw new DutyInputError('kind', 'Only a flight can be changed here.');
  const others = roster.filter((d) => d.id !== flight.id);
  const kind = input.kind;
  const [oldFrom, oldTo] = (flight.sector ?? '').split('-') as [string | undefined, string | undefined];

  const plan: FlightChangePlan = { updates: [], inserts: [], deletes: [], summary: [], warnings: [] };
  const flagged = new Map<string, { duty: NewDuty; why: string }>();
  const flag = (d: Roster[number], why: string) => {
    if (flagged.has(d.id)) return;
    flagged.set(d.id, { duty: { ...dutyToNew(d as Duty), needsReview: true }, why });
    plan.warnings.push(why);
  };
  const dayName = (d: IsoDate) => shortDate(d);
  const dutyName = (d: Roster[number]) =>
    d.kind === 'flight' ? `${d.flightNumber ?? 'Flight'} on ${dayName(d.date)}` : `${DUTY_NAME[d.kind]}${d.kind === 'layover' && d.sector ? ` in ${d.sector}` : ''} on ${dayName(d.date)}`;

  // ── Cancelled: the flight becomes a Busy day, never a free one ──────────────────────────────
  if (kind === 'cancelled') {
    const line = `${HISTORY_PREFIX}${input.today} · Cancelled · was ${describeFlight(flight)}`;
    const busy: NewDuty = {
      ...dutyToNew(flight),
      kind: 'other',
      category: KIND_CATEGORY.other,
      code: null,
      friendsLabel: KIND_FRIENDS_LABEL.other,
      flightNumber: null,
      sector: null,
      reportTime: null,
      departTime: null,
      arriveTime: null,
      arriveDate: null,
      note: appendHistory(flight.note, line),
      needsReview: false,
    };
    plan.updates.push({ id: flight.id, duty: busy });
    plan.summary.push(`${flight.flightNumber ?? 'The flight'} on ${dayName(flight.date)} is cancelled. The day stays Busy to your friends until you add what you are doing, or delete it.`);
    // Layover days after it at the old destination no longer match a trip that did not happen.
    for (let d = addDays(flight.date, 1); ; d = addDays(d, 1)) {
      const lay = others.find((o) => o.date === d && o.kind === 'layover' && (!oldTo || o.sector === oldTo));
      if (!lay) break;
      flag(lay, `Layover in ${lay.sector} on ${dayName(d)}: the flight before it is cancelled, so check this day.`);
    }
    return finish(plan, flagged);
  }

  // ── The new version of the flight ───────────────────────────────────────────────────────────
  let date = flight.date;
  if (kind === 'aog' || kind === 'swapped') {
    date = input.newDate === undefined || input.newDate === '' ? flight.date : checkNewDate(input.newDate, 'newDate');
  }
  if (Math.abs(daysBetween(flight.date, date)) > MAX_MOVE_DAYS) throw new DutyInputError('newDate', `A flight can move up to ${MAX_MOVE_DAYS} days in one change.`);
  if (kind === 'aog' && date <= flight.date) throw new DutyInputError('newDate', 'AOG means a later day. For the same day, use Delayed.');

  let flightNumber = flight.flightNumber;
  if (kind === 'swapped' || (kind === 'rerouted' && input.flightNumber?.trim())) {
    const n = normaliseFlightNumber(input.flightNumber ?? '');
    if (!n) throw new DutyInputError('flightNumber', 'Flight number looks like SQ 322.');
    flightNumber = n;
  }

  let from = oldFrom ?? BASE_AIRPORT;
  let to = oldTo ?? '';
  if (kind === 'rerouted' || kind === 'swapped') {
    const f = input.from?.trim() ? normaliseAirport(input.from) : from;
    const t = input.to?.trim() ? normaliseAirport(input.to) : to;
    if (!f) throw new DutyInputError('from', 'Use a 3-letter airport code, like SIN.');
    if (!t) throw new DutyInputError('to', 'Use a 3-letter airport code, like LHR.');
    if (f === t) throw new DutyInputError('to', 'Departure and arrival airports are the same.');
    from = f;
    to = t;
  }
  if (kind === 'rerouted' && from === oldFrom && to === oldTo) throw new DutyInputError('to', 'The route is the same. Change where it flies, or use Delayed.');

  const timesGiven = input.reportTime !== undefined || input.departTime !== undefined || input.arriveTime !== undefined;
  const reportTime = optionalTime(input.reportTime, 'reportTime', flight.reportTime);
  const departTime = optionalTime(input.departTime, 'departTime', flight.departTime);
  const arriveTime = optionalTime(input.arriveTime, 'arriveTime', flight.arriveTime);
  let offset: number;
  if (input.landsDayOffset !== undefined) {
    if (!Number.isInteger(input.landsDayOffset) || input.landsDayOffset < 0 || input.landsDayOffset > 2) throw new DutyInputError('landsDayOffset', 'A flight lands the same day, the next day, or two days later.');
    offset = input.landsDayOffset;
  } else if (timesGiven && (departTime !== flight.departTime || arriveTime !== flight.arriveTime)) {
    offset = landsAfterMidnight(departTime, arriveTime) ? 1 : 0;
  } else {
    offset = dayOffset(flight);
  }
  if (kind === 'aog' && !input.stuckAt?.trim()) throw new DutyInputError('stuckAt', 'Say where you are stuck, like BKK.');
  if (kind === 'other' && !input.note?.trim()) throw new DutyInputError('note', 'Say what changed, so you remember later.');

  const moved: NewDuty = {
    ...dutyToNew(flight),
    date,
    flightNumber,
    sector: `${from}-${to}`,
    reportTime,
    departTime,
    arriveTime,
    arriveDate: offset > 0 ? addDays(date, offset) : null,
    needsReview: false,
  };
  const unchanged =
    moved.date === flight.date &&
    moved.flightNumber === flight.flightNumber &&
    moved.sector === flight.sector &&
    moved.reportTime === flight.reportTime &&
    moved.departTime === flight.departTime &&
    moved.arriveTime === flight.arriveTime &&
    moved.arriveDate === flight.arriveDate;
  if (unchanged && kind !== 'other') throw new DutyInputError('departTime', 'Nothing has changed yet. Change a time, or pick another kind of change.');

  const extra = input.note?.trim() ? ` · ${input.note.trim().replace(/\s+/g, ' ').slice(0, 100)}` : '';
  const stuckAt = kind === 'aog' ? (normaliseAirport(input.stuckAt ?? '') ?? null) : null;
  if (kind === 'aog' && !stuckAt) throw new DutyInputError('stuckAt', 'Use a 3-letter airport code, like BKK.');
  const label = FLIGHT_CHANGE_LABELS[kind];
  const line = `${HISTORY_PREFIX}${input.today} · ${label}${stuckAt ? ` at ${stuckAt}` : ''} · was ${describeFlight(flight)} · now ${describeFlight(moved)}${extra}`;
  moved.note = appendHistory(flight.note, line);
  plan.updates.push({ id: flight.id, duty: moved });

  const name = flight.flightNumber ?? 'The flight';
  if (moved.date !== flight.date) plan.summary.push(`${name} moves from ${dayName(flight.date)} to ${dayName(moved.date)}.`);
  if (moved.sector !== flight.sector) plan.summary.push(`The route is now ${from} to ${to} (${placeName(from)} to ${placeName(to)}).`);
  if (flightNumber !== flight.flightNumber) plan.summary.push(`The flight number is now ${flightNumber}.`);
  const timesChanged = moved.reportTime !== flight.reportTime || moved.departTime !== flight.departTime || moved.arriveTime !== flight.arriveTime || moved.arriveDate !== flight.arriveDate;
  if (timesChanged) {
    plan.summary.push(
      `Times: ${[moved.reportTime ? `report ${clock(moved.reportTime)}` : null, moved.departTime ? `departs ${clock(moved.departTime)}` : null, moved.arriveTime ? `lands ${clock(moved.arriveTime)}${offset ? ` ${offset === 1 ? 'the next day' : 'two days later'}` : ''}` : null].filter(Boolean).join(', ') || 'not set'}.`,
    );
  }
  if (moved.arriveDate && moved.arriveDate !== flight.arriveDate) plan.summary.push(`It now lands on ${dayName(moved.arriveDate)}.`);

  // ── AOG: the days between are spent where the person is stuck ───────────────────────────────
  const cleared = new Set<string>();
  if (kind === 'aog' && stuckAt) {
    const stuckAtBase = stuckAt === BASE_AIRPORT;
    const nights: IsoDate[] = [];
    for (let d = flight.date; d < date; d = addDays(d, 1)) {
      const here = others.filter((o) => o.date === d);
      const layoverHere = here.find((o) => o.kind === 'layover' && o.sector === stuckAt);
      const clash = here.filter((o) => o.kind !== 'off' && !(o.kind === 'layover' && o.sector === stuckAt));
      for (const c of clash) flag(c, `${dutyName(c)} is on a day you are now stuck in ${stuckAt}. Check it with crew control.`);
      if (layoverHere || clash.length > 0) continue;
      for (const off of here.filter((o) => o.kind === 'off')) {
        plan.deletes.push(off.id);
        cleared.add(off.id);
      }
      const day: NewDuty = {
        ...dutyToNew(flight),
        date: d,
        kind: stuckAtBase ? 'other' : 'layover',
        category: stuckAtBase ? KIND_CATEGORY.other : KIND_CATEGORY.layover,
        code: null,
        friendsLabel: stuckAtBase ? KIND_FRIENDS_LABEL.other : KIND_FRIENDS_LABEL.layover,
        flightNumber: null,
        sector: stuckAtBase ? null : stuckAt,
        reportTime: null,
        departTime: null,
        arriveTime: null,
        arriveDate: null,
        note: stuckAtBase ? `Waiting for ${flight.flightNumber ?? 'the flight'}, moved to ${dayName(date)}.` : null,
        source: 'manual',
        needsReview: false,
      };
      plan.inserts.push(day);
      nights.push(d);
    }
    if (nights.length > 0) {
      plan.summary.push(
        stuckAtBase
          ? `${nights.length} ${nights.length === 1 ? 'day' : 'days'} marked Busy while you wait in Singapore (${nights.map(dayName).join(', ')}).`
          : `${nights.length} extra ${nights.length === 1 ? 'night' : 'nights'} added as a layover in ${stuckAt}, ${placeName(stuckAt)} (${nights.map(dayName).join(', ')}).`,
      );
    }
    if (plan.deletes.length > 0) plan.summary.push(`${plan.deletes.length === 1 ? 'A day off' : `${plan.deletes.length} days off`} in between ${plan.deletes.length === 1 ? 'is' : 'are'} replaced, since you are stuck away.`);
    // The day it now flies: a placeholder day off there goes, anything else is a clash.
    for (const o of others.filter((x) => x.date === date && !cleared.has(x.id))) {
      if (o.kind === 'off') {
        plan.deletes.push(o.id);
        cleared.add(o.id);
        plan.summary.push(`Your day off on ${dayName(date)} is replaced by the flight.`);
      } else {
        flag(o, `${dutyName(o)} is on the day the flight now operates. Check it with crew control.`);
      }
    }
  } else if (moved.date !== flight.date) {
    // Swapped to another day: only a clash is worth saying.
    for (const o of others.filter((x) => x.date === moved.date)) {
      if (o.kind === 'off') {
        plan.deletes.push(o.id);
        plan.summary.push(`Your day off on ${dayName(moved.date)} is replaced by the flight.`);
      } else flag(o, `${dutyName(o)} is on the day the flight now operates. Check it with crew control.`);
    }
  }

  // ── Re-routed or swapped to another destination: layover days after it no longer match ─────
  if ((kind === 'rerouted' || kind === 'swapped') && oldTo && to !== oldTo) {
    for (let d = addDays(flight.date, 1); ; d = addDays(d, 1)) {
      const lay = others.find((o) => o.date === d && o.kind === 'layover' && o.sector === oldTo && !cleared.has(o.id));
      if (!lay) break;
      flag(lay, `Layover in ${lay.sector} on ${dayName(d)}: the flight now goes to ${to}, so check this day.`);
    }
  }

  // ── Rest before whatever comes next ─────────────────────────────────────────────────────────
  if (moved.arriveTime) {
    const landed = instant(moved.arriveDate ?? moved.date, moved.arriveTime);
    const landStation = to;
    const start = (o: Roster[number]) => (o.reportTime ?? o.departTime ?? null);
    const next = others
      .filter((o) => !cleared.has(o.id) && o.kind !== 'off' && o.kind !== 'layover' && o.category !== 'leave' && o.category !== 'national_service' && start(o) && o.date >= moved.date)
      .map((o) => ({ o, at: instant(o.date, start(o)!) }))
      .filter((x) => x.at > instant(moved.date, moved.reportTime ?? moved.departTime ?? '0000') || x.o.date > moved.date)
      .sort((a, b) => a.at - b.at)[0];
    // Times are local to where each duty starts, so only compare when it starts where this lands.
    if (next && station(next.o, 'from') === landStation) {
      const gap = next.at - landed;
      if (gap < MIN_REST_MINUTES) {
        const h = Math.floor(Math.max(gap, 0) / 60);
        const m = Math.max(gap, 0) % 60;
        flag(
          next.o,
          gap < 0
            ? `${dutyName(next.o)} starts before this flight now lands. Crew control may change it.`
            : `Only ${h} h ${String(m).padStart(2, '0')} min between landing and ${dutyName(next.o)}. Crew control may change it.`,
        );
      }
    }
  }

  return finish(plan, flagged);
}

function finish(plan: FlightChangePlan, flagged: Map<string, { duty: NewDuty; why: string }>): FlightChangePlan {
  const already = new Set(plan.updates.map((u) => u.id));
  for (const [id, { duty }] of flagged) if (!already.has(id)) plan.updates.push({ id, duty });
  if (flagged.size > 0) plan.summary.push(`${flagged.size} ${flagged.size === 1 ? 'day is' : 'days are'} marked "To confirm", so you can check ${flagged.size === 1 ? 'it' : 'them'} against your roster.`);
  return plan;
}

/** A short message the person can send to their crew themselves. Nothing is sent by the app. */
export function changeMessage(kind: FlightChangeKind, before: Pick<Duty, 'flightNumber' | 'date' | 'sector'>, after: Pick<NewDuty, 'date' | 'arriveDate' | 'arriveTime' | 'sector'> | null, stuckAt?: string): string {
  const name = before.flightNumber ?? 'My flight';
  const landing = after ? `${longDate(after.arriveDate ?? after.date)}${after.arriveTime ? ` at ${displayTime(after.arriveTime)}` : ''}` : '';
  switch (kind) {
    case 'delayed':
      return `Heads up: ${name} is delayed. I now land ${landing}. My roster may change again.`;
    case 'aog':
      return `Heads up: I am stuck in ${placeName(stuckAt)} (aircraft problem). New departure ${after ? shortDate(after.date) : 'to be confirmed'}. My roster may change again.`;
    case 'cancelled':
      return `Heads up: ${name} on ${shortDate(before.date)} is cancelled. I will update my plans once crew control tells me more.`;
    default:
      return `Heads up: my roster changed on ${shortDate(before.date)}${landing ? `. I now land ${landing}` : ''}. It may change again.`;
  }
}
