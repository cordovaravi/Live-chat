import "server-only";
import { KYC } from "../config";
import { decrypt } from "../crypto";
import { q, q1, tx } from "../db";
import { decide, type Check, type Decision } from "./decide";
import { nameTokens } from "./names";

export type VerificationStatus = "none" | "draft" | "pending_review" | "approved" | "rejected";

export interface VerificationRow {
  user_id: string;
  status: Exclude<VerificationStatus, "none">;
  consent_at: string | null;
  pan_encrypted: string | null;
  pan_last4: string | null;
  pan_hash: string | null;
  pan_name_entered: string | null;
  pan_registered_name: string | null;
  pan_dob_entered: string | null;
  pan_valid: boolean | null;
  pan_aadhaar_linked: boolean | null;
  id_route: "aadhaar" | "alternate_id" | null;
  aadhaar_last4: string | null;
  aadhaar_ref_id: string | null;
  aadhaar_otp_sent_at: string | null;
  aadhaar_otp_attempts: number;
  aadhaar_name: string | null;
  aadhaar_dob: string | null;
  aadhaar_yob: number | null;
  aadhaar_state: string | null;
  aadhaar_verified_at: string | null;
  checks: Check[];
  decided_by: string | null;
  decision_note: string | null;
  submitted_at: string | null;
  decided_at: string | null;
}

// Dates come back as JS Date from pg; keep them as YYYY-MM-DD strings.
const COLS = `*, to_char(pan_dob_entered, 'YYYY-MM-DD') as pan_dob_entered, to_char(aadhaar_dob, 'YYYY-MM-DD') as aadhaar_dob`;

export async function getVerification(userId: string) {
  return (await q1<VerificationRow>(`select ${COLS} from creator_verifications where user_id = $1`, [userId])) ?? null;
}

export async function verificationStatus(userId: string): Promise<VerificationStatus> {
  const r = await q1<{ status: VerificationStatus }>("select status from creator_verifications where user_id = $1", [userId]);
  return r?.status ?? "none";
}

export async function isVerified(userId: string) {
  return (await verificationStatus(userId)) === "approved";
}

/** Ensures a draft row exists and that it can still be edited. */
export async function editableVerification(userId: string) {
  await q("insert into creator_verifications (user_id) values ($1) on conflict do nothing", [userId]);
  const v = (await getVerification(userId))!;
  return v;
}

export async function logKyc(userId: string, kind: string, actor: string, detail: Record<string, unknown> = {}) {
  await q("insert into kyc_events (user_id, kind, actor, detail) values ($1, $2, $3, $4)", [userId, kind, actor, JSON.stringify(detail)]);
}

export async function eventsSince(userId: string, kind: string, seconds: number) {
  const r = await q1<{ n: number }>(
    "select count(*)::int as n from kyc_events where user_id = $1 and kind = $2 and created_at > now() - make_interval(secs => $3)",
    [userId, kind, seconds],
  );
  return r?.n ?? 0;
}

/** Collects everything the rules need, runs them and saves the result. */
export async function evaluate(userId: string, actor: "auto" | string = "auto"): Promise<Decision> {
  return tx(async (c) => {
    const v = (await c.query<VerificationRow>(`select ${COLS} from creator_verifications where user_id = $1 for update`, [userId])).rows[0];
    if (!v) throw new Error("No verification");
    const docs = (await c.query<{ kind: string }>("select distinct kind from kyc_documents where user_id = $1", [userId])).rows.map((r) => r.kind);
    const banned = (await c.query("select 1 from profiles where user_id = $1 and banned_at is not null", [userId])).rowCount! > 0;
    const dupPan = v.pan_hash
      ? (await c.query(
          "select count(*)::int as n from creator_verifications where pan_hash = $1 and user_id <> $2 and status in ('approved', 'pending_review')",
          [v.pan_hash, userId],
        )).rows[0].n
      : 0;
    // Aadhaar duplicates are spotted without the number: same last 4, same birth date and same name.
    let dupAadhaar = 0;
    if (v.aadhaar_last4 && v.aadhaar_name) {
      const rows = (await c.query<{ aadhaar_name: string }>(
        `select aadhaar_name from creator_verifications where user_id <> $1 and aadhaar_last4 = $2
           and aadhaar_dob is not distinct from $3::date and status in ('approved', 'pending_review')`,
        [userId, v.aadhaar_last4, v.aadhaar_dob],
      )).rows;
      const me = nameTokens(v.aadhaar_name).sort().join(" ");
      dupAadhaar = rows.filter((r) => nameTokens(r.aadhaar_name).sort().join(" ") === me).length;
    }
    const d = decide({
      consent: !!v.consent_at,
      pan: v.pan_encrypted
        ? {
            pan: decrypt(v.pan_encrypted),
            nameEntered: v.pan_name_entered ?? "",
            dobEntered: v.pan_dob_entered,
            valid: v.pan_valid,
            registeredName: v.pan_registered_name,
            aadhaarLinked: v.pan_aadhaar_linked,
          }
        : null,
      idRoute: v.id_route,
      aadhaar: v.aadhaar_name
        ? { name: v.aadhaar_name, dob: v.aadhaar_dob, yob: v.aadhaar_yob, verified: !!v.aadhaar_verified_at }
        : null,
      documents: { panCard: docs.includes("pan_card"), alternateId: docs.includes("alternate_id") },
      duplicatePanAccounts: dupPan,
      duplicateAadhaarAccounts: dupAadhaar,
      banned,
    });
    const decided = d.status !== "pending_review";
    await c.query(
      `update creator_verifications set status = $2, checks = $3, decision_note = $4, submitted_at = coalesce(submitted_at, now()),
         decided_by = $5, decided_at = $6, updated_at = now() where user_id = $1`,
      [userId, d.status, JSON.stringify(d.checks), d.reason, decided ? actor : null, decided ? new Date() : null],
    );
    if (decided)
      await c.query("update kyc_documents set purge_after = now() + make_interval(days => $2) where user_id = $1", [userId, KYC.docRetentionDays]);
    await c.query("insert into kyc_events (user_id, kind, actor, detail) values ($1, 'decision', $2, $3)", [
      userId,
      actor,
      JSON.stringify({ status: d.status, reason: d.reason }),
    ]);
    return d;
  });
}

/** A person's decision from the review queue. */
export async function reviewDecision(userId: string, adminId: string, action: "approve" | "reject" | "reopen", note: string) {
  const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "draft";
  await tx(async (c) => {
    const r = await c.query(
      `update creator_verifications set status = $2, decided_by = $3, decided_at = case when $2 = 'draft' then null else now() end,
         decision_note = $4, submitted_at = case when $2 = 'draft' then null else submitted_at end, updated_at = now()
       where user_id = $1 returning user_id`,
      [userId, status, adminId, note || null],
    );
    if (!r.rowCount) throw new Error("No verification for this user");
    if (status !== "draft")
      await c.query("update kyc_documents set purge_after = now() + make_interval(days => $2) where user_id = $1", [userId, KYC.docRetentionDays]);
    await c.query("insert into kyc_events (user_id, kind, actor, detail) values ($1, 'review', $2, $3)", [
      userId,
      adminId,
      JSON.stringify({ action, note }),
    ]);
  });
}

export async function purgeExpiredDocuments() {
  const r = await q<{ id: string }>("delete from kyc_documents where purge_after < now() returning id");
  return r.length;
}
