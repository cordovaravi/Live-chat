import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CREATOR_SHARE_PERCENT, EARNINGS_HOLD_DAYS, MIN_PAYOUT_PAISE } from "@/lib/config";
import { pool, q, q1 } from "@/lib/db";
import { earningsSummary } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { getVerification } from "@/lib/kyc/store";
import { PayoutForms } from "./PayoutForms";

export const metadata: Metadata = { title: "Earnings", robots: { index: false } };
export const dynamic = "force-dynamic";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default async function EarningsPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/earnings");
  if (!v.profile?.is_creator) redirect("/account");
  const [sum, kyc, payouts, byKind, ver] = await Promise.all([
    earningsSummary(pool, v.userId),
    q1<{ legal_name: string; pan_last4: string; method: string; vpa: string | null; bank_last4: string | null; ifsc: string | null }>(
      "select legal_name, pan_last4, method, vpa, bank_last4, ifsc from kyc where user_id = $1",
      [v.userId],
    ),
    q<{ id: string; amount_paise: number; status: string; failure_reason: string | null; created_at: string }>(
      "select id, amount_paise, status, failure_reason, created_at from payouts where creator_id = $1 order by created_at desc limit 20",
      [v.userId],
    ),
    q<{ kind: string; paise: number }>(
      `select t.kind, sum(e.amount_paise) as paise from ledger_entries e
       join ledger_accounts a on a.id = e.account_id and a.kind = 'earnings' and a.owner_id = $1
       join ledger_txns t on t.id = e.txn_id where e.amount_paise > 0 and t.kind not like 'payout%'
       and e.created_at > now() - interval '30 days' group by t.kind order by paise desc`,
      [v.userId],
    ),
    getVerification(v.userId),
  ]);
  const verifiedName = ver?.status === "approved" ? (ver.pan_registered_name ?? ver.pan_name_entered) : null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-extrabold">Earnings &amp; payouts</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="label">Withdrawable</p>
          <p className="text-2xl font-extrabold">{rupees(sum.available)}</p>
        </div>
        <div className="card p-4">
          <p className="label">On hold ({EARNINGS_HOLD_DAYS} days)</p>
          <p className="text-2xl font-extrabold">{rupees(sum.pending)}</p>
        </div>
        <div className="card p-4">
          <p className="label">Lifetime</p>
          <p className="text-2xl font-extrabold">{rupees(sum.lifetime)}</p>
        </div>
      </div>
      <p className="text-sm text-muted">
        You keep {CREATOR_SHARE_PERCENT}% of every coin spent on you (1 coin = ₹1). New earnings are held for {EARNINGS_HOLD_DAYS} days to cover refunds,
        then become withdrawable. Minimum withdrawal {rupees(MIN_PAYOUT_PAISE)}. Payouts go to UPI or your bank via RazorpayX.
      </p>
      {byKind.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-bold">Last 30 days</h2>
          <ul className="space-y-1 text-sm">
            {byKind.map((k) => (
              <li key={k.kind} className="flex justify-between"><span>{k.kind.replace(/_/g, " ")}</span><span>{rupees(k.paise)}</span></li>
            ))}
          </ul>
        </section>
      )}
      <PayoutForms kyc={kyc ?? null} availablePaise={sum.available} minPaise={MIN_PAYOUT_PAISE} verifiedName={verifiedName} />
      <section>
        <h2 className="mb-2 font-bold">Payouts</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-muted">No payouts yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {payouts.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 px-4 py-2">
                <span>{rupees(p.amount_paise)} · {new Date(p.created_at).toLocaleDateString("en-IN")}</span>
                <span className={p.status === "processed" ? "text-aqua" : p.status === "failed" || p.status === "rejected" ? "text-yellow-300" : "text-muted"}>
                  {p.status}
                  {p.failure_reason && ` (${p.failure_reason})`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
