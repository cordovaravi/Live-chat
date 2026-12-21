import { z } from "zod";
import { handler } from "@/lib/api";
import { KYC } from "@/lib/config";
import { q } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { logKyc } from "@/lib/kyc/store";

const Body = z.object({ agree: z.literal(true, { message: "Please agree to continue" }) });

export const POST = handler(async (req: Request) => {
  const { viewer } = await requireEditableVerification();
  Body.parse(await req.json());
  await q("update creator_verifications set consent_at = now(), consent_version = $2, updated_at = now() where user_id = $1", [
    viewer.userId,
    KYC.consentVersion,
  ]);
  await logKyc(viewer.userId, "consent", "creator", { version: KYC.consentVersion });
  return verificationSnapshot(viewer.userId);
});
