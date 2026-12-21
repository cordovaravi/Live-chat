/**
 * End-to-end smoke test against a running stack (app + LiveKit + Postgres), no browser needed.
 * It signs up a creator, a viewer and an admin with email OTP, goes live, joins the room as a real
 * WebRTC client (@livekit/rtc-node) and checks every money and chat flow.
 *
 *   APP_URL=http://localhost:3000 APP_LOG=/tmp/app.log DATABASE_URL=... \
 *   RAZORPAY_WEBHOOK_SECRET=... RAZORPAYX_WEBHOOK_SECRET=... INTERNAL_CRON_SECRET=... node tests/e2e/smoke.mjs
 *
 * Coin purchases are simulated with a correctly signed Razorpay webhook, because Checkout needs a browser.
 */
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import pg from "pg";
import { Room, RoomEvent } from "@livekit/rtc-node";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);

class User {
  constructor(email) {
    this.email = email;
    this.cookies = new Map();
    // A distinct client IP per test user, so Better Auth's per-IP sign-in rate limit doesn't trip.
    this.ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  }
  async req(path, { method, body, raw, headers = {} } = {}) {
    const res = await fetch(APP + path, {
      method: method ?? (body === undefined && raw === undefined ? "GET" : "POST"),
      headers: {
        Origin: APP,
        "X-Forwarded-For": this.ip,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      redirect: "manual",
    });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      this.cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json };
  }
  async signIn() {
    const s = await this.req("/api/auth/email-otp/send-verification-otp", { body: { email: this.email, type: "sign-in" } });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    let otp;
    for (let i = 0; i < 20 && !otp; i++) {
      const log = await readFile(process.env.APP_LOG, "utf8");
      const re = new RegExp(`to=${this.email.replace(/[.+]/g, "\\$&")}[^\\n]*\\n[^\\n]*code is (\\d{6})`, "g");
      otp = [...log.matchAll(re)].pop()?.[1];
      if (!otp) await sleep(200);
    }
    assert.ok(otp, "OTP not found in log");
    const r = await this.req("/api/auth/sign-in/email-otp", { body: { email: this.email, otp } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    this.id = r.json.user.id;
  }
}

function listen(room) {
  const events = [];
  room.on(RoomEvent.DataReceived, (payload) => events.push(JSON.parse(new TextDecoder().decode(payload))));
  return {
    events,
    async waitFor(pred, what, ms = 5000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const e = events.find(pred);
        if (e) return e;
        await sleep(50);
      }
      throw new Error(`timed out waiting for ${what}; got ${JSON.stringify(events.map((e) => e.type))}`);
    },
  };
}

async function buyCoins(user, coins) {
  const orderId = `order_e2e_${randomUUID().slice(0, 8)}`;
  await db.query("insert into coin_orders (user_id, pack_id, coins, amount_paise, razorpay_order_id) values ($1, 'p1000', $2, $3, $4)", [user.id, coins, coins * 100, orderId]);
  const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: `pay_${orderId}`, order_id: orderId, amount: coins * 100 } } } });
  const sig = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest("hex");
  const eventId = `evt_${randomUUID()}`;
  const send = () => user.req("/api/webhooks/razorpay", { raw, headers: { "Content-Type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": eventId } });
  assert.equal((await send()).status, 200);
  assert.equal((await send()).json.duplicate, true); // retried webhook is ignored
  const bad = await user.req("/api/webhooks/razorpay", { raw, headers: { "Content-Type": "application/json", "x-razorpay-signature": "0".repeat(64) } });
  assert.equal(bad.status, 400);
}

const tick = () =>
  fetch(`${APP}/api/internal/tick`, { method: "POST", headers: { "x-internal-secret": process.env.INTERNAL_CRON_SECRET } }).then((r) => r.json());

const run = Date.now().toString(36);
const creator = new User(`creator_${run}@test.local`);
const viewer = new User(`viewer_${run}@test.local`);
const admin = new User(`admin@test.local`);
console.log("City Evening e2e smoke test");

