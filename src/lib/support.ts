import "server-only";
import { q, type Tx } from "./db";
import { broadcast, type RoomEvent } from "./livekit";

/** Add coins to the stream's active goal (inside the spend transaction). Returns the event to broadcast. */
export async function addToGoal(c: Tx, streamId: string, coins: number): Promise<RoomEvent | null> {
  const r = await c.query<{ id: string; label: string; raised_coins: number; target_coins: number; status: string }>(
    `update tip_goals set raised_coins = raised_coins + $2,
       status = case when raised_coins + $2 >= target_coins then 'reached' else status end,
       reached_at = case when raised_coins + $2 >= target_coins then now() else reached_at end
     where stream_id = $1 and status = 'active'
     returning id, label, raised_coins, target_coins, status`,
    [streamId, coins],
  );
  const g = r.rows[0];
  if (!g) return null;
  return { type: "goal", goalId: g.id, label: g.label, raised: g.raised_coins, target: g.target_coins, reached: g.status === "reached" };
}

export async function emit(room: string, events: (RoomEvent | null)[]) {
  for (const e of events) if (e) await broadcast(room, e);
}

export interface Supporter {
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  coins: number;
  spent_coins: number;
}

/** Top supporters of a creator over a window, read from the ledger (gifts, tips, private sessions). */
export function topSupporters(creatorId: string, opts: { days?: number; streamStartedAt?: string; limit?: number } = {}) {
  const since = opts.streamStartedAt ?? new Date(Date.now() - (opts.days ?? 30) * 86_400_000).toISOString();
  return q<Supporter>(
    `select a.owner_id as user_id, p.handle, p.display_name, p.avatar_url, p.spent_coins,
            (sum(-e.amount_paise) / 100)::int as coins
     from ledger_txns t
     join ledger_entries e on e.txn_id = t.id
     join ledger_accounts a on a.id = e.account_id and a.kind = 'wallet'
     join profiles p on p.user_id = a.owner_id
     where t.meta->>'creator_id' = $1 and t.created_at >= $2 and e.amount_paise < 0
     group by a.owner_id, p.handle, p.display_name, p.avatar_url, p.spent_coins
     order by coins desc limit $3`,
    [creatorId, since, opts.limit ?? 10],
  );
}
