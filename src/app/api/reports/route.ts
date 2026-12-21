import { z } from "zod";
import { handler } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { requireMember } from "@/lib/session";

const Body = z.object({
  targetUserId: z.string().min(1),
  streamId: z.uuid().optional(),
  showId: z.uuid().optional(),
  messageText: z.string().max(500).optional(),
  reason: z.string().trim().min(1).max(300),
});

export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  await q(
    `insert into reports (reporter_id, stream_id, show_id, target_user_id, message_text, reason) values ($1, $2, $3, $4, $5, $6)`,
    [v.userId, b.streamId ?? null, b.showId ?? null, b.targetUserId, b.messageText ?? null, b.reason],
  );
  // Automatic suspension after repeated reports from different people in 24 hours (reviewed by admins).
  const n = await q1<{ n: number }>(
    `select count(distinct reporter_id)::int as n from reports
     where target_user_id = $1 and created_at > now() - interval '24 hours' and status = 'open'`,
    [b.targetUserId],
  );
  if ((n?.n ?? 0) >= Number(process.env.AUTO_BAN_REPORTS ?? 5)) {
    await q("update profiles set banned_at = now() where user_id = $1 and role <> 'admin' and banned_at is null", [b.targetUserId]);
  }
  return { ok: true };
});
