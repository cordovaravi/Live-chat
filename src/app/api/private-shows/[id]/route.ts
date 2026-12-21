import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { mintToken } from "@/lib/livekit";
import { closePrivateShow } from "@/lib/streams";
import { requireMember, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

async function ownShow(id: string, userId: string) {
  const show = await q1<{ id: string; room_name: string; creator_id: string }>(
    "select id, room_name, creator_id from private_shows where id = $1 and status = 'open'",
    [id],
  );
  if (!show) throw new HttpError(404, "Private session is closed");
  if (show.creator_id !== userId) throw new HttpError(403, "Not your private session");
  return show;
}

/** Host token, for the creator to rejoin after a refresh. */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const show = await ownShow((await ctx.params).id, v.userId);
  const token = await mintToken({ room: show.room_name, identity: v.userId, name: v.profile.display_name, role: { kind: "private_host" } });
  return { token, url: env.livekitPublicUrl };
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const show = await ownShow((await ctx.params).id, v.userId);
  await closePrivateShow(show.id);
  return { closed: true };
});
