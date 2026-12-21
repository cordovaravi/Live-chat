import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { roomService } from "@/lib/livekit";
import { requireMember } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const { id } = await ctx.params;
  const r = await q1<{ room_name: string }>(
    `update private_show_seats x set status = 'left', left_at = now() from private_shows ps
     where x.show_id = $1 and x.user_id = $2 and x.status = 'active' and ps.id = x.show_id returning ps.room_name`,
    [id, v.userId],
  );
  if (r) await roomService().removeParticipant(r.room_name, v.userId).catch(() => {});
  return { left: true };
});
