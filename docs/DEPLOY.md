# Deploying LiveChat on your own server

One server runs everything for the MVP and beta (the plan's “start smaller”: about ₹20–25k/month).
Add LiveKit servers as viewers grow.

## 1. Server and DNS
- Ubuntu 24.04, 8+ cores, 32 GB RAM, 1 Gbps unmetered port (e.g. OVH Advance-1 APAC or Hetzner AX42).
- Docker Engine with the Compose plugin.
- Two DNS A records to the server: `APP_DOMAIN` (website) and `LIVE_DOMAIN` (LiveKit + WHIP).

## 2. Firewall
| Port | Why |
| --- | --- |
| 80, 443 TCP | Website, LiveKit signalling, WHIP (Caddy, automatic HTTPS) |
| 7881 TCP | WebRTC over TCP fallback |
| 50000–60000 UDP | WebRTC media |
| 3478 UDP | TURN |
| 1935 TCP | OBS RTMP ingest |

Keep 7880, 3000, 5432, 6379 and 8080 closed to the internet (Caddy proxies them).

## 3. Configure and start
```sh
git clone <repo> livechat && cd livechat
cp .env.example .env     # fill in domains, secrets, Razorpay test keys
openssl rand -base64 32  # use for BETTER_AUTH_SECRET, DATA_ENCRYPTION_KEY, LIVEKIT_API_SECRET, INTERNAL_CRON_SECRET
./deploy/setup.sh        # writes deploy/generated/livekit.yaml and ingress.yaml
docker compose up -d --build
```
In `.env` for production set `PUBLIC_RTMP_URL=rtmp://LIVE_DOMAIN:1935/x` and `PUBLIC_WHIP_URL=https://LIVE_DOMAIN/w`.
The app container runs database migrations on start.

## 4. Razorpay (test mode)
- Dashboard → Settings → API keys (test) → `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`.
- Webhooks → `https://APP_DOMAIN/api/webhooks/razorpay`, events `payment.captured`, `payment.failed`, secret → `RAZORPAY_WEBHOOK_SECRET`.
- RazorpayX (test) → account number → `RAZORPAYX_ACCOUNT_NUMBER`; webhook `https://APP_DOMAIN/api/webhooks/razorpayx`
  with `payout.processed`, `payout.failed`, `payout.reversed`, `payout.rejected`.

## 5. Sign-in providers
- Google: OAuth client (web), redirect URI `https://APP_DOMAIN/api/auth/callback/google`.
- Discord: application → OAuth2 redirect `https://APP_DOMAIN/api/auth/callback/discord`.
- Email: any SMTP provider in `SMTP_URL`.

## 6. Backups and updates
- Nightly `docker compose exec postgres pg_dump -U livechat livechat | gzip > backup.sql.gz`, copied off the server.
- Update: `git pull && docker compose up -d --build`.

## Scaling later
- More LiveKit nodes: run `livekit` on extra servers pointing at the same Redis; rooms spread across nodes.
- RTMP transcoding is CPU heavy; move `ingress` to its own CPU server when many creators use OBS RTMP (WHIP needs no transcoding).
- More app servers: move chat rate limits to Redis first.
