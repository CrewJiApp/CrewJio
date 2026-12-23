// Get ready planner: from the time a person reports (or the time they want to reach the airport),
// work back to when to leave home, start getting ready and wake up. Times are plain clock times
// at home (Singapore): no time zones are involved, because everything happens before the flight.
// CrewJio only shows the times. It never sets alarms.
import { normaliseTime } from './duty-entry';

export type HaulKind = 'short' | 'long';
export const HAUL_LABELS: Record<HaulKind, string> = { short: 'Short haul', long: 'Long haul' };

/** All lengths are whole minutes. */
export interface GetReadySettings {
  /** Between the alarm going off and starting to get ready (a coffee, waking up properly). */
  wakeBuffer: number;
  /** Showering, dressing, hair and make-up, packing the last things. */
  getReady: number;
  /** Door to the airport (crew report centre). */
  journey: number;
  /** How long before the report time the person wants to be at the airport. */
  arriveBefore: number;
}

export const SETTING_LIMITS: Record<keyof GetReadySettings, { max: number; label: string }> = {
  wakeBuffer: { max: 120, label: 'Time to wake up properly' },
  getReady: { max: 240, label: 'Time to get ready' },
  journey: { max: 240, label: 'Journey to the airport' },
  arriveBefore: { max: 240, label: 'Arrive at the airport before reporting' },
};

/** A starting point only: everyone sets their own, and it is kept on their phone. */
export const GET_READY_DEFAULTS: Record<HaulKind, GetReadySettings> = {
  short: { wakeBuffer: 15, getReady: 45, journey: 40, arriveBefore: 30 },
  long: { wakeBuffer: 20, getReady: 75, journey: 40, arriveBefore: 45 },
};

export type GetReadyKey = 'wake' | 'ready' | 'leave' | 'airport' | 'report';

export interface GetReadyStep {
  key: GetReadyKey;
  label: string;
  /** "HH:MM", 24-hour. */
  time: string;
  /** 0 = the day of the flight, -1 = the day before. */
  dayOffset: number;
}

const STEP_LABELS: Record<GetReadyKey, string> = {
  wake: 'Wake up',
  ready: 'Start getting ready',
  leave: 'Leave home',
  airport: 'Reach the airport',
  report: 'Report',
};

/** Whole minutes in the limit, or null when it is not one ("45", " 45 " and 45 are fine; "4.5" and "abc" are not). */
export function parseMinutes(input: string | number, max: number): number | null {
  const n = typeof input === 'number' ? input : /^\s*\d{1,3}\s*$/.test(input) ? Number(input) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/** Checks every setting, returning the first problem in plain words, or null when all are fine. */
export function settingsProblem(s: GetReadySettings): string | null {
  for (const key of Object.keys(SETTING_LIMITS) as (keyof GetReadySettings)[]) {
    const { max, label } = SETTING_LIMITS[key];
    if (parseMinutes(s[key], max) == null) return `${label}: use whole minutes from 0 to ${max}.`;
  }
  return null;
}

const DAY = 24 * 60;

function at(minutes: number): { time: string; dayOffset: number } {
  const dayOffset = Math.floor(minutes / DAY);
  const m = ((minutes % DAY) + DAY) % DAY;
  return { time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, dayOffset };
}

/**
 * Works back from the report time, or from the time the person wants to reach the airport.
 * Gives the steps in the order they happen. Returns null when the time is missing or wrong.
 */
export function planGetReady(input: { report?: string | null; airport?: string | null }, settings: GetReadySettings): GetReadyStep[] | null {
  if (settingsProblem(settings)) return null;
  const given = input.report ?? input.airport ?? '';
  const hhmm = normaliseTime(given);
  if (!hhmm) return null;
  const start = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2));
  const fromReport = input.report != null;
  const report = fromReport ? start : start + settings.arriveBefore;
  const airport = fromReport ? start - settings.arriveBefore : start;
  const leave = airport - settings.journey;
  const ready = leave - settings.getReady;
  const wake = ready - settings.wakeBuffer;
  const steps: [GetReadyKey, number][] = [['wake', wake], ['ready', ready], ['leave', leave], ['airport', airport], ['report', report]];
  return steps.map(([key, m]) => ({ key, label: STEP_LABELS[key], ...at(m) }));
}

/** The next duty with a report time, from `today` on: used to fill in the planner. */
export function nextReport(
  today: string,
  duties: { date: string; kind: string; sector?: string | null; flightNumber?: string | null; reportTime?: string | null }[],
  longHaul: ReadonlySet<string>,
): { date: string; time: string; label: string; haul: HaulKind } | null {
  const next = duties
    .filter((d) => d.date >= today && d.reportTime && ['flight', 'standby', 'reserve', 'training', 'sim', 'ground_school'].includes(d.kind))
    .sort((a, b) => a.date.localeCompare(b.date) || a.reportTime!.localeCompare(b.reportTime!))[0];
  if (!next) return null;
  const dest = next.sector?.split('-')[1] ?? '';
  const label = next.kind === 'flight' ? [next.flightNumber, next.sector?.replace('-', ' to ')].filter(Boolean).join(' · ') || 'Flight' : next.kind.replace('_', ' ');
  return { date: next.date, time: next.reportTime!, label, haul: longHaul.has(dest) ? 'long' : 'short' };
}
