import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { env } from "@/lib/env";
import { roomService } from "@/lib/livekit";
import { billPrivateShows } from "@/lib/private-shows";
import { safeEqualHex } from "@/lib/crypto";
import { endStream } from "@/lib/streams";
import { purgeExpiredDocuments } from "@/lib/kyc/store";

const STALE_AFTER_SECONDS = Number(process.env.STREAM_STALE_SECONDS ?? 180);

/**
 * Called every ~15 s by the worker container:
 * viewer counts, per-minute private-show billing, and ending streams whose creator vanished.
 */
export async function POST(req: Request) {
  if (!safeEqualHex(req.headers.get("x-internal-secret") ?? "", env.internalSecret)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const live = await q<{ id: string; creator_id: string; room_name: string }>(
    "select id, creator_id, room_name from streams where status = 'live'",
  );
  let ended = 0;
  for (const s of live) {
    try {
      const people = await roomService().listParticipants(s.room_name);
      const publishing = people.some(
        (p) => (p.identity === s.creator_id || p.identity === `obs_${s.creator_id}`) && p.tracks.length > 0,
      );
      const viewers = people.filter((p) => p.identity !== s.creator_id && !p.identity.startsWith("obs_") && !p.permission?.hidden).length;
      await q(
        `update streams set viewer_count = $2, peak_viewers = greatest(peak_viewers, $2),
           publisher_seen_at = case when $3 then now() else publisher_seen_at end where id = $1`,
        [s.id, viewers, publishing],
      );
    } catch {
      // room not created yet or LiveKit restarting; staleness check below still applies
    }
  }
  const stale = await q<{ id: string }>(
    `select id from streams where status = 'live' and publisher_seen_at < now() - make_interval(secs => $1)`,
    [STALE_AFTER_SECONDS],
  );
  for (const s of stale) if (await endStream(s.id)) ended++;
  await billPrivateShows();
  await q("delete from stream_bans where until is not null and until < now()");
  await purgeExpiredDocuments();
  return NextResponse.json({ live: live.length, ended });
}
