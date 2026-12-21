import "server-only";
import { q, q1, tx } from "./db";
import { broadcast, closeRoom, publicRoomName } from "./livekit";

/** Close a private session: end every seat, tell the public room, drop the private room. */
export async function closePrivateShow(showId: string) {
  const show = await tx(async (c) => {
    const r = await c.query<{ id: string; room_name: string; stream_id: string; creator_id: string }>(
      `update private_shows set status = 'closed', closed_at = now()
       where id = $1 and status = 'open' returning id, room_name, stream_id, creator_id`,
      [showId],
    );
    if (!r.rows[0]) return null;
    await c.query(
      `update private_show_seats set status = 'ended', left_at = now() where show_id = $1 and status = 'active'`,
      [showId],
    );
    return r.rows[0];
  });
  if (!show) return;
  await broadcast(publicRoomName(show.creator_id), { type: "private_show", status: "closed", showId });
  await closeRoom(show.room_name);
}

/** End a live stream: closes any private session, tells viewers, then deletes the room (which disconnects everyone). */
export async function endStream(streamId: string) {
  const s = await q1<{ id: string; creator_id: string; room_name: string }>(
    `update streams set status = 'ended', ended_at = now() where id = $1 and status = 'live'
     returning id, creator_id, room_name`,
    [streamId],
  );
  if (!s) return false;
  const shows = await q<{ id: string }>("select id from private_shows where stream_id = $1 and status = 'open'", [s.id]);
  for (const sh of shows) await closePrivateShow(sh.id);
  await broadcast(s.room_name, { type: "stream_ended" });
  await q("delete from stream_bans where stream_id = $1", [s.id]);
  // Give the "stream ended" message a moment to arrive before the room disappears.
  setTimeout(() => void closeRoom(s.room_name), 1500);
  return true;
}
