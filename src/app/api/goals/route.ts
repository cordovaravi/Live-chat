import { z } from "zod";
import { handler } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { broadcast } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({
  streamId: z.uuid(),
  label: z.string().trim().min(1).max(80).optional(),
  targetCoins: z.number().int().min(10).max(1_000_000).optional(),
  clear: z.boolean().optional(),
});

/** Set (or clear) the stream's tip goal. Setting a new goal replaces the current one. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  const s = await q1<{ room_name: string }>(
    "select room_name from streams where id = $1 and creator_id = $2 and status = 'live'",
    [b.streamId, v.userId],
  );
  if (!s) throw new HttpError(404, "Go live first");
  await q("update tip_goals set status = 'cleared' where stream_id = $1 and status = 'active'", [b.streamId]);
  if (b.clear || !b.label || !b.targetCoins) {
    await broadcast(s.room_name, { type: "goal", goalId: null });
    return { goal: null };
  }
  const g = await q1<{ id: string }>(
    "insert into tip_goals (stream_id, label, target_coins) values ($1, $2, $3) returning id",
    [b.streamId, b.label, b.targetCoins],
  );
  await broadcast(s.room_name, { type: "goal", goalId: g!.id, label: b.label, raised: 0, target: b.targetCoins, reached: false });
  return { goal: g };
});
