import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { evaluate } from "@/lib/kyc/store";
import { HttpError } from "@/lib/session";

/** Runs every check. Approves on the spot when all pass; otherwise the creator waits for a person. */
export const POST = handler(async () => {
  const { viewer, row } = await requireEditableVerification();
  if (!row.consent_at) throw new HttpError(400, "Please agree to the verification terms first");
  if (!row.pan_valid) throw new HttpError(400, "Verify your PAN first");
  if (row.id_route === "aadhaar" && !row.aadhaar_verified_at) throw new HttpError(400, "Finish the Aadhaar OTP step, or choose another ID");
  if (!row.id_route) throw new HttpError(400, "Verify with Aadhaar or upload another ID");
  const pan = await q1("select 1 from kyc_documents where user_id = $1 and kind = 'pan_card'", [viewer.userId]);
  if (!pan) throw new HttpError(400, "Upload a photo of your PAN card");
  if (row.id_route === "alternate_id" && !(await q1("select 1 from kyc_documents where user_id = $1 and kind = 'alternate_id'", [viewer.userId])))
    throw new HttpError(400, "Upload your other government ID");
  const d = await evaluate(viewer.userId, "auto");
  return { ...(await verificationSnapshot(viewer.userId)), decision: d.status };
});
