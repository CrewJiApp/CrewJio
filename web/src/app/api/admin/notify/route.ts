import type { NextRequest } from "next/server";
import { announceSecret, isSignedIn } from "@/lib/server/admin-session";
import { clientIp, isRateLimited } from "@/lib/server/rate-limit";

// Owner only. Needs the sign-in cookie from /admin/notify. Passes the request on to the `announce`
// Edge Function with the announce secret, which only ever lives on the server. The cookie is
// SameSite=Strict and the body must be JSON, so another website cannot make a signed-in owner send
// anything.
const ACTIONS = new Set(["send", "test", "list", "cancel"]);

export async function POST(request: NextRequest) {
  if (!(await isSignedIn())) return Response.json({ error: "signed_out" }, { status: 401 });
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "bad_request" }, { status: 415 });
  if (isRateLimited(`admin-notify:${clientIp(request)}`, undefined, 60)) return Response.json({ error: "slow_down" }, { status: 429 });

  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const secret = announceSecret();
  if (!supabaseUrl || !secret) return Response.json({ error: "not_set_up" }, { status: 500 });

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const action = payload.action === undefined ? "send" : payload.action;
  if (typeof action !== "string" || !ACTIONS.has(action)) return Response.json({ error: "bad_request" }, { status: 400 });

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/announce`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
      body: JSON.stringify({ ...payload, action }),
    });
    const data = (await res.json().catch(() => ({ error: "bad_answer" }))) as Record<string, unknown>;
    return Response.json(data, { status: res.status === 401 ? 502 : res.status });
  } catch {
    return Response.json({ error: "unreachable" }, { status: 502 });
  }
}
