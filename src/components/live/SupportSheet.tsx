"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "./events";

const GIFTS = [
  { code: "gg", name: "Thank you", emoji: "🙏", coins: 10 },
  { code: "fire", name: "Great point", emoji: "💡", coins: 50 },
  { code: "trophy", name: "Gold star", emoji: "🌟", coins: 200 },
  { code: "rocket", name: "Rocket", emoji: "🚀", coins: 1000 },
  { code: "crown", name: "Crown", emoji: "👑", coins: 5000 },
];

export interface TipItem {
  id: string;
  label: string;
  coins: number;
}

export function SupportSheet({
  streamId,
  initialBalance,
  tipMenu,
  signedIn,
  disabled,
}: {
  streamId: string;
  initialBalance: number;
  tipMenu: TipItem[];
  signedIn: boolean;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"gifts" | "menu" | "shoutout">(tipMenu.length ? "menu" : "gifts");
  const [balance, setBalance] = useState(initialBalance);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; low?: boolean } | null>(null);
  const [shout, setShout] = useState({ coins: 100, text: "" });

  async function spend(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ balance: number }>("/api/gifts", { streamId, requestId: crypto.randomUUID(), ...body });
      setBalance(r.balance);
      setMsg({ text: "Sent! 🎉" });
      return true;
    } catch (e) {
      const err = e as Error & { code?: string };
      setMsg({ text: err.message, low: err.code === "INSUFFICIENT_COINS" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!signedIn)
    return (
      <Link href="/signin" className="btn-primary">🎁 Support</Link>
    );

  const tabBtn = (t: typeof tab, label: string) => (
    <button
      role="tab"
      aria-selected={tab === t}
      className={`rounded-md px-3 py-1 text-sm ${tab === t ? "bg-raised font-semibold" : "text-muted"}`}
      onClick={() => setTab(t)}
    >
      {label}
    </button>
  );

  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)} disabled={disabled}>🎁 Support</button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Support the creator"
            className="card w-full max-w-lg rounded-b-none p-4 sm:rounded-b-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div role="tablist" className="flex gap-1">
                {tipMenu.length > 0 && tabBtn("menu", "Requests")}
                {tabBtn("gifts", "Gifts")}
                {tabBtn("shoutout", "Spotlight")}
              </div>
              <Link href="/wallet" className="text-sm font-semibold">🪙 {balance.toLocaleString("en-IN")} · Buy</Link>
            </div>

            {tab === "gifts" && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {GIFTS.map((g) => (
                  <button key={g.code} disabled={busy} onClick={() => spend({ kind: "gift", giftCode: g.code })} className="card flex flex-col items-center gap-1 p-2 hover:border-ember">
                    <span className="text-3xl" aria-hidden="true">{g.emoji}</span>
                    <span className="text-xs font-semibold">{g.name}</span>
                    <span className="text-xs text-muted">🪙 {g.coins}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === "menu" && (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {tipMenu.map((i) => (
                  <li key={i.id}>
                    <button disabled={busy} onClick={() => spend({ kind: "tip_menu", itemId: i.id })} className="card flex w-full items-center justify-between px-3 py-2 text-left hover:border-ember">
                      <span className="text-sm">{i.label}</span>
                      <span className="text-sm font-semibold">🪙 {i.coins}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {tab === "shoutout" && (
              <form
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await spend({ kind: "superchat", coins: shout.coins, message: shout.text })) setShout({ ...shout, text: "" });
                }}
              >
                <p className="text-xs text-muted">A highlighted message pinned above chat. Bigger spotlights stay pinned longer.</p>
                <div className="flex gap-2">
                  {[20, 100, 500, 2000].map((c) => (
                    <button type="button" key={c} onClick={() => setShout({ ...shout, coins: c })} className={`btn-ghost flex-1 ${shout.coins === c ? "border-ember" : ""}`}>
                      🪙 {c}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="label">Message</span>
                  <input className="input" maxLength={200} required value={shout.text} onChange={(e) => setShout({ ...shout, text: e.target.value })} />
                </label>
                <button className="btn-primary w-full" disabled={busy || !shout.text.trim()}>Send spotlight for 🪙 {shout.coins}</button>
              </form>
            )}

            {msg && (
              <p className="mt-3 text-sm" role="status">
                {msg.text} {msg.low && <Link href="/wallet" className="font-semibold text-ember underline">Buy coins</Link>}
              </p>
            )}
            <button className="btn-ghost mt-3 w-full" onClick={() => setOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </>
  );
}
