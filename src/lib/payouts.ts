import "server-only";
import { randomUUID } from "node:crypto";
import { INSTANT_PAYOUT, MIN_PAYOUT_PAISE, PAYOUT_PROVIDER } from "./config";
import { decrypt } from "./crypto";
import { q1, tx } from "./db";
import { accountId, earningsSummary, releasePayout, reservePayout } from "./ledger";
import { createContact, createFundAccount, createPayout } from "./razorpay";
import { HttpError } from "./session";

type Dest = { method: "upi"; vpa: string } | { method: "bank"; name: string; ifsc: string; accountNumber: string };

interface PayoutProvider {
  createContact(c: { name: string; email: string; referenceId: string }): Promise<{ id: string }>;
  createFundAccount(contactId: string, dest: Dest): Promise<{ id: string }>;
  createPayout(p: { fundAccountId: string; amountPaise: number; method: "upi" | "bank"; payoutId: string }): Promise<{ id: string; status: string }>;
}

/**
 * Mock payouts for development and tests: nothing leaves the building and every payout is "processed" at once.
 * A UPI ID that starts with "fail" is refused, so the failure path can be tested.
 */
const mockProvider: PayoutProvider = {
  async createContact() {
    return { id: `mock_cont_${randomUUID().slice(0, 12)}` };
  },
  async createFundAccount(_contactId, dest) {
    if (dest.method === "upi" && dest.vpa.startsWith("fail")) throw new Error("Test mode: this UPI ID does not exist");
    return { id: `mock_fa_${dest.method === "upi" ? dest.vpa : dest.accountNumber.slice(-4)}_${randomUUID().slice(0, 8)}` };
  },
  async createPayout() {
    return { id: `mock_pout_${randomUUID()}`, status: "processed" };
  },
};

const razorpayxProvider: PayoutProvider = { createContact, createFundAccount, createPayout };

function provider(): PayoutProvider {
  if (PAYOUT_PROVIDER === "razorpayx") return razorpayxProvider;
  if (PAYOUT_PROVIDER !== "mock") throw new Error(`Unknown PAYOUT_PROVIDER ${PAYOUT_PROVIDER}`);
  if (process.env.NODE_ENV === "production" && process.env.PAYOUT_ALLOW_MOCK !== "1")
    throw new Error("PAYOUT_PROVIDER=mock is refused in production. Set PAYOUT_PROVIDER=razorpayx (or PAYOUT_ALLOW_MOCK=1 for a staging server).");
  return mockProvider;
}

/**
 * One tap: reserve the creator's withdrawable money and, when it is within the instant limits, send it now.
 * `amountPaise` null means "everything withdrawable". The platform's 30% was already taken when the fan spent the coins,
 * so the whole withdrawable balance is the creator's.
 */
export async function requestPayout(creatorId: string, amountPaise: number | null) {
  const created = await tx(async (c) => {
    // Lock the creator's earnings first so two taps at once can't both pass the checks below.
    const earnings = await accountId(c, creatorId, "earnings");
    await c.query("select id from ledger_accounts where id = $1 for update", [earnings]);
    const k = await c.query("select 1 from kyc where user_id = $1", [creatorId]);
    if (!k.rowCount) throw new HttpError(400, "Add your UPI ID first");
    const open = await c.query("select 1 from payouts where creator_id = $1 and status in ('requested', 'processing')", [creatorId]);
    if (open.rowCount) throw new HttpError(409, "You already have a payout on its way");
    const { available } = await earningsSummary(c, creatorId);
    const paise = amountPaise ?? available;
    if (paise < MIN_PAYOUT_PAISE) throw new HttpError(400, `Minimum withdrawal is ₹${MIN_PAYOUT_PAISE / 100}`);
    const recent = await c.query<{ s: number }>(
      `select coalesce(sum(amount_paise), 0)::bigint as s from payouts
       where creator_id = $1 and reviewed_by = 'auto' and created_at > now() - interval '24 hours'
       and status in ('processing', 'processed')`,
      [creatorId],
    );
    const instant = paise <= INSTANT_PAYOUT.maxPaise && Number(recent.rows[0].s) + paise <= INSTANT_PAYOUT.dailyMaxPaise;
    const p = await c.query<{ id: string }>("insert into payouts (creator_id, amount_paise) values ($1, $2) returning id", [creatorId, paise]);
    await reservePayout(c, creatorId, paise, p.rows[0].id);
    return { id: p.rows[0].id, paise, instant };
  });
  if (!created.instant) return { payoutId: created.id, amountPaise: created.paise, status: "requested" as const };
  try {
    const out = await sendPayout(created.id, "auto");
    return { payoutId: created.id, amountPaise: created.paise, status: out.status };
  } catch (e) {
    // sendPayout already marked it failed and gave the money back.
    throw new HttpError(502, `Payout failed: ${(e as Error).message}. Your money is back in your balance.`);
  }
}

