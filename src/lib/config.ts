// Business rules. These are the MVP defaults; every one is meant to be easy to change.
export const PAISE_PER_COIN = 100; // decided: 1 coin = ₹1
export const CREATOR_SHARE_PERCENT = Number(process.env.CREATOR_SHARE_PERCENT ?? 70); // default 70/30, not final
export const EARNINGS_HOLD_DAYS = Number(process.env.EARNINGS_HOLD_DAYS ?? 2); // about when Razorpay settles the buyer's payment to us
export const MIN_PAYOUT_PAISE = Number(process.env.MIN_PAYOUT_RUPEES ?? 100) * 100; // low enough that a ₹500 tip (₹350 share) can be withdrawn

/**
 * One-tap withdrawals. A verified creator's payout is sent straight away (no admin step) when it is at most
 * INSTANT_PAYOUT_MAX_RUPEES and their instant payouts in the last 24 hours stay within INSTANT_PAYOUT_DAILY_MAX_RUPEES.
 * Anything bigger waits for an admin on /admin. Set INSTANT_PAYOUT_MAX_RUPEES=0 to approve every payout by hand.
 */
export const INSTANT_PAYOUT = {
  maxPaise: Number(process.env.INSTANT_PAYOUT_MAX_RUPEES ?? 25_000) * 100,
  dailyMaxPaise: Number(process.env.INSTANT_PAYOUT_DAILY_MAX_RUPEES ?? 50_000) * 100,
};
/** "razorpayx" sends real (test or live) payouts; "mock" pretends, for development and tests. */
export const PAYOUT_PROVIDER = (process.env.PAYOUT_PROVIDER ?? "mock") as "mock" | "razorpayx";

export const PRIVATE_SHOW = {
  maxSeats: 8,
  defaultPricing: "per_minute" as const,
  minPriceCoins: 1,
  maxPriceCoins: 10_000,
};

export const COIN_PACKS = [
  { id: "p100", coins: 100, bonus: 0, rupees: 100 },
  { id: "p500", coins: 500, bonus: 25, rupees: 500 },
  { id: "p1000", coins: 1000, bonus: 75, rupees: 1000 },
  { id: "p5000", coins: 5000, bonus: 500, rupees: 5000 },
] as const;

export const GIFTS = [
  { code: "gg", name: "Thank you", emoji: "🙏", coins: 10 },
  { code: "fire", name: "Great point", emoji: "💡", coins: 50 },
  { code: "trophy", name: "Gold star", emoji: "🌟", coins: 200 },
  { code: "rocket", name: "Rocket", emoji: "🚀", coins: 1000 },
  { code: "crown", name: "Crown", emoji: "👑", coins: 5000 },
] as const;

// Superchat tiers: colour and how long it stays pinned scale with the amount.
export const SUPERCHAT_TIERS = [
  { min: 20, color: "#38bdf8", pinSeconds: 0 },
  { min: 100, color: "#34d399", pinSeconds: 30 },
  { min: 500, color: "#facc15", pinSeconds: 120 },
  { min: 2000, color: "#f472b6", pinSeconds: 300 },
] as const;

export const CHAT = {
  maxLength: 200,
  burstPerWindow: 5, // messages per window per user
  windowMs: 10_000,
};

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "bn", name: "Bengali" },
  { code: "mr", name: "Marathi" },
] as const;

export const SITE = {
  // Brand and domain come from env so the domain can be connected later without code changes.
  name: process.env.NEXT_PUBLIC_SITE_NAME ?? "City Evening",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  description:
    "Live classes, workshops and creator streams with about one second of delay. Ask questions in chat, support creators with gifts, and book a private session during the stream. Made for India, light on data.",
  tagline: "Live classes and creator streams",
};

export function superchatTier(coins: number) {
  let tier: (typeof SUPERCHAT_TIERS)[number] | null = null;
  for (const t of SUPERCHAT_TIERS) if (coins >= t.min) tier = t;
  return tier;
}

/** Split a payment in paise into creator and platform shares. Creator share rounds down. */
export function splitPaise(totalPaise: number, creatorPercent = CREATOR_SHARE_PERCENT) {
  const creator = Math.floor((totalPaise * creatorPercent) / 100);
  return { creator, platform: totalPaise - creator };
}

// Supporter levels, from lifetime coins spent. Shown as a badge next to the name in chat.
export const LEVELS = [
  { level: 1, min: 0, name: "Newcomer", color: "#94a3b8" },
  { level: 2, min: 100, name: "Regular", color: "#38bdf8" },
  { level: 3, min: 1_000, name: "Supporter", color: "#34d399" },
  { level: 4, min: 5_000, name: "Patron", color: "#facc15" },
  { level: 5, min: 25_000, name: "Legend", color: "#f472b6" },
  { level: 6, min: 100_000, name: "Benefactor", color: "#a78bfa" },
] as const;

export function levelFor(spentCoins: number) {
  let out: (typeof LEVELS)[number] = LEVELS[0];
  for (const l of LEVELS) if (spentCoins >= l.min) out = l;
  return out;
}

export const TIP_MENU_MAX_ITEMS = 12;

// Creator identity verification (PAN + Aadhaar). See docs/KYC.md.
export const KYC = {
  requiredToStream: (process.env.KYC_REQUIRED_TO_STREAM ?? "true") !== "false",
  docRetentionDays: Number(process.env.KYC_DOC_RETENTION_DAYS ?? 90),
  consentVersion: "2026-12-21",
  panChecksPerDay: 5,
  otpSendsPerDay: 5,
  otpResendSeconds: 60,
  otpValidSeconds: 10 * 60,
  otpAttemptsPerCode: 5,
} as const;
