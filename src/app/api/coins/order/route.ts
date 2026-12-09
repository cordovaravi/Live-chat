import { z } from "zod";
import { handler } from "@/lib/api";
import { COIN_PACKS } from "@/lib/config";
import { q } from "@/lib/db";
import { env } from "@/lib/env";
import { createOrder } from "@/lib/razorpay";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({ packId: z.string() });

export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const { packId } = Body.parse(await req.json());
  const pack = COIN_PACKS.find((p) => p.id === packId);
  if (!pack) throw new HttpError(400, "Unknown coin pack");
  const amount = pack.rupees * 100;
  const coins = pack.coins + pack.bonus;
  const order = await createOrder(amount, `coins_${Date.now()}`, { user_id: v.userId, pack_id: pack.id });
  await q(
    "insert into coin_orders (user_id, pack_id, coins, amount_paise, razorpay_order_id) values ($1, $2, $3, $4, $5)",
    [v.userId, pack.id, coins, amount, order.id],
  );
  return {
    keyId: env.razorpayKeyId,
    orderId: order.id,
    amount,
    coins,
    prefill: { name: v.profile.display_name, email: v.email },
  };
});
