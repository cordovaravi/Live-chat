import { z } from "zod";
import { handler } from "@/lib/api";
import { q } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { getVerification } from "@/lib/kyc/store";
import { requireMember, HttpError } from "@/lib/session";

const Body = z
  .object({
    method: z.enum(["upi", "bank"]),
    vpa: z.string().trim().toLowerCase().regex(/^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$/, "UPI ID looks wrong").optional(),
    accountNumber: z.string().trim().regex(/^[0-9]{9,18}$/, "Account number should be 9 to 18 digits").optional(),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks wrong").optional(),
  })
  .refine((b) => (b.method === "upi" ? !!b.vpa : !!b.accountNumber && !!b.ifsc), "Add your UPI ID or bank details");

/**
 * Payout details. The legal name and PAN come from the creator's approved identity verification,
 * so payouts always go to the verified person. Account numbers are encrypted at rest.
 */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  if (!v.profile.is_creator) throw new HttpError(403, "Creators only");
  const ver = await getVerification(v.userId);
  if (ver?.status !== "approved") throw new HttpError(403, "Verify your identity first");
  const legalName = ver.pan_registered_name ?? ver.pan_name_entered ?? v.profile.display_name;
  const b = Body.parse(await req.json());
  await q(
    `insert into kyc (user_id, legal_name, pan_encrypted, pan_last4, method, vpa, bank_account_encrypted, bank_last4, ifsc)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (user_id) do update set legal_name = $2, pan_encrypted = $3, pan_last4 = $4, method = $5, vpa = $6,
       bank_account_encrypted = $7, bank_last4 = $8, ifsc = $9, razorpayx_fund_account_id = null, validated_at = null, updated_at = now()`,
    [
      v.userId,
      legalName,
      ver.pan_encrypted,
      ver.pan_last4,
      b.method,
      b.method === "upi" ? b.vpa : null,
      b.method === "bank" ? encrypt(b.accountNumber!) : null,
      b.method === "bank" ? b.accountNumber!.slice(-4) : null,
      b.method === "bank" ? b.ifsc : null,
    ],
  );
  await q("update profiles set age_confirmed_at = coalesce(age_confirmed_at, now()) where user_id = $1", [v.userId]);
  return { ok: true };
});
