import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CREATOR_SHARE_PERCENT, EARNINGS_HOLD_DAYS, INSTANT_PAYOUT, MIN_PAYOUT_PAISE, SITE } from "@/lib/config";
import { pool, q, q1 } from "@/lib/db";
import { earningsSplit, earningsSummary } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { getVerification } from "@/lib/kyc/store";
import { PayoutForms } from "./PayoutForms";

export const metadata: Metadata = { title: "Earnings", robots: { index: false } };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  requested: "Waiting for a check",
  processing: "On its way",
  processed: "Sent",
  failed: "Failed, money returned",
  rejected: "Declined, money returned",
  reversed: "Returned by bank, money returned",
};

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default async function EarningsPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/earnings");
  if (!v.profile?.is_creator) redirect("/account");
  const [sum, kyc, payouts, byKind, ver, split] = await Promise.all([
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
    earningsSplit(pool, v.userId),
  ]);
  const verifiedName = ver?.status === "approved" ? (ver.pan_registered_name ?? ver.pan_name_entered) : null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-extrabold">Earnings &amp; payouts</h1>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="card p-3 sm:p-4">
          <p className="label">Withdrawable</p>
          <p className="text-lg font-extrabold sm:text-2xl">{rupees(sum.available)}</p>
        </div>
        <div className="card p-3 sm:p-4">
          <p className="label">On hold ({EARNINGS_HOLD_DAYS} days)</p>
          <p className="text-lg font-extrabold sm:text-2xl">{rupees(sum.pending)}</p>
        </div>
        <div className="card p-3 sm:p-4">
          <p className="label">Lifetime</p>
          <p className="text-lg font-extrabold sm:text-2xl">{rupees(sum.lifetime)}</p>
        </div>
      </div>
      <PayoutForms
        kyc={kyc ?? null}
        availablePaise={sum.available}
        minPaise={MIN_PAYOUT_PAISE}
        verifiedName={verifiedName}
        instantMaxPaise={INSTANT_PAYOUT.maxPaise}
        feePercent={100 - CREATOR_SHARE_PERCENT}
        siteName={SITE.name}
      />
      <section className="card p-4" aria-labelledby="split">
        <h2 id="split" className="mb-2 font-bold">How your earnings split</h2>
        <ul className="space-y-1 text-sm">
          <li className="flex justify-between"><span>Fans spent on you</span><span>{rupees(split.fans)}</span></li>
          <li className="flex justify-between text-muted"><span>{SITE.name} fee ({100 - CREATOR_SHARE_PERCENT}%)</span><span>{`−${rupees(split.fee)}`}</span></li>
          <li className="flex justify-between border-t border-line pt-1 font-bold"><span>Your share ({CREATOR_SHARE_PERCENT}%)</span><span>{rupees(split.creator)}</span></li>
        </ul>
        <p className="mt-2 text-xs text-muted">
          1 coin = ₹1. The fee is taken the moment a fan spends coins, so what you see as withdrawable is already yours. New earnings wait{" "}
          {EARNINGS_HOLD_DAYS} {EARNINGS_HOLD_DAYS === 1 ? "day" : "days"} to cover refunds. Minimum withdrawal {rupees(MIN_PAYOUT_PAISE)}.
        </p>
      </section>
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
                  {STATUS[p.status] ?? p.status}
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
