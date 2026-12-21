import "server-only";
import { env } from "./env";
import { hmacHex, safeEqualHex } from "./crypto";
import { SITE } from "./config";

const API = "https://api.razorpay.com/v1";

async function call<T>(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
  const auth = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      ...(init.idempotencyKey ? { "X-Payout-Idempotency": init.idempotencyKey } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new Error(`Razorpay ${path}: ${body.error?.description ?? res.status}`);
  return body;
}

// ---------- Payments in (coin purchases) ----------

export function createOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  return call<{ id: string; amount: number; currency: string }>("/orders", {
    method: "POST",
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
  });
}

/** Checkout success handler signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string, secret = env.razorpayKeySecret) {
  return safeEqualHex(hmacHex(secret, `${orderId}|${paymentId}`), signature);
}

/** Webhook signature: HMAC_SHA256(raw body, webhook secret). */
export function verifyWebhookSignature(rawBody: string, signature: string, secret: string) {
  return safeEqualHex(hmacHex(secret, rawBody), signature);
}

export function fetchPayment(paymentId: string) {
  return call<{ id: string; order_id: string; status: string; amount: number }>(`/payments/${paymentId}`);
}

// ---------- RazorpayX payouts out (UPI / IMPS / NEFT) ----------

export function createContact(c: { name: string; email: string; referenceId: string }) {
  return call<{ id: string }>("/contacts", {
    method: "POST",
    body: JSON.stringify({ name: c.name, email: c.email, type: "vendor", reference_id: c.referenceId }),
  });
}

export function createFundAccount(
  contactId: string,
  dest: { method: "upi"; vpa: string } | { method: "bank"; name: string; ifsc: string; accountNumber: string },
) {
  const body =
    dest.method === "upi"
      ? { contact_id: contactId, account_type: "vpa", vpa: { address: dest.vpa } }
      : {
          contact_id: contactId,
          account_type: "bank_account",
          bank_account: { name: dest.name, ifsc: dest.ifsc, account_number: dest.accountNumber },
        };
  return call<{ id: string }>("/fund_accounts", { method: "POST", body: JSON.stringify(body) });
}

export function createPayout(p: { fundAccountId: string; amountPaise: number; method: "upi" | "bank"; payoutId: string }) {
  return call<{ id: string; status: string }>("/payouts", {
    method: "POST",
    idempotencyKey: p.payoutId,
    body: JSON.stringify({
      account_number: env.razorpayxAccountNumber,
      fund_account_id: p.fundAccountId,
      amount: p.amountPaise,
      currency: "INR",
      mode: p.method === "upi" ? "UPI" : p.amountPaise > 50_000_000 ? "NEFT" : "IMPS",
      purpose: "payout",
      queue_if_low_balance: true,
      reference_id: p.payoutId.slice(0, 40),
      narration: `${SITE.name} creator payout`.slice(0, 30),
    }),
  });
}
