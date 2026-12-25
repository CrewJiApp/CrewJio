// Turns list-view roster rows (the shape Claude returns from a screenshot, see
// samples/nov-2026-roster.json) into duties. Every Duty value is cross-checked against
// roster-codes.json; unknown codes are kept but flagged "needs a look", never guessed.
import { friendsLabel, hoursInDescription, lookupCode, type CodeCategory } from './roster-codes';
import { addDays } from './dates';
import { landsAfterMidnight } from './duty-times';
import type { DutyKind, HHMM, IsoDate } from './duty';
import type { NewDuty } from './duty-entry';

/** One row of the airline's list view. Rows without a date belong to the date above. */
export interface RosterRow {
  date: IsoDate;
  duty: string;
  flight?: string;
  sector?: string;
  rpt?: HHMM;
  std?: HHMM;
  sta?: HHMM;
  /** The arrival is on the day after `date` (Scoot marks these with a small 1). */
  staNextDay?: boolean;
  /** The departure is on the day after `date`. */
  stdNextDay?: boolean;
  /** Pink highlighted days in the airline's calendar view are training. */
  highlight?: 'pink';
  /** Aircraft type and acting rank can be in a sample file, but are never stored or sent on. */
  ac?: string;
  actingRank?: string;
}

/** What a pink day with no code is set to: training is usually 09:00 to 17:00 (CLAUDE.md). */
export const PINK_TRAINING_HOURS = { start: '0900', end: '1700' } as const;

/** The duty kind stored for each code category. */
export const CATEGORY_KIND: Record<CodeCategory, DutyKind> = {
  off: 'off',
  part_off: 'off',
  layover: 'layover',
  standby: 'standby',
  reserve: 'reserve',
  training: 'training',
  flight: 'flight',
  leave: 'annual_leave',
  national_service: 'other',
  private: 'other',
  busy: 'other',
};

const time = (t?: string): HHMM | null => (t && /^\d{4}$/.test(t) ? t : null);

/**
 * Converts rows to duties. A row that only carries an arrival time (an overnight flight or a
 * standby running past midnight) is merged into the same duty on the day before, so each
 * flight is one duty with an arrival date.
 */
export function rowsToDuties(rows: RosterRow[]): NewDuty[] {
  const out: NewDuty[] = [];
  for (const row of rows) {
    const code = row.duty.trim().toUpperCase();
    const known = lookupCode(code);
    const sector = row.sector?.trim().toUpperCase() || null;

    // A pink day with no code is training. The person can edit the times if they differ.
    if (!code && row.highlight === 'pink') {
      out.push({
        date: row.date,
        kind: 'training',
        category: 'training',
        code: null,
        friendsLabel: 'Training',
        flightNumber: null,
        sector: null,
        reportTime: PINK_TRAINING_HOURS.start,
        departTime: null,
        arriveTime: PINK_TRAINING_HOURS.end,
        arriveDate: null,
        note: null,
        source: 'import',
        needsReview: false,
      });
      continue;
    }

    // Continuation: same duty, next date, only the end time.
    const prev = out[out.length - 1];
    const continues =
      prev &&
      !row.rpt &&
      !row.std &&
      row.sta &&
      prev.code === code &&
      addDays(prev.date, 1) === row.date &&
      // A flight's second row may leave the flight number blank (the flight deck roster does), so only a
      // different printed number or sector rules it out.
      (prev.kind !== 'flight' || ((!row.flight || prev.flightNumber === normaliseFlight(row.flight)) && prev.sector === sector));
    if (continues) {
      prev.arriveTime = time(row.sta);
      prev.arriveDate = row.date;
      continue;
    }

    // Travel with a flight number and a route (positioning home, deadheading) is a real flight in the air:
    // the person lands somewhere and is tired, so it is stored as a flight. Travel by road stays Busy.
    const deadhead = code === 'TVL' && !!normaliseFlight(row.flight) && !!sector?.includes('-');
    const category: CodeCategory = deadhead ? 'flight' : (known?.category ?? 'busy');
    const isFlight = category === 'flight';
    const timed = category === 'standby' || category === 'reserve' || category === 'training';
    // A standby or reserve row with no times uses the hours its code states (SS60 is 06:00 to
    // 23:59), so an early start is known even when the roster view only shows the code.
    // A training code that states its own hours (R737: 0830-1000) always uses them: the roster
    // row only shows a placeholder time for it.
    const stated =
      timed && known && (category === 'training' || (!row.rpt && !row.std && !row.sta)) ? hoursInDescription(known.description) : null;
    // A second flight that takes off after midnight (Scoot: TPE to NRT at 0645 on the next day) is on
    // the next day's roster. The first flight keeps the report day, so it lands on the day after.
    const nextDayFlight = isFlight && row.stdNextDay === true && !row.rpt;
    const date = nextDayFlight ? addDays(row.date, 1) : row.date;
    out.push({
      date,
      kind: CATEGORY_KIND[category],
      category,
      code,
      friendsLabel: deadhead ? 'Flying' : known ? friendsLabel(known) : 'Busy',
      flightNumber: isFlight ? normaliseFlight(row.flight) : null,
      sector,
      reportTime: isFlight ? time(row.rpt) : timed ? (stated?.start ?? time(row.rpt ?? row.std)) : null,
      departTime: isFlight ? time(row.std) : null,
      arriveTime: isFlight || timed ? (stated?.end ?? time(row.sta)) : null,
      // A flight that takes off in the day and lands in the early hours lands the next day (2300 to 0020),
    // and so does one the roster itself marks as next-day (Scoot's 2340 to 0645).
      arriveDate: isFlight && ((row.staNextDay === true && !nextDayFlight) || landsAfterMidnight(time(row.std), time(row.sta))) ? addDays(date, 1) : null,
      note: null,
      source: 'import',
      needsReview: !known,
    });
  }
  return out;
}

function normaliseFlight(f?: string): string | null {
  const m = /^([A-Z0-9]{2})\s*(\d{1,4}[A-Z]?)$/.exec((f ?? '').trim().toUpperCase());
  return m ? `${m[1]} ${m[2]}` : null;
}
