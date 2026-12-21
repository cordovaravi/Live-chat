"use client";

import { useMemo, useState } from "react";
import type { Snapshot } from "@/lib/kyc/guard";
import { NAME_MATCH, nameMatchScore } from "@/lib/kyc/names";
import { checkAadhaar, checkPan, MAX_DOC_BYTES, maskAadhaar, normalizeAadhaar, normalizePan, panSurnameHint, type Inline } from "@/lib/kyc/validate";

type Full = Extract<Snapshot, { status: "draft" | "pending_review" | "approved" | "rejected" }>;
type Snap = Snapshot & { message?: string };

const STEPS = ["Before you start", "PAN", "Aadhaar", "Documents", "Submit"] as const;

async function call(path: string, body?: unknown, method = "POST"): Promise<Snap> {
  const res = await fetch(path, {
    method,
    headers: body instanceof FormData || body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

function Row({ c }: { c: Inline | null }) {
  if (!c) return null;
  const icon = c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✕";
  const color = c.level === "ok" ? "text-aqua" : c.level === "warn" ? "text-yellow-300" : "text-red-400";
  return (
    <p className={`mt-1 flex items-start gap-1.5 text-xs ${color}`} aria-live="polite">
      <span aria-hidden className="font-bold">{icon}</span>
      <span>{c.message}</span>
    </p>
  );
}

function firstStep(s: Snap): number {
  if (s.status === "none" || !("consent" in s) || !s.consent) return 0;
  if (!s.pan?.valid) return 1;
  if (!s.idRoute || (s.idRoute === "aadhaar" && !s.aadhaar?.verified)) return 2;
  const kinds = s.documents.map((d) => d.kind);
  if (!kinds.includes("pan_card") || (s.idRoute === "alternate_id" && !kinds.includes("alternate_id"))) return 3;
  return 4;
}

export function VerifyWizard({ initial, siteName, testMode }: { initial: Snapshot; siteName: string; testMode: boolean }) {
  const [snap, setSnap] = useState<Snap>(initial);
  const [step, setStep] = useState(() => firstStep(initial));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const full = snap.status === "none" ? null : (snap as Full);

  async function run(fn: () => Promise<Snap>, next?: number) {
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      const s = await fn();
      setSnap(s);
      if (s.message) setInfo(s.message);
      if (next !== undefined) setStep(next);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (full && full.status !== "draft") return <Outcome s={full} siteName={siteName} />;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">Verify your identity</h1>
        <p className="text-sm text-muted">
          Creators on {siteName} verify once before going live and getting paid. It takes about two minutes, and most creators are approved instantly.
        </p>
        {testMode && (
          <p className="mt-2 rounded-lg border border-yellow-300/40 bg-yellow-300/10 px-3 py-2 text-xs text-yellow-200">
            Test mode: no real checks are made. Any valid-looking PAN works, the Aadhaar OTP is 123456, and an Aadhaar ending in 9999 simulates a name mismatch.
          </p>
        )}
      </header>

      <ol className="flex gap-1 text-xs" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className="flex-1">
            <div className={`h-1.5 rounded-full ${i < step ? "bg-aqua" : i === step ? "bg-ember" : "bg-line"}`} />
            <span className={`mt-1 hidden sm:block ${i === step ? "text-text" : "text-muted"}`}>{label}</span>
          </li>
        ))}
      </ol>

      <section className="card p-5">
        {step === 0 && <Consent busy={busy} onAgree={() => run(() => call("/api/verify/consent", { agree: true }), 1)} />}
        {step === 1 && <PanStep snap={full} busy={busy} onSubmit={(b) => run(() => call("/api/verify/pan", b), 2)} onNext={() => setStep(2)} />}
        {step === 2 && (
          <AadhaarStep
            snap={full}
            busy={busy}
            onOtp={(aadhaar) => run(() => call("/api/verify/aadhaar/otp", { aadhaar }))}
            onConfirm={(otp) => run(() => call("/api/verify/aadhaar/confirm", { otp }))}
            onRoute={(route) => run(() => call("/api/verify/id-route", { route }))}
            onNext={() => setStep(3)}
          />
        )}
        {step === 3 && full && (
          <DocsStep
            snap={full}
            busy={busy}
            onUpload={(kind, file) => {
              const fd = new FormData();
              fd.set("kind", kind);
              fd.set("file", file);
              return run(() => call("/api/verify/documents", fd));
            }}
            onRemove={(kind) => run(() => call(`/api/verify/documents?kind=${kind}`, undefined, "DELETE"))}
            onNext={() => setStep(4)}
          />
        )}
        {step === 4 && full && <Review snap={full} busy={busy} onSubmit={() => run(() => call("/api/verify/submit"))} />}
        {err && <p className="mt-4 text-sm text-red-400" role="alert">{err}</p>}
        {info && !err && <p className="mt-4 text-sm text-aqua">{info}</p>}
      </section>

      {step > 0 && (
        <button className="text-sm text-muted underline" onClick={() => setStep(step - 1)} disabled={busy}>
          Back
        </button>
      )}
    </div>
  );
}

