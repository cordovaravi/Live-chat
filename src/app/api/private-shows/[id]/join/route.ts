import { handler } from "@/lib/api";
import { tx } from "@/lib/db";
import { env } from "@/lib/env";
import { spendOnCreator } from "@/lib/ledger";
import { broadcast, mintToken, publicRoomName } from "@/lib/livekit";
import type { ShowRow } from "@/lib/private-shows";
import { requireMember, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Take a seat. Per-minute shows charge the first minute now and then every minute (worker);
 * per-seat shows charge the seat price once. Rejoining an active seat is free.
 */
export const POST = handler(async (_req: Request, ctx: Ctx) => {
  const v = await requireMember();
  const { id } = await ctx.params;
  const out = await tx(async (c) => {
    const show = (await c.query<ShowRow>("select * from private_shows where id = $1 for update", [id])).rows[0];
    if (!show || show.status !== "open") throw new HttpError(410, "This private session has closed");
    if (show.creator_id === v.userId) throw new HttpError(400, "You are hosting this show");
    if (show.mode !== "text" && !v.profile.age_confirmed_at) {
      throw new HttpError(403, "Voice and video private sessions are 18+. Confirm your age in your profile first.");
    }
    const banned = await c.query(
      "select 1 from stream_bans where stream_id = $1 and user_id = $2 and (until is null or until > now())",
      [show.stream_id, v.userId],
    );
    if (banned.rowCount) throw new HttpError(403, "You are banned from this stream");

    const existing = await c.query<{ id: string }>(
      "select id from private_show_seats where show_id = $1 and user_id = $2 and status = 'active'",
      [show.id, v.userId],
    );
    let seatsLeft: number;
    const taken = await c.query<{ n: number }>(
      "select count(*)::int as n from private_show_seats where show_id = $1 and status = 'active'",
      [show.id],
    );
    if (!existing.rows[0]) {
      if (taken.rows[0].n >= show.max_seats) throw new HttpError(409, "All seats are taken");
      const seat = await c.query<{ id: string }>(
        `insert into private_show_seats (show_id, user_id, paid_until, minutes_charged, coins_spent)
         values ($1, $2, case when $3 = 'per_seat' then 'infinity'::timestamptz else now() + interval '1 minute' end, $4, $5)
         returning id`,
        [show.id, v.userId, show.pricing, show.pricing === "per_minute" ? 1 : 0, show.price_coins],
      );
      await spendOnCreator(c, {
        userId: v.userId,
        creatorId: show.creator_id,
        coins: show.price_coins,
        kind: show.pricing === "per_minute" ? "private_show_minute" : "private_show_seat",
        key: show.pricing === "per_minute" ? `ps_minute:${seat.rows[0].id}:1` : `ps_seat:${seat.rows[0].id}`,
        meta: { show_id: show.id, seat_id: seat.rows[0].id },
      });
      seatsLeft = show.max_seats - taken.rows[0].n - 1;
    } else {
      seatsLeft = show.max_seats - taken.rows[0].n;
    }
    return { show, seatsLeft };
  });

  await broadcast(publicRoomName(out.show.creator_id), {
    type: "private_show",
    status: "open",
    showId: out.show.id,
    mode: out.show.mode,
    pricing: out.show.pricing,
    priceCoins: out.show.price_coins,
    seatsLeft: out.seatsLeft,
  });
  const token = await mintToken({
    room: out.show.room_name,
    identity: v.userId,
    name: v.profile.display_name,
    role: { kind: "private_guest", mode: out.show.mode },
    ttl: "3h",
  });
  return { token, url: env.livekitPublicUrl, mode: out.show.mode, pricing: out.show.pricing, priceCoins: out.show.price_coins };
});
