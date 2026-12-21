import { z } from "zod";
import { handler } from "@/lib/api";
import { KYC } from "@/lib/config";
import { encrypt, lookupHash } from "@/lib/crypto";
import { q } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { kycProvider, ProviderError } from "@/lib/kyc/provider";
import { eventsSince, logKyc } from "@/lib/kyc/store";
import { checkPan, isoDate, normalizePan, parseDob } from "@/lib/kyc/validate";
import { HttpError } from "@/lib/session";

const Body = z.object({
  pan: z.string().max(20),
  name: z.string().trim().min(2, "Enter your name as on PAN").max(100),
  dob: z.string().max(10),
});

/** Checks the PAN with the provider right away, so the creator sees the result inline. */
export const POST = handler(async (req: Request) => {
  const { viewer, row } = await requireEditableVerification();
  if (!row.consent_at) throw new HttpError(400, "Please agree to the verification terms first");
  const b = Body.parse(await req.json());
  const pan = normalizePan(b.pan);
  const fmt = checkPan(pan);
  if (!fmt.ok) throw new HttpError(400, fmt.message);
  const dob = parseDob(b.dob);
  if (!dob) throw new HttpError(400, "Enter your date of birth");
  if (dob.getTime() > Date.now()) throw new HttpError(400, "Date of birth is in the future");
  if ((await eventsSince(viewer.userId, "pan_check", 86400)) >= KYC.panChecksPerDay)
    throw new HttpError(429, "Too many PAN checks today. Try again tomorrow or contact support.");

  let r;
  try {
    r = await kycProvider().verifyPan({ pan, name: b.name, dob: isoDate(dob) });
  } catch (e) {
    if (e instanceof ProviderError) throw new HttpError(503, e.message);
    throw e;
  }
  await logKyc(viewer.userId, "pan_check", "creator", { valid: r.valid, linked: r.aadhaarLinked, provider: kycProvider().name });
  if (!r.valid) throw new HttpError(422, `${r.message}. Check the PAN and try again.`);
  await q(
    `update creator_verifications set pan_encrypted = $2, pan_last4 = $3, pan_hash = $4, pan_name_entered = $5, pan_registered_name = $6,
       pan_dob_entered = $7, pan_valid = $8, pan_aadhaar_linked = $9, pan_checked_at = now(), provider = $10, updated_at = now()
     where user_id = $1`,
    [viewer.userId, encrypt(pan), pan.slice(-4), lookupHash("pan", pan), b.name, r.registeredName, isoDate(dob), r.valid, r.aadhaarLinked, kycProvider().name],
  );
  return verificationSnapshot(viewer.userId);
});