function Consent({ busy, onAgree }: { busy: boolean; onAgree: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <h2 className="text-lg font-bold">What we check and what we keep</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted">
        <li>Your <b className="text-text">PAN</b> is checked with the Income Tax database. It is needed for payouts and tax. We keep it encrypted.</li>
        <li>
          Your <b className="text-text">Aadhaar</b> is checked with a one-time password from UIDAI (offline e-KYC). We keep only the last 4 digits, your name, date of
          birth and state. We never store your full Aadhaar number, photo or address.
        </li>
        <li>Aadhaar is optional. You can upload another government photo ID instead; a person then checks it, which takes up to 2 working days.</li>
        <li>Document photos are encrypted and deleted 90 days after your verification is decided.</li>
      </ul>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={ok} onChange={(e) => setOk(e.target.checked)} />
        <span>
          I am 18 or older. I agree to share my PAN and, if I choose, my Aadhaar details to verify my identity for receiving payouts, as described above and in the{" "}
          <a className="underline" href="/privacy" target="_blank">privacy policy</a>.
        </span>
      </label>
      <button className="btn-primary" disabled={!ok || busy} onClick={onAgree}>Start</button>
    </div>
  );
}

function PanStep({ snap, busy, onSubmit, onNext }: { snap: Full | null; busy: boolean; onSubmit: (b: { pan: string; name: string; dob: string }) => void; onNext: () => void }) {
  const [pan, setPan] = useState("");
  const [name, setName] = useState(snap?.pan?.nameEntered ?? "");
  const [dob, setDob] = useState(snap?.pan?.dob ?? "");
  const panCheck = pan ? checkPan(pan) : null;
  const hint = panCheck?.ok && name.trim().length > 1 ? panSurnameHint(pan, name) : null;
  const max = new Date(Date.now() - 18 * 365.25 * 864e5).toISOString().slice(0, 10);
  const under18 = dob && dob > max;
  const done = snap?.pan?.valid;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ pan: normalizePan(pan), name, dob });
      }}
    >
      <h2 className="text-lg font-bold">Your PAN</h2>
      {done && (
        <div className="rounded-lg border border-aqua/40 bg-aqua/10 p-3 text-sm">
          <p className="text-aqua">✓ PAN {snap!.pan!.masked} verified{snap!.pan!.registeredName ? ` for ${snap!.pan!.registeredName}` : ""}.</p>
          {snap!.pan!.aadhaarLinked === false && <p className="mt-1 text-yellow-300">This PAN is not linked to an Aadhaar. A person will review your application.</p>}
          <p className="mt-1 text-muted">Enter it again below only if you need to change it.</p>
        </div>
      )}
      <label className="block">
        <span className="label">PAN</span>
        <input
          className="input font-mono uppercase tracking-widest"
          maxLength={10}
          autoComplete="off"
          spellCheck={false}
          value={pan}
          onChange={(e) => setPan(normalizePan(e.target.value).slice(0, 10))}
          placeholder="ABCPE1234F"
          required={!done}
        />
        <Row c={panCheck} />
      </label>
      <label className="block">
        <span className="label">Full name exactly as on your PAN card</span>
        <input className="input uppercase" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
        <Row c={hint} />
      </label>
      <label className="block">
        <span className="label">Date of birth</span>
        <input className="input" type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} required />
        {under18 && <Row c={{ ok: false, level: "error", message: "You must be 18 or older to be a creator" }} />}
      </label>
      <div className="flex gap-2">
        <button className={done ? "btn-ghost" : "btn-primary"} disabled={busy || !panCheck?.ok || !name.trim() || !dob || !!under18}>
          {busy ? "Checking…" : done ? "Verify a different PAN" : "Verify PAN"}
        </button>
        {done && <button type="button" className="btn-primary" onClick={onNext}>Continue</button>}
      </div>
    </form>
  );
}

