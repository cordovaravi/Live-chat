import { z } from "zod";
import { handler } from "@/lib/api";
import { GIFTS, SUPERCHAT_TIERS, superchatTier } from "@/lib/config";
import { tx, q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { spendOnCreator } from "@/lib/ledger";
import type { RoomEvent } from "@/lib/livekit";
import { checkMessage } from "@/lib/moderation";
import { requireMember, HttpError } from "@/lib/session";
import { addToGoal, emit } from "@/lib/support";

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("gift"), streamId: z.uuid(), giftCode: z.string(), requestId: z.uuid() }),
  z.object({
    kind: z.literal("superchat"),
    streamId: z.uuid(),
    coins: z.number().int().min(SUPERCHAT_TIERS[0].min).max(50_000),
    message: z.string().min(1).max(200),
    requestId: z.uuid(),
  }),
  z.object({ kind: z.literal("tip_menu"), streamId: z.uuid(), itemId: z.uuid(), requestId: z.uuid() }),
]);

/** Gifts, Shoutouts (Superchat) and tip-menu requests. All are paid in coins and count towards the stream goal. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  const s = await q1<{ id: string; creator_id: string; room_name: string }>(
    "select id, creator_id, room_name from streams where id = $1 and status = 'live'",
    [b.streamId],
  );
  if (!s) throw new HttpError(410, "This stream has ended");
  const banned = await q1(
    "select 1 from stream_bans where stream_id = $1 and user_id = $2 and (until is null or until > now())",
    [s.id, v.userId],
  );
  if (banned) throw new HttpError(403, "You are banned from this stream");

  let coins: number;
  let message: string | null = null;
  let label: string | null = null;
  let gift: (typeof GIFTS)[number] | undefined;
  let itemId: string | null = null;
  if (b.kind === "gift") {
    gift = GIFTS.find((g) => g.code === b.giftCode);
    if (!gift) throw new HttpError(400, "Unknown gift");
    coins = gift.coins;
  } else if (b.kind === "superchat") {
    const check = checkMessage(b.message, env.chatBlocklist);
    if (!check.ok) throw new HttpError(400, check.reason);
    coins = b.coins;
    message = check.text;
  } else {
    const item = await q1<{ id: string; label: string; coins: number }>(
      "select id, label, coins from tip_menu_items where id = $1 and creator_id = $2 and active",
      [b.itemId, s.creator_id],
    );
    if (!item) throw new HttpError(404, "That tip menu item is no longer available");
    coins = item.coins;
    label = item.label;
    itemId = item.id;
  }

  const result = await tx(async (c) => {
    const spent = await spendOnCreator(c, {
      userId: v.userId,
      creatorId: s.creator_id,
      coins,
      kind: b.kind,
      key: `${b.kind}:${b.requestId}`,
      meta: { stream_id: s.id, gift: gift?.code, tip_menu_item_id: itemId },
    });
    if (!spent.txnId) return { duplicate: true, balance: spent.balanceCoins, id: b.requestId, goal: null };
    const row = await c.query<{ id: string }>(
      `insert into gifts (stream_id, sender_id, creator_id, kind, gift_code, coins, message, txn_id, tip_menu_item_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [s.id, v.userId, s.creator_id, b.kind, gift?.code ?? null, coins, message ?? label, spent.txnId, itemId],
    );
    const goal = await addToGoal(c, s.id, coins);
    return { duplicate: false, balance: spent.balanceCoins, id: row.rows[0].id, goal };
  });

  if (!result.duplicate) {
    let event: RoomEvent;
    if (gift) {
      event = { type: "gift", id: result.id, name: v.profile.display_name, gift: gift.name, emoji: gift.emoji, coins };
    } else if (b.kind === "superchat") {
      const tier = superchatTier(coins)!;
      event = { type: "superchat", id: result.id, name: v.profile.display_name, text: message!, coins, color: tier.color, pinSeconds: tier.pinSeconds };
    } else {
      event = { type: "tip_menu", id: result.id, name: v.profile.display_name, label: label!, coins };
    }
    await emit(s.room_name, [event, result.goal]);
  }
  return { ok: true, balance: result.balance };
});
