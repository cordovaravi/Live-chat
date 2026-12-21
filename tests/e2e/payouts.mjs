/**
 * One-tap creator payouts, end to end against a running app + Postgres (no LiveKit needed).
 * Uses the mock KYC and mock payout providers (the development defaults).
 *
 *   APP_URL=http://localhost:3000 APP_LOG=/tmp/app.log DATABASE_URL=... RAZORPAYX_WEBHOOK_SECRET=... node tests/e2e/payouts.mjs
 *
 * The app must run with the default limits (INSTANT_PAYOUT_MAX_RUPEES=25000, INSTANT_PAYOUT_DAILY_MAX_RUPEES=50000,
 * MIN_PAYOUT_RUPEES=100, CREATOR_SHARE_PERCENT=70) and ADMIN_EMAILS must include admin@test.local.
 */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { User, verifyCreator } from "./client.mjs";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);
const run = Date.now().toString(36);

async function newUser(tag, { creator = false } = {}) {
  const u = new User(`${tag}_${run}@test.local`);
  await u.signIn();
  const r = await u.req("/api/profile", { body: { handle: `${tag}_${run}`.slice(0, 24), displayName: tag, mainGame: "coding", isCreator: creator, ageConfirmed: true } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return u;
}

const acct = async (owner, kind) => {
  const found = await db.query("select id from ledger_accounts where owner_id is not distinct from $1 and kind = $2", [owner, kind]);
  if (found.rows[0]) return found.rows[0].id;
  return (await db.query("insert into ledger_accounts (owner_id, kind) values ($1, $2) returning id", [owner, kind])).rows[0].id;
};
const sumOf = async (id, extra = "") =>
  Number((await db.query(`select coalesce(sum(amount_paise), 0)::bigint as s from ledger_entries where account_id = $1 ${extra}`, [id])).rows[0].s);

/** A fan buys coins and gifts them, split 70/30 exactly as spendOnCreator does. `matured` skips the hold. */
async function fanSpends(fan, creator, rupees, { matured = true } = {}) {
  const paise = rupees * 100;
  const creatorShare = Math.floor((paise * 70) / 100);
  const [wallet, sales, earnings, revenue] = [await acct(fan.id, "wallet"), await acct(null, "platform_sales"), await acct(creator.id, "earnings"), await acct(null, "platform_revenue")];
  await db.query("begin");
  const buy = await db.query("insert into ledger_txns (kind, idempotency_key) values ('coin_purchase', $1) returning id", [randomUUID()]);
  await db.query("insert into ledger_entries (txn_id, account_id, amount_paise) values ($1, $2, $4), ($1, $3, -$4::bigint)", [buy.rows[0].id, wallet, sales, paise]);
  const gift = await db.query("insert into ledger_txns (kind, idempotency_key) values ('gift', $1) returning id", [randomUUID()]);
  await db.query(
    `insert into ledger_entries (txn_id, account_id, amount_paise, available_at) values
       ($1, $2, -$5::bigint, now()), ($1, $3, $6, now() + $7::interval), ($1, $4, $5::bigint - $6, now())`,
    [gift.rows[0].id, wallet, earnings, revenue, paise, creatorShare, matured ? "-1 day" : "2 days"],
  );
  await db.query("commit");
}

const payoutRow = async (id) => (await db.query("select * from payouts where id = $1", [id])).rows[0];

console.log("One-tap payouts e2e");

const fan = await newUser("fan");
const creator = await newUser("pay", { creator: true });
assert.equal((await verifyCreator(creator, { name: "Asha Verma" })).status, "approved");
const unverified = await newUser("payu", { creator: true });
assert.equal((await unverified.req("/api/payouts", { body: { all: true } })).status, 403);
ok("unverified creators can't withdraw");

assert.equal((await creator.req("/api/payouts", { body: { all: true } })).status, 400, "no UPI ID yet");
assert.equal((await creator.req("/api/kyc", { body: { method: "upi", vpa: "asha@okaxis" } })).status, 200);

// ---- The example from the brief: fans spend ₹500, the creator gets ₹350 in one tap ----
await fanSpends(fan, creator, 500);
await fanSpends(fan, creator, 100, { matured: false }); // still on hold
const page = String((await creator.req("/earnings")).json);
for (const s of ["Fans spent on you", "₹600", "−₹180", "₹420", "Withdraw ₹350 to asha@okaxis"]) assert.ok(page.includes(s), `earnings page is missing "${s}"`);
ok("earnings page shows fans' ₹600, the 30% fee ₹180, the creator's ₹420, and a one-tap button for the ₹350 that is withdrawable");

const earn = await acct(creator.id, "earnings");
const reserve = await acct(null, "platform_payouts");
const reserveBefore = await sumOf(reserve);
const tap = await creator.req("/api/payouts", { body: { all: true } });
assert.equal(tap.status, 200, JSON.stringify(tap.json));
assert.equal(tap.json.status, "processed");
assert.equal(tap.json.amountPaise, 35000);
const row = await payoutRow(tap.json.payoutId);
assert.equal(row.status, "processed");
assert.equal(row.reviewed_by, "auto");
assert.match(row.razorpayx_payout_id, /^mock_pout_/);
assert.equal(await sumOf(earn, "and available_at <= now()"), 0, "withdrawable should be 0 after withdrawing everything");
assert.equal(await sumOf(earn, "and available_at > now()"), 7000, "held ₹70 must stay");
assert.equal((await sumOf(reserve)) - reserveBefore, 35000);
ok("one tap sends the whole ₹350 at once, without an admin; the ledger moves it to the payout reserve; held money stays");

assert.equal((await creator.req("/api/payouts", { body: { all: true } })).status, 400, "nothing left, below the minimum");
assert.ok(String((await creator.req("/earnings")).json).includes("Sent"));
ok("nothing left to withdraw afterwards; the payout shows as Sent");

// ---- Two taps at once: exactly one payout ----
await fanSpends(fan, creator, 1000);
const both = await Promise.all([creator.req("/api/payouts", { body: { all: true } }), creator.req("/api/payouts", { body: { all: true } })]);
const codes = both.map((r) => r.status).sort();
assert.ok(codes[0] === 200 && (codes[1] === 400 || codes[1] === 409), JSON.stringify(both.map((r) => r.json)));
assert.equal(await sumOf(earn, "and available_at <= now()"), 0);
ok("a double tap sends one payout, never two");

// ---- Bigger than the instant limit: waits for an admin ----
await fanSpends(fan, creator, 40_000); // creator gets ₹28,000 > ₹25,000
const big = await creator.req("/api/payouts", { body: { all: true } });
assert.equal(big.status, 200, JSON.stringify(big.json));
assert.equal(big.json.status, "requested");
assert.equal((await creator.req("/api/payouts", { body: { amountRupees: 100 } })).status, 409, "one payout at a time");
const admin = new User("admin@test.local");
await admin.signIn();
await admin.req("/api/profile", { body: { handle: `ad_${run}`.slice(0, 24), displayName: "Admin", ageConfirmed: true } });
assert.equal((await creator.req(`/api/admin/payouts/${big.json.payoutId}`, { body: { action: "approve" } })).status, 403);
const approve = await admin.req(`/api/admin/payouts/${big.json.payoutId}`, { body: { action: "approve" } });
assert.equal(approve.status, 200, JSON.stringify(approve.json));
assert.equal((await payoutRow(big.json.payoutId)).status, "processed");
ok("₹28,000 is over the ₹25,000 instant limit, so it waits; an admin approves it and it is sent");

// ---- Daily instant cap: ₹50,000 a day without an admin ----
await fanSpends(fan, creator, 34_000); // ₹23,800
const d1 = await creator.req("/api/payouts", { body: { all: true } });
assert.equal(d1.json.status, "processed", JSON.stringify(d1.json));
await fanSpends(fan, creator, 34_000); // another ₹23,800: 350 + 700 + 23,800 + 23,800 = ₹48,650 auto in 24 h, fine
const d2 = await creator.req("/api/payouts", { body: { all: true } });
assert.equal(d2.json.status, "processed", JSON.stringify(d2.json));
await fanSpends(fan, creator, 3_000); // ₹2,100 would take it to ₹50,750
const d3 = await creator.req("/api/payouts", { body: { all: true } });
assert.equal(d3.json.status, "requested", JSON.stringify(d3.json));
assert.equal((await admin.req(`/api/admin/payouts/${d3.json.payoutId}`, { body: { action: "reject", reason: "test" } })).status, 200);
assert.equal(await sumOf(earn, "and available_at <= now()"), 210000, "a declined payout gives the money back");
ok("instant payouts stop at ₹50,000 in 24 hours; past that an admin checks it; a declined payout returns the money");

// ---- The UPI ID doesn't exist: money comes straight back ----
const c2 = await newUser("payf", { creator: true });
await verifyCreator(c2, { name: "Ravi Kumar" });
assert.equal((await c2.req("/api/kyc", { body: { method: "upi", vpa: "fail.test@okaxis" } })).status, 200);
await fanSpends(fan, c2, 1000);
const fail = await c2.req("/api/payouts", { body: { all: true } });
assert.equal(fail.status, 502);
assert.match(fail.json.error, /back in your balance/);
const earn2 = await acct(c2.id, "earnings");
assert.equal(await sumOf(earn2, "and available_at <= now()"), 70000);
assert.equal((await c2.req("/api/payouts", { body: { all: true } })).status, 502, "can retry after a failure");
ok("a failed UPI payout returns the money at once and the creator can try again");

// ---- RazorpayX webhook finds the payout by our reference even before we saved its id ----
await c2.req("/api/kyc", { body: { method: "upi", vpa: "ravi@okicici" } });
const pending = (await db.query("insert into payouts (creator_id, amount_paise, status, reviewed_by) values ($1, 50000, 'processing', 'auto') returning id", [c2.id])).rows[0].id;
const raw = JSON.stringify({ event: "payout.processed", payload: { payout: { entity: { id: `pout_${run}`, reference_id: pending } } } });
const sig = createHmac("sha256", process.env.RAZORPAYX_WEBHOOK_SECRET).update(raw).digest("hex");
const wh = await c2.req("/api/webhooks/razorpayx", { raw, headers: { "Content-Type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": `evt_${run}` } });
assert.equal(wh.status, 200);
const pr = await payoutRow(pending);
assert.equal(pr.status, "processed");
assert.equal(pr.razorpayx_payout_id, `pout_${run}`);
ok("RazorpayX webhook marks a payout processed, matching on our reference id");

// ---- The whole ledger still balances ----
const total = Number((await db.query("select coalesce(sum(amount_paise), 0)::bigint as s from ledger_entries")).rows[0].s);
assert.equal(total, 0);
ok("ledger balances to zero");

await db.end();
console.log("All payout checks passed.");
