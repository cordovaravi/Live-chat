import { handler } from "@/lib/api";
import { q } from "@/lib/db";
import { requireMember } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  await q("update tip_menu_items set active = false where id = $1 and creator_id = $2", [(await ctx.params).id, v.userId]);
  return { ok: true };
});
