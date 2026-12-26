// Where the signed-in user's data lives. With Supabase keys: the real database, protected by
// row-level security. Without keys: demo mode, stored only on this phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  dutyToRow,
  isOfflineError,
  mergeRoster,
  parseRosterCache,
  readRoster,
  type RosterCache,
  holidayToRow,
  profileToRow,
  rowToDuty,
  rowToHoliday,
  rowToProfile,
  type Duty,
  type DutyRow,
  type Holiday,
  type HolidayRow,
  type IsoDate,
  type NewDuty,
  type NewHoliday,
  type Profile,
  type ProfileRow,
} from '@crewjio/shared';

import { supabase } from '@/lib/supabase';

export interface Roster {
  duties: Duty[];
  holidays: Holiday[];
  /** True when there was no connection and this is the roster saved on the phone from the last time online. */
  offline?: boolean;
}

// The person's own roster, kept on this phone for flights with no Wi-Fi. Replaced by fresh data whenever
// the app is online, and removed when they sign out (see clearRosterCache).
const ROSTER_CACHE_KEY = 'crewjio.roster.cache.v1';
let cacheWrites: Promise<void> = Promise.resolve();

async function readRosterCache(): Promise<RosterCache | null> {
  try {
    const raw = await AsyncStorage.getItem(ROSTER_CACHE_KEY);
    return raw ? parseRosterCache(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** One write at a time, so two screens loading together cannot overwrite each other. */
function saveToRosterCache(userId: string, from: IsoDate, to: IsoDate, fresh: Roster): void {
  cacheWrites = cacheWrites
    .then(async () => {
      const merged = mergeRoster(await readRosterCache(), userId, from, to, fresh, new Date());
      await AsyncStorage.setItem(ROSTER_CACHE_KEY, JSON.stringify(merged));
    })
    .catch(() => {});
}

export async function clearRosterCache(): Promise<void> {
  await cacheWrites.catch(() => {});
  await AsyncStorage.removeItem(ROSTER_CACHE_KEY).catch(() => {});
}

export interface Backend {
  mode: 'supabase' | 'demo';
  loadProfile(userId: string): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
  /** Duties and leave overlapping from..to (inclusive). */
  loadRoster(userId: string, from: IsoDate, to: IsoDate): Promise<Roster>;
  addDuties(userId: string, duties: NewDuty[]): Promise<void>;
  addHoliday(userId: string, holiday: NewHoliday): Promise<void>;
  /** Saves a new version of one duty (flight changes, confirming a day). */
  updateDuty(id: string, duty: NewDuty): Promise<void>;
  deleteDuty(id: string): Promise<void>;
  deleteHoliday(id: string): Promise<void>;
  /** Replaces every duty on the days from..to with `duties` (screenshot import, after asking). Leave is untouched. */
  replaceDutiesInRange(userId: string, from: IsoDate, to: IsoDate, duties: NewDuty[]): Promise<void>;
  /** Replaces everything copied from the phone calendar between from..to with `duties`. */
  replaceCalendarDuties(userId: string, from: IsoDate, to: IsoDate, duties: NewDuty[]): Promise<void>;
}

const DUTY_COLUMNS =
  'id, user_id, duty_date, kind, category, code, friends_label, flight_number, sector, report_time, depart_time, arrive_time, arrive_date, note, source, needs_review';

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function supabaseBackend(): Backend {
  const db = supabase!;
  const loadOnline = async (userId: string, from: IsoDate, to: IsoDate): Promise<Roster> => {
    const [duties, holidays] = await Promise.all([
        db.from('duties').select(DUTY_COLUMNS).eq('user_id', userId).gte('duty_date', from).lte('duty_date', to).order('duty_date').order('created_at'),
        db.from('holidays').select('id, user_id, start_date, end_date, kind, note').eq('user_id', userId).lte('start_date', to).gte('end_date', from).order('start_date'),
      ]);
      fail(duties.error);
      fail(holidays.error);
      return {
        duties: (duties.data as (DutyRow & { id: string; user_id: string })[]).map(rowToDuty),
        holidays: (holidays.data as (HolidayRow & { id: string; user_id: string })[]).map(rowToHoliday),
      };
  };
  return {
    mode: 'supabase',
    async loadProfile(userId) {
      const { data, error } = await db.from('profiles').select('id, display_name, role, airline, rank, fleets, jcl_trained, open_to_swaps').eq('id', userId).maybeSingle();
      fail(error);
      return data ? rowToProfile(data as ProfileRow) : null;
    },
    async saveProfile(profile) {
      const { id, ...fields } = profileToRow(profile);
      // Update first: the id column is not updatable, so an upsert would be refused.
      const { data, error } = await db.from('profiles').update(fields).eq('id', id).select('id');
      fail(error);
      if (data && data.length > 0) return;
      const { error: insertError } = await db.from('profiles').insert({ id, ...fields });
      fail(insertError);
    },
    async loadRoster(userId, from, to) {
      try {
        // A phone with Wi-Fi bars but no internet (on board) would wait a minute: give up after 10 seconds.
        const fresh = await Promise.race([loadOnline(userId, from, to), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Network request timed out')), 10_000))]);
        saveToRosterCache(userId, from, to, fresh);
        return fresh;
      } catch (e) {
        // No connection: show what this phone saved last time it was online. A refusal from the server still fails.
        const saved = isOfflineError(e) ? readRoster(await readRosterCache(), userId, from, to) : null;
        if (saved) return { ...saved, offline: true };
        throw e;
      }
    },
    async addDuties(_userId, duties) {
      const { error } = await db.from('duties').insert(duties.map(dutyToRow));
      fail(error);
    },
    async addHoliday(_userId, holiday) {
      const { error } = await db.from('holidays').insert(holidayToRow(holiday));
      fail(error);
    },
    async updateDuty(id, duty) {
      const { error } = await db.from('duties').update(dutyToRow(duty)).eq('id', id);
      fail(error);
    },
    async deleteDuty(id) {
      const { error } = await db.from('duties').delete().eq('id', id);
      fail(error);
    },
    async deleteHoliday(id) {
      const { error } = await db.from('holidays').delete().eq('id', id);
      fail(error);
    },
    async replaceDutiesInRange(userId, from, to, duties) {
      const { error } = await db.from('duties').delete().eq('user_id', userId).gte('duty_date', from).lte('duty_date', to);
      fail(error);
      if (duties.length === 0) return;
      const { error: insertError } = await db.from('duties').insert(duties.map(dutyToRow));
      fail(insertError);
    },
    async replaceCalendarDuties(userId, from, to, duties) {
      const { error } = await db.from('duties').delete().eq('user_id', userId).eq('source', 'calendar').gte('duty_date', from).lte('duty_date', to);
      fail(error);
      if (duties.length === 0) return;
      const { error: insertError } = await db.from('duties').insert(duties.map(dutyToRow));
      fail(insertError);
    },
  };
}

// Demo mode: one JSON document in AsyncStorage.
const DEMO_KEY = 'crewjio.demo.v1';
interface DemoData {
  profile: Profile | null;
  duties: Duty[];
  holidays: Holiday[];
}

async function readDemo(): Promise<DemoData> {
  try {
    const raw = await AsyncStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw) as DemoData;
  } catch {
    // Unreadable storage starts fresh.
  }
  return { profile: null, duties: [], holidays: [] };
}

async function writeDemo(data: DemoData): Promise<void> {
  await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(data));
}

let demoSeq = 0;
const demoId = () => `demo-${Date.now().toString(36)}-${(demoSeq++).toString(36)}`;

function demoBackend(): Backend {
  return {
    mode: 'demo',
    async loadProfile() {
      return (await readDemo()).profile;
    },
    async saveProfile(profile) {
      const data = await readDemo();
      await writeDemo({ ...data, profile });
    },
    async loadRoster(_userId, from, to) {
      const data = await readDemo();
      return {
        duties: data.duties.filter((d) => d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date)),
        holidays: data.holidays.filter((h) => h.startDate <= to && h.endDate >= from),
      };
    },
    async addDuties(userId, duties) {
      const data = await readDemo();
      await writeDemo({ ...data, duties: [...data.duties, ...duties.map((d) => ({ ...d, id: demoId(), userId }))] });
    },
    async addHoliday(userId, holiday) {
      const data = await readDemo();
      await writeDemo({ ...data, holidays: [...data.holidays, { ...holiday, id: demoId(), userId }] });
    },
    async updateDuty(id, duty) {
      const data = await readDemo();
      await writeDemo({ ...data, duties: data.duties.map((d) => (d.id === id ? { ...duty, id, userId: d.userId } : d)) });
    },
    async deleteDuty(id) {
      const data = await readDemo();
      await writeDemo({ ...data, duties: data.duties.filter((d) => d.id !== id) });
    },
    async deleteHoliday(id) {
      const data = await readDemo();
      await writeDemo({ ...data, holidays: data.holidays.filter((h) => h.id !== id) });
    },
    async replaceDutiesInRange(userId, from, to, duties) {
      const data = await readDemo();
      const kept = data.duties.filter((d) => !(d.date >= from && d.date <= to));
      await writeDemo({ ...data, duties: [...kept, ...duties.map((d) => ({ ...d, id: demoId(), userId }))] });
    },
    async replaceCalendarDuties(userId, from, to, duties) {
      const data = await readDemo();
      const kept = data.duties.filter((d) => !(d.source === 'calendar' && d.date >= from && d.date <= to));
      await writeDemo({ ...data, duties: [...kept, ...duties.map((d) => ({ ...d, id: demoId(), userId }))] });
    },
  };
}

export async function clearDemoData(): Promise<void> {
  await AsyncStorage.removeItem(DEMO_KEY);
}

export const backend: Backend = supabase ? supabaseBackend() : demoBackend();
