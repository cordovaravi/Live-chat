import { z } from "zod";
import { handler } from "@/lib/api";
import { PRIVATE_SHOW } from "@/lib/config";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { broadcast, mintToken, privateRoomName, roomService } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({
  streamId: z.uuid(),
  mode: z.enum(["text", "voice", "video"]),
  pricing: z.enum(["per_minute", "per_seat"]).default(PRIVATE_SHOW.defaultPricing),
  priceCoins: z.number().int().min(PRIVATE_SHOW.minPriceCoins).max(PRIVATE_SHOW.maxPriceCoins),
  maxSeats: z.number().int().min(1).max(PRIVATE_SHOW.maxSeats),
});

/** Creator opens a private session during a live stream. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  const s = await q1<{ id: string; room_name: string }>(
    "select id, room_name from streams where id = $1 and creator_id = $2 and status = 'live'",
    [b.streamId, v.userId],
  );
  if (!s) throw new HttpError(404, "Go live first: private sessions only run during a live stream");
  const id = crypto.randomUUID();
  const room = privateRoomName(id);
  try {
    await q1(
      `insert into private_shows (id, stream_id, creator_id, room_name, mode, pricing, price_coins, max_seats)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, s.id, v.userId, room, b.mode, b.pricing, b.priceCoins, b.maxSeats],
    );
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new HttpError(409, "A private session is already open");
    throw e;
  }
  await roomService()
    .createRoom({ name: room, emptyTimeout: 300, maxParticipants: b.maxSeats + 2 })
    .catch((e) => console.warn("createRoom", e.message));
  await broadcast(s.room_name, {
    type: "private_show",
    status: "open",
    showId: id,
    mode: b.mode,
    pricing: b.pricing,
    priceCoins: b.priceCoins,
    seatsLeft: b.maxSeats,
  });
  const token = await mintToken({ room, identity: v.userId, name: v.profile.display_name, role: { kind: "private_host" } });
  return { showId: id, token, url: env.livekitPublicUrl };
});
