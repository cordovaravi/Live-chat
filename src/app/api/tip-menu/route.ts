import { z } from "zod";
import { handler } from "@/lib/api";
import { TIP_MENU_MAX_ITEMS } from "@/lib/config";
import { q, q1 } from "@/lib/db";
import { requireMember, HttpError } from "@/lib/session";

export const GET = handler(async () => {
  const v = await requireMember();
  return { items: await q("select id, label, coins, sort from tip_menu_items where creator_id = $1 and active order by sort, coins", [v.userId]) };
});

const Body = z.object({ label: z.string().trim().min(1).max(60), coins: z.number().int().min(1).max(50_000) });

export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  if (!v.profile.is_creator) throw new HttpError(403, "Creators only");
  const b = Body.parse(await req.json());
  const n = await q1<{ n: number }>("select count(*)::int as n from tip_menu_items where creator_id = $1 and active", [v.userId]);
  if ((n?.n ?? 0) >= TIP_MENU_MAX_ITEMS) throw new HttpError(400, `Up to ${TIP_MENU_MAX_ITEMS} items`);
  return q1("insert into tip_menu_items (creator_id, label, coins, sort) values ($1, $2, $3, $4) returning id, label, coins, sort", [
    v.userId,
    b.label,
    b.coins,
    n?.n ?? 0,
  ]);
});
