import { CHAT } from "./config";

// A small built-in list; extend with CHAT_BLOCKLIST in the environment.
const BASE_BLOCKLIST = ["kys", "nigger", "faggot", "randi", "madarchod", "bhenchod"];

function normalise(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[0@]/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/[4]/g, "a")
    .replace(/[5$]/g, "s");
}

export type CheckResult = { ok: true; text: string } | { ok: false; reason: string };

export function checkMessage(raw: string, extraBlocklist: string[] = []): CheckResult {
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, reason: "Message is empty" };
  if (text.length > CHAT.maxLength) return { ok: false, reason: `Keep it under ${CHAT.maxLength} characters` };
  const words = normalise(text).split(/[^a-z0-9]+/);
  const block = new Set([...BASE_BLOCKLIST, ...extraBlocklist]);
  if (words.some((w) => block.has(w))) return { ok: false, reason: "That message breaks the community rules" };
  if (/(https?:\/\/|www\.)/i.test(text)) return { ok: false, reason: "Links are not allowed in chat" };
  if (/(.)\1{14,}/.test(text)) return { ok: false, reason: "Too much repetition" };
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 12 && letters === letters.toUpperCase()) return { ok: true, text: text.toLowerCase() };
  return { ok: true, text };
}

/** In-memory sliding-window limiter. Fine for one app server; use Redis when running several. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number) {}
  allow(key: string, now = Date.now()) {
    const arr = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.max) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    if (this.hits.size > 50_000) this.hits.clear();
    return true;
  }
  /** Seconds until the next message is allowed (for slow mode). */
  lastHit(key: string) {
    const arr = this.hits.get(key);
    return arr?.[arr.length - 1];
  }
}

export const chatLimiter = new RateLimiter(CHAT.burstPerWindow, CHAT.windowMs);
export const slowModeLast = new Map<string, number>();
