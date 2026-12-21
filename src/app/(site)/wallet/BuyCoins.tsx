"use client";

import { useState } from "react";
import { api } from "@/components/live/events";
import { SITE } from "@/lib/config";

interface Pack {
  id: string;
  coins: number;
  bonus: number;
  rupees: number;
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

function loadCheckout() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load Razorpay. Check your connection."));
    document.body.appendChild(s);
  });
}

export function BuyCoins({ packs, testMode }: { packs: Pack[]; testMode: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function buy(p: Pack) {
    setBusy(p.id);
    setMsg(null);
    try {
      const [order] = await Promise.all([
        api<{ keyId: string; orderId: string; amount: number; coins: number; prefill: { name: string; email: string } }>("/api/coins/order", { packId: p.id }),
        loadCheckout(),
      ]);
      const rzp = new window.Razorpay!({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: "INR",
        name: SITE.name,
        description: `${order.coins} coins`,
        prefill: order.prefill,
        theme: { color: "#ff6b3d" },
        handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const res = await api<{ coins: number }>("/api/coins/verify", r);
            setMsg(`Done! Your balance is 🪙 ${res.coins.toLocaleString("en-IN")}.`);
            setTimeout(() => location.reload(), 1200);
          } catch (e) {
            setMsg((e as Error).message);
          }
        },
        modal: { ondismiss: () => setBusy(null) },
      });
      rzp.on("payment.failed", () => setMsg("Payment failed. You were not charged."));
      rzp.open();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <h2 className="mb-2 font-bold">Buy coins</h2>
      {testMode && <p className="mb-3 rounded-lg bg-aqua/10 px-3 py-2 text-xs text-aqua">Razorpay test mode: use test UPI “success@razorpay” or test card 4111 1111 1111 1111. No real money moves.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {packs.map((p) => (
          <button key={p.id} className="card flex flex-col items-center gap-1 p-4 hover:border-ember" disabled={!!busy} onClick={() => buy(p)}>
            <span className="text-xl font-extrabold">🪙 {p.coins.toLocaleString("en-IN")}</span>
            {p.bonus > 0 && <span className="text-xs font-semibold text-aqua">+{p.bonus} bonus</span>}
            <span className="mt-1 text-sm">₹{p.rupees.toLocaleString("en-IN")}</span>
            {busy === p.id && <span className="text-xs text-muted">Opening…</span>}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Pay with UPI, cards, netbanking or wallets via Razorpay.</p>
      {msg && <p className="mt-2 text-sm" role="status">{msg}</p>}
    </section>
  );
}
