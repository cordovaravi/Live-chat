import "server-only";
import { tx } from "./db";
import { creditPurchase } from "./ledger";

/**
 * Mark a Razorpay order paid and credit the coins. Safe to call from both the checkout
 * callback and the webhook: whichever arrives first credits, the other is a no-op.
 */
export async function settleCoinOrder(orderId: string, paymentId: string, amountPaise?: number) {
  return tx(async (c) => {
    const r = await c.query<{ id: string; user_id: string; coins: number; amount_paise: number; status: string }>(
      "select id, user_id, coins, amount_paise, status from coin_orders where razorpay_order_id = $1 for update",
      [orderId],
    );
    const order = r.rows[0];
    if (!order) return { credited: false, reason: "unknown_order" as const };
    if (amountPaise !== undefined && amountPaise !== order.amount_paise) {
      return { credited: false, reason: "amount_mismatch" as const };
    }
    if (order.status === "paid") return { credited: false, reason: "already_paid" as const, userId: order.user_id };
    await c.query("update coin_orders set status = 'paid', razorpay_payment_id = $2, paid_at = now() where id = $1", [order.id, paymentId]);
    await creditPurchase(c, order.user_id, order.coins, `coin_order:${order.id}`, { order_id: orderId, payment_id: paymentId });
    return { credited: true, userId: order.user_id, coins: order.coins };
  });
}