function AadhaarStep(p: {
  snap: Full | null;
  busy: boolean;
  onOtp: (a: string) => void;
  onConfirm: (otp: string) => void;
  onRoute: (r: "aadhaar" | "alternate_id") => void;
  onNext: () => void;
}) {
  const { snap, busy } = p;
  const [aadhaar, setAadhaar] = useState("");
  const [otp, setOtp] = useState("");
  const check = aadhaar ? checkAadhaar(aadhaar) : null;
  const panName = snap?.pan?.registeredName ?? snap?.pan?.nameEntered ?? "";
  const match = useMemo(
    () => (snap?.aadhaar?.verified && snap.aadhaar.name ? nameMatchScore(panName, snap.aadhaar.name) : null),
    [snap, panName],
  );

  if (snap?.idRoute === "alternate_id")
    return (
      <div className="space-y-3 text-sm">
        <h2 className="text-lg font-bold">Another government ID</h2>
        <p className="text-muted">You chose not to use Aadhaar. On the next step, upload a clear photo of your passport, voter ID or driving licence. A person will check it within 2 working days.</p>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={p.onNext}>Continue</button>
          <button className="btn-ghost" disabled={busy} onClick={() => p.onRoute("aadhaar")}>Use Aadhaar instead</button>
        </div>
      </div>
    );

  if (snap?.aadhaar?.verified)
    return (
      <div className="space-y-3 text-sm">
        <h2 className="text-lg font-bold">Aadhaar verified</h2>
        <p className="text-aqua">✓ {maskAadhaar(snap.aadhaar.last4)} · {snap.aadhaar.name}</p>
        {match !== null && (
          <Row
            c={
              match >= NAME_MATCH.pass
                ? { ok: true, level: "ok", message: "Name matches your PAN" }
                : { ok: true, level: "warn", message: `Name on Aadhaar differs from your PAN (${Math.round(match * 100)}% match). A person will review it.` }
            }
          />
        )}
        <button className="btn-primary" onClick={p.onNext}>Continue</button>
      </div>
    );

  const otpPending = snap?.aadhaar?.otpPending;
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Your Aadhaar</h2>
      <p className="text-sm text-muted">We send a one-time password from UIDAI to the mobile number linked with your Aadhaar. We keep only the last 4 digits.</p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          p.onOtp(normalizeAadhaar(aadhaar));
        }}
      >
        <label className="block">
          <span className="label">Aadhaar number</span>
          <input
            className="input font-mono tracking-widest"
            inputMode="numeric"
            autoComplete="off"
            value={aadhaar.replace(/(\d{4})(?=\d)/g, "$1 ")}
            onChange={(e) => setAadhaar(normalizeAadhaar(e.target.value).slice(0, 12))}
            placeholder="1234 5678 9012"
          />
          <Row c={check} />
        </label>
        <button className={otpPending ? "btn-ghost" : "btn-primary"} disabled={busy || !check?.ok}>
          {otpPending ? "Send a new OTP" : "Send OTP"}
        </button>
      </form>
      {otpPending && (
        <form
          className="space-y-3 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            p.onConfirm(otp);
          }}
        >
          <label className="block">
            <span className="label">OTP sent to the mobile linked with {maskAadhaar(snap!.aadhaar!.last4)}</span>
            <input
              className="input w-40 font-mono tracking-[0.4em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </label>
          <button className="btn-primary" disabled={busy || otp.length !== 6}>{busy ? "Verifying…" : "Verify OTP"}</button>
        </form>
      )}
      <p className="border-t border-line pt-3 text-xs text-muted">
        Prefer not to use Aadhaar?{" "}
        <button className="underline" disabled={busy} onClick={() => p.onRoute("alternate_id")}>Use another government ID</button>{" "}
        (reviewed by a person, up to 2 working days).
      </p>
    </div>
  );
}

