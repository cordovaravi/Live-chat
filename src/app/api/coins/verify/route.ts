import { z } from "zod";
import { handler } from "@/lib/api";
import { settleCoinOrder } from "@/lib/coins";
import { walletCoins } from "@/lib/ledger";
import { fetchPayment, verifyPaymentSignature } from "@/lib/razorpay";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
});

/** Called by Checkout's success handler. The webhook is the backup if the browser closes first. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  if (!verifyPaymentSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature)) {
    throw new HttpError(400, "Payment signature did not match");
  }
  const p = await fetchPayment(b.razorpay_payment_id);
  if (p.order_id !== b.razorpay_order_id || !["captured", "authorized"].includes(p.status)) {
    throw new HttpError(402, "Payment is not complete yet. Coins will appear once it is confirmed.");
  }
  const r = await settleCoinOrder(b.razorpay_order_id, b.razorpay_payment_id, p.amount);
  if (r.reason === "unknown_order" || r.reason === "amount_mismatch") throw new HttpError(400, "This payment doesn't match your order. Contact support.");
  if ("userId" in r && r.userId !== v.userId) throw new HttpError(403, "Order belongs to someone else");
  return { coins: await walletCoins(v.userId) };
});