// ---- Sign-up and onboarding ----
await creator.signIn();
await viewer.signIn();
ok("email OTP sign-in works for creator and viewer");
const handle = `cr_${run}`.slice(0, 24);
assert.equal((await creator.req(`/api/handle-check?h=${handle}`)).json.available, true);
assert.equal((await creator.req("/api/profile", { body: { handle, displayName: "Creator E2E", mainGame: "coding", isCreator: true, ageConfirmed: true } })).status, 200);
assert.equal((await creator.req(`/api/handle-check?h=${handle}`)).json.available, false);
assert.equal((await viewer.req("/api/profile", { body: { handle, displayName: "Dup", ageConfirmed: true } })).status, 409);
assert.equal((await viewer.req("/api/profile", { body: { handle: `vw_${run}`.slice(0, 24), displayName: "Viewer E2E", ageConfirmed: true } })).status, 200);
ok("onboarding with live handle check; duplicate handle refused");

// ---- Go live and watch ----
assert.equal((await viewer.req("/api/streams", { body: { title: "x", gameSlug: null, language: "en", source: "browser" } })).status, 403);
const live = await creator.req("/api/streams", { body: { title: "E2E live class", gameSlug: "coding", language: "hi", tags: ["ranked"], source: "browser" } });
assert.equal(live.status, 200, JSON.stringify(live.json));
const streamId = live.json.streamId;
assert.equal((await creator.req("/api/streams", { body: { title: "again", gameSlug: null, language: "en", source: "browser" } })).status, 409);
ok("creator goes live (non-creators refused, one live stream at a time)");

const home = await viewer.req("/?cat=coding");
assert.ok(String(home.json).includes("E2E live class"), "stream missing from live feed");
const channel = await new User("anon").req(`/c/${handle}`);
assert.equal(channel.status, 200);
assert.ok(String(channel.json).includes('"isLiveBroadcast":true'), "JSON-LD BroadcastEvent missing");
ok("stream shows in the SSR live feed and the channel page has live JSON-LD (signed out)");

const anonTok = await new User("anon2").req(`/api/streams/${streamId}/token`);
assert.equal(anonTok.status, 200);
const vtok = await viewer.req(`/api/streams/${streamId}/token`);
const vroom = new Room();
await vroom.connect(vtok.json.url, vtok.json.token, { autoSubscribe: true, dynacast: false });
const vev = listen(vroom);
const ctok = await creator.req("/api/streams");
const croom = new Room();
await croom.connect(ctok.json.url, ctok.json.token, { autoSubscribe: true, dynacast: false });
await sleep(300);
ok("viewer (and anonymous viewers) get watch tokens and join the LiveKit room");

// Viewer tokens cannot publish data directly (chat must go through the API): the server drops it.
const cev = [];
croom.on(RoomEvent.DataReceived, (payload) => cev.push(new TextDecoder().decode(payload)));
await vroom.localParticipant.publishData(new TextEncoder().encode('{"type":"chat","text":"spoof"}'), { reliable: true }).catch(() => {});
await sleep(800);
assert.ok(!cev.some((x) => x.includes("spoof")), "spoofed data reached the creator");
ok("data published directly by a viewer is dropped (no fake chat or gifts)");

// ---- Chat and moderation ----
const anonChat = await new User("anon3").req("/api/chat", { body: { streamId, text: "hi" } });
assert.equal(anonChat.status, 401);
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "gg wp! https://spam.example" } })).status, 400);
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "gg wp creator!" } })).status, 200);
const chat = await vev.waitFor((e) => e.type === "chat" && e.text === "gg wp creator!", "chat message");
assert.equal(chat.level, 1);
ok("chat goes through moderation and arrives in the room; links and anonymous chat refused");

assert.equal((await creator.req(`/api/streams/${streamId}`, { method: "PATCH", body: { slowModeSeconds: 30 } })).status, 200);
await vev.waitFor((e) => e.type === "settings" && e.slowModeSeconds === 30, "slow mode settings");
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "second" } })).status, 200);
const slow = await viewer.req("/api/chat", { body: { streamId, text: "third" } });
assert.equal(slow.status, 429);
await creator.req(`/api/streams/${streamId}`, { method: "PATCH", body: { slowModeSeconds: 0 } });
ok("slow mode is enforced");

assert.equal((await creator.req("/api/moderation", { body: { streamId, userId: viewer.id, action: "timeout", seconds: 60 } })).status, 200);
await vev.waitFor((e) => e.type === "moderation" && e.userId === viewer.id, "moderation event");
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "am I muted" } })).status, 403);
assert.equal((await viewer.req("/api/moderation", { body: { streamId, userId: creator.id, action: "ban" } })).status, 403);
await creator.req("/api/moderation", { body: { streamId, userId: viewer.id, action: "unban" } });
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "back" } })).status, 200);
ok("creator timeout hides messages and blocks chat; viewers can't moderate; unban works");

