"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Item = {
  id: string;
  title: string;
  body: string;
  send_at: string;
  status: "scheduled" | "sending" | "sent" | "cancelled" | "failed";
  sent_count: number | null;
  failed_count: number | null;
};
type Result = { ok: boolean; status: number; data: Record<string, unknown> };
type Notice = { ok: boolean; text: string };

const TITLE_MAX = 60;
const BODY_MAX = 178;
const SGT = "Asia/Singapore";

const field = "min-h-12 w-full rounded-xl bg-night px-4 text-cloud ring-1 ring-line placeholder:text-faint";
const btn = "min-h-12 rounded-full px-6 font-semibold transition-transform duration-500 ease-fluid active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";

async function call(payload: Record<string, unknown>): Promise<Result> {
  try {
    const res = await fetch("/api/admin/notify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

function explain(r: Result): string {
  if (r.status === 0) return "Could not reach the server. Check your connection and try again.";
  if (r.status === 401) return "Your session ended. Sign in again.";
  if (r.status === 429) return "Too many requests. Wait a minute, then try again.";
  if (r.data.error === "bad_time") return "Pick a time between 2 minutes and 90 days from now.";
  if (r.data.error === "not_set_up") return "Notifications are not set up on the server yet. Check ANNOUNCE_SECRET in Vercel and Supabase.";
  if (typeof r.data.hint === "string") return r.data.hint;
  return `Something went wrong (${String(r.data.error ?? r.status)}). Try again.`;
}

/** Singapore time, "Thu 7 Jan, 19:00". */
function sgt(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-SG", { timeZone: SGT, weekday: "short", day: "numeric", month: "short" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: SGT, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${day}, ${time}`;
}

/** "2027-01-07T19:00" typed as Singapore time becomes the exact moment. */
function fromSgtInput(value: string): Date {
  return new Date(`${value}:00+08:00`);
}

/** Now plus some minutes, as a Singapore-time value for the date field. */
function sgtInputIn(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60_000 + 8 * 3_600_000);
  return d.toISOString().slice(0, 16);
}

/** Today (or tomorrow if it has passed) at hh:mm Singapore time. */
function nextSgt(hour: number, dayOffset = 0): string {
  const base = new Date(Date.now() + 8 * 3_600_000);
  const day = base.toISOString().slice(0, 10);
  let candidate = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  candidate = new Date(candidate.getTime() + dayOffset * 86_400_000);
  if (dayOffset === 0 && candidate.getTime() <= base.getTime() + 5 * 60_000) candidate = new Date(candidate.getTime() + 86_400_000);
  return candidate.toISOString().slice(0, 16);
}

const STATUS: Record<Item["status"], { label: string; tone: string }> = {
  scheduled: { label: "Scheduled", tone: "bg-amber/15 text-amber" },
  sending: { label: "Sending", tone: "bg-amber/15 text-amber" },
  sent: { label: "Sent", tone: "bg-teal/15 text-teal" },
  cancelled: { label: "Cancelled", tone: "bg-white/10 text-muted" },
  failed: { label: "Failed", tone: "bg-danger/15 text-danger" },
};

export function NotifyBoard() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"now" | "later">("now");
  const [when, setWhen] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const ready = title.trim().length > 0 && body.trim().length > 0;

  const refresh = useCallback(async () => {
    const r = await call({ action: "list" });
    if (r.status === 401) return router.refresh();
    if (r.ok) {
      setItems(r.data.items as Item[]);
      setListError(null);
    } else setListError(explain(r));
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the list once the board opens
    void refresh();
  }, [refresh]);

  // While something is waiting to go out, look again every 30 seconds.
  const waiting = items?.some((i) => i.status === "scheduled" || i.status === "sending") ?? false;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  async function act(payload: Record<string, unknown>, done: (d: Record<string, unknown>) => string) {
    setBusy(true);
    setNotice(null);
    const r = await call(payload);
    setBusy(false);
    if (r.status === 401) return router.refresh();
    setNotice(r.ok ? { ok: true, text: done(r.data) } : { ok: false, text: explain(r) });
    return r;
  }

  const count = () => act({ action: "send", title, body, dryRun: true }, (d) => `${String(d.wouldSendTo)} ${Number(d.wouldSendTo) === 1 ? "phone has" : "phones have"} News switched on. Nothing was sent.`);

  const test = () =>
    act({ action: "test", title, body, email }, (d) => (Number(d.sent) > 0 ? `Test sent to ${String(d.sent)} of your phones.` : String(d.hint ?? "No phone is registered for that email.")));

  async function submit() {
    if (mode === "now") {
      if (!window.confirm("Send this now to everyone who has News switched on?")) return;
      const r = await act({ action: "send", title, body }, (d) => `Sent to ${String(d.sent)} ${Number(d.sent) === 1 ? "phone" : "phones"}${Number(d.failed) ? `, ${String(d.failed)} failed` : ""}.`);
      if (r?.ok) {
        setTitle("");
        setBody("");
        void refresh();
      }
      return;
    }
    const date = fromSgtInput(when);
    if (!when || Number.isNaN(date.getTime())) return setNotice({ ok: false, text: "Pick a date and time first." });
    if (!window.confirm(`Schedule this for ${sgt(date.toISOString())} Singapore time?`)) return;
    const r = await act({ action: "send", title, body, sendAt: date.toISOString() }, () => `Scheduled for ${sgt(date.toISOString())} Singapore time.`);
    if (r?.ok) {
      setTitle("");
      setBody("");
      setWhen("");
      void refresh();
    }
  }

  async function cancel(item: Item) {
    if (!window.confirm(`Cancel "${item.title}"?`)) return;
    await act({ action: "cancel", id: item.id }, () => "Cancelled.");
    void refresh();
  }

  async function signOut() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  const upcoming = (items ?? []).filter((i) => i.status === "scheduled" || i.status === "sending").sort((a, b) => a.send_at.localeCompare(b.send_at));
  const past = (items ?? []).filter((i) => i.status !== "scheduled" && i.status !== "sending");

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[68rem] px-5 py-10 sm:py-14">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-amber">CrewJio · Owner</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Notifications</h1>
        </div>
        <button type="button" onClick={signOut} className="min-h-11 px-2 text-sm font-semibold text-muted underline underline-offset-4 hover:text-cloud">
          Sign out
        </button>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        {/* Compose */}
        <section aria-labelledby="compose" className="flex flex-col gap-5 rounded-[1.75rem] bg-card p-6 ring-1 ring-white/[0.06]">
          <h2 id="compose" className="text-lg font-bold">Write a message</h2>

          <label className="flex flex-col gap-2">
            <span className="flex justify-between text-sm text-muted"><span>Title</span><span className="font-mono">{title.length}/{TITLE_MAX}</span></span>
            <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="CrewJio 1.0.3 is out" className={field} />
          </label>
          <label className="flex flex-col gap-2">
            <span className="flex justify-between text-sm text-muted"><span>Message</span><span className="font-mono">{body.length}/{BODY_MAX}</span></span>
            <textarea value={body} maxLength={BODY_MAX} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Your roster now works offline. Update in the App Store." className={`${field} py-3`} />
          </label>

          {/* What it will look like on a locked phone */}
          <div aria-label="Preview on a locked phone" className="rounded-2xl bg-gradient-to-b from-[#1b2b4a] to-night-deep p-4 ring-1 ring-line">
            <div className="rounded-[1.25rem] bg-white/[0.09] p-3.5 backdrop-blur">
              <div className="flex items-center gap-2 text-[0.7rem] uppercase tracking-wide text-muted">
                <span aria-hidden className="grid size-5 place-items-center rounded-md bg-amber font-mono text-[0.65rem] font-bold text-on-amber">C</span>
                <span>CrewJio</span>
                <span className="ml-auto normal-case">now</span>
              </div>
              <p className="mt-2 text-[0.95rem] font-semibold leading-snug">{title.trim() || "Your title"}</p>
              <p className="mt-0.5 text-[0.9rem] leading-snug text-cloud/80">{body.trim() || "Your message appears here."}</p>
            </div>
          </div>

          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">When to send</legend>
            <div className="grid grid-cols-2 gap-1 rounded-full bg-night p-1 ring-1 ring-line">
              {(["now", "later"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`min-h-11 rounded-full text-sm font-semibold transition-colors duration-300 ${mode === m ? "bg-card-raised text-cloud" : "text-muted hover:text-cloud"}`}
                >
                  {m === "now" ? "Send now" : "Schedule"}
                </button>
              ))}
            </div>
            {mode === "later" ? (
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Date and time (Singapore time)</span>
                  <input type="datetime-local" value={when} min={sgtInputIn(3)} onChange={(e) => setWhen(e.target.value)} className={field} />
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    ["Today 7 pm", nextSgt(19)],
                    ["Tomorrow 9 am", nextSgt(9, 1)],
                    ["Tomorrow 7 pm", nextSgt(19, 1)],
                  ].map(([label, value]) => (
                    <button key={label} type="button" onClick={() => setWhen(value!)} className="min-h-11 rounded-full bg-night px-4 text-sm text-cloud ring-1 ring-line hover:bg-card-raised">
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </fieldset>

          <button type="button" disabled={busy || !ready || (mode === "later" && !when)} onClick={submit} className={`${btn} bg-amber text-on-amber`}>
            {busy ? "Working…" : mode === "now" ? "Send now" : "Schedule message"}
          </button>

          <details className="group rounded-xl bg-night/60 ring-1 ring-line">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold text-muted">Check before sending</summary>
            <div className="flex flex-col gap-4 px-4 pb-4">
              <div className="flex flex-col gap-2">
                <button type="button" disabled={busy || !ready} onClick={count} className={`${btn} bg-card-raised text-cloud`}>See who would get it</button>
                <p className="text-sm text-faint">Counts the phones with News switched on. Sends nothing.</p>
              </div>
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Your CrewJio sign-in email</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={field} />
                </label>
                <button type="button" disabled={busy || !ready || !email} onClick={test} className={`${btn} bg-card-raised text-cloud`}>Send a test to me only</button>
              </div>
            </div>
          </details>

          {notice ? (
            <p role="status" className={`rounded-xl px-4 py-3 leading-snug ${notice.ok ? "bg-teal/15 text-teal" : "bg-danger/15 text-danger"}`}>{notice.text}</p>
          ) : null}
        </section>

        {/* Board */}
        <section aria-labelledby="board" className="flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <h2 id="board" className="text-lg font-bold">What is going out</h2>
            <button type="button" onClick={() => void refresh()} className="min-h-11 px-2 text-sm font-semibold text-muted underline underline-offset-4 hover:text-cloud">Refresh</button>
          </div>
          {listError ? <p role="alert" className="rounded-xl bg-danger/15 px-4 py-3 text-danger">{listError}</p> : null}

          <BoardGroup label="Coming up" empty="Nothing scheduled. Pick Schedule on the left to queue a message." items={items === null ? null : upcoming} onCancel={cancel} />
          <BoardGroup label="Already sent" empty="Nothing has been sent yet." items={items === null ? null : past} onCancel={cancel} />
          <p className="text-sm text-faint">Times are Singapore time. A scheduled message goes out within about a minute of its time. Only people who switched on News from CrewJio receive it.</p>
        </section>
      </div>
    </main>
  );
}

function BoardGroup({ label, empty, items, onCancel }: { label: string; empty: string; items: Item[] | null; onCancel: (i: Item) => void }) {
  return (
    <div>
      <h3 className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-faint">{label}</h3>
      {items === null ? (
        <div className="mt-3 h-20 animate-pulse rounded-2xl bg-card/60 motion-reduce:animate-none" aria-label="Loading" />
      ) : items.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-card/50 px-5 py-4 text-muted ring-1 ring-white/[0.05]">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
          {items.map((i) => (
            <li key={i.id} className="grid gap-x-5 gap-y-1 px-5 py-4 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]">
              <p className="font-mono text-sm font-bold tabular-nums text-amber">{sgt(i.send_at)}</p>
              <div className="min-w-0">
                <p className="font-semibold">{i.title}</p>
                <p className="break-words text-muted">{i.body}</p>
                {i.status === "scheduled" ? (
                  <button type="button" onClick={() => onCancel(i)} className="mt-1 min-h-11 text-sm font-semibold text-danger underline underline-offset-4">Cancel this message</button>
                ) : null}
              </div>
              <div className="flex items-start gap-2 sm:flex-col sm:items-end">
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS[i.status].tone}`}>{STATUS[i.status].label}</span>
                {i.status === "sent" ? <span className="font-mono text-xs text-faint">{i.sent_count ?? 0} sent{i.failed_count ? `, ${i.failed_count} failed` : ""}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
