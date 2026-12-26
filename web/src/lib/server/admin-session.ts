import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";

// Owner sign-in for /admin. One password (ADMIN_PASSWORD, a Vercel server setting) gives a signed,
// HTTP-only cookie that lasts 8 hours. The cookie holds only its expiry time and a signature, so
// there is nothing to steal from it but the session itself. The announce secret (ANNOUNCE_SECRET)
// stays on the server: the page never sees it, and the owner no longer types it.

export const ADMIN_COOKIE = "crewjio_admin";
const SESSION_MS = 8 * 60 * 60 * 1000;

function settings(): { password: string; announce: string } | null {
  const password = process.env.ADMIN_PASSWORD ?? "";
  const announce = process.env.ANNOUNCE_SECRET ?? "";
  // A short password or secret is treated as "not set up", so a placeholder can never open the door.
  if (password.length < 12 || announce.length < 20) return null;
  return { password, announce };
}

export const adminConfigured = () => settings() !== null;
export const announceSecret = () => settings()?.announce ?? null;

function sign(expires: number, s: { password: string; announce: string }): string {
  const key = createHash("sha256").update(`admin-session:${s.announce}:${s.password}`).digest();
  return createHmac("sha256", key).update(String(expires)).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

export function passwordMatches(given: string): boolean {
  const s = settings();
  return !!s && same(given, s.password);
}

export function makeSession(now = Date.now()): { value: string; maxAge: number } | null {
  const s = settings();
  if (!s) return null;
  const expires = now + SESSION_MS;
  return { value: `${expires}.${sign(expires, s)}`, maxAge: SESSION_MS / 1000 };
}

export function sessionIsValid(value: string | undefined, now = Date.now()): boolean {
  const s = settings();
  if (!s || !value) return false;
  const [exp, sig] = value.split(".");
  const expires = Number(exp);
  if (!sig || !Number.isFinite(expires) || expires <= now || expires > now + SESSION_MS + 60_000) return false;
  return same(sig, sign(expires, s));
}

export async function isSignedIn(): Promise<boolean> {
  await connection(); // read at request time, never while prerendering
  return sessionIsValid((await cookies()).get(ADMIN_COOKIE)?.value);
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge,
});