// ---- Coins, gifts, shoutouts, tip menu, goals ----
assert.equal((await viewer.req("/api/gifts", { body: { kind: "gift", streamId, giftCode: "gg", requestId: randomUUID() } })).status, 402);
await buyCoins(viewer, 1075);
assert.equal((await viewer.req("/api/wallet")).json.coins, 1075);
ok("Razorpay webhook credits coins once (signed, retried, bad signature refused)");

const item = await creator.req("/api/tip-menu", { body: { label: "Pick my loadout", coins: 75 } });
assert.equal(item.status, 200);
assert.equal((await creator.req("/api/goals", { body: { streamId, label: "New headset", targetCoins: 300 } })).status, 200);
await vev.waitFor((e) => e.type === "goal" && e.target === 300, "goal set");

const gid = randomUUID();
const g1 = await viewer.req("/api/gifts", { body: { kind: "gift", streamId, giftCode: "fire", requestId: gid } });
assert.equal(g1.status, 200);
assert.equal(g1.json.balance, 1025);
const g2 = await viewer.req("/api/gifts", { body: { kind: "gift", streamId, giftCode: "fire", requestId: gid } });
assert.equal(g2.json.balance, 1025, "double-tap charged twice");
await vev.waitFor((e) => e.type === "gift" && e.coins === 50, "gift alert");
assert.equal((await viewer.req("/api/gifts", { body: { kind: "superchat", streamId, coins: 100, message: "Clutch play!", requestId: randomUUID() } })).status, 200);
const sc = await vev.waitFor((e) => e.type === "superchat", "shoutout");
assert.equal(sc.pinSeconds, 30);
assert.equal((await viewer.req("/api/gifts", { body: { kind: "tip_menu", streamId, itemId: item.json.id, requestId: randomUUID() } })).status, 200);
await vev.waitFor((e) => e.type === "tip_menu" && e.label === "Pick my loadout", "tip menu alert");
await vev.waitFor((e) => e.type === "goal" && e.raised === 225, "goal progress");
assert.equal((await viewer.req("/api/gifts", { body: { kind: "gift", streamId, giftCode: "trophy", requestId: randomUUID() } })).status, 200);
await vev.waitFor((e) => e.type === "goal" && e.reached === true, "goal reached");
assert.equal((await viewer.req("/api/wallet")).json.coins, 1075 - 50 - 100 - 75 - 200);
assert.equal((await creator.req("/api/gifts", { body: { kind: "gift", streamId, giftCode: "gg", requestId: randomUUID() } })).status, 400);
ok("gifts, shoutouts and tip-menu requests charge once, alert the room and fill the goal");

const earn = await db.query(
  `select coalesce(sum(e.amount_paise), 0)::int as s from ledger_entries e join ledger_accounts a on a.id = e.account_id where a.owner_id = $1 and a.kind = 'earnings'`,
  [creator.id],
);
assert.equal(earn.rows[0].s, (425 * 100 * 70) / 100);
const lvl = await db.query("select spent_coins from profiles where user_id = $1", [viewer.id]);
assert.equal(Number(lvl.rows[0].spent_coins), 425);
const board = await viewer.req(`/c/${handle}`);
assert.ok(String(board.json).includes("Top supporters this stream") && String(board.json).includes("Viewer E2E"));
ok("creator earns 70% (₹297.50 of 425 coins); viewer level counter and leaderboard update");

