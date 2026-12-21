import { z } from "zod";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { roomService } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ userId: z.string().min(1) });

export const POST = handler(async (req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const { id } = await ctx.params;
  const { userId } = Body.parse(await req.json());
  const show = await q1<{ room_name: string }>(
    "select room_name from private_shows where id = $1 and creator_id = $2 and status = 'open'",
    [id, v.userId],
  );
  if (!show) throw new HttpError(404, "Private session not found");
  await q1("update private_show_seats set status = 'removed', left_at = now() where show_id = $1 and user_id = $2 and status = 'active'", [id, userId]);
  await roomService().removeParticipant(show.room_name, userId).catch(() => {});
  return { removed: true };
});
