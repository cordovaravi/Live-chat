import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { levelFor, splitPaise, superchatTier } from "@/lib/config";
import { checkMessage, RateLimiter } from "@/lib/moderation";

process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");

describe("revenue split", () => {
  it("splits 70/30 in whole paise and never loses a paisa", () => {
    for (const total of [100, 1000, 333, 1, 7, 500_000]) {
      const s = splitPaise(total, 70);
      expect(s.creator + s.platform).toBe(total);
      expect(Number.isInteger(s.creator)).toBe(true);
      expect(s.creator).toBe(Math.floor(total * 0.7));
    }
  });
});

describe("levels and shoutout tiers", () => {
  it("maps lifetime spend to levels", () => {
    expect(levelFor(0).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(999).level).toBe(2);
    expect(levelFor(1000).level).toBe(3);
    expect(levelFor(10_000_000).level).toBe(6);
  });
  it("picks the highest tier reached", () => {
    expect(superchatTier(19)).toBeNull();
    expect(superchatTier(20)?.pinSeconds).toBe(0);
    expect(superchatTier(500)?.pinSeconds).toBe(120);
    expect(superchatTier(99_999)?.pinSeconds).toBe(300);
  });
});

describe("chat moderation", () => {
  it("accepts normal text and trims it", () => {
    expect(checkMessage("  gg wp  ")).toEqual({ ok: true, text: "gg wp" });
  });
  it("blocks empty, long, links and blocked words (incl. leetspeak)", () => {
    expect(checkMessage("   ").ok).toBe(false);
    expect(checkMessage("x".repeat(201)).ok).toBe(false);
    expect(checkMessage("join www.example.com").ok).toBe(false);
    expect(checkMessage("go to https://x.y").ok).toBe(false);
    expect(checkMessage("you are a k y s").ok).toBe(true);
    expect(checkMessage("kys").ok).toBe(false);
    expect(checkMessage("KY$").ok).toBe(false);
    expect(checkMessage("hello badword", ["badword"]).ok).toBe(false);
  });
  it("lowercases shouting and strips control characters", () => {
    expect(checkMessage("THIS IS SO GOOD OMG")).toEqual({ ok: true, text: "this is so good omg" });
    expect(checkMessage("hi\u0000there")).toEqual({ ok: true, text: "hithere" });
  });
  it("rate limits bursts per user", () => {
    const rl = new RateLimiter(3, 1000);
    expect([rl.allow("a", 0), rl.allow("a", 1), rl.allow("a", 2), rl.allow("a", 3)]).toEqual([true, true, true, false]);
    expect(rl.allow("b", 3)).toBe(true);
    expect(rl.allow("a", 1001)).toBe(true);
  });
});

describe("crypto and Razorpay signatures", async () => {
  const { decrypt, encrypt } = await import("@/lib/crypto");
  const { verifyPaymentSignature, verifyWebhookSignature } = await import("@/lib/razorpay");

  it("encrypts and decrypts PAN with AES-GCM, random IV each time", () => {
    const a = encrypt("ABCDE1234F");
    const b = encrypt("ABCDE1234F");
    expect(a).not.toBe(b);
    expect(a).not.toContain("ABCDE");
    expect(decrypt(a)).toBe("ABCDE1234F");
  });
  it("rejects tampered ciphertext", () => {
    const parts = encrypt("123456789012").split(".");
    parts[3] = Buffer.from("tampered!!!!").toString("base64");
    expect(() => decrypt(parts.join("."))).toThrow();
  });
  it("verifies checkout signature as HMAC(order|payment)", () => {
    const sig = createHmac("sha256", "secret").update("order_1|pay_1").digest("hex");
    expect(verifyPaymentSignature("order_1", "pay_1", sig, "secret")).toBe(true);
    expect(verifyPaymentSignature("order_1", "pay_2", sig, "secret")).toBe(false);
    expect(verifyPaymentSignature("order_1", "pay_1", "short", "secret")).toBe(false);
  });
  it("verifies webhook signature over the raw body", () => {
    const body = JSON.stringify({ event: "payment.captured" });
    const sig = createHmac("sha256", "whsec").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig, "whsec")).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig, "whsec")).toBe(false);
  });
});
