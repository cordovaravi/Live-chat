import { z } from "zod";
import { handler } from "@/lib/api";
import { KYC } from "@/lib/config";
import { q } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { kycProvider, ProviderError } from "@/lib/kyc/provider";
import { logKyc } from "@/lib/kyc/store";
import { isoDate, parseDob } from "@/lib/kyc/validate";
import { HttpError } from "@/lib/session";

const Body = z.object({ otp: z.string().regex(/^\d{6}$/, "The OTP has 6 digits") });

/** Confirms the OTP and keeps only what the checks need: name, date of birth, state. No photo, address or XML. */
export const POST = handler(async (req: Request) => {
  const { viewer, row } = await requireEditableVerification();
  if (!row.aadhaar_ref_id || !row.aadhaar_otp_sent_at) throw new HttpError(400, "Ask for an OTP first");
  if (row.aadhaar_verified_at) return verificationSnapshot(viewer.userId);
  if (Date.now() - new Date(row.aadhaar_otp_sent_at).getTime() > KYC.otpValidSeconds * 1000)
    throw new HttpError(410, "This OTP has expired. Ask for a new one.");
  if (row.aadhaar_otp_attempts >= KYC.otpAttemptsPerCode) throw new HttpError(429, "Too many wrong tries. Ask for a new OTP.");
  const { otp } = Body.parse(await req.json());
  await q("update creator_verifications set aadhaar_otp_attempts = aadhaar_otp_attempts + 1 where user_id = $1", [viewer.userId]);

  let r;
  try {
    r = await kycProvider().aadhaarVerifyOtp(row.aadhaar_ref_id, otp, {
      name: row.pan_registered_name ?? row.pan_name_entered ?? "",
      dob: row.pan_dob_entered,
    });
  } catch (e) {
    if (e instanceof ProviderError) throw new HttpError(503, e.message);
    throw e;
  }
  await logKyc(viewer.userId, "aadhaar_confirm", "creator", { ok: r.ok });
  if (!r.ok || !r.name) throw new HttpError(422, r.message);
  const dob = parseDob(r.dob);
  await q(
    `update creator_verifications set aadhaar_name = $2, aadhaar_dob = $3, aadhaar_yob = $4, aadhaar_state = $5,
       aadhaar_verified_at = now(), aadhaar_ref_id = null, updated_at = now() where user_id = $1`,
    [viewer.userId, r.name, dob ? isoDate(dob) : null, r.yob ?? (dob ? dob.getUTCFullYear() : null), r.state ?? null],
  );
  return verificationSnapshot(viewer.userId);
});
