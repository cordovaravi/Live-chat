import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { q, q1 } from "@/lib/db";
import { getVerification } from "@/lib/kyc/store";
import { maskAadhaar } from "@/lib/kyc/validate";
import { getViewer } from "@/lib/session";
import { ReviewActions } from "./ReviewActions";

export const metadata: Metadata = { title: "Review verification", robots: { index: false } };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ userId: string }> };

export default async function ReviewPage({ params }: Props) {
  const v = await getViewer();
  if (v?.profile?.role !== "admin") redirect("/");
  const { userId } = await params;
  const r = await getVerification(userId);
  if (!r) notFound();
  const [profile, docs, events] = await Promise.all([
    q1<{ handle: string; display_name: string; email: string; created_at: string }>(
      `select p.handle, p.display_name, u.email, p.created_at from profiles p join "user" u on u.id = p.user_id where p.user_id = $1`,
      [userId],
    ),
    q<{ id: string; kind: string; mime: string; size_bytes: number; created_at: string; purge_after: string | null }>(
      "select id, kind, mime, size_bytes, created_at, purge_after from kyc_documents where user_id = $1 order by created_at",
      [userId],
    ),
    q<{ kind: string; actor: string; detail: Record<string, unknown>; created_at: string }>(
      "select kind, actor, detail, created_at from kyc_events where user_id = $1 order by created_at desc limit 40",
      [userId],
    ),
  ]);
  const color = (res: string) => (res === "pass" ? "text-aqua" : res === "warn" ? "text-yellow-300" : "text-red-400");
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <a href="/admin" className="text-sm text-muted underline">← Admin</a>
      <h1 className="text-2xl font-extrabold">
        @{profile?.handle} <span className="text-base font-normal text-muted">· {r.status.replace("_", " ")}</span>
      </h1>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-1 p-4 text-sm">
          <h2 className="mb-2 font-bold">Identity</h2>
          <p><span className="text-muted">Account:</span> {profile?.display_name} · {profile?.email}</p>
          <p><span className="text-muted">PAN:</span> XXXXXX{r.pan_last4} · {r.pan_valid ? "valid" : "not verified"} · Aadhaar link: {r.pan_aadhaar_linked === null ? "unknown" : r.pan_aadhaar_linked ? "yes" : "no"}</p>
          <p><span className="text-muted">Name entered:</span> {r.pan_name_entered}</p>
          <p><span className="text-muted">Name on PAN record:</span> {r.pan_registered_name ?? "—"}</p>
          <p><span className="text-muted">DOB entered:</span> {r.pan_dob_entered ?? "—"}</p>
          {r.id_route === "aadhaar" ? (
            <>
              <p><span className="text-muted">Aadhaar:</span> {r.aadhaar_last4 ? maskAadhaar(r.aadhaar_last4) : "—"} · {r.aadhaar_verified_at ? "OTP verified" : "not verified"}</p>
              <p><span className="text-muted">Name on Aadhaar:</span> {r.aadhaar_name ?? "—"}</p>
              <p><span className="text-muted">DOB on Aadhaar:</span> {r.aadhaar_dob ?? r.aadhaar_yob ?? "—"} · {r.aadhaar_state ?? ""}</p>
            </>
          ) : (
            <p className="text-yellow-300">Creator chose another government ID instead of Aadhaar. Check it against the PAN name and date of birth.</p>
          )}
        </section>
        <section className="card p-4 text-sm">
          <h2 className="mb-2 font-bold">Automatic checks</h2>
          <ul className="space-y-1">
            {r.checks.map((c) => (
              <li key={c.id} className={color(c.result)}>
                {c.result === "pass" ? "✓" : c.result === "warn" ? "!" : "✕"} {c.label} <span className="text-muted">· {c.detail}</span>
              </li>
            ))}
          </ul>
          {r.decision_note && <p className="mt-3 text-muted">Note: {r.decision_note}</p>}
        </section>
      </div>
      <section className="card p-4">
        <h2 className="mb-2 font-bold">Documents</h2>
        {docs.length === 0 ? (
          <p className="text-sm text-muted">No documents (or already deleted after the retention period).</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {docs.map((d) => {
              const src = `/api/admin/verifications/${encodeURIComponent(userId)}/documents/${d.id}`;
              return (
                <figure key={d.id} className="space-y-1">
                  <figcaption className="text-xs text-muted">
                    {d.kind.replace("_", " ")} · {Math.round(d.size_bytes / 1024)} KB · <a className="underline" href={src} target="_blank" rel="noreferrer">open</a>
                    {d.purge_after && ` · deleted after ${new Date(d.purge_after).toLocaleDateString("en-IN")}`}
                  </figcaption>
                  {d.mime.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt={d.kind} className="max-h-80 rounded-lg border border-line" />
                  ) : (
                    <p className="text-sm">PDF, open it in a new tab.</p>
                  )}
                </figure>
              );
            })}
          </div>
        )}
      </section>
      <ReviewActions userId={userId} status={r.status} />
      <section>
        <h2 className="mb-2 font-bold">History</h2>
        <ul className="divide-y divide-line rounded-xl border border-line text-xs">
          {events.map((e, i) => (
            <li key={i} className="flex gap-3 px-3 py-1.5">
              <span className="text-muted">{new Date(e.created_at).toLocaleString("en-IN")}</span>
              <span>{e.kind}</span>
              <span className="text-muted">{e.actor === "creator" || e.actor === "auto" ? e.actor : "admin"}</span>
              <span className="truncate text-muted">{JSON.stringify(e.detail)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
