import { z } from "zod";
import { handler } from "@/lib/api";
import { q } from "@/lib/db";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({ creatorId: z.string().min(1), follow: z.boolean() });

export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  if (b.creatorId === v.userId) throw new HttpError(400, "You can't follow yourself");
  if (b.follow) await q("insert into follows (follower_id, creator_id) values ($1, $2) on conflict do nothing", [v.userId, b.creatorId]);
  else await q("delete from follows where follower_id = $1 and creator_id = $2", [v.userId, b.creatorId]);
  return { following: b.follow };
});
