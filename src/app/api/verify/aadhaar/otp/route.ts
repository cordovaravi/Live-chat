import { z } from "zod";
import { handler } from "@/lib/api";
import { KYC } from "@/lib/config";
import { q } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { kycProvider, ProviderError } from "@/lib/kyc/provider";
import { eventsSince, logKyc } from "@/lib/kyc/store";
import { checkAadhaar, normalizeAadhaar } from "@/lib/kyc/validate";
import { HttpError } from "@/lib/session";

const Body = z.object({ aadhaar: z.string().max(20) });

/**
 * Sends a UIDAI OTP to the mobile linked with the creator's Aadhaar.
 * The full number goes to the provider and is then dropped: only the last 4 digits are kept.
 */
export const POST = handler(async (req: Request) => {
  const { viewer, row } = await requireEditableVerification();
  if (!row.pan_valid) throw new HttpError(400, "Verify your PAN first");
  const aadhaar = normalizeAadhaar(Body.parse(await req.json()).aadhaar);
  const c = checkAadhaar(aadhaar);
  if (!c.ok) throw new HttpError(400, c.message);
  if (row.aadhaar_otp_sent_at && Date.now() - new Date(row.aadhaar_otp_sent_at).getTime() < KYC.otpResendSeconds * 1000)
    throw new HttpError(429, `Wait a minute before asking for another OTP`);
  if ((await eventsSince(viewer.userId, "aadhaar_otp", 86400)) >= KYC.otpSendsPerDay)
    throw new HttpError(429, "Too many OTP requests today. Try again tomorrow.");

  let r;
  try {
    r = await kycProvider().aadhaarSendOtp(aadhaar);
  } catch (e) {
    if (e instanceof ProviderError) throw new HttpError(503, e.message);
    throw e;
  }
  await logKyc(viewer.userId, "aadhaar_otp", "creator", { ok: r.ok, last4: aadhaar.slice(-4) });
  if (!r.ok || !r.refId) throw new HttpError(422, r.message);
  await q(
    `update creator_verifications set id_route = 'aadhaar', aadhaar_last4 = $2, aadhaar_ref_id = $3, aadhaar_otp_sent_at = now(),
       aadhaar_otp_attempts = 0, aadhaar_name = null, aadhaar_dob = null, aadhaar_yob = null, aadhaar_state = null,
       aadhaar_verified_at = null, updated_at = now()
     where user_id = $1`,
    [viewer.userId, aadhaar.slice(-4), r.refId],
  );
  return { ...(await verificationSnapshot(viewer.userId)), message: r.message };
});
