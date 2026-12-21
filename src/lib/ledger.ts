import { CREATOR_SHARE_PERCENT, EARNINGS_HOLD_DAYS, PAISE_PER_COIN, splitPaise } from "./config";
import { pool, type Tx } from "./db";

type Kind = "wallet" | "earnings" | "platform_sales" | "platform_revenue" | "platform_payouts";

export class InsufficientCoins extends Error {
  constructor(public balanceCoins: number) {
    super("Not enough coins");
  }
}

/** A business rule refused the operation (shown to the user as a 400). */
export class LedgerRuleError extends Error {}

export async function accountId(c: Tx, ownerId: string | null, kind: Kind): Promise<number> {
  const found = await c.query<{ id: number }>(
    "select id from ledger_accounts where owner_id is not distinct from $1 and kind = $2",
    [ownerId, kind],
  );
  if (found.rows[0]) return found.rows[0].id;
  const ins = await c.query<{ id: number }>(
    `insert into ledger_accounts (owner_id, kind) values ($1, $2)
     on conflict (owner_id, kind) do update set kind = excluded.kind returning id`,
    [ownerId, kind],
  );
  return ins.rows[0].id;
}

interface Entry {
  account: number;
  amount: number; // paise, signed
  availableAt?: Date;
}

/** Write one balanced transaction. Returns null if this idempotency key was already used. */
export async function post(
  c: Tx,
  t: { kind: string; key: string; meta?: Record<string, unknown>; entries: Entry[] },
): Promise<string | null> {
  const sum = t.entries.reduce((s, e) => s + e.amount, 0);
  if (sum !== 0) throw new Error(`Unbalanced ledger txn ${t.kind}: ${sum}`);
  if (t.entries.some((e) => !Number.isInteger(e.amount))) throw new Error("Ledger amounts must be whole paise");
  const ins = await c.query<{ id: string }>(
    `insert into ledger_txns (kind, idempotency_key, meta) values ($1, $2, $3)
     on conflict (idempotency_key) do nothing returning id`,
    [t.kind, t.key, JSON.stringify(t.meta ?? {})],
  );
  const txnId = ins.rows[0]?.id;
  if (!txnId) return null;
  for (const e of t.entries) {
    if (e.amount === 0) continue;
    await c.query(
      "insert into ledger_entries (txn_id, account_id, amount_paise, available_at) values ($1, $2, $3, coalesce($4, now()))",
      [txnId, e.account, e.amount, e.availableAt ?? null],
    );
  }
  return txnId;
}

/** Lock the user's wallet row (serialises spends) and return its balance in paise. */
export async function lockWallet(c: Tx, userId: string) {
  const id = await accountId(c, userId, "wallet");
  await c.query("select id from ledger_accounts where id = $1 for update", [id]);
  const r = await c.query<{ s: number }>(
    "select coalesce(sum(amount_paise), 0) as s from ledger_entries where account_id = $1",
    [id],
  );
  return { id, balance: r.rows[0].s };
}

export async function walletCoins(userId: string): Promise<number> {
  const r = await pool.query<{ s: number }>(
    `select coalesce(sum(e.amount_paise), 0) as s from ledger_entries e
     join ledger_accounts a on a.id = e.account_id where a.owner_id = $1 and a.kind = 'wallet'`,
    [userId],
  );
  return Math.floor(r.rows[0].s / PAISE_PER_COIN);
}

/** Coins bought with Razorpay. */
export async function creditPurchase(c: Tx, userId: string, coins: number, key: string, meta: Record<string, unknown>) {
  const wallet = await accountId(c, userId, "wallet");
  const sales = await accountId(c, null, "platform_sales");
  const paise = coins * PAISE_PER_COIN;
  return post(c, {
    kind: "coin_purchase",
    key,
    meta,
    entries: [
      { account: wallet, amount: paise },
      { account: sales, amount: -paise },
    ],
  });
}

/**
 * Spend a viewer's coins on a creator (gift, Superchat, private-show minute or seat).
 * Creator share lands in earnings and becomes withdrawable after the hold period.
 */
