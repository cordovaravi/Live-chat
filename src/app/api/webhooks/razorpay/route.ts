import { NextResponse } from "next/server";
import { settleCoinOrder } from "@/lib/coins";
import { q, q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { verifyWebhookSignature } from "@/lib/razorpay";

export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig, env.razorpayWebhookSecret)) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const eventId = req.headers.get("x-razorpay-event-id");
  if (eventId) {
    const fresh = await q1("insert into webhook_events (id, source) values ($1, 'razorpay') on conflict do nothing returning id", [eventId]);
    if (!fresh) return NextResponse.json({ ok: true, duplicate: true });
  }
  const evt = JSON.parse(raw) as {
    event: string;
    payload: { payment?: { entity: { id: string; order_id: string; amount: number } } };
  };
  const pay = evt.payload.payment?.entity;
  if (evt.event === "payment.captured" && pay?.order_id) {
    const r = await settleCoinOrder(pay.order_id, pay.id, pay.amount);
    if (!r.credited && r.reason === "amount_mismatch") console.error("razorpay amount mismatch", pay.order_id);
  } else if (evt.event === "payment.failed" && pay?.order_id) {
    await q("update coin_orders set status = 'failed' where razorpay_order_id = $1 and status = 'created'", [pay.order_id]);
  }
  return NextResponse.json({ ok: true });
}
