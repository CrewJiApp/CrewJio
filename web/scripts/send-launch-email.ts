/**
 * One-off: email the waitlist that CrewJio is on the App Store.
 *
 *   npm run send:launch                          # dry run: counts who would get it, sends nothing
 *   npm run send:launch -- --test you@example.com   # sends ONE copy to that address, nothing else
 *   npm run send:launch -- --send --limit 5      # sends to the first 5 people
 *   npm run send:launch -- --send                # sends to everyone left
 *
 * Never emails anyone with unsubscribed_at set. Every person gets their own unsubscribe link.
 * Keeps a list of who has been emailed in web/.launch-email-sent.json (not committed), so running it
 * again only sends to people who have not had it. Reads keys from web/.env.local.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { sendAppStoreLaunch } from "../src/lib/send-app-store-launch";

config({ path: ".env.local" });

const LOG = ".launch-email-sent.json";
const args = process.argv.slice(2);
const send = args.includes("--send");
const testIndex = args.indexOf("--test");
const testTo = testIndex >= 0 ? args[testIndex + 1] : undefined;
const limitIndex = args.indexOf("--limit");
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : Infinity;

if (testIndex >= 0 && (!testTo || !/^\S+@\S+\.\S+$/.test(testTo))) {
  console.error("--test needs an email address, like: npm run send:launch -- --test you@example.com");
  process.exit(1);
}
if (limitIndex >= 0 && !(limit > 0)) {
  console.error("--limit needs a number above 0.");
  process.exit(1);
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} in web/.env.local`);
  return v;
}
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://crewjio.com").replace(/\/$/, "");
const mask = (e: string) => e.replace(/^(.).*(@.*)$/, "$1***$2");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (testTo) {
    await sendAppStoreLaunch({
      to: testTo,
      firstName: "Nick",
      resendApiKey: env("RESEND_API_KEY"),
      unsubscribeSecret: env("UNSUBSCRIBE_SECRET"),
      siteUrl,
    });
    console.log(`Sent one test email to ${testTo}. Nobody else was emailed.`);
    return;
  }

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data, error } = await db.from("waitlist").select("email, first_name, unsubscribed_at").is("unsubscribed_at", null).order("created_at");
  if (error) throw new Error(error.message);

  const already = new Set<string>(existsSync(LOG) ? (JSON.parse(readFileSync(LOG, "utf8")) as string[]) : []);
  const seen = new Set<string>();
  const todo: { email: string; firstName: string }[] = [];
  for (const row of data ?? []) {
    const email = String(row.email).trim().toLowerCase();
    if (!email || seen.has(email) || already.has(email)) continue;
    seen.add(email);
    todo.push({ email, firstName: (row.first_name as string | null)?.trim() || "there" });
  }
  const batch = todo.slice(0, limit);

  console.log(`On the waitlist and not unsubscribed: ${(data ?? []).length}`);
  console.log(`Already emailed this launch message: ${already.size}`);
  console.log(`Left to email: ${todo.length}${batch.length < todo.length ? ` (this run: ${batch.length})` : ""}`);
  if (!send) {
    console.log("First few:", batch.slice(0, 5).map((r) => `${r.firstName} <${mask(r.email)}>`).join(", ") || "(nobody)");
    console.log("\nDry run: nothing was sent. Add --send to send.");
    return;
  }

  const resendApiKey = env("RESEND_API_KEY");
  const unsubscribeSecret = env("UNSUBSCRIBE_SECRET");
  let sent = 0;
  let failed = 0;
  for (const r of batch) {
    try {
      await sendAppStoreLaunch({
        to: r.email,
        firstName: r.firstName,
        resendApiKey,
        unsubscribeSecret,
        siteUrl,
        idempotencyKey: `app-store-launch-${createHash("sha256").update(r.email).digest("hex").slice(0, 24)}`,
      });
      already.add(r.email);
      writeFileSync(LOG, JSON.stringify([...already]));
      sent++;
    } catch (e) {
      failed++;
      console.error(`Failed for ${mask(r.email)}: ${e instanceof Error ? e.message : e}`);
    }
    await sleep(600); // Resend allows about 2 emails a second
  }
  console.log(`\nDone. Sent ${sent}, failed ${failed}. Run it again to retry the failed ones.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