export async function spendOnCreator(
  c: Tx,
  t: { userId: string; creatorId: string; coins: number; kind: string; key: string; meta?: Record<string, unknown> },
) {
  if (!Number.isInteger(t.coins) || t.coins <= 0) throw new Error("Invalid coin amount");
  if (t.userId === t.creatorId) throw new LedgerRuleError("You cannot spend coins on your own stream");
  const wallet = await lockWallet(c, t.userId);
  const paise = t.coins * PAISE_PER_COIN;
  if (wallet.balance < paise) throw new InsufficientCoins(Math.floor(wallet.balance / PAISE_PER_COIN));
  const earnings = await accountId(c, t.creatorId, "earnings");
  const revenue = await accountId(c, null, "platform_revenue");
  const split = splitPaise(paise, CREATOR_SHARE_PERCENT);
  const availableAt = new Date(Date.now() + EARNINGS_HOLD_DAYS * 86_400_000);
  const txnId = await post(c, {
    kind: t.kind,
    key: t.key,
    meta: { ...t.meta, coins: t.coins, creator_id: t.creatorId },
    entries: [
      { account: wallet.id, amount: -paise },
      { account: earnings, amount: split.creator, availableAt },
      { account: revenue, amount: split.platform },
    ],
  });
  if (txnId) await c.query("update profiles set spent_coins = spent_coins + $2 where user_id = $1", [t.userId, t.coins]);
  return { txnId, balanceCoins: Math.floor((wallet.balance - (txnId ? paise : 0)) / PAISE_PER_COIN) };
}

export async function earningsSummary(c: Tx | typeof pool, creatorId: string) {
  const r = await c.query<{ available: number; pending: number; lifetime: number }>(
    `select
       coalesce(sum(e.amount_paise) filter (where e.available_at <= now()), 0) as available,
       coalesce(sum(e.amount_paise) filter (where e.available_at > now()), 0) as pending,
       coalesce(sum(e.amount_paise) filter (where e.amount_paise > 0), 0) as lifetime
     from ledger_entries e join ledger_accounts a on a.id = e.account_id
     where a.owner_id = $1 and a.kind = 'earnings'`,
    [creatorId],
  );
  return r.rows[0];
}

/** Move withdrawable earnings into the payout reserve when a creator asks for a payout. */
export async function reservePayout(c: Tx, creatorId: string, paise: number, payoutId: string) {
  const earnings = await accountId(c, creatorId, "earnings");
  await c.query("select id from ledger_accounts where id = $1 for update", [earnings]);
  const { available } = await earningsSummary(c, creatorId);
  if (available < paise) throw new LedgerRuleError("Amount is more than your withdrawable balance");
  const reserve = await accountId(c, null, "platform_payouts");
  return post(c, {
    kind: "payout_reserve",
    key: `payout_reserve:${payoutId}`,
    meta: { payout_id: payoutId },
    entries: [
      { account: earnings, amount: -paise },
      { account: reserve, amount: paise },
    ],
  });
}

/** Give the money back to the creator when a payout is rejected, fails or is reversed. */
export async function releasePayout(c: Tx, creatorId: string, paise: number, payoutId: string) {
  const earnings = await accountId(c, creatorId, "earnings");
  const reserve = await accountId(c, null, "platform_payouts");
  return post(c, {
    kind: "payout_release",
    key: `payout_release:${payoutId}`,
    meta: { payout_id: payoutId },
    entries: [
      { account: reserve, amount: -paise },
      { account: earnings, amount: paise },
    ],
  });
}

/**
 * What fans spent on a creator and how it split: the platform fee and the creator's share.
 * Read from the same transactions that credited the creator, so it always matches the ledger.
 */
export async function earningsSplit(c: Tx | typeof pool, creatorId: string) {
  const r = await c.query<{ fans_paise: string; fee_paise: string; creator_paise: string }>(
    `with credits as (
       select e.txn_id, e.amount_paise from ledger_entries e
       join ledger_accounts a on a.id = e.account_id and a.kind = 'earnings' and a.owner_id = $1
       join ledger_txns t on t.id = e.txn_id and t.kind not like 'payout%'
       where e.amount_paise > 0
     )
     select coalesce((select sum(amount_paise) from credits), 0) as creator_paise,
            coalesce((select sum(e.amount_paise) from ledger_entries e
                      join ledger_accounts a on a.id = e.account_id and a.kind = 'platform_revenue'
                      where e.txn_id in (select txn_id from credits) and e.amount_paise > 0), 0) as fee_paise,
            coalesce((select -sum(e.amount_paise) from ledger_entries e
                      join ledger_accounts a on a.id = e.account_id and a.kind = 'wallet'
                      where e.txn_id in (select txn_id from credits)), 0) as fans_paise`,
    [creatorId],
  );
  const row = r.rows[0];
  return { fans: Number(row.fans_paise), fee: Number(row.fee_paise), creator: Number(row.creator_paise) };
}