// ---- Private show ----
const show = await creator.req("/api/private-shows", { body: { streamId, mode: "video", pricing: "per_minute", priceCoins: 20, maxSeats: 1 } });
assert.equal(show.status, 200, JSON.stringify(show.json));
const showId = show.json.showId;
await vev.waitFor((e) => e.type === "private_show" && e.status === "open" && e.showId === showId, "private show announced");
assert.equal((await creator.req("/api/private-shows", { body: { streamId, mode: "text", pricing: "per_seat", priceCoins: 5, maxSeats: 2 } })).status, 409);
const join = await viewer.req(`/api/private-shows/${showId}/join`, { body: {} });
assert.equal(join.status, 200, JSON.stringify(join.json));
assert.equal((await viewer.req("/api/wallet")).json.coins, 650 - 20);
const rejoin = await viewer.req(`/api/private-shows/${showId}/join`, { body: {} });
assert.equal(rejoin.status, 200);
assert.equal((await viewer.req("/api/wallet")).json.coins, 630, "rejoin charged again");
const third = new User(`third_${run}@test.local`);
await third.signIn();
await third.req("/api/profile", { body: { handle: `th_${run}`.slice(0, 24), displayName: "Third", ageConfirmed: true } });
const full = await third.req(`/api/private-shows/${showId}/join`, { body: {} });
assert.ok([403, 409].includes(full.status));
ok("private show: opens during stream, one at a time, seat limit, first minute charged, rejoin free");

const proom = new Room();
await proom.connect(join.json.url, join.json.token, { autoSubscribe: true, dynacast: false });
const pev = listen(proom);
assert.equal((await viewer.req("/api/chat", { body: { streamId, showId, text: "private hello" } })).status, 200);
await pev.waitFor((e) => e.type === "chat" && e.text === "private hello", "private chat");
await sleep(300);
assert.ok(!vev.events.some((e) => e.text === "private hello"), "private chat leaked to public room");
assert.equal((await third.req("/api/chat", { body: { streamId, showId, text: "sneak" } })).status, 403);
ok("private chat stays in the private room; outsiders can't post");

await db.query("update private_show_seats set paid_until = now() - interval '1 second' where show_id = $1", [showId]);
await tick();
assert.equal((await viewer.req("/api/wallet")).json.coins, 610);
await db.query("update private_show_seats set paid_until = now() - interval '1 second' where show_id = $1", [showId]);
await tick();
assert.equal((await viewer.req("/api/wallet")).json.coins, 590);
ok("worker bills each further minute");

assert.equal((await creator.req(`/api/private-shows/${showId}`, { method: "DELETE" })).status, 200);
await vev.waitFor((e) => e.type === "private_show" && e.status === "closed", "show closed");
const seat = await db.query("select status, minutes_charged, coins_spent from private_show_seats where show_id = $1", [showId]);
assert.deepEqual(seat.rows[0], { status: "ended", minutes_charged: 3, coins_spent: 60 });
await sleep(500);
assert.equal(proom.isConnected, false, "private room not closed");
ok("closing the show ends seats and disconnects the private room");

// ---- End stream ----
let disconnected = false;
vroom.on(RoomEvent.Disconnected, () => (disconnected = true));
assert.equal((await creator.req(`/api/streams/${streamId}`, { method: "DELETE" })).status, 200);
await vev.waitFor((e) => e.type === "stream_ended", "stream_ended");
for (let i = 0; i < 40 && !disconnected; i++) await sleep(100);
assert.ok(disconnected, "viewer not disconnected after stream end");
assert.equal((await viewer.req("/api/chat", { body: { streamId, text: "hello?" } })).status, 410);
assert.equal((await viewer.req(`/api/streams/${streamId}/token`)).status, 404);
const offline = await viewer.req(`/c/${handle}`);
assert.ok(String(offline.json).includes("Offline right now"));
ok("ending the stream closes chat for everyone and disconnects viewers");
await croom.disconnect().catch(() => {});

// ---- Payouts ----
assert.equal((await creator.req("/api/payouts", { body: { amountRupees: 500 } })).status, 400);
const kyc = await creator.req("/api/kyc", { body: { legalName: "Creator E2E", pan: "ABCDE1234F", method: "upi", vpa: "creator@okaxis", ageConfirmed: true } });
assert.equal(kyc.status, 200, JSON.stringify(kyc.json));
const pan = await db.query("select pan_encrypted from kyc where user_id = $1", [creator.id]);
assert.ok(!pan.rows[0].pan_encrypted.includes("ABCDE"), "PAN stored in clear");
// Earnings are still on hold, and the ledger refuses edits that would skip the hold.
await assert.rejects(
  db.query(`update ledger_entries set available_at = now() where account_id = (select id from ledger_accounts where owner_id = $1 and kind = 'earnings')`, [creator.id]),
  /append-only/,
);
const held = await creator.req("/api/payouts", { body: { amountRupees: 500 } });
assert.equal(held.status, 400, JSON.stringify(held.json));
ok("KYC saved with PAN encrypted; earnings stay on hold and the ledger can't be edited");

