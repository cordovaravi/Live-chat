import "server-only";
import { q } from "../db";
import { HttpError, requireMember } from "../session";
import { editableVerification, getVerification } from "./store";

/** Signed-in creator whose verification is still a draft they can change. */
export async function requireEditableVerification() {
  const v = await requireMember();
  if (!v.profile.is_creator) throw new HttpError(403, "Turn on creator mode first");
  const row = await editableVerification(v.userId);
  if (row.status !== "draft") throw new HttpError(409, row.status === "approved" ? "You are already verified" : "Your verification has been submitted");
  return { viewer: v, row };
}

/** What the creator's own screens may see. Never the PAN or Aadhaar number. */
export async function verificationSnapshot(userId: string) {
  const r = await getVerification(userId);
  if (!r) return { status: "none" as const };
  const docs = await q<{ id: string; kind: string; mime: string; size_bytes: number; created_at: string }>(
    "select id, kind, mime, size_bytes, created_at from kyc_documents where user_id = $1 order by created_at",
    [userId],
  );
  return {
    status: r.status,
    consent: !!r.consent_at,
    pan: r.pan_last4
      ? {
          masked: `XXXXXX${r.pan_last4}`,
          nameEntered: r.pan_name_entered,
          registeredName: r.pan_registered_name,
          dob: r.pan_dob_entered,
          valid: r.pan_valid,
          aadhaarLinked: r.pan_aadhaar_linked,
        }
      : null,
    idRoute: r.id_route,
    aadhaar: r.aadhaar_last4
      ? { last4: r.aadhaar_last4, name: r.aadhaar_name, verified: !!r.aadhaar_verified_at, otpPending: !!r.aadhaar_ref_id && !r.aadhaar_verified_at }
      : null,
    documents: docs,
    checks: r.checks,
    note: r.decision_note,
    decidedBy: r.decided_by === "auto" ? "auto" : r.decided_by ? "review" : null,
  };
}

export type Snapshot = Awaited<ReturnType<typeof verificationSnapshot>>;
