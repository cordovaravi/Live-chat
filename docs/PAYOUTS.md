# Creator payouts (one tap, by UPI)

How money flows, with the example of a fan spending ₹500 on a creator (1 coin = ₹1, split 70/30):

1. **The fan spends 500 coins.** The ledger takes ₹500 from the fan's wallet and splits it at that moment:
   ₹350 to the creator's earnings, ₹150 to platform revenue. The platform's 30% never reaches the creator's balance,
   so there is nothing to deduct later.
2. **2-day hold.** The ₹350 becomes withdrawable after `EARNINGS_HOLD_DAYS` (2), about when Razorpay settles the fan's
   payment to us, so refunds and chargebacks are covered before money goes out.
3. **One tap.** On `/earnings` the creator sees "Withdraw ₹350 to name@upi". Tapping it (`POST /api/payouts {all: true}`):
   - checks the creator is verified (PAN, see `docs/KYC.md`) and has a UPI ID or bank account in their own name,
   - locks their earnings, moves the whole withdrawable amount to the payout reserve, and
   - if the amount is within the instant limits, sends it straight away through RazorpayX (UPI mode for a UPI ID, IMPS for a bank).
4. **RazorpayX** reports back by webhook (`/api/webhooks/razorpayx`): `payout.processed` marks it Sent;
   `payout.failed`, `rejected` or `reversed` returns the money to the creator's withdrawable balance.

## Limits (env)
| Setting | Default | Meaning |
| --- | --- | --- |
| `MIN_PAYOUT_RUPEES` | 100 | Smallest withdrawal. Low enough that a single ₹500 tip (₹350 share) can be withdrawn. |
| `INSTANT_PAYOUT_MAX_RUPEES` | 25,000 | Bigger payouts wait for an admin on `/admin`. `0` = every payout by hand. |
| `INSTANT_PAYOUT_DAILY_MAX_RUPEES` | 50,000 | Instant payouts per creator per 24 h; past this, an admin checks. |
| `PAYOUT_PROVIDER` | mock | `mock` pretends (no money moves, a UPI ID starting with `fail` fails). `razorpayx` sends for real. Mock is refused in production. |

## Going live
1. Open a RazorpayX current account (needs the company's KYC) and add funds; payouts come from that balance.
2. Set `PAYOUT_PROVIDER=razorpayx`, `RAZORPAYX_ACCOUNT_NUMBER`, the Razorpay key pair, and a webhook to
   `https://APP_DOMAIN/api/webhooks/razorpayx` for `payout.*` events with `RAZORPAYX_WEBHOOK_SECRET`.
3. Each payout costs a small RazorpayX fee per transfer; check current pricing on your RazorpayX plan.
4. Ask your CA about TDS on creator payouts and GST on the platform fee before going live.

Tests: `tests/e2e/payouts.mjs` (needs the app and Postgres only).
