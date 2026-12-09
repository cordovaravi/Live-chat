import { z } from "zod";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { broadcast } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";
import { endStream } from "@/lib/streams";

type Ctx = { params: Promise<{ id: string }> };

async function ownStream(id: string, userId: string) {
  const s = await q1<{ id: string; room_name: string; creator_id: string }>(
    "select id, room_name, creator_id from streams where id = $1 and status = 'live'",
    [id],
  );
  if (!s) throw new HttpError(404, "Stream is not live");
  if (s.creator_id !== userId) throw new HttpError(403, "Not your stream");
  return s;
}

const Patch = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  slowModeSeconds: z.number().int().min(0).max(300).optional(),
  followersOnly: z.boolean().optional(),
});

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const { id } = await ctx.params;
  const s = await ownStream(id, v.userId);
  const b = Patch.parse(await req.json());
  const row = await q1<{ slow_mode_seconds: number; followers_only: boolean }>(
    `update streams set title = coalesce($2, title), slow_mode_seconds = coalesce($3, slow_mode_seconds),
       followers_only = coalesce($4, followers_only) where id = $1 returning slow_mode_seconds, followers_only`,
    [id, b.title ?? null, b.slowModeSeconds ?? null, b.followersOnly ?? null],
  );
  await broadcast(s.room_name, { type: "settings", slowModeSeconds: row!.slow_mode_seconds, followersOnly: row!.followers_only });
  return row;
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const { id } = await ctx.params;
  await ownStream(id, v.userId);
  await endStream(id);
  return { ended: true };
});
