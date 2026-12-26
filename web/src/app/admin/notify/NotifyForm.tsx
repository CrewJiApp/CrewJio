"use client";

import { useState } from "react";

type Item = { id: string; title: string; body: string; send_at: string; status: string; sent_count: number | null; failed_count: number | null };

const field = "min-h-12 w-full rounded-xl bg-night px-4 text-cloud ring-1 ring-line placeholder:text-faint";
const button = "min-h-12 rounded-full px-6 font-semibold transition-transform duration-500 ease-fluid active:scale-[0.97] disabled:opacity-60";

async function call(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  try {
    const res = await fetch("/api/admin/notify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, data: {} };
  }
}

function explain(status: number, data: Record<string, unknown>): string {
  if (status === 401) return "That secret is not right.";
  if (status === 429) return "Too many tries. Wait ten minutes.";
  if (status === 0) return "Could not reach the server. Check your connection.";
  if (data.hint) return String(data.hint);
  return `Something went wrong (${String(data.error ?? status)}).`;
}

export function NotifyForm() {
  const [secret, setSecret] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [email, setEmail] = useState("");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);

  const ready = secret.length > 0 && title.trim().length > 0 && title.length <= 60 && body.trim().length > 0 && body.length <= 178;

  async function run(label: string, payload: Record<string, unknown>, done: (data: Record<string, unknown>) => string) {
    setBusy(true);
    setMessage(null);
    const r = await call({ secret, ...payload });
    setBusy(false);
    setMessage(r.ok ? { ok: true, text: done(r.data) } : { ok: false, text: `${label}: ${explain(r.status, r.data)}` });
    return r;
  }

  async function count() {
    await run("Count", { action: "send", title, body, dryRun: true }, (d) => `${String(d.wouldSendTo)} phones have News from CrewJio switched on. Nothing was sent.`);
  }
  async function test() {
    await run("Test", { action: "test", title, body, email }, (d) => (Number(d.sent) > 0 ? `Sent to ${String(d.sent)} of your phones.` : String(d.hint ?? "No phone found for that email.")));
  }
  async function sendNow() {
    if (!window.confirm("Send this to everyone who has News from CrewJio switched on, right now?")) return;
    await run("Send", { action: "send", title, body }, (d) => `Sent to ${String(d.sent)} phones${Number(d.failed) ? `, ${String(d.failed)} failed` : ""}.`);
  }
  async function schedule() {
    const date = new Date(when);
    if (!when || Number.isNaN(date.getTime())) return setMessage({ ok: false, text: "Pick a date and time first." });
    if (!window.confirm(`Schedule this for ${date.toLocaleString()}?`)) return;
    const r = await run("Schedule", { action: "send", title, body, sendAt: date.toISOString() }, () => `Scheduled for ${date.toLocaleString()}.`);
    if (r.ok) void refresh();
  }
  async function refresh() {
    const r = await call({ secret, action: "list" });
    if (r.ok) setItems(r.data.items as Item[]);
    else setMessage({ ok: false, text: `List: ${explain(r.status, r.data)}` });
  }
  async function cancel(id: string) {
    const r = await call({ secret, action: "cancel", id });
    setMessage(r.ok ? { ok: true, text: "Cancelled." } : { ok: false, text: explain(r.status, r.data) });
    void refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Notifications</h1>
        <p className="mt-2 leading-relaxed text-muted">
          Send a short message to everyone who switched on News from CrewJio in the app, now or at a set time. Keep it about the app, never about anyone&apos;s roster.
        </p>
      </div>

      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Your announce secret (not saved anywhere)</span>
        <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} className={field} />
      </label>

      <div className="flex flex-col gap-4 rounded-[1.5rem] bg-card p-6">
        <label className="flex flex-col gap-2">
          <span className="flex justify-between text-sm text-muted"><span>Title</span><span>{title.length}/60</span></span>
          <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="CrewJio 1.0.3 is out" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="flex justify-between text-sm text-muted"><span>Message</span><span>{body.length}/178</span></span>
          <textarea value={body} maxLength={178} rows={3} onChange={(e) => setBody(e.target.value)} placeholder="Your roster now works offline. Update in the App Store." className={`${field} py-3`} />
        </label>

        <div className="rounded-xl bg-night p-4 ring-1 ring-line" aria-label="Preview">
          <p className="text-xs uppercase tracking-wide text-faint">Preview</p>
          <p className="mt-1 font-semibold">{title || "Title"}</p>
          <p className="text-muted">{body || "Message"}</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy || !ready} onClick={count} className={`${button} bg-card-raised text-cloud`}>Count who gets it</button>
          <button type="button" disabled={busy || !ready} onClick={sendNow} className={`${button} bg-amber text-on-amber`}>Send now</button>
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Send later (your computer&apos;s time zone)</span>
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={field} />
          </label>
          <div><button type="button" disabled={busy || !ready || !when} onClick={schedule} className={`${button} bg-teal text-on-amber`}>Schedule it</button></div>
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Test on yourself first: the email you sign in to CrewJio with</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={field} />
          </label>
          <div><button type="button" disabled={busy || !ready || !email} onClick={test} className={`${button} bg-card-raised text-cloud`}>Send a test to me only</button></div>
        </div>
      </div>

      {message ? (
        <p role="status" className={`rounded-xl px-4 py-3 ${message.ok ? "bg-teal/15 text-teal" : "bg-danger/15 text-danger"}`}>{message.text}</p>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Scheduled and sent</h2>
          <button type="button" disabled={busy || !secret} onClick={refresh} className={`${button} bg-card-raised text-cloud`}>Refresh</button>
        </div>
        {items === null ? <p className="text-muted">Tap Refresh to see them.</p> : items.length === 0 ? <p className="text-muted">Nothing yet.</p> : (
          <ul className="flex flex-col gap-3">
            {items.map((i) => (
              <li key={i.id} className="rounded-xl bg-card p-4">
                <p className="font-semibold">{i.title}</p>
                <p className="text-muted">{i.body}</p>
                <p className="mt-2 text-sm text-faint">
                  {new Date(i.send_at).toLocaleString()} · {i.status}
                  {i.status === "sent" ? ` · ${i.sent_count ?? 0} sent` : ""}
                </p>
                {i.status === "scheduled" ? <button type="button" onClick={() => cancel(i.id)} className="mt-2 min-h-11 text-sm font-semibold text-danger underline underline-offset-4">Cancel</button> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
