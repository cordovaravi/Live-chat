import { randomUUID } from "node:crypto";
import { z } from "zod";
import { handler } from "@/lib/api";
import { levelFor } from "@/lib/config";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { broadcast } from "@/lib/livekit";
import { chatLimiter, checkMessage, slowModeLast } from "@/lib/moderation";
import { requireMember, HttpError } from "@/lib/session";

const Body = z.object({
  streamId: z.uuid(),
  showId: z.uuid().optional(),
  text: z.string().min(1).max(400),
});

/**
 * Chat is never stored. The API checks the message (ban, slow mode, rate limit, word filter)
 * and then relays it into the LiveKit room as a data message.
 */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  const b = Body.parse(await req.json());
  const s = await q1<{ id: string; creator_id: string; room_name: string; slow_mode_seconds: number; followers_only: boolean }>(
    "select id, creator_id, room_name, slow_mode_seconds, followers_only from streams where id = $1 and status = 'live'",
    [b.streamId],
  );
  if (!s) throw new HttpError(410, "This stream has ended, so chat is closed");
  const isCreator = s.creator_id === v.userId;

  let room = s.room_name;
  if (b.showId) {
    const show = await q1<{ room_name: string }>(
      `select ps.room_name from private_shows ps where ps.id = $1 and ps.stream_id = $2 and ps.status = 'open'
         and ($3 or exists (select 1 from private_show_seats x where x.show_id = ps.id and x.user_id = $4 and x.status = 'active'))`,
      [b.showId, s.id, isCreator, v.userId],
    );
    if (!show) throw new HttpError(403, "You are not in this private session");
    room = show.room_name;
  }

  if (!isCreator) {
    const ban = await q1<{ until: string | null }>(
      "select until from stream_bans where stream_id = $1 and user_id = $2 and (until is null or until > now())",
      [s.id, v.userId],
    );
    if (ban) throw new HttpError(403, ban.until ? "You are timed out for a bit" : "You are banned from this chat");
    if (s.followers_only && !b.showId) {
      const f = await q1("select 1 from follows where follower_id = $1 and creator_id = $2", [v.userId, s.creator_id]);
      if (!f) throw new HttpError(403, "Followers-only chat: follow to join in");
    }
    if (s.slow_mode_seconds > 0 && !b.showId) {
      const key = `${s.id}:${v.userId}`;
      const last = slowModeLast.get(key) ?? 0;
      const wait = Math.ceil((last + s.slow_mode_seconds * 1000 - Date.now()) / 1000);
      if (wait > 0) throw new HttpError(429, `Slow mode: wait ${wait}s`);
      slowModeLast.set(key, Date.now());
    }
    if (!chatLimiter.allow(v.userId)) throw new HttpError(429, "You're sending messages too fast");
  }

  const check = checkMessage(b.text, env.chatBlocklist);
  if (!check.ok) throw new HttpError(400, check.reason);

  const id = randomUUID();
  await broadcast(room, {
    type: "chat",
    id,
    userId: v.userId,
    name: v.profile.display_name,
    handle: v.profile.handle,
    text: check.text,
    badge: isCreator ? "creator" : undefined,
    level: levelFor(Number(v.profile.spent_coins)).level,
  });
  return { id };
});
