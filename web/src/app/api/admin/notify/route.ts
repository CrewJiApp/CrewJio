import type { NextRequest } from "next/server";
import { clientIp, isRateLimited } from "@/lib/server/rate-limit";

// Owner-only. Passes a notification request on to the `announce` Edge Function together with the
// secret the owner typed on /admin/notify. The secret is never stored or logged here: the Edge
// Function checks it, so a wrong secret simply gets a 401 back. Wrong guesses are rate limited.
const ACTIONS = new Set(["send", "test", "list", "cancel"]);

export async function POST(request: NextRequest) {
  if (isRateLimited(`admin-notify:${clientIp(request)}`)) {
    return Response.json({ error: "slow_down" }, { status: 429 });
  }
  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  if (!supabaseUrl) return Response.json({ error: "not_set_up" }, { status: 500 });

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const { secret, ...rest } = payload;
  const action = rest.action === undefined ? "send" : rest.action;
  if (typeof secret !== "string" || !secret || typeof action !== "string" || !ACTIONS.has(action)) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/announce`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ ...rest, action }),
    });
    const data = (await res.json().catch(() => ({ error: "bad_answer" }))) as Record<string, unknown>;
    return Response.json(data, { status: res.status });
  } catch {
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
}
