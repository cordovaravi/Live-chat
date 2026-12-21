"use client";

import { useState } from "react";
import { api } from "@/components/live/events";

interface Kyc {
  legal_name: string;
  pan_last4: string;
  method: string;
  vpa: string | null;
  bank_last4: string | null;
  ifsc: string | null;
}

export function PayoutForms({ kyc, availablePaise, minPaise, verifiedName }: { kyc: Kyc | null; availablePaise: number; minPaise: number; verifiedName: string | null }) {
  const [editing, setEditing] = useState(!kyc);
  const [f, setF] = useState({ method: (kyc?.method ?? "upi") as "upi" | "bank", vpa: kyc?.vpa ?? "", accountNumber: "", ifsc: kyc?.ifsc ?? "", mine: false });
  const [amount, setAmount] = useState(Math.floor(availablePaise / 100));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveKyc(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/kyc", {
        method: f.method,
        vpa: f.method === "upi" ? f.vpa : undefined,
        accountNumber: f.method === "bank" ? f.accountNumber : undefined,
        ifsc: f.method === "bank" ? f.ifsc : undefined,
      });
      location.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/payouts", { amountRupees: amount });
      location.reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!verifiedName)
    return (
      <section className="card space-y-3 p-5">
        <h2 className="font-bold">Withdraw</h2>
        <p className="text-sm text-muted">Verify your identity (PAN and Aadhaar) once before your first withdrawal. It takes about two minutes.</p>
        <a href="/studio/verify" className="btn-primary">Verify my identity</a>
      </section>
    );

  return (
    <section className="card space-y-4 p-5">
      <h2 className="font-bold">Withdraw</h2>
      {kyc && !editing ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {kyc.legal_name} · PAN ••••{kyc.pan_last4} · {kyc.method === "upi" ? `UPI ${kyc.vpa}` : `Bank ••••${kyc.bank_last4} (${kyc.ifsc})`}
          </span>
          <button className="text-muted underline" onClick={() => setEditing(true)}>Change</button>
        </div>
      ) : (
        <form onSubmit={saveKyc} className="space-y-3">
          <p className="text-xs text-muted">
            Payouts go to <b className="text-text">{verifiedName}</b>, the name on your verified PAN. The account must be in this name. Account numbers are encrypted.
          </p>
          <fieldset className="flex gap-2">
            <legend className="label">Pay me by</legend>
            {(["upi", "bank"] as const).map((m) => (
              <label key={m} className={`btn-ghost flex-1 cursor-pointer ${f.method === m ? "border-ember" : ""}`}>
                <input type="radio" className="sr-only" checked={f.method === m} onChange={() => setF({ ...f, method: m })} />
                {m === "upi" ? "UPI" : "Bank account"}
              </label>
            ))}
          </fieldset>
          {f.method === "upi" ? (
            <label className="block">
              <span className="label">UPI ID</span>
              <input className="input" required value={f.vpa} onChange={(e) => setF({ ...f, vpa: e.target.value })} placeholder="name@bank" />
            </label>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="label">Account number</span>
                <input className="input" required inputMode="numeric" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value.replace(/\D/g, "") })} />
              </label>
              <label className="block">
                <span className="label">IFSC</span>
                <input className="input uppercase" required maxLength={11} value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase() })} />
              </label>
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} required />
            <span>This account is in my name.</span>
          </label>
          <button className="btn-primary" disabled={busy}>Save payout details</button>
        </form>
      )}
      {kyc && !editing && (
        <form onSubmit={withdraw} className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="label">Amount (₹)</span>
            <input className="input w-40" type="number" min={minPaise / 100} max={Math.floor(availablePaise / 100)} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </label>
          <button className="btn-primary" disabled={busy || availablePaise < minPaise}>Request payout</button>
          {availablePaise < minPaise && <span className="text-xs text-muted">You can withdraw once you have ₹{minPaise / 100} available.</span>}
        </form>
      )}
      {msg && <p className="text-sm text-yellow-300" role="alert">{msg}</p>}
    </section>
  );
}
