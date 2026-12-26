// The signed-in person's own roster, kept on their phone so the calendar still shows in flight with no
// Wi-Fi. It only ever holds their own duties and holidays (what the server already gave them), is replaced
// by fresh data whenever the app is online, and is removed on sign-out. Read-only offline: nothing is
// saved or changed without a connection.
import type { Duty, Holiday, IsoDate } from './duty';

export interface RosterCache {
  userId: string;
  duties: Duty[];
  holidays: Holiday[];
  /** When it was last refreshed, ISO time. */
  savedAt: string;
}

/** The most duties kept. The oldest days go first. */
export const MAX_CACHED_DUTIES = 2500;

/** Puts a fresh answer for from..to into the cache: what was cached in that range is replaced, the rest is kept. */
export function mergeRoster(cache: RosterCache | null, userId: string, from: IsoDate, to: IsoDate, fresh: { duties: Duty[]; holidays: Holiday[] }, now: Date): RosterCache {
  const base = cache && cache.userId === userId ? cache : { userId, duties: [], holidays: [], savedAt: '' };
  const duties = [...base.duties.filter((d) => d.date < from || d.date > to), ...fresh.duties]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_CACHED_DUTIES);
  const holidays = [...base.holidays.filter((h) => h.endDate < from || h.startDate > to), ...fresh.holidays];
  return { userId, duties, holidays, savedAt: now.toISOString() };
}

/** What the cache holds for from..to, or null when it holds nothing for this person at all. */
export function readRoster(cache: RosterCache | null, userId: string, from: IsoDate, to: IsoDate): { duties: Duty[]; holidays: Holiday[] } | null {
  if (!cache || cache.userId !== userId || (cache.duties.length === 0 && cache.holidays.length === 0)) return null;
  return {
    duties: cache.duties.filter((d) => d.date >= from && d.date <= to),
    holidays: cache.holidays.filter((h) => h.startDate <= to && h.endDate >= from),
  };
}

/** True for a failure that means "no connection", not "the server said no". */
export function isOfflineError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return /network request failed|failed to fetch|fetch failed|network|offline|internet connection|timed out|load failed/i.test(message);
}

/** Reads a saved cache, or null when it is missing or damaged. Never throws. */
export function parseRosterCache(raw: unknown): RosterCache | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Partial<RosterCache>;
  if (typeof c.userId !== 'string' || !Array.isArray(c.duties) || !Array.isArray(c.holidays)) return null;
  const okDuty = (d: unknown) => !!d && typeof d === 'object' && typeof (d as Duty).id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test((d as Duty).date) && typeof (d as Duty).kind === 'string';
  const okHoliday = (h: unknown) => !!h && typeof h === 'object' && typeof (h as Holiday).id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test((h as Holiday).startDate) && /^\d{4}-\d{2}-\d{2}$/.test((h as Holiday).endDate);
  return { userId: c.userId, duties: c.duties.filter(okDuty), holidays: c.holidays.filter(okHoliday), savedAt: typeof c.savedAt === 'string' ? c.savedAt : '' };
}
