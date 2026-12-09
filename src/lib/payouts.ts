import "server-only";
import { q1, tx } from "./db";
import { decrypt } from "./crypto";
import { releasePayout } from "./ledger";
import { createContact, createFundAccount, createPayout } from "./razorpay";

/** Approve: make sure the creator has a RazorpayX fund account, then send the payout. */
export async function approvePayout(payoutId: string, adminId: string) {
  const p = await q1<{ id: string; creator_id: string; amount_paise: number; status: string }>(
    "update payouts set status = 'processing', reviewed_by = $2, updated_at = now() where id = $1 and status = 'requested' returning *",
    [payoutId, adminId],
  );
  if (!p) throw new Error("Payout is not waiting for approval");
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
      contactId = (await createContact({ name: k.legal_name, email: k.email, referenceId: p.creator_id.slice(0, 40) })).id;
      await q1("update kyc set razorpayx_contact_id = $2 where user_id = $1", [p.creator_id, contactId]);
    }
    let fundId = k.razorpayx_fund_account_id;
    if (!fundId) {
      fundId = (
        await createFundAccount(
          contactId,
          k.method === "upi"
            ? { method: "upi", vpa: k.vpa! }
            : { method: "bank", name: k.legal_name, ifsc: k.ifsc!, accountNumber: decrypt(k.bank_account_encrypted!) },
        )
      ).id;
      await q1("update kyc set razorpayx_fund_account_id = $2 where user_id = $1", [p.creator_id, fundId]);
    }
    const out = await createPayout({ fundAccountId: fundId, amountPaise: p.amount_paise, method: k.method, payoutId: p.id });
    await q1("update payouts set razorpayx_payout_id = $2, updated_at = now() where id = $1", [p.id, out.id]);
    return out;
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
