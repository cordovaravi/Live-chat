import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { q, q1 } from "@/lib/db";
import { getViewer } from "@/lib/session";
import { AdminActions } from "./AdminActions";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export default async function AdminPage() {
  const v = await getViewer();
  if (v?.profile?.role !== "admin") redirect("/");
  const [stats, payouts, reports, verifications] = await Promise.all([
    q1<{ live: number; viewers: number; sales_today: number; revenue_today: number; users: number }>(
      `select (select count(*)::int from streams where status = 'live') as live,
              (select coalesce(sum(viewer_count), 0)::int from streams where status = 'live') as viewers,
              (select coalesce(sum(amount_paise), 0) from coin_orders where status = 'paid' and paid_at > current_date) as sales_today,
              (select coalesce(sum(e.amount_paise), 0) from ledger_entries e join ledger_accounts a on a.id = e.account_id
                 where a.kind = 'platform_revenue' and e.created_at > current_date) as revenue_today,
              (select count(*)::int from profiles) as users`,
    ),
    q<{ id: string; amount_paise: number; created_at: string; handle: string; method: string | null; status: string; failure_reason: string | null }>(
      `select po.id, po.amount_paise, po.created_at, p.handle, k.method, po.status, po.failure_reason
       from payouts po join profiles p on p.user_id = po.creator_id left join kyc k on k.user_id = po.creator_id
       where po.status in ('requested', 'processing', 'failed') order by po.created_at limit 50`,
    ),
    q<{ id: string; reason: string; message_text: string | null; created_at: string; target: string; target_banned: boolean; reporter: string; n: number }>(
      `select r.id, r.reason, r.message_text, r.created_at, t.handle as target, t.banned_at is not null as target_banned, rp.handle as reporter,
              (select count(*)::int from reports r2 where r2.target_user_id = r.target_user_id and r2.status = 'open') as n
       from reports r join profiles t on t.user_id = r.target_user_id join profiles rp on rp.user_id = r.reporter_id
       where r.status = 'open' order by r.created_at limit 50`,
    ),
    q<{ user_id: string; handle: string; decision_note: string | null; submitted_at: string; id_route: string | null }>(
      `select cv.user_id, p.handle, cv.decision_note, cv.submitted_at, cv.id_route from creator_verifications cv
       join profiles p on p.user_id = cv.user_id where cv.status = 'pending_review' order by cv.submitted_at limit 50`,
    ),
  ]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Admin</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Live streams", stats!.live],
          ["Watching now", stats!.viewers],
          ["Coin sales today", rupees(stats!.sales_today)],
          ["Platform share today", rupees(stats!.revenue_today)],
          ["Profiles", stats!.users],
        ].map(([k, val]) => (
          <div key={k as string} className="card p-4">
            <p className="label">{k}</p>
            <p className="text-xl font-extrabold">{val}</p>
          </div>
        ))}
      </div>
      <section>
        <h2 className="mb-2 font-bold">Creator verifications to review</h2>
        {verifications.length === 0 ? (
          <p className="text-sm text-muted">Nothing to review. Creators whose checks all pass are approved automatically.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {verifications.map((r) => (
              <li key={r.user_id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="flex-1">
                  @{r.handle} · {r.id_route === "alternate_id" ? "other ID" : "Aadhaar"} · {new Date(r.submitted_at).toLocaleString("en-IN")}
                  {r.decision_note && <span className="text-yellow-300"> · {r.decision_note}</span>}
                </span>
                <a className="btn-ghost px-3 py-1" href={`/admin/verifications/${encodeURIComponent(r.user_id)}`}>Review</a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-bold">Payouts waiting</h2>
        {payouts.length === 0 ? (
          <p className="text-sm text-muted">Nothing to approve.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="flex-1">
                  @{p.handle} · {rupees(p.amount_paise)} via {p.method ?? "?"} · {new Date(p.created_at).toLocaleString("en-IN")} · <b>{p.status}</b>
                  {p.failure_reason && <span className="text-yellow-300"> ({p.failure_reason})</span>}
                </span>
                {p.status === "requested" && <AdminActions kind="payout" id={p.id} />}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-bold">Open reports</h2>
        {reports.length === 0 ? (
          <p className="text-sm text-muted">No open reports.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="flex-1">
                  <b>@{r.target}</b> {r.target_banned && <span className="text-yellow-300">(suspended)</span>} · {r.n} open · by @{r.reporter}: “{r.reason}”
                  {r.message_text && <span className="text-muted"> · message: “{r.message_text}”</span>}
                </span>
                <AdminActions kind="report" id={r.id} banned={r.target_banned} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