function DocsStep(p: { snap: Full; busy: boolean; onUpload: (kind: string, f: File) => void; onRemove: (kind: string) => void; onNext: () => void }) {
  const [local, setLocal] = useState<string | null>(null);
  const has = (k: string) => p.snap.documents.find((d) => d.kind === k);
  const need = ["pan_card", ...(p.snap.idRoute === "alternate_id" ? ["alternate_id"] : [])];
  const label: Record<string, string> = { pan_card: "Photo of your PAN card", alternate_id: "Passport, voter ID or driving licence" };
  const pick = (kind: string, f: File | undefined) => {
    setLocal(null);
    if (!f) return;
    if (f.size > MAX_DOC_BYTES) return setLocal("That file is over 5 MB. Try a smaller photo.");
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) return setLocal("Upload a JPG, PNG, WebP or PDF.");
    p.onUpload(kind, f);
  };
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Documents</h2>
      <p className="text-sm text-muted">A clear photo, all four corners visible, no glare. JPG, PNG, WebP or PDF up to 5 MB. Please do not upload your Aadhaar card.</p>
      {need.map((k) => {
        const d = has(k);
        return (
          <div key={k} className="rounded-lg border border-line p-3">
            <p className="text-sm font-semibold">{label[k]}</p>
            {d ? (
              <p className="mt-1 flex items-center gap-3 text-xs text-aqua">
                ✓ Uploaded ({Math.round(d.size_bytes / 1024)} KB, encrypted)
                <button className="text-muted underline" disabled={p.busy} onClick={() => p.onRemove(k)}>Replace</button>
              </p>
            ) : (
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                capture="environment"
                className="mt-2 block text-sm"
                disabled={p.busy}
                onChange={(e) => pick(k, e.target.files?.[0])}
              />
            )}
          </div>
        );
      })}
      {local && <p className="text-sm text-red-400">{local}</p>}
      <button className="btn-primary" disabled={p.busy || !need.every(has)} onClick={p.onNext}>Continue</button>
    </div>
  );
}

function Review({ snap, busy, onSubmit }: { snap: Full; busy: boolean; onSubmit: () => void }) {
  return (
    <div className="space-y-4 text-sm">
      <h2 className="text-lg font-bold">Check and submit</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">PAN</dt>
        <dd>{snap.pan?.masked} · {snap.pan?.registeredName ?? snap.pan?.nameEntered}</dd>
        <dt className="text-muted">Date of birth</dt>
        <dd>{snap.pan?.dob}</dd>
        <dt className="text-muted">ID</dt>
        <dd>{snap.idRoute === "aadhaar" && snap.aadhaar ? `Aadhaar ${maskAadhaar(snap.aadhaar.last4)} · ${snap.aadhaar.name}` : "Other government ID (manual review)"}</dd>
        <dt className="text-muted">Documents</dt>
        <dd>{snap.documents.length} uploaded</dd>
      </dl>
      <p className="text-muted">We run the checks now. If everything matches you are approved straight away; otherwise a person reviews it within 2 working days.</p>
      <button className="btn-primary" disabled={busy} onClick={onSubmit}>{busy ? "Checking…" : "Submit for verification"}</button>
    </div>
  );
}

function Outcome({ s, siteName }: { s: Full; siteName: string }) {
  if (s.status === "approved")
    return (
      <div className="card space-y-3 p-6 text-center">
        <p className="text-4xl" aria-hidden>✅</p>
        <h1 className="text-2xl font-extrabold">You&apos;re verified</h1>
        <p className="text-sm text-muted">
          {s.decidedBy === "auto" ? "Every check passed, so you were approved instantly." : "Our team approved your verification."} You can go live and get paid on {siteName}.
        </p>
        <div className="flex justify-center gap-2">
          <a href="/studio" className="btn-primary">Go to Studio</a>
          <a href="/earnings" className="btn-ghost">Payout details</a>
        </div>
      </div>
    );
  if (s.status === "pending_review")
    return (
      <div className="card space-y-3 p-6">
        <h1 className="text-2xl font-extrabold">Thanks, we&apos;re reviewing it</h1>
        <p className="text-sm text-muted">Most checks passed, but a person needs to look at one or two things. This usually takes up to 2 working days. We&apos;ll email you.</p>
        <ul className="space-y-1 text-sm">
          {s.checks.map((c) => (
            <li key={c.id} className={c.result === "pass" ? "text-aqua" : "text-yellow-300"}>
              {c.result === "pass" ? "✓" : "•"} {c.label}
              {c.result !== "pass" && <span className="text-muted"> ({c.detail})</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="card space-y-3 p-6">
      <h1 className="text-2xl font-extrabold">We couldn&apos;t verify you</h1>
      <p className="text-sm text-muted">{s.note ?? "Your verification was not approved."}</p>
      <p className="text-sm text-muted">If you think this is a mistake, contact support from the email on your account.</p>
    </div>
  );
}
