// Shared HTTP client for the e2e scripts: cookie jar, per-user client IP, email OTP sign-in read from the app log.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

export const APP = process.env.APP_URL ?? "http://localhost:3000";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class User {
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

// ---- Creator identity verification with the mock KYC provider ----

const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
const VINV = [0,4,3,2,1,5,6,7,8,9];
const digits = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
const letter = () => "ABCDEFGHJKLMNPQRSTUVWX"[Math.floor(Math.random() * 22)];

/** A random number that passes the Aadhaar checks. `last4` forces the ending (the mock treats 9999 as someone else). */
export function fakeAadhaar(last4) {
  for (;;) {
    const body = String(2 + Math.floor(Math.random() * 8)) + digits(7) + (last4 ? last4.slice(0, 3) : digits(3));
    let c = 0;
    [...body].reverse().forEach((d, i) => (c = VD[c][VP[(i + 1) % 8][Number(d)]]));
    const n = body + VINV[c];
    if (!last4 || n.endsWith(last4)) return n;
  }
}

export const fakePan = (surname) => `${letter()}${letter()}${letter()}P${surname[0].toUpperCase()}${digits(4)}${letter()}`;

/** A small but valid-looking JPEG (magic bytes + padding), big enough for the upload's minimum size. */
export function fakeJpeg() {
  const b = new Uint8Array(4096);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < b.length - 2; i++) b[i] = (i * 31) % 251;
  b.set([0xff, 0xd9], b.length - 2);
  return b;
}

export async function uploadDoc(user, kind, bytes = fakeJpeg(), type = "image/jpeg") {
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("file", new Blob([bytes], { type }), "doc.jpg");
  const res = await fetch(APP + "/api/verify/documents", {
    method: "POST",
    headers: { Origin: APP, "X-Forwarded-For": user.ip, Cookie: [...user.cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
    body: fd,
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

/** Runs the whole happy path with the mock provider. Returns the final verification snapshot. */
export async function verifyCreator(user, { name = "Test Creator", dob = "1995-03-09", aadhaarLast4 } = {}) {
  const must = (r, what) => assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.json)}`);
  must(await user.req("/api/verify/consent", { body: { agree: true } }), "consent");
  must(await user.req("/api/verify/pan", { body: { pan: fakePan(name.split(" ").pop()), name, dob } }), "pan");
  must(await user.req("/api/verify/aadhaar/otp", { body: { aadhaar: fakeAadhaar(aadhaarLast4) } }), "otp");
  must(await user.req("/api/verify/aadhaar/confirm", { body: { otp: "123456" } }), "confirm");
  must(await uploadDoc(user, "pan_card"), "upload");
  const s = await user.req("/api/verify/submit", { body: {} });
  must(s, "submit");
  return s.json;
}
