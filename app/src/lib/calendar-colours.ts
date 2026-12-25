// The colours a person picks for their own roster calendar, one per kind of day. Saved on this
// phone only (like the together calendar's colours): nothing about it is sent anywhere, and
// nobody else sees it. A kind of day with no pick keeps the standard look.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TAG_KEY_PREFIX, tagKey, type ColourKey } from '@crewjio/shared';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { colors } from '@/theme';

export interface CellStyle {
  bg: string;
  fg: string;
  border: string;
}

/** The colours people can pick from. Every one is readable with dark text on top. */
export const CALENDAR_PALETTE = [
  { name: 'Amber', hex: '#F5B642' },
  { name: 'Coral', hex: '#FF8F7A' },
  { name: 'Pink', hex: '#F59BB8' },
  { name: 'Lavender', hex: '#C9B6FF' },
  { name: 'Sky', hex: '#7DB8FF' },
  { name: 'Teal', hex: '#4FD1C5' },
  { name: 'Lime', hex: '#B5E36B' },
  { name: 'Sand', hex: '#E8D9B0' },
  { name: 'Silver', hex: '#C9D1DE' },
] as const;

/** What each kind of day looks like until the person picks a colour. */
export const DEFAULT_CELL: Record<ColourKey, CellStyle> = {
  flight: { bg: colors.amber, fg: colors.onAmber, border: colors.amber },
  training: { bg: colors.lavender, fg: colors.onCloud, border: colors.lavender },
  standby: { bg: '#5B6782', fg: colors.cloud, border: '#5B6782' },
  annual_leave: { bg: '#173B3E', fg: colors.teal, border: colors.teal },
  holiday: { bg: '#173B3E', fg: colors.teal, border: colors.teal },
  reservist: { bg: '#173B3E', fg: colors.teal, border: colors.teal },
  busy: { bg: '#2B3550', fg: colors.cloud, border: '#3A4766' },
  off: { bg: 'transparent', fg: colors.cloud, border: colors.border },
};

export const COLOUR_LABELS: Record<ColourKey, string> = {
  flight: 'Flights and layovers',
  training: 'Training, sim, ground school',
  standby: 'Standby and reserve',
  annual_leave: 'Annual leave (AL)',
  holiday: 'Holiday (HOL)',
  reservist: 'Reservist (NS)',
  busy: 'Busy and work',
  off: 'Days off',
};

/** A pick is for a kind of day (ColourKey) or for one work or busy tag ("tag:gym"). */
export type ColourPicks = Partial<Record<string, string>>;

const MAX_TAG_PICKS = 30;
const MAX_PICK_KEY = TAG_KEY_PREFIX.length + 30;

const validHex = (hex: unknown): hex is string => typeof hex === 'string' && CALENDAR_PALETTE.some((c) => c.hex === hex);

/**
 * The look of a cell for a kind of day: the person's pick if they made one, else the standard look.
 * A work or busy day can also have its own pick for its tag (Working, Gym...), which wins over the
 * colour for all busy days.
 */
export function cellStyle(key: ColourKey, picks: ColourPicks, tag?: string | null): CellStyle {
  const hex = (key === 'busy' && tag ? picks[tagKey(tag)] : undefined) ?? picks[key];
  if (!validHex(hex)) return DEFAULT_CELL[key];
  return { bg: hex, fg: colors.onAmber, border: hex };
}

/** Keeps only valid picks from whatever was saved, so a damaged value can never break the calendar. */
export function readPicks(raw: unknown): ColourPicks {
  const out: ColourPicks = {};
  if (!raw || typeof raw !== 'object') return out;
  let tags = 0;
  for (const [key, hex] of Object.entries(raw as Record<string, unknown>)) {
    if (!validHex(hex)) continue;
    if (key in DEFAULT_CELL) out[key] = hex;
    else if (key.startsWith(TAG_KEY_PREFIX) && key.length > TAG_KEY_PREFIX.length && key.length <= MAX_PICK_KEY && tags < MAX_TAG_PICKS) {
      out[key] = hex;
      tags++;
    }
  }
  return out;
}

const KEY = 'crewjio.calendar.colours.v1';
let picks: ColourPicks = {};
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (!v) return;
      picks = readPicks(JSON.parse(v));
      emit();
    })
    .catch(() => {});
}

function save(next: ColourPicks) {
  picks = next;
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

/** The person's colour picks, kept in step everywhere the calendar colours show. */
export function useCalendarColours() {
  useEffect(load, []);
  const current = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => picks,
    () => picks,
  );
  const pick = useCallback((key: string, hex: string | null) => {
    const next = { ...picks };
    if (hex) next[key] = hex;
    else delete next[key];
    save(next);
  }, []);
  const reset = useCallback(() => save({}), []);
  return { picks: current, pick, reset };
}
