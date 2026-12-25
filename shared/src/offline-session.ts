// What the phone remembers about who is signed in, so the tools that need no internet (rest timer, world
// clock, get ready planner) still open at 35,000 feet. It holds the person's id and profile, never a token:
// without a connection nothing can be read from or sent to the server, and a rejected sign-in clears it.
import { AIRLINES, ROLES, type Profile } from './profile';

export interface OfflineSession {
  user: { id: string; suggestedName: string };
  profile: Profile | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads what was saved, or null when it is missing or damaged. Never throws. */
export function parseOfflineSession(raw: unknown): OfflineSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const { user, profile } = raw as { user?: unknown; profile?: unknown };
  if (!user || typeof user !== 'object') return null;
  const { id, suggestedName } = user as { id?: unknown; suggestedName?: unknown };
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  const name = typeof suggestedName === 'string' ? suggestedName.slice(0, 40) : '';
  if (profile === null || profile === undefined) return { user: { id, suggestedName: name }, profile: null };
  const p = profile as Partial<Profile>;
  const ok =
    p.id === id &&
    typeof p.displayName === 'string' &&
    ROLES.includes(p.role as never) &&
    AIRLINES.includes(p.airline as never) &&
    (p.rank === null || typeof p.rank === 'string') &&
    Array.isArray(p.fleets) &&
    typeof p.jclTrained === 'boolean' &&
    typeof p.openToSwaps === 'boolean';
  return { user: { id, suggestedName: name }, profile: ok ? (p as Profile) : null };
}
