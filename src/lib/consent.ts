// Cookie names and helpers for the 18+ gate and the cookie consent banner.
// Both cookies are first-party and readable by the browser (not httpOnly) so the banner and gate can work without a round trip.

export const AGE_COOKIE = "ce_age_ok"; // "1" once the visitor confirms they are 18+
export const CONSENT_COOKIE = "ce_consent"; // "all" or "essential"
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 365; // 1 year; ask again after that

export type ConsentChoice = "all" | "essential";

/** Pages that must stay readable before the age check, so people can read what they are agreeing to. */
export const UNGATED_PATHS = ["/terms", "/privacy", "/rules", "/cookies"];

export function setClientCookie(name: string, value: string, maxAge = CONSENT_MAX_AGE) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

export function readClientCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * True only if the visitor accepted optional cookies. Gate any future analytics or marketing script on this.
 * Essential cookies (sign-in, the age check, this choice, payment checkout) don't need consent.
 */
export function hasOptionalConsent(): boolean {
  return typeof document !== "undefined" && readClientCookie(CONSENT_COOKIE) === "all";
}
