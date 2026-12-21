/**
 * Creator identity verification, end to end against a running app + Postgres (no LiveKit needed).
 * Uses the mock KYC provider (KYC_PROVIDER=mock, the default in development).
 *
 *   APP_URL=http://localhost:3000 APP_LOG=/tmp/app.log DATABASE_URL=... node tests/e2e/kyc.mjs
 *
 * The admin account must be listed in ADMIN_EMAILS (admin@test.local).
 */
import assert from "node:assert/strict";
import pg from "pg";
import { APP, User, fakeAadhaar, fakeJpeg, fakePan, uploadDoc, verifyCreator } from "./client.mjs";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
let step = 0;
const ok = (msg) => console.log(`  ✓ ${++step}. ${msg}`);
const run = Date.now().toString(36);

async function newCreator(tag) {
  const u = new User(`${tag}_${run}@test.local`);
  await u.signIn();
  const r = await u.req("/api/profile", { body: { handle: `${tag}_${run}`.slice(0, 24), displayName: tag, mainGame: "coding", isCreator: true, ageConfirmed: true } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return u;
}

console.log("Creator verification e2e");

// ---- Happy path: instant approval ----
const a = await newCreator("kyca");
assert.equal((await a.req("/api/verify/pan", { body: { pan: fakePan("Kumar"), name: "Ravi Kumar", dob: "1995-03-09" } })).status, 400, "PAN before consent");
assert.equal((await a.req("/studio")).status, 307, "studio should send unverified creators to /studio/verify");
const sa = await verifyCreator(a, { name: "Ravi Kumar" });
assert.equal(sa.status, "approved", JSON.stringify(sa.checks));
assert.equal(sa.decision, "approved");
assert.equal((await a.req("/api/verify/consent", { body: { agree: true } })).status, 409, "approved verification must be locked");
ok("PAN + Aadhaar OTP + PAN card upload approves instantly; record is then locked");

// ---- What is stored ----
const row = (await db.query("select * from creator_verifications where user_id = $1", [a.id])).rows[0];
const asText = JSON.stringify(row);
assert.ok(row.pan_encrypted.startsWith("v1."), "PAN must be encrypted");
assert.equal(row.aadhaar_ref_id, null, "OTP reference cleared after use");
assert.ok(row.aadhaar_last4 && row.aadhaar_last4.length === 4);
assert.ok(!/\b[2-9]\d{11}\b/.test(asText), "a 12-digit number (possible Aadhaar) was stored");
const events = JSON.stringify((await db.query("select detail from kyc_events where user_id = $1", [a.id])).rows);
assert.ok(!/\b[2-9]\d{11}\b/.test(events) && !/[A-Z]{5}\d{4}[A-Z]/.test(events), "audit log holds a PAN or Aadhaar number");
const doc = (await db.query("select content_encrypted, purge_after from kyc_documents where user_id = $1", [a.id])).rows[0];
assert.ok(!Buffer.from(doc.content_encrypted).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), "document stored unencrypted");
assert.ok(doc.purge_after, "document has no deletion date");
ok("only masked Aadhaar is kept; PAN and documents are encrypted; documents get a deletion date; audit log is clean");

// ---- Inline checks on the server ----
const b = await newCreator("kycb");
assert.equal((await b.req("/api/verify/consent", { body: { agree: true } })).status, 200);
const company = await b.req("/api/verify/pan", { body: { pan: "ABCCK1234F", name: "Big Co", dob: "1995-01-01" } });
assert.equal(company.status, 400);
assert.match(company.json.error, /company/);
assert.equal((await b.req("/api/verify/pan", { body: { pan: "ABCPK1234Z", name: "Bad Pan", dob: "1995-01-01" } })).status, 422, "mock: PAN ending Z not found");
assert.equal((await b.req("/api/verify/aadhaar/otp", { body: { aadhaar: fakeAadhaar() } })).status, 400, "Aadhaar before PAN");
assert.equal((await b.req("/api/verify/pan", { body: { pan: fakePan("Sharma"), name: "Priya Sharma", dob: "1996-05-01" } })).status, 200);
const badAadhaar = fakeAadhaar().replace(/.$/, (d) => String((Number(d) + 1) % 10));
assert.equal((await b.req("/api/verify/aadhaar/otp", { body: { aadhaar: badAadhaar } })).status, 400, "Verhoeff");
assert.equal((await b.req("/api/verify/aadhaar/otp", { body: { aadhaar: fakeAadhaar("9999") } })).status, 200);
assert.equal((await b.req("/api/verify/aadhaar/otp", { body: { aadhaar: fakeAadhaar() } })).status, 429, "OTP resend too soon");
assert.equal((await b.req("/api/verify/aadhaar/confirm", { body: { otp: "000000" } })).status, 422, "wrong OTP");
assert.equal((await b.req("/api/verify/aadhaar/confirm", { body: { otp: "123456" } })).status, 200);
const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'>" + " ".repeat(3000) + "</svg>");
assert.equal((await uploadDoc(b, "pan_card", svg, "image/jpeg")).status, 415, "file type is sniffed, not trusted");
assert.equal((await b.req("/api/verify/submit", { body: {} })).status, 400, "submit without PAN card");
assert.equal((await uploadDoc(b, "pan_card")).status, 200);
const sb = await b.req("/api/verify/submit", { body: {} });
assert.equal(sb.json.status, "pending_review", JSON.stringify(sb.json));
assert.equal(sb.json.checks.find((c) => c.id === "name_match").result, "fail");
ok("company PANs, unknown PANs, bad Aadhaar check digits, wrong OTPs, fake file types refused; a name mismatch goes to review");

// ---- Duplicate PAN across accounts ----
const c = await newCreator("kycc");
const dupPan = fakePan("Verma");
const first = await newCreator("kycd");
for (const u of [first, c]) {
  assert.equal((await u.req("/api/verify/consent", { body: { agree: true } })).status, 200);
  assert.equal((await u.req("/api/verify/pan", { body: { pan: dupPan, name: "Anil Verma", dob: "1990-02-02" } })).status, 200);
  assert.equal((await u.req("/api/verify/aadhaar/otp", { body: { aadhaar: fakeAadhaar() } })).status, 200);
  assert.equal((await u.req("/api/verify/aadhaar/confirm", { body: { otp: "123456" } })).status, 200);
  assert.equal((await uploadDoc(u, "pan_card")).status, 200);
}
assert.equal((await first.req("/api/verify/submit", { body: {} })).json.status, "approved");
const sc = await c.req("/api/verify/submit", { body: {} });
assert.equal(sc.json.status, "pending_review");
assert.equal(sc.json.checks.find((x) => x.id === "duplicate_pan").result, "fail");
ok("the same PAN on a second account goes to review");

// ---- Aadhaar is optional: another ID goes to a person ----
const e = await newCreator("kyce");
await e.req("/api/verify/consent", { body: { agree: true } });
await e.req("/api/verify/pan", { body: { pan: fakePan("Das"), name: "Mita Das", dob: "1992-07-07" } });
assert.equal((await e.req("/api/verify/id-route", { body: { route: "alternate_id" } })).status, 200);
await uploadDoc(e, "pan_card");
assert.equal((await e.req("/api/verify/submit", { body: {} })).status, 400, "other ID not uploaded");
await uploadDoc(e, "alternate_id");
const se = await e.req("/api/verify/submit", { body: {} });
assert.equal(se.json.status, "pending_review");
ok("creators can skip Aadhaar and upload another government ID; that goes to manual review");

// ---- Review queue ----
const admin = new User("admin@test.local");
await admin.signIn();
await admin.req("/api/profile", { body: { handle: `adk_${run}`.slice(0, 24), displayName: "Admin", ageConfirmed: true } });
assert.equal((await b.req(`/api/admin/verifications/${e.id}`, { body: { action: "approve" } })).status, 403);
const queue = await admin.req("/admin");
assert.ok(String(queue.json).includes(`kyce_${run}`.slice(0, 24)), "creator missing from the review queue");
const page = await admin.req(`/admin/verifications/${encodeURIComponent(e.id)}`);
assert.equal(page.status, 200);
const docId = (await db.query("select id from kyc_documents where user_id = $1 and kind = 'alternate_id'", [e.id])).rows[0].id;
const img = await fetch(`${APP}/api/admin/verifications/${encodeURIComponent(e.id)}/documents/${docId}`, {
  headers: { Cookie: [...admin.cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
});
assert.equal(img.status, 200);
assert.equal(img.headers.get("cache-control"), "no-store, private");
assert.deepEqual(new Uint8Array(await img.arrayBuffer()), fakeJpeg(), "decrypted document differs");
const notAdmin = await fetch(`${APP}/api/admin/verifications/${encodeURIComponent(e.id)}/documents/${docId}`, {
  headers: { Cookie: [...b.cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
});
assert.equal(notAdmin.status, 403);
assert.equal((await admin.req(`/api/admin/verifications/${e.id}`, { body: { action: "approve", note: "Passport checked" } })).status, 200);
assert.equal((await e.req("/api/verify")).json.status, "approved");
assert.equal((await admin.req(`/api/admin/verifications/${b.id}`, { body: { action: "reopen", note: "Use the Aadhaar in your own name" } })).status, 200);
assert.equal((await b.req("/api/verify")).json.status, "draft");
const viewLog = await db.query("select 1 from kyc_events where user_id = $1 and kind = 'document_viewed'", [e.id]);
assert.equal(viewLog.rowCount, 1, "document view not logged");
ok("admins see the queue, view decrypted documents (logged, not cached), approve, or send back for changes");

// ---- Payouts use the verified identity ----
assert.equal((await e.req("/api/kyc", { body: { method: "upi", vpa: "mita@okaxis" } })).status, 200);
assert.equal((await db.query("select legal_name from kyc where user_id = $1", [e.id])).rows[0].legal_name, "MITA DAS");
assert.equal((await b.req("/api/kyc", { body: { method: "upi", vpa: "b@okaxis" } })).status, 403);
ok("payout details take the legal name from the verified PAN; unverified creators can't add them");

await db.end();
console.log("All verification checks passed.");
