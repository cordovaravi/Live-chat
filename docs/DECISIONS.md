# Decisions and defaults

## Decided by you
- Video and private shows: **LiveKit, self-hosted** on our own servers. No Cloudflare, no cloud plans.
- **1 coin = ₹1.**
- Phones default to **480p** (option B from the plan); 720p on choice. Data saver and audio-only available.
- Chat exists **only during a live stream**: no DMs, nothing stored, everything closes when the stream ends.
- Private shows (text / voice / video, limited seats) **only during a live stream**.
- Razorpay in **test mode**; payouts via **RazorpayX** to UPI or bank.
- Business model in the style of tipping-led live platforms, adapted to gaming: coins, gifts, paid pinned messages,
  tip menu, tip goals, paid private shows, supporter levels and leaderboards. Branding, names and UI are our own.

## Rebrand (2026-12-21)
- Audience is now **teachers, coaches and content creators** (gaming is one category), not gamers only.
  Creators go live to earn extra (gifts, tip menu, goals) and viewers can connect directly in paid private sessions.
- Brand: **City Evening**. Name comes from `NEXT_PUBLIC_SITE_NAME`, domain from `NEXT_PUBLIC_SITE_URL` / `APP_DOMAIN`;
  both are build-time, so rebuild after changing them. "Private shows" are called **1:1 sessions** in the UI.
- Categories replace games (migration `003_categories.sql`). The table and columns keep their old names (`games`, `game_slug`).
  `/games` URLs redirect to `/categories`.
- **Whole site is 18+**: a first-visit age gate (cookie `ce_age_ok`), and creating a profile requires confirming 18+.
- **Cookie consent** banner (Accept all / Essential only, cookie `ce_consent`) and a `/cookies` policy page.
  No analytics run today; gate any future analytics on `hasOptionalConsent()` in `src/lib/consent.ts`.
- Payments are unchanged (Razorpay test mode) and will be connected to live keys later.

## Defaults I chose (all easy to change)
| Default | Where to change |
| --- | --- |
| Stream keeps running during a private show: game stays public, creator's camera + mic move to the private room. | `src/app/(site)/studio/Studio.tsx` (`openShow`) |
| Private shows priced **per minute** by default (per-seat also available), **up to 8 seats**. First minute charged on join, then every minute by the worker; viewer leaves automatically when out of coins. | `src/lib/config.ts` `PRIVATE_SHOW` |
| **70 / 30** creator / platform split. | `CREATOR_SHARE_PERCENT` env |
| Earnings held **2 days** before withdrawal (decided 2026-12-21: about when Razorpay settles to us); minimum withdrawal **₹100**. | `EARNINGS_HOLD_DAYS`, `MIN_PAYOUT_RUPEES` env |
| **One-tap payouts**: a verified creator withdraws everything withdrawable in one tap, sent at once by UPI (IMPS for bank) through RazorpayX, no admin step. Payouts over **₹25,000**, or past **₹50,000** per creator in 24 h, wait for an admin. See `docs/PAYOUTS.md`. | `INSTANT_PAYOUT_MAX_RUPEES`, `INSTANT_PAYOUT_DAILY_MAX_RUPEES` env |
| Coin packs ₹100 / ₹500 (+25) / ₹1,000 (+75) / ₹5,000 (+500). Gifts 10–5,000 coins. Shoutout tiers 20 / 100 / 500 / 2,000 coins. Supporter levels at 100 / 1k / 5k / 25k / 100k coins spent. | `src/lib/config.ts` |
| Voice/video private shows need an 18+ confirmation. 5 reports from different people in 24 h auto-suspend an account until an admin reviews. | `AUTO_BAN_REPORTS` env |
| UI labels (2026-12-21): tip button = **Support**, paid pinned message = **Spotlight**, tip menu = **Requests**, tip goal = **Community goal**, private show = **1:1 session**, gifts stay **Gifts**. Code and DB keep the old names (`superchat`, `tip_menu`, `private_show`, goals). | UI copy |
| Deploy: Docker Compose on any VPS / dedicated server; OVH APAC recommended in the plan. | `docs/DEPLOY.md` |

## Where the build differs from the plan, and why
- **Better Auth + plain Postgres instead of self-hosted Supabase.** Self-hosted Supabase is about ten containers;
  we only needed auth and a database. Better Auth gives Google, Discord and email OTP in the app itself with one
  Postgres. Moving to Supabase later is possible since the schema is plain SQL.
- **Per-minute billing charges in advance each minute** rather than holding coins up front. Simpler and fair:
  you pay for the minute you're about to watch, and leave automatically when you can't pay the next one.
- **No “went live” notifications yet** (planned for Phase 2 with web push), and no stream thumbnails
  (cards use game-coloured tiles; thumbnails need LiveKit Egress).
- Chat rate limits live in app memory. Fine for one app server; move to Redis when running several.

- **Creator identity verification** (docs/KYC.md): defaults chosen without a final decision. Verification is required
  before going live (`KYC_REQUIRED_TO_STREAM=true`) and always before withdrawing. Auto-approve only when every check
  passes; under-18 by verified DOB is the only automatic rejection. Aadhaar is optional (other ID → manual review).
  Documents deleted 90 days after the decision. Provider: Cashfree Verification Suite behind an adapter (mock by default).

## Before real money
- Cashfree (or another provider) KYC keys; test the PAN and Aadhaar OTP calls in their sandbox; legal review of the
  Aadhaar offline-verification rules and DPDP consent text.
- Business KYC with Razorpay and RazorpayX, live keys, webhook secrets.
- Have a CA confirm GST on coin sales and TDS on payouts; have the Terms and Privacy drafts reviewed.
- TURN over TLS on 443 for strict mobile networks (needs a certificate for the LiveKit domain).
- Load test LiveKit on the chosen servers with throttled clients.
