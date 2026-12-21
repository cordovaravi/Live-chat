import { z } from "zod";
import { handler } from "@/lib/api";
import { requestPayout } from "@/lib/payouts";
import { requireMember, HttpError } from "@/lib/session";
import { isVerified } from "@/lib/kyc/store";

// Leave out amountRupees (or send all: true) to withdraw everything that is withdrawable: the one-tap button.
const Body = z.object({ amountRupees: z.number().int().positive().optional(), all: z.boolean().optional() });

/**
 * Creator withdraws. Money moves to the payout reserve, then a verified creator's payout within the instant limits
 * is sent to their UPI ID (or bank) straight away. Bigger ones wait for an admin.
 */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json().catch(() => ({})));
  if (!(await isVerified(v.userId))) throw new HttpError(403, "Verify your identity before withdrawing");
  return requestPayout(v.userId, b.all || b.amountRupees === undefined ? null : b.amountRupees * 100);
});
