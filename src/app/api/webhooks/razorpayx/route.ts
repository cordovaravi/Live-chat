import { NextResponse } from "next/server";
import { q, q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { failPayout } from "@/lib/payouts";
import { verifyWebhookSignature } from "@/lib/razorpay";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "", env.razorpayxWebhookSecret)) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const eventId = req.headers.get("x-razorpay-event-id");
  if (eventId) {
    const fresh = await q1("insert into webhook_events (id, source) values ($1, 'razorpayx') on conflict do nothing returning id", [eventId]);
    if (!fresh) return NextResponse.json({ ok: true, duplicate: true });
  }
  const evt = JSON.parse(raw) as { event: string; payload: { payout?: { entity: { id: string; failure_reason?: string; status_details?: { description?: string } } } } };
  const po = evt.payload.payout?.entity;
  if (!po) return NextResponse.json({ ok: true });
  const p = await q1<{ id: string }>("select id from payouts where razorpayx_payout_id = $1", [po.id]);
  if (!p) return NextResponse.json({ ok: true });
  const reason = po.failure_reason ?? po.status_details?.description ?? evt.event;
  switch (evt.event) {
    case "payout.processed":
      await q("update payouts set status = 'processed', updated_at = now() where id = $1 and status = 'processing'", [p.id]);
      break;
    case "payout.failed":
    case "payout.rejected":
      await failPayout(p.id, reason, "failed");
      break;
    case "payout.reversed":
      await failPayout(p.id, reason, "reversed");
      break;
  }
  return NextResponse.json({ ok: true });
}
