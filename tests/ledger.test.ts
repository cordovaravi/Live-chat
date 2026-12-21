/**
 * Ledger tests against a real Postgres. Set TEST_DATABASE_URL to a throwaway database
 * that has the migrations applied (npm run db:migrate). Skipped otherwise.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
if (url) process.env.DATABASE_URL = url;

d("ledger (Postgres)", async () => {
  const { pool, q, q1, tx } = await import("@/lib/db");
  const L = await import("@/lib/ledger");
  const { settleCoinOrder } = await import("@/lib/coins");
  const viewer = `u_${randomUUID()}`;
  const creator = `u_${randomUUID()}`;

  async function mkUser(id: string, handle: string) {
    await q(`insert into "user" (id, name, email) values ($1, $1, $2)`, [id, `${id}@test.local`]);
    await q(`insert into profiles (user_id, handle, display_name, is_creator) values ($1, $2, $2, true)`, [id, handle]);
  }

  beforeAll(async () => {
    await mkUser(viewer, `v${Date.now() % 1e9}`);
    await mkUser(creator, `c${Date.now() % 1e9}`);
  });
  afterAll(async () => {
    await pool.end();
  });

  it("credits a paid coin order exactly once (checkout + webhook race)", async () => {
    const orderId = `order_${randomUUID()}`;
    await q("insert into coin_orders (user_id, pack_id, coins, amount_paise, razorpay_order_id) values ($1, 'p500', 525, 50000, $2)", [viewer, orderId]);
    const [a, b] = await Promise.all([settleCoinOrder(orderId, "pay_1", 50000), settleCoinOrder(orderId, "pay_1", 50000)]);
    expect([a.credited, b.credited].filter(Boolean)).toHaveLength(1);
    expect(await L.walletCoins(viewer)).toBe(525);
  });

  it("refuses to credit when the paid amount doesn't match the order", async () => {
    const orderId = `order_${randomUUID()}`;
    await q("insert into coin_orders (user_id, pack_id, coins, amount_paise, razorpay_order_id) values ($1, 'p100', 100, 10000, $2)", [viewer, orderId]);
    const r = await settleCoinOrder(orderId, "pay_x", 100);
    expect(r.credited).toBe(false);
    expect(await L.walletCoins(viewer)).toBe(525);
  });

  it("splits a spend 70/30 with the creator share on hold", async () => {
    const r = await tx((c) => L.spendOnCreator(c, { userId: viewer, creatorId: creator, coins: 101, kind: "gift", key: `gift:${randomUUID()}` }));
    expect(r.txnId).toBeTruthy();
    expect(r.balanceCoins).toBe(424);
    const s = await L.earningsSummary(pool, creator);
    expect(s.pending).toBe(7070); // 70% of 10100 paise
    expect(s.available).toBe(0);
    const p = await q1<{ spent_coins: number }>("select spent_coins from profiles where user_id = $1", [viewer]);
    expect(Number(p!.spent_coins)).toBe(101);
  });

  it("is idempotent on the same key", async () => {
    const key = `gift:${randomUUID()}`;
    const a = await tx((c) => L.spendOnCreator(c, { userId: viewer, creatorId: creator, coins: 10, kind: "gift", key }));
    const b = await tx((c) => L.spendOnCreator(c, { userId: viewer, creatorId: creator, coins: 10, kind: "gift", key }));
    expect(a.txnId).toBeTruthy();
    expect(b.txnId).toBeNull();
    expect(await L.walletCoins(viewer)).toBe(414);
  });

  it("never lets a wallet go negative, even with parallel spends", async () => {
    const tries = Array.from({ length: 10 }, () =>
      tx((c) => L.spendOnCreator(c, { userId: viewer, creatorId: creator, coins: 100, kind: "gift", key: `gift:${randomUUID()}` })).then(
        () => "ok",
        (e) => (e instanceof L.InsufficientCoins ? "low" : String(e)),
      ),
    );
    const out = await Promise.all(tries);
    expect(out.filter((x) => x === "ok")).toHaveLength(4);
    expect(out.filter((x) => x === "low")).toHaveLength(6);
    expect(await L.walletCoins(viewer)).toBe(14);
  });

  it("refuses spending on yourself", async () => {
    await expect(tx((c) => L.spendOnCreator(c, { userId: creator, creatorId: creator, coins: 1, kind: "gift", key: randomUUID() }))).rejects.toThrow();
  });

  it("rejects unbalanced or edited ledger rows at the database level", async () => {
    await expect(
      tx(async (c) => {
        const t = await c.query<{ id: string }>("insert into ledger_txns (kind, idempotency_key) values ('bad', $1) returning id", [randomUUID()]);
        const acct = await L.accountId(c, viewer, "wallet");
        await c.query("insert into ledger_entries (txn_id, account_id, amount_paise) values ($1, $2, 100)", [t.rows[0].id, acct]);
      }),
    ).rejects.toThrow(/does not balance/);
    await expect(q("update ledger_entries set amount_paise = 1 where id = (select min(id) from ledger_entries)")).rejects.toThrow(/append-only/);
  });

  it("reserves and releases payouts against available earnings only", async () => {
    const pid = randomUUID();
    await expect(tx((c) => L.reservePayout(c, creator, 100, pid))).rejects.toThrow(/withdrawable/);
    // Make 50 rupees available by back-dating a credit (simulates the hold period passing).
    await tx(async (c) => {
      const earn = await L.accountId(c, creator, "earnings");
      const rev = await L.accountId(c, null, "platform_revenue");
      await L.post(c, {
        kind: "test_matured",
        key: randomUUID(),
        entries: [
          { account: earn, amount: 5000, availableAt: new Date(Date.now() - 1000) },
          { account: rev, amount: -5000 },
        ],
      });
    });
    expect((await L.earningsSummary(pool, creator)).available).toBe(5000);
    await tx((c) => L.reservePayout(c, creator, 5000, pid));
    expect((await L.earningsSummary(pool, creator)).available).toBe(0);
    await tx((c) => L.releasePayout(c, creator, 5000, pid));
    await tx((c) => L.releasePayout(c, creator, 5000, pid)); // second release is a no-op
    expect((await L.earningsSummary(pool, creator)).available).toBe(5000);
  });

  it("keeps the whole ledger balanced", async () => {
    const r = await q1<{ s: number }>("select coalesce(sum(amount_paise), 0) as s from ledger_entries");
    expect(r!.s).toBe(0);
  });
});
