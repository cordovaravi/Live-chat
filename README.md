# City Evening

Live gaming streams for India with about one second of delay, stream-only chat, gifts, tip menus,
tip goals, paid private shows and creator payouts. Self-hosted: everything runs on your own servers
with Docker Compose (no Cloudflare, no per-minute video bills).

> City Evening (working name LiveChat) is an original brand. Name, logo, colours and UI are our own.

## What's in the MVP

| Area | What works |
| --- | --- |
| Sign-up | Email OTP (always on), Google and Discord (when keys are set). One-screen onboarding with live handle check. Watching needs no account. |
| Live feed | Server-rendered home with game and language filters, game pages, following, creator search. |
| Gamer view | Low-latency WebRTC player (LiveKit), game screen plus camera picture-in-picture, quality picker (Auto / 720p / 480p / Data saver / Audio only), 480p default on phones, weak-network prompt, auto-reconnect, “Stream ended” state. |
| Going live | From the browser (screen + camera + mic, 3-layer simulcast) or OBS (RTMP with server transcoding to 3 layers, or WHIP pass-through). Reusable stream key. OBS alerts overlay. |
| Chat | Exists only while the stream is live, never stored. Every message passes the API (rate limit, slow mode, followers-only, word filter, link block, timeouts/bans) before it is relayed into the room. Viewers cannot publish into the room directly. |
| Money | Coins (1 coin = ₹1) via Razorpay Checkout (test mode). Gifts, Shoutouts (pinned paid messages), tip menu requests, tip goals with progress bar, private-show minutes/seats. Double-entry ledger in paise, idempotent, balanced and append-only at the database level. |
| Private shows | During a live stream only. Text, voice or video, 1–8 seats, per-minute or per-seat coins. Game stays public while the creator's camera/mic move to the private room. 18+ gate for voice/video, rules screen, remove/report, not recorded. Closes with the stream. |
| Engagement | Supporter levels (L1–L6 by lifetime spend) shown in chat, top supporters per stream and per 30 days. |
| Creators | Studio, tip menu editor, goals, moderation, earnings (withdrawable / on hold / lifetime), identity verification before going live (PAN + Aadhaar offline e-KYC with inline checks, instant approval or a review queue, see docs/KYC.md), payout details in the verified name (UPI or bank, encrypted), payout requests. |
| Payouts | RazorpayX Payouts (UPI / IMPS / NEFT) after admin approval. Failed or reversed payouts return the money automatically. |
| Admin | Live stats, payout approval queue, report queue with ban/unban. Auto-suspension after repeated reports. |
| SEO | SSR pages, canonical URLs, JSON-LD (Organization, WebSite + SearchAction, ProfilePage, VideoObject + BroadcastEvent, BreadcrumbList), dynamic OG images, sitemap, robots, PWA manifest. |

Business rules that are defaults, not decisions, are listed in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it locally

Needs Node 22+ and Docker.

```sh
cp .env.example .env.local          # the defaults work for local dev
docker compose -f docker-compose.dev.yml up -d   # Postgres, Redis, LiveKit, Ingress, Mailpit
DATABASE_URL=postgres://livechat:livechat@localhost:5432/livechat npm run db:migrate
npm install
npm run dev                         # http://localhost:3000
npm run worker                      # second terminal: viewer counts, per-minute billing, stale streams
```

Sign-in codes print in the `npm run dev` log (or set `SMTP_URL=smtp://localhost:1025` and open Mailpit on :8025).
Add your email to `ADMIN_EMAILS` before creating your profile to get the admin page.

For coin purchases, put Razorpay **test** keys in `.env.local`. Test UPI: `success@razorpay`; test card `4111 1111 1111 1111`.

## Tests

```sh
npm run typecheck
TEST_DATABASE_URL=postgres://... npm test     # unit tests + ledger tests on a real Postgres
npm run test:e2e                              # full flow against a running stack (see the header of tests/e2e/smoke.mjs)
```

The e2e test signs up a creator, viewer and admin, goes live, joins the LiveKit room as a real WebRTC client and
checks chat, moderation, coins, gifts, goals, private shows, billing, stream end, payouts and SEO (22 checks).

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md): one VPS or dedicated server, `deploy/setup.sh`, `docker compose up -d --build`.

## Layout

```
src/app/(site)/      pages (home, games, channel /c/[handle], studio, wallet, earnings, admin, …)
src/app/api/         route handlers (streams, chat, gifts, coins, private shows, payouts, webhooks, worker tick)
src/app/overlay/     OBS alerts overlay (no site chrome)
src/components/live/ player, chat, support sheet, private call, watch room
src/lib/             ledger, LiveKit, Razorpay/RazorpayX, auth, moderation, config
db/migrations/       SQL migrations (run automatically by the app container)
deploy/              LiveKit / Ingress templates, Caddyfile, setup script
```
