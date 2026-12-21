// Inline checks that run in the browser as the creator types, and again on the server.
// No secrets and no I/O here, so this file is safe to import from client components.

export type Inline = { ok: boolean; level: "ok" | "warn" | "error"; message: string };

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** 4th character of a PAN says who holds it. Only individuals ('P') can be creators. */
export const PAN_HOLDER_TYPES: Record<string, string> = {
  P: "individual",
  C: "company",
  H: "Hindu undivided family",
  F: "firm",
  A: "association of persons",
  T: "trust",
  B: "body of individuals",
  L: "local authority",
  J: "artificial juridical person",
  G: "government",
};

export function normalizePan(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function checkPan(raw: string): Inline {
  const pan = normalizePan(raw);
  if (pan.length < 10) return { ok: false, level: "error", message: "PAN has 10 characters, like ABCPE1234F" };
  if (!PAN_RE.test(pan)) return { ok: false, level: "error", message: "PAN is 5 letters, 4 digits, then 1 letter" };
  const holder = pan[3];
  if (holder !== "P") {
    const kind = PAN_HOLDER_TYPES[holder];
    return {
      ok: false,
      level: "error",
      message: kind ? `This PAN belongs to a ${kind}. Use your personal PAN.` : "This is not a valid PAN holder type",
    };
  }
  return { ok: true, level: "ok", message: "Personal PAN, format looks right" };
}

/** The 5th character of a personal PAN is the first letter of the holder's surname. A mismatch is a hint, not an error. */
export function panSurnameHint(rawPan: string, name: string): Inline | null {
  const pan = normalizePan(rawPan);
  const words = name.toUpperCase().replace(/[^A-Z ]/g, " ").split(/\s+/).filter(Boolean);
  if (pan.length !== 10 || words.length === 0) return null;
  const initials = new Set(words.map((w) => w[0]));
  return initials.has(pan[4])
    ? { ok: true, level: "ok", message: "Name fits the PAN" }
    : { ok: true, level: "warn", message: "The 5th letter of a PAN is usually your surname's first letter. Check the name matches your PAN card." };
}

// ---- Aadhaar: 12 digits, does not start with 0 or 1, Verhoeff check digit ----

const VD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const VINV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function verhoeffValid(digits: string) {
  let c = 0;
  const rev = digits.split("").reverse();
  for (let i = 0; i < rev.length; i++) c = VD[c][VP[i % 8][Number(rev[i])]];
  return c === 0;
}

/** Appends the Verhoeff check digit (used by tests and the mock provider's sample numbers). */
export function verhoeffDigit(digits: string) {
  let c = 0;
  const rev = digits.split("").reverse();
  for (let i = 0; i < rev.length; i++) c = VD[c][VP[(i + 1) % 8][Number(rev[i])]];
  return String(VINV[c]);
}

export function normalizeAadhaar(raw: string) {
  return raw.replace(/\D/g, "");
}

export function checkAadhaar(raw: string): Inline {
  const a = normalizeAadhaar(raw);
  if (a.length < 12) return { ok: false, level: "error", message: "Aadhaar has 12 digits" };
  if (a.length > 12) return { ok: false, level: "error", message: "Aadhaar has only 12 digits" };
  if (a[0] === "0" || a[0] === "1") return { ok: false, level: "error", message: "An Aadhaar number never starts with 0 or 1" };
  if (!verhoeffValid(a)) return { ok: false, level: "error", message: "This number fails the Aadhaar check digit. Look for a typo." };
  return { ok: true, level: "ok", message: "Number looks valid" };
}

/** Masked Aadhaar as UIDAI shows it: only the last 4 digits. */
export function maskAadhaar(last4: string) {
  return `XXXX XXXX ${last4}`;
}

export function ageOn(dob: Date, today = new Date()) {
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const m = today.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < dob.getUTCDate())) age--;
  return age;
}

/** Accepts YYYY-MM-DD, DD-MM-YYYY or DD/MM/YYYY. Returns a UTC date or null. */
export function parseDob(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = raw.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (r) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s))) [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}

export function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Sniffs the real file type from its first bytes instead of trusting the browser's label. */
export function sniffMime(head: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | null {
  const b = (i: number) => head[i];
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50)
    return "image/webp";
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "application/pdf";
  return null;
}

export const MAX_DOC_BYTES = 5 * 1024 * 1024;
