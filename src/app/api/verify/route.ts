import { handler } from "@/lib/api";
import { verificationSnapshot } from "@/lib/kyc/guard";
import { requireMember } from "@/lib/session";

export const dynamic = "force-dynamic";

/** The creator's own verification state, masked. */
export const GET = handler(async () => {
  const v = await requireMember();
  return verificationSnapshot(v.userId);
});
