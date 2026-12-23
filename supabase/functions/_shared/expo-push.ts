// Sends push notifications through Expo's push service. Used by notify-partner and announce.
// Never logs message text or tokens. Returns the tokens Expo says no longer exist, so the caller
// can delete them.
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;

export async function sendPush(messages: PushMessage[]): Promise<{ sent: number; failed: number; deadTokens: string[] }> {
  let sent = 0;
  let failed = 0;
  const deadTokens: string[] = [];
  for (let i = 0; i < messages.length; i += CHUNK) {
    const chunk = messages.slice(i, i + CHUNK);
    try {
      const res = await fetch(EXPO_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(chunk.map((m) => ({ ...m, sound: 'default' }))),
      });
      if (!res.ok) {
        console.error('[push] Expo answered', res.status);
        failed += chunk.length;
        continue;
      }
      const { data } = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      (data ?? []).forEach((ticket, n) => {
        if (ticket.status === 'ok') sent++;
        else {
          failed++;
          if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(chunk[n]!.to);
        }
      });
    } catch (e) {
      console.error('[push] could not reach Expo:', e instanceof Error ? e.name : 'error');
      failed += chunk.length;
    }
  }
  return { sent, failed, deadTokens };
}
