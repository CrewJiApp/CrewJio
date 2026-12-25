import { describe, expect, it } from 'vitest';
import { parseOfflineSession, type Profile } from '../src';

const id = '4eeacc29-fe3c-421b-b685-06ca54e0a5ca';
const profile: Profile = { id, displayName: 'Megs', role: 'pilot', airline: 'SIA', rank: 'first_officer' as Profile['rank'], fleets: [], jclTrained: false, openToSwaps: false };

describe('the sign-in the phone remembers for offline use', () => {
  it('reads back what was saved', () => {
    const saved = JSON.parse(JSON.stringify({ user: { id, suggestedName: 'Megs' }, profile }));
    expect(parseOfflineSession(saved)).toEqual({ user: { id, suggestedName: 'Megs' }, profile });
  });

  it('keeps the person signed in even when onboarding was not finished (no profile)', () => {
    expect(parseOfflineSession({ user: { id, suggestedName: '' }, profile: null })).toEqual({ user: { id, suggestedName: '' }, profile: null });
  });

  it('ignores anything damaged or foreign', () => {
    expect(parseOfflineSession(null)).toBeNull();
    expect(parseOfflineSession('x')).toBeNull();
    expect(parseOfflineSession({ user: { id: 'not-an-id' } })).toBeNull();
    expect(parseOfflineSession({ user: { id }, profile: { ...profile, id: '11111111-1111-4111-8111-111111111111' } })?.profile).toBeNull();
    expect(parseOfflineSession({ user: { id }, profile: { ...profile, role: 'admin' } })?.profile).toBeNull();
  });

  it('never carries a token, even if one was saved next to it', () => {
    const out = parseOfflineSession({ user: { id, suggestedName: 'A', access_token: 'secret' }, profile: null, access_token: 'secret' });
    expect(JSON.stringify(out)).not.toMatch(/secret/);
  });
});
