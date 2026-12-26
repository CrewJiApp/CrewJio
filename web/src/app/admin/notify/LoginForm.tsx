"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LoginForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
      if (res.ok) return router.refresh();
      setError(
        res.status === 401 ? "That password is not right."
        : res.status === 429 ? "Too many tries. Wait 10 minutes, then try again."
        : "Owner sign-in is not set up yet. Add ADMIN_PASSWORD and ANNOUNCE_SECRET in Vercel, then redeploy.",
      );
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-[26rem] flex-col justify-center px-5 py-16">
      <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-amber">CrewJio · Owner</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">Sign in</h1>
      <p className="mt-3 leading-relaxed text-muted">Send notifications to the crew who switched on News, and see what has gone out.</p>

      {configured ? (
        <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "login-error" : undefined}
              className="min-h-12 rounded-xl bg-card px-4 text-cloud ring-1 ring-line placeholder:text-faint"
            />
          </label>
          {error ? <p id="login-error" role="alert" className="text-danger">{error}</p> : null}
          <button
            type="submit"
            disabled={busy || password.length === 0}
            className="min-h-12 rounded-full bg-amber px-6 font-semibold text-on-amber transition-transform duration-500 ease-fluid active:scale-[0.97] disabled:opacity-60"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      ) : (
        <p role="alert" className="mt-8 rounded-xl bg-card p-4 leading-relaxed text-muted ring-1 ring-line">
          Owner sign-in is not set up yet. In Vercel, add <span className="font-mono text-cloud">ADMIN_PASSWORD</span> (12 or more characters) and{" "}
          <span className="font-mono text-cloud">ANNOUNCE_SECRET</span>, then redeploy.
        </p>
      )}
    </main>
  );
}
