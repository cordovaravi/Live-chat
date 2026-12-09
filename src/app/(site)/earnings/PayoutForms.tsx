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

export function PayoutForms({ kyc, availablePaise, minPaise }: { kyc: Kyc | null; availablePaise: number; minPaise: number }) {
  const [editing, setEditing] = useState(!kyc);
  const [f, setF] = useState({ legalName: kyc?.legal_name ?? "", pan: "", method: (kyc?.method ?? "upi") as "upi" | "bank", vpa: kyc?.vpa ?? "", accountNumber: "", ifsc: kyc?.ifsc ?? "", ageConfirmed: false });
  const [amount, setAmount] = useState(Math.floor(availablePaise / 100));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveKyc(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/kyc", {
        legalName: f.legalName,
        pan: f.pan,
        method: f.method,
        vpa: f.method === "upi" ? f.vpa : undefined,
        accountNumber: f.method === "bank" ? f.accountNumber : undefined,
        ifsc: f.method === "bank" ? f.ifsc : undefined,
        ageConfirmed: f.ageConfirmed,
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
          <p className="text-xs text-muted">Needed once, only when you first withdraw. Your PAN and account number are encrypted.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Name as on PAN</span>
              <input className="input" required value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">PAN</span>
              <input className="input uppercase" required maxLength={10} value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" />
            </label>
          </div>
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
            <input type="checkbox" className="mt-1" checked={f.ageConfirmed} onChange={(e) => setF({ ...f, ageConfirmed: e.target.checked })} required />
            <span>I am 18 or older and these details are mine.</span>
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