/** Send a payout that is waiting (`requested`): by the one-tap flow ("auto") or by an admin approving it. */
export async function sendPayout(payoutId: string, reviewer: string) {
  const p = await q1<{ id: string; creator_id: string; amount_paise: number; status: string }>(
    "update payouts set status = 'processing', reviewed_by = $2, updated_at = now() where id = $1 and status = 'requested' returning *",
    [payoutId, reviewer],
  );
  if (!p) throw new Error("Payout is not waiting to be sent");
  const px = provider();
  try {
    const k = await q1<{
      legal_name: string;
      method: "upi" | "bank";
      vpa: string | null;
      bank_account_encrypted: string | null;
      ifsc: string | null;
      razorpayx_contact_id: string | null;
      razorpayx_fund_account_id: string | null;
      email: string;
    }>(`select k.*, u.email from kyc k join "user" u on u.id = k.user_id where k.user_id = $1`, [p.creator_id]);
    if (!k) throw new Error("Creator has no payout details");
    let contactId = k.razorpayx_contact_id;
    if (!contactId) {
      contactId = (await px.createContact({ name: k.legal_name, email: k.email, referenceId: p.creator_id.slice(0, 40) })).id;
      await q1("update kyc set razorpayx_contact_id = $2 where user_id = $1", [p.creator_id, contactId]);
    }
    let fundId = k.razorpayx_fund_account_id;
    if (!fundId) {
      fundId = (
        await px.createFundAccount(
          contactId,
          k.method === "upi"
            ? { method: "upi", vpa: k.vpa! }
            : { method: "bank", name: k.legal_name, ifsc: k.ifsc!, accountNumber: decrypt(k.bank_account_encrypted!) },
        )
      ).id;
      await q1("update kyc set razorpayx_fund_account_id = $2 where user_id = $1", [p.creator_id, fundId]);
    }
    const out = await px.createPayout({ fundAccountId: fundId, amountPaise: p.amount_paise, method: k.method, payoutId: p.id });
    const done = out.status === "processed";
    await q1(
      `update payouts set razorpayx_payout_id = $2, status = case when $3 then 'processed' else status end, updated_at = now() where id = $1`,
      [p.id, out.id, done],
    );
    return { id: out.id, status: done ? ("processed" as const) : ("processing" as const) };
  } catch (e) {
    await failPayout(p.id, (e as Error).message, "failed");
    throw e;
  }
}

/** Mark a payout failed / rejected / reversed and give the money back to the creator's earnings. */
export async function failPayout(payoutId: string, reason: string, status: "failed" | "rejected" | "reversed") {
  await tx(async (c) => {
    const r = await c.query<{ creator_id: string; amount_paise: number }>(
      `update payouts set status = $2, failure_reason = $3, updated_at = now()
       where id = $1 and status in ('requested', 'processing', 'processed') returning creator_id, amount_paise`,
      [payoutId, status, reason.slice(0, 300)],
    );
    const p = r.rows[0];
    if (p) await releasePayout(c, p.creator_id, p.amount_paise, payoutId);
  });
}
