import "server-only";
import { randomBytes } from "node:crypto";

// One interface for the KYC API provider, so it can be swapped without touching the flow.
// KYC_PROVIDER=mock (default; no network, fixed test data) or cashfree (Cashfree Verification Suite).

export interface PanResult {
  valid: boolean;
  registeredName: string | null;
  aadhaarLinked: boolean | null;
  holderType: string | null;
  message: string;
}

export interface AadhaarOtpResult {
  ok: boolean;
  refId: string | null;
  message: string;
}

export interface AadhaarKyc {
  ok: boolean;
  message: string;
  name?: string;
  dob?: string | null; // as the provider gives it; parsed by parseDob
  yob?: number | null;
  state?: string | null;
}

export interface KycProvider {
  name: string;
  verifyPan(input: { pan: string; name: string; dob: string | null }): Promise<PanResult>;
  /** The Aadhaar number goes to the provider only; the caller must not store or log it. */
  aadhaarSendOtp(aadhaar: string): Promise<AadhaarOtpResult>;
  /** `mockHint` is read only by the mock provider, so test runs can produce a matching identity. */
  aadhaarVerifyOtp(refId: string, otp: string, mockHint?: { name: string; dob: string | null }): Promise<AadhaarKyc>;
}

export class ProviderError extends Error {}

// ---------------- Mock ----------------
// PAN ending in Z: not found. PAN ending in Y: valid but not linked to Aadhaar.
// Aadhaar ending in 9999: belongs to someone else (name mismatch). OTP 123456 is right; anything else is wrong.
export const mockProvider: KycProvider = {
  name: "mock",
  async verifyPan({ pan, name }) {
    if (pan.endsWith("Z")) return { valid: false, registeredName: null, aadhaarLinked: null, holderType: null, message: "PAN not found" };
    return {
      valid: true,
      registeredName: name.toUpperCase().trim(),
      aadhaarLinked: !pan.endsWith("Y"),
      holderType: "Individual",
      message: "PAN is valid",
    };
  },
  async aadhaarSendOtp(aadhaar) {
    return { ok: true, refId: `mock_${aadhaar.slice(-4)}_${randomBytes(6).toString("hex")}`, message: "OTP sent to the mobile linked with Aadhaar (test mode: use 123456)" };
  },
  async aadhaarVerifyOtp(refId, otp, hint) {
    if (otp !== "123456") return { ok: false, message: "Wrong OTP" };
    const last4 = refId.split("_")[1];
    const someoneElse = last4 === "9999";
    return {
      ok: true,
      message: "Aadhaar verified",
      name: someoneElse ? "SOMEONE ELSE ENTIRELY" : (hint?.name ?? "TEST USER"),
      dob: hint?.dob ?? "1995-01-01",
      yob: null,
      state: "Maharashtra",
    };
  },
};

// ---------------- Cashfree Verification Suite ----------------
// Endpoints per Cashfree's Verification API docs (https://www.cashfree.com/docs/api-reference/vrs/overview).
// Check request and response field names against the sandbox before going live; the mapping below is defensive.
function cashfree(): KycProvider {
  const base = process.env.CASHFREE_ENV === "production" ? "https://api.cashfree.com/verification" : "https://sandbox.cashfree.com/verification";
  const id = process.env.CASHFREE_CLIENT_ID;
  const secret = process.env.CASHFREE_CLIENT_SECRET;
  if (!id || !secret) throw new Error("CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET are required when KYC_PROVIDER=cashfree");

  async function post(path: string, body: unknown) {
    const res = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-client-id": id!, "x-client-secret": secret!, "x-api-version": "2023-12-18" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status >= 500) throw new ProviderError(`Verification service is unavailable (${res.status})`);
    return { status: res.status, data };
  }
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

  return {
    name: "cashfree",
    async verifyPan({ pan, name }) {
      const { status, data } = await post("/pan", { pan, name });
      const valid = status === 200 && (data.valid === true || data.status === "VALID");
      const seeding = str(data.aadhaar_seeding_status) ?? str(data.aadhaar_linked);
      return {
        valid,
        registeredName: str(data.registered_name) ?? str(data.name_pan_card),
        aadhaarLinked: seeding === null ? null : ["Y", "TRUE", "LINKED"].includes(seeding.toUpperCase()),
        holderType: str(data.type),
        message: str(data.message) ?? (valid ? "PAN is valid" : "PAN could not be verified"),
      };
    },
    async aadhaarSendOtp(aadhaar) {
      const { status, data } = await post("/offline-aadhaar/otp", { aadhaar_number: aadhaar });
      const refId = data.ref_id != null ? String(data.ref_id) : null;
      return { ok: status === 200 && data.status === "SUCCESS" && !!refId, refId, message: str(data.message) ?? "Could not send the OTP" };
    },
    async aadhaarVerifyOtp(refId, otp) {
      const { status, data } = await post("/offline-aadhaar/verify", { ref_id: refId, otp });
      const ok = status === 200 && data.status === "VALID";
      const addr = (data.split_address ?? {}) as Record<string, unknown>;
      return {
        ok,
        message: str(data.message) ?? (ok ? "Aadhaar verified" : "Could not verify the OTP"),
        name: str(data.name) ?? undefined,
        dob: str(data.dob),
        yob: data.year_of_birth ? Number(data.year_of_birth) : null,
        state: str(addr.state),
      };
    },
  };
}

let cached: KycProvider | null = null;
export function kycProvider(): KycProvider {
  if (cached) return cached;
  const which = (process.env.KYC_PROVIDER ?? "mock").toLowerCase();
  if (which === "cashfree") cached = cashfree();
  else if (which === "mock") {
    if (process.env.NODE_ENV === "production" && process.env.KYC_ALLOW_MOCK !== "1")
      throw new Error("KYC_PROVIDER=mock is refused in production. Set KYC_PROVIDER=cashfree (or KYC_ALLOW_MOCK=1 for a staging server).");
    cached = mockProvider;
  } else throw new Error(`Unknown KYC_PROVIDER ${which}`);
  return cached;
}
