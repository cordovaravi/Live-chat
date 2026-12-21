import { randomUUID } from "node:crypto";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { mintToken, publicRoomName } from "@/lib/livekit";
import { HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ key: string }> };

/** Token for the OBS browser-source overlay: hidden, receive-only. */
export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const { key } = await ctx.params;
  const p = await q1<{ user_id: string }>("select user_id from profiles where overlay_key = $1", [key]);
  if (!p) throw new HttpError(404, "Unknown overlay link");
  const token = await mintToken({
    room: publicRoomName(p.user_id),
    identity: `overlay_${randomUUID()}`,
    name: "overlay",
    role: { kind: "overlay" },
    ttl: "24h",
  });
  return { token, url: env.livekitPublicUrl };
});
