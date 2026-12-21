import { z } from "zod";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { mintToken, publicRoomName, roomService } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";
import { env } from "@/lib/env";
import { KYC } from "@/lib/config";
import { isVerified } from "@/lib/kyc/store";

const Body = z.object({
  title: z.string().trim().min(1, "Add a title").max(120),
  gameSlug: z.string().max(40).nullable(),
  tags: z.array(z.string().trim().toLowerCase().max(20)).max(5).default([]),
  language: z.string().min(2).max(5),
  source: z.enum(["browser", "obs"]),
});

/** Creator's current live stream and a fresh publishing token (to resume the studio after a refresh). */
export const GET = handler(async () => {
  const v = await requireMember();
  const s = await q1<{ id: string; room_name: string }>(
    "select id, room_name from streams where creator_id = $1 and status = 'live'",
    [v.userId],
  );
  if (!s) return { streamId: null };
  const token = await mintToken({ room: s.room_name, identity: v.userId, name: v.profile.display_name, role: { kind: "creator" }, ttl: "12h" });
  return { streamId: s.id, token, url: env.livekitPublicUrl };
});

/** Go live. Returns the creator's publishing token (browser) or nothing extra (OBS). */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  if (!v.profile.is_creator) throw new HttpError(403, "Turn on creator mode in your profile first");
  if (KYC.requiredToStream && !(await isVerified(v.userId)))
    throw new HttpError(403, "Verify your identity before going live: /studio/verify");
  const b = Body.parse(await req.json());
  const room = publicRoomName(v.userId);
  let stream;
  try {
    stream = await q1<{ id: string }>(
      `insert into streams (creator_id, room_name, title, game_slug, tags, language, source)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [v.userId, room, b.title, b.gameSlug, b.tags.filter(Boolean), b.language, b.source],
    );
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new HttpError(409, "You are already live");
    throw e;
  }
  // Pre-create the room so viewers who arrive first don't race the creator.
  await roomService()
    .createRoom({ name: room, emptyTimeout: 10 * 60, departureTimeout: 120, maxParticipants: 5000 })
    .catch((e) => console.warn("createRoom", e.message));
  const token = await mintToken({
    room,
    identity: v.userId,
    name: v.profile.display_name,
    role: { kind: "creator" },
    ttl: "12h",
  });
  return { streamId: stream!.id, token, url: env.livekitPublicUrl };
});
