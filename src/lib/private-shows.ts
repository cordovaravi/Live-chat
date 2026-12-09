import "server-only";
import { tx, type Tx } from "./db";
import { InsufficientCoins, spendOnCreator } from "./ledger";
import { roomService } from "./livekit";

export interface ShowRow {
  id: string;
  stream_id: string;
  creator_id: string;
  room_name: string;
  mode: "text" | "voice" | "video";
  pricing: "per_minute" | "per_seat";
  price_coins: number;
  max_seats: number;
  status: "open" | "closed";
}

/** Charge one more minute for a seat. Returns false if the viewer ran out of coins (seat is closed). */
export async function chargeSeatMinute(c: Tx, show: ShowRow, seat: { id: string; user_id: string; minutes_charged: number }) {
  const n = seat.minutes_charged + 1;
  try {
    const r = await spendOnCreator(c, {
      userId: seat.user_id,
      creatorId: show.creator_id,
      coins: show.price_coins,
      kind: "private_show_minute",
      key: `ps_minute:${seat.id}:${n}`,
      meta: { show_id: show.id, seat_id: seat.id, minute: n },
    });
    if (r.txnId) {
      await c.query(
        `update private_show_seats set minutes_charged = $2, coins_spent = coins_spent + $3,
           paid_until = paid_until + interval '1 minute' where id = $1`,
        [seat.id, n, show.price_coins],
      );
    }
    return true;
  } catch (e) {
    if (!(e instanceof InsufficientCoins)) throw e;
    await c.query("update private_show_seats set status = 'out_of_coins', left_at = now() where id = $1", [seat.id]);
    return false;
  }
}

/** Run by the worker every few seconds: bill per-minute seats and drop seats whose viewer left. */
export async function billPrivateShows() {
  const shows = await tx(async (c) =>
    (await c.query<ShowRow>("select * from private_shows where status = 'open'")).rows,
  );
  for (const show of shows) {
    let present: Set<string> | null = null;
    try {
      present = new Set((await roomService().listParticipants(show.room_name)).map((p) => p.identity));
    } catch {
      present = null; // LiveKit unreachable: don't drop anyone this round
    }
    const kicked: string[] = [];
    await tx(async (c) => {
      const seats = (
        await c.query<{ id: string; user_id: string; minutes_charged: number; paid_until: Date; joined_at: Date }>(
          "select id, user_id, minutes_charged, paid_until, joined_at from private_show_seats where show_id = $1 and status = 'active' for update",
          [show.id],
        )
      ).rows;
      for (const seat of seats) {
        const graceOver = Date.now() - seat.joined_at.getTime() > 90_000;
        if (present && graceOver && !present.has(seat.user_id)) {
          await c.query("update private_show_seats set status = 'left', left_at = now() where id = $1", [seat.id]);
          continue;
        }
        if (show.pricing !== "per_minute" || seat.paid_until.getTime() > Date.now()) continue;
        const ok = await chargeSeatMinute(c, show, seat);
        if (!ok) kicked.push(seat.user_id);
      }
    });
    for (const id of kicked) await roomService().removeParticipant(show.room_name, id).catch(() => {});
  }
}
