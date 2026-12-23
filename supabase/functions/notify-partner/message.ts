// The words of a partner notification. Built only from the sender's first name and the kind of
// event, never from roster data: a notification can show on a lock screen, so it must say nothing
// about flights, places or times. The partner opens the app to see the details, where the usual
// sharing rules apply.

export type PartnerEvent = 'flight_changed' | 'partner_connected';
export const CHANGE_KINDS = ['delayed', 'aog', 'cancelled', 'rerouted', 'swapped', 'other'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

const CHANGE_WORDS: Record<ChangeKind, string> = {
  delayed: 'has a delayed flight',
  aog: 'is stuck with an aircraft problem',
  cancelled: 'has a cancelled flight',
  rerouted: 'has a re-routed flight',
  swapped: 'has a swapped flight',
  other: 'has a roster change',
};

/** First name only, plain letters, at most 20 characters; "Your partner" when there is nothing usable. */
export function firstName(displayName: unknown): string {
  const first = String(displayName ?? '').trim().split(/\s+/)[0] ?? '';
  const clean = first.replace(/[^\p{L}\p{M}'’-]/gu, '').slice(0, 20);
  return clean || 'Your partner';
}

export function partnerMessage(event: PartnerEvent, name: string, change?: ChangeKind): { title: string; body: string } {
  if (event === 'partner_connected') return { title: 'CrewJio', body: `${name} connected with you as partners.` };
  return { title: 'CrewJio', body: `${name} ${CHANGE_WORDS[change ?? 'other']}. Open CrewJio to see the updated days.` };
}

export function isChangeKind(v: unknown): v is ChangeKind {
  return typeof v === 'string' && (CHANGE_KINDS as readonly string[]).includes(v);
}
