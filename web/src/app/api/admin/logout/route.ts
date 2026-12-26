import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieOptions } from "@/lib/server/admin-session";

export async function POST() {
  (await cookies()).set(ADMIN_COOKIE, "", cookieOptions(0));
  return Response.json({ ok: true });
}