// Admin approves a payout once money is available (test credit via the ledger, then reject + failed send paths).
await admin.signIn();
await admin.req("/api/profile", { body: { handle: `ad_${run}`.slice(0, 24), displayName: "Admin", ageConfirmed: true } });
await db.query("begin");
const t = await db.query("insert into ledger_txns (kind, idempotency_key) values ('test_matured', $1) returning id", [randomUUID()]);
const earnAcct = (await db.query("select id from ledger_accounts where owner_id = $1 and kind = 'earnings'", [creator.id])).rows[0].id;
const revAcct = (await db.query("select id from ledger_accounts where owner_id is null and kind = 'platform_revenue'")).rows[0].id;
await db.query("insert into ledger_entries (txn_id, account_id, amount_paise, available_at) values ($1, $2, 60000, now() - interval '1 day'), ($1, $3, -60000, now())", [t.rows[0].id, earnAcct, revAcct]);
await db.query("commit");
const p1 = await creator.req("/api/payouts", { body: { amountRupees: 500 } });
assert.equal(p1.status, 200, JSON.stringify(p1.json));
assert.equal((await creator.req("/api/payouts", { body: { amountRupees: 500 } })).status, 409);
assert.equal((await viewer.req(`/api/admin/payouts/${p1.json.payoutId}`, { body: { action: "reject" } })).status, 403);
assert.equal((await admin.req(`/api/admin/payouts/${p1.json.payoutId}`, { body: { action: "reject", reason: "test" } })).status, 200);
const p2 = await creator.req("/api/payouts", { body: { amountRupees: 500 } });
assert.equal(p2.status, 200);
const approve = await admin.req(`/api/admin/payouts/${p2.json.payoutId}`, { body: { action: "approve" } });
assert.equal(approve.status, 502, "expected RazorpayX call to fail with dummy keys");
const p2row = await db.query("select status from payouts where id = $1", [p2.json.payoutId]);
assert.equal(p2row.rows[0].status, "failed");
const back = await db.query(
  `select coalesce(sum(amount_paise) filter (where available_at <= now()), 0)::int as a from ledger_entries where account_id = $1`,
  [earnAcct],
);
assert.equal(back.rows[0].a, 60000, "failed payout did not return the money");
ok("payout request reserves money; admin-only reject/approve; failed send returns the money");

// RazorpayX webhook marks a payout processed.
const p3 = await creator.req("/api/payouts", { body: { amountRupees: 600 } });
await db.query("update payouts set status = 'processing', razorpayx_payout_id = $2 where id = $1", [p3.json.payoutId, `pout_${run}`]);
const raw = JSON.stringify({ event: "payout.processed", payload: { payout: { entity: { id: `pout_${run}` } } } });
const sig = createHmac("sha256", process.env.RAZORPAYX_WEBHOOK_SECRET).update(raw).digest("hex");
assert.equal((await creator.req("/api/webhooks/razorpayx", { raw, headers: { "Content-Type": "application/json", "x-razorpay-signature": sig } })).status, 200);
assert.equal((await db.query("select status from payouts where id = $1", [p3.json.payoutId])).rows[0].status, "processed");
ok("RazorpayX webhook marks the payout processed");

// ---- Reports and SEO ----
assert.equal((await viewer.req("/api/reports", { body: { targetUserId: creator.id, reason: "test report" } })).status, 200);
const adminPage = await admin.req("/admin");
assert.ok(String(adminPage.json).includes("test report"));
assert.equal((await viewer.req("/admin")).status, 307);
ok("reports reach the admin queue; admin page is admin-only");

const sm = await viewer.req("/sitemap.xml");
assert.ok(String(sm.json).includes(`/c/${handle}`));
const robots = await viewer.req("/robots.txt");
assert.ok(String(robots.json).includes("Disallow: /api/"));
const og = await fetch(`${APP}/og/${handle}`);
assert.equal(og.headers.get("content-type"), "image/png");
const ledger = await db.query("select coalesce(sum(amount_paise), 0)::int as s from ledger_entries");
assert.equal(ledger.rows[0].s, 0);
ok("sitemap, robots, OG image; whole ledger still balances to zero");

await vroom.disconnect().catch(() => {});
await db.end();
console.log(`\nAll ${step} checks passed.`);
process.exit(0);
