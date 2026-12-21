import { z } from "zod";
import { handler } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { broadcast } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({
  streamId: z.uuid(),
  userId: z.string().min(1),
  action: z.enum(["timeout", "ban", "unban"]),
  seconds: z.number().int().min(10).max(86_400).default(300),
});

export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  const s = await q1<{ creator_id: string; room_name: string }>(
    "select creator_id, room_name from streams where id = $1 and status = 'live'",
    [b.streamId],
  );
  if (!s) throw new HttpError(404, "Stream is not live");
  if (s.creator_id !== v.userId && v.profile.role !== "admin") throw new HttpError(403, "Only the creator can moderate");
  if (b.userId === s.creator_id) throw new HttpError(400, "You can't moderate the creator");
  if (b.action === "unban") {
    await q("delete from stream_bans where stream_id = $1 and user_id = $2", [b.streamId, b.userId]);
    return { ok: true };
  }
  const until = b.action === "timeout" ? new Date(Date.now() + b.seconds * 1000) : null;
  await q(
    `insert into stream_bans (stream_id, user_id, until, created_by) values ($1, $2, $3, $4)
     on conflict (stream_id, user_id) do update set until = $3, created_by = $4, created_at = now()`,
    [b.streamId, b.userId, until, v.userId],
  );
  await broadcast(s.room_name, { type: "moderation", action: "delete_user_messages", userId: b.userId });
  return { ok: true };
});
