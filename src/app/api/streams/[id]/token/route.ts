import { randomUUID } from "node:crypto";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { mintToken } from "@/lib/livekit";
import { getViewer, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

/** Watch token. Works signed out (anonymous viewers can watch, not chat). */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const s = await q1<{ room_name: string; creator_id: string }>(
    "select room_name, creator_id from streams where id = $1 and status = 'live'",
    [id],
  );
  if (!s) throw new HttpError(404, "Stream has ended");
  const v = await getViewer();
  if (v?.profile?.banned_at) throw new HttpError(403, "Your account is suspended");
  const isOwner = v?.userId === s.creator_id;
  const token = await mintToken({
    room: s.room_name,
    // Owner watching their own page gets a separate identity so it doesn't kick the studio session.
    identity: v ? (isOwner ? `${v.userId}#watch` : v.userId) : `anon_${randomUUID()}`,
    name: v?.profile?.display_name ?? "Viewer",
    role: { kind: "viewer" },
    ttl: "6h",
  });
  return { token, url: env.livekitPublicUrl };
});
