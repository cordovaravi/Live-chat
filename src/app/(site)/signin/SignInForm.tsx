"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

const NAMES = { google: "Google", discord: "Discord" } as const;

export function SignInForm({ providers, next }: { providers: ("google" | "discord")[]; next: string }) {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const after = `/onboarding?next=${encodeURIComponent(next)}`;

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setBusy(false);
    if (r.error) setErr(r.error.message ?? "Couldn't send the code");
    else setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await authClient.signIn.emailOtp({ email, otp });
    setBusy(false);
    if (r.error) setErr(r.error.message ?? "That code didn't work");
    else location.href = after;
  }

  return (
    <div className="space-y-4">
      {providers.map((p) => (
        <button
          key={p}
          className="btn-ghost w-full py-3"
          onClick={() => authClient.signIn.social({ provider: p, callbackURL: after })}
        >
          Continue with {NAMES[p]}
        </button>
      ))}
      {providers.length > 0 && <p className="text-center text-xs text-muted">or use your email</p>}
      {step === "email" ? (
        <form onSubmit={sendCode} className="space-y-3">
          <label className="block">
            <span className="label">Email</span>
            <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-sm">We sent a 6-digit code to <b>{email}</b>.</p>
          <label className="block">
            <span className="label">Code</span>
            <input
              className="input text-center text-lg tracking-[0.5em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button className="btn-primary w-full py-3" disabled={busy || otp.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
          <button type="button" className="w-full text-sm text-muted underline" onClick={() => setStep("email")}>Use a different email</button>
        </form>
      )}
      {err && <p className="text-sm text-yellow-300" role="alert">{err}</p>}
    </div>
  );
}
