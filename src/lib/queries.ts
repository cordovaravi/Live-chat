import "server-only";
import { q, q1 } from "./db";

export interface LiveCard {
  id: string;
  title: string;
  game_slug: string | null;
  game_name: string | null;
  language: string;
  tags: string[];
  viewer_count: number;
  started_at: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
}

const CARD_SELECT = `
  select s.id, s.title, s.game_slug, g.name as game_name, s.language, s.tags, s.viewer_count, s.started_at,
         p.handle, p.display_name, p.avatar_url
  from streams s
  join profiles p on p.user_id = s.creator_id
  left join games g on g.slug = s.game_slug
  where s.status = 'live' and p.banned_at is null`;

export function liveStreams(f: { game?: string; language?: string; followerId?: string; limit?: number } = {}) {
  const params: unknown[] = [];
  let sql = CARD_SELECT;
  if (f.game) {
    params.push(f.game);
    sql += ` and s.game_slug = $${params.length}`;
  }
  if (f.language) {
    params.push(f.language);
    sql += ` and s.language = $${params.length}`;
  }
  if (f.followerId) {
    params.push(f.followerId);
    sql += ` and s.creator_id in (select creator_id from follows where follower_id = $${params.length})`;
  }
  params.push(Math.min(f.limit ?? 48, 100));
  sql += ` order by s.viewer_count desc, s.started_at desc limit $${params.length}`;
  return q<LiveCard>(sql, params);
}

export function games() {
  return q<{ slug: string; name: string; live: number }>(
    `select g.slug, g.name, count(s.id)::int as live from games g
     left join streams s on s.game_slug = g.slug and s.status = 'live'
     group by g.slug order by g.sort`,
  );
}

export function game(slug: string) {
  return q1<{ slug: string; name: string }>("select slug, name from games where slug = $1", [slug]);
}

export interface Channel {
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  main_game: string | null;
  main_game_name: string | null;
  is_creator: boolean;
  followers: number;
  created_at: string;
}

export function channelByHandle(handle: string) {
  return q1<Channel>(
    `select p.user_id, p.handle, p.display_name, p.avatar_url, p.bio, p.main_game, g.name as main_game_name, p.is_creator,
            (select count(*)::int from follows f where f.creator_id = p.user_id) as followers, p.created_at
     from profiles p left join games g on g.slug = p.main_game
     where p.handle = $1 and p.banned_at is null`,
    [handle.toLowerCase()],
  );
}

export interface StreamRow {
  id: string;
  creator_id: string;
  room_name: string;
  title: string;
  game_slug: string | null;
  game_name: string | null;
  tags: string[];
  language: string;
  source: "browser" | "obs";
  status: "live" | "ended";
  slow_mode_seconds: number;
  followers_only: boolean;
  viewer_count: number;
  started_at: string;
  ended_at: string | null;
}

export function liveStreamFor(creatorId: string) {
  return q1<StreamRow>(
    `select s.*, g.name as game_name from streams s left join games g on g.slug = s.game_slug
     where s.creator_id = $1 and s.status = 'live'`,
    [creatorId],
  );
}

export function pastStreams(creatorId: string, limit = 10) {
  return q<StreamRow & { peak_viewers: number }>(
    `select s.*, g.name as game_name from streams s left join games g on g.slug = s.game_slug
     where s.creator_id = $1 and s.status = 'ended' order by s.started_at desc limit $2`,
    [creatorId, limit],
  );
}

export interface OpenShow {
  id: string;
  mode: "text" | "voice" | "video";
  pricing: "per_minute" | "per_seat";
  price_coins: number;
  max_seats: number;
  seats_taken: number;
  room_name: string;
}

export function openShowForStream(streamId: string) {
  return q1<OpenShow>(
    `select ps.id, ps.mode, ps.pricing, ps.price_coins, ps.max_seats, ps.room_name,
            (select count(*)::int from private_show_seats x where x.show_id = ps.id and x.status = 'active') as seats_taken
     from private_shows ps where ps.stream_id = $1 and ps.status = 'open'`,
    [streamId],
  );
}

export async function isFollowing(followerId: string, creatorId: string) {
  return !!(await q1("select 1 from follows where follower_id = $1 and creator_id = $2", [followerId, creatorId]));
}
