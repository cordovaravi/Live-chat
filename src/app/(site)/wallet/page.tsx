import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { COIN_PACKS, SITE } from "@/lib/config";
import { q } from "@/lib/db";
import { walletCoins } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { BuyCoins } from "./BuyCoins";

export const metadata: Metadata = { title: "Wallet", robots: { index: false } };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  coin_purchase: "Bought coins",
  gift: "Gift",
  superchat: "Shoutout",
  tip_menu: "Tip menu",
  private_show_minute: "Private session (minute)",
  private_show_seat: "Private session (seat)",
};

export default async function WalletPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/wallet");
  if (!v.profile) redirect("/onboarding?next=/wallet");
  const [coins, history] = await Promise.all([
    walletCoins(v.userId),
    q<{ kind: string; amount: number; created_at: string; handle: string | null }>(
      `select t.kind, e.amount_paise / 100 as amount, e.created_at, p.handle
       from ledger_entries e join ledger_accounts a on a.id = e.account_id and a.kind = 'wallet'
       join ledger_txns t on t.id = e.txn_id left join profiles p on p.user_id = t.meta->>'creator_id'
       where a.owner_id = $1 order by e.created_at desc limit 50`,
      [v.userId],
    ),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Wallet</h1>
        <p className="mt-1 text-4xl font-extrabold">🪙 {coins.toLocaleString("en-IN")}</p>
        <p className="text-sm text-muted">1 coin = ₹1. Coins are for use on {SITE.name} only and can’t be cashed out by viewers.</p>
      </div>
      <BuyCoins packs={COIN_PACKS.map((p) => ({ ...p }))} testMode={(process.env.RAZORPAY_KEY_ID ?? "").startsWith("rzp_test_")} />
      <section>
        <h2 className="mb-2 font-bold">History</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3 px-4 py-2">
                <span>
                  {KIND_LABEL[h.kind] ?? h.kind}
                  {h.handle && <span className="text-muted"> · @{h.handle}</span>}
                </span>
                <span className={h.amount > 0 ? "text-aqua" : ""}>
                  {h.amount > 0 ? "+" : ""}
                  {h.amount.toLocaleString("en-IN")} · {new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
