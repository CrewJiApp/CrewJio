// The person's own work and busy tags (Gym, Dinner, Study...), kept on this phone only.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TAGS_KEY = 'crewjio.busy.tags.v1';
export const MAX_SAVED_TAGS = 8;

export async function loadSavedTags(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(TAGS_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string').slice(0, MAX_SAVED_TAGS) : [];
  } catch {
    return [];
  }
}
