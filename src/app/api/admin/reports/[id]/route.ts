import { z } from "zod";
import { handler } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { requireAdmin, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ action: z.enum(["dismiss", "ban", "unban"]) });

export const POST = handler(async (req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const { action } = Body.parse(await req.json());
  const r = await q1<{ target_user_id: string }>("select target_user_id from reports where id = $1", [id]);
  if (!r) throw new HttpError(404, "Report not found");
  if (action === "ban") await q("update profiles set banned_at = now() where user_id = $1 and role <> 'admin'", [r.target_user_id]);
  if (action === "unban") await q("update profiles set banned_at = null where user_id = $1", [r.target_user_id]);
  await q(
    "update reports set status = $2 where target_user_id = $1 and status = 'open'",
    [r.target_user_id, action === "dismiss" ? "dismissed" : "actioned"],
  );
  return { ok: true };
});
