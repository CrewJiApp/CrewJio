// What one person has on one day, in words, for the Partner tab's together calendar: each flight
// with its times and the places by name, layovers, training and standby with their hours, and
// leave and off days. It only reads what the roster it is given already holds, so a partner sees
// exactly what the partner sharing rules allow and nothing more.
import { placeName, sectorPlaces } from './airports';
import { BASE_AIRPORT, HOLIDAY_LABELS, displayTime } from './duty-entry';
import type { HHMM, IsoDate } from './duty';
import type { PersonRoster } from './ranking';

export interface DayLine {
  /** "TR 894 · SIN → NRT", "Layover · BKK", "Training". */
  title: string;
  /** The places in words: "Singapore to Tokyo (Narita), Japan". */
  place: string | null;
  /** The times: "Report 22:00 · Departs 23:30 · Lands 07:10 next day". */
  times: string | null;
  /** The flight code font is used for the title. */
  mono: boolean;
}

type Duty = PersonRoster['duties'][number];

const KIND_TITLE: Record<string, string> = {
  training: 'Training',
  sim: 'Sim',
  ground_school: 'Ground school',
  standby: 'Standby',
  reserve: 'Reserve',
  off: 'Day off',
};

const hours = (start?: HHMM | null, end?: HHMM | null): string | null =>
  start && end ? `${displayTime(start)} to ${displayTime(end)}` : start ? `From ${displayTime(start)}` : end ? `Until ${displayTime(end)}` : null;

function flightLine(d: Duty, date: IsoDate): DayLine {
  const landsLater = !!d.arriveDate && d.arriveDate !== d.date;
  const [from, to] = (d.sector ?? '').split('-');
  const route = from && to ? `${from} → ${to}` : (d.sector ?? '');
  // The flight left on an earlier day and lands today: only the landing belongs to this day.
  if (d.date !== date) {
    return {
      title: `${d.flightNumber ?? 'Flight'} · ${route}`,
      place: sectorPlaces(d.sector),
      times: d.arriveTime ? `Landed ${displayTime(d.arriveTime)}, flew ${d.date === addOne(date, -1) ? 'yesterday' : 'earlier'}` : 'Landed today',
      mono: true,
    };
  }
  const parts = [
    d.reportTime ? `Report ${displayTime(d.reportTime)}` : null,
    d.departTime ? `Departs ${displayTime(d.departTime)}` : null,
    d.arriveTime ? `Lands ${displayTime(d.arriveTime)}${landsLater ? ' next day' : ''}` : null,
  ].filter(Boolean);
  return { title: `${d.flightNumber ?? 'Flight'} · ${route}`, place: sectorPlaces(d.sector), times: parts.join(' · ') || null, mono: true };
}

/** The date a number of days away, in the same ISO form (no time zones involved). */
function addOne(date: IsoDate, by: number): IsoDate {
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) + by * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

const when = (d: Duty) => d.reportTime ?? d.departTime ?? '';

/** Everything this person has on a day, in the order it happens. Empty when nothing is added. */
export function dayLines(date: IsoDate, roster: PersonRoster | undefined): DayLine[] {
  if (!roster) return [];
  const lines: DayLine[] = [];

  for (const h of roster.holidays) {
    if (h.startDate <= date && date <= h.endDate) lines.push({ title: HOLIDAY_LABELS[h.kind], place: null, times: null, mono: false });
  }

  const today = roster.duties.filter((d) => d.date === date).sort((a, b) => when(a).localeCompare(when(b)));
  // A layover has no time, so it comes first, like the calendar cell.
  for (const d of today) {
    if (d.kind === 'flight') {
      lines.push(flightLine(d, date));
    } else if (d.kind === 'layover') {
      const at = (d.sector ?? '').split('-').pop() || null;
      lines.push({ title: at ? `Layover · ${at}` : 'Layover', place: at && at !== BASE_AIRPORT ? placeName(at) : null, times: null, mono: false });
    } else if (d.kind === 'holiday' || d.kind === 'annual_leave' || d.kind === 'busy_personal') {
      lines.push({ title: HOLIDAY_LABELS[d.kind], place: null, times: null, mono: false });
    } else if (d.kind === 'other') {
      const label = d.category === 'private' ? 'Unavailable' : d.friendsLabel || 'Busy';
      lines.push({ title: label, place: null, times: d.category === 'private' ? null : hours(d.reportTime, d.arriveTime) ?? 'All day', mono: false });
    } else {
      const away = (d.kind === 'standby' || d.kind === 'reserve') && d.sector ? d.sector : null;
      lines.push({
        title: KIND_TITLE[d.kind] ?? 'Duty',
        place: away ? `In ${placeName(away)}` : null,
        times: d.kind === 'off' ? null : hours(d.reportTime, d.arriveTime),
        mono: false,
      });
    }
  }

  // Flights that left on an earlier day and land on this one.
  for (const d of roster.duties) {
    if (d.kind === 'flight' && d.arriveDate === date && d.date !== date) lines.push(flightLine(d, date));
  }
  return lines;
}

/**
 * Where the person is on a day, when it is not Singapore: a layover, the airport a flight lands
 * at, or the airport of a standby away. Null at base. Used to start the rest timer in the right city.
 */
export function currentStation(date: IsoDate, duties: PersonRoster['duties']): string | null {
  const layover = duties.find((d) => d.date === date && d.kind === 'layover' && d.sector);
  if (layover) return layover.sector === BASE_AIRPORT ? null : layover.sector;
  const away = duties.find((d) => d.date === date && (d.kind === 'standby' || d.kind === 'reserve') && d.sector);
  if (away) return away.sector;
  // Flights that left today or landed today: where the last one ends.
  const flights = duties
    .filter((d) => d.kind === 'flight' && d.sector && (d.date === date || d.arriveDate === date))
    .sort((a, b) => (a.arriveDate ?? a.date).localeCompare(b.arriveDate ?? b.date) || (a.departTime ?? '').localeCompare(b.departTime ?? ''));
  const last = flights.at(-1);
  const to = last?.sector?.split('-')[1];
  return to && to !== BASE_AIRPORT ? to : null;
}
