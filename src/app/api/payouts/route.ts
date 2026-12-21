import { z } from "zod";
import { handler } from "@/lib/api";
import { MIN_PAYOUT_PAISE } from "@/lib/config";
import { tx } from "@/lib/db";
import { reservePayout } from "@/lib/ledger";
import { requireMember, HttpError } from "@/lib/session";
import { isVerified } from "@/lib/kyc/store";

const Body = z.object({ amountRupees: z.number().int().positive() });

/** Creator asks to withdraw. Money moves to the payout reserve now; an admin approves it before it is sent. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const { amountRupees } = Body.parse(await req.json());
  const paise = amountRupees * 100;
  if (!(await isVerified(v.userId))) throw new HttpError(403, "Verify your identity before withdrawing");
  if (paise < MIN_PAYOUT_PAISE) throw new HttpError(400, `Minimum withdrawal is ₹${MIN_PAYOUT_PAISE / 100}`);
  return tx(async (c) => {
    const k = await c.query("select 1 from kyc where user_id = $1", [v.userId]);
    if (!k.rowCount) throw new HttpError(400, "Add your payout details first");
    const open = await c.query("select 1 from payouts where creator_id = $1 and status in ('requested', 'processing')", [v.userId]);
    if (open.rowCount) throw new HttpError(409, "You already have a payout in progress");
    const p = await c.query<{ id: string }>(
      "insert into payouts (creator_id, amount_paise) values ($1, $2) returning id",
      [v.userId, paise],
    );
    await reservePayout(c, v.userId, paise, p.rows[0].id);
    return { payoutId: p.rows[0].id };
  });
});
