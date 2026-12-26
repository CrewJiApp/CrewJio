import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, cookieOptions, makeSession, passwordMatches } from "@/lib/server/admin-session";
import { clientIp, isRateLimited } from "@/lib/server/rate-limit";

export async function POST(request: NextRequest) {
  if (!adminConfigured()) return Response.json({ error: "not_set_up" }, { status: 503 });
  if (isRateLimited(`admin-login:${clientIp(request)}`)) return Response.json({ error: "slow_down" }, { status: 429 });

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (!passwordMatches(password)) {
    await new Promise((r) => setTimeout(r, 700)); // slows guessing down
    return Response.json({ error: "wrong_password" }, { status: 401 });
  }
  const session = makeSession()!;
  (await cookies()).set(ADMIN_COOKIE, session.value, cookieOptions(session.maxAge));
  return Response.json({ ok: true });
}
