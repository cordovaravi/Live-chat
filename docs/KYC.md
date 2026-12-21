# Creator identity verification (KYC)

Creators verify once, at `/studio/verify`, before they can go live or withdraw. Most are approved instantly;
anything uncertain goes to a person at `/admin`.

## The flow

1. **Consent.** What we check and what we keep, in plain words. Recorded with a version (`KYC.consentVersion`).
2. **PAN.** Inline, as the creator types: 10-character format, 4th letter must be `P` (personal PAN; company,
   firm, trust and HUF PANs are refused with the reason), and a hint when the 5th letter doesn't match any
   initial of the name (it is normally the surname's first letter). Date of birth, 18+ inline.
   Then the PAN is checked with the provider (Income Tax data): valid, registered name, Aadhaar-link status.
3. **Aadhaar.** Inline: 12 digits, not starting with 0 or 1, Verhoeff check digit (catches typos and swapped digits).
   Then UIDAI's offline e-KYC by OTP to the Aadhaar-linked mobile. The name on Aadhaar is compared with the PAN
   name inline. **Aadhaar is optional**: "Use another government ID" uploads a passport, voter ID or driving
   licence instead, which always goes to manual review.
4. **Documents.** Photo of the PAN card (and the other ID, if chosen). JPG/PNG/WebP/PDF up to 5 MB; the real type
   is sniffed from the bytes. Aadhaar card images are not accepted.
5. **Submit.** The rules run (`src/lib/kyc/decide.ts`) and the creator sees the result straight away.

## Automatic decision

Approved only when **every** check passes:

| Check | Pass | Otherwise |
|---|---|---|
| Consent, account not suspended | yes | review |
| PAN format, personal, valid at Income Tax | yes | review |
| Name entered vs PAN record | ≥ 85% match | review |
| PAN linked to Aadhaar | linked | review (unlinked PANs are inoperative for tax) |
| PAN not on another approved/pending account | unique | review |
| Aadhaar OTP verified | yes | review |
| PAN name vs Aadhaar name | ≥ 85% | review (60–85% flagged amber, < 60% red) |
| Date of birth, PAN entry vs Aadhaar | same day | review |
| Same Aadhaar identity (last 4 + DOB + name) on another account | none | review |
| PAN card photo uploaded | yes | review |
| Age from verified DOB | 18+ | **rejected automatically** |

Name matching (`src/lib/kyc/names.ts`) ignores word order, spacing ("RAVIRAJ" = "RAVI RAJ"), titles (Mr, Smt, Shri…),
accepts initials ("R KUMAR" ≈ "RAVI KUMAR") and small spelling variants (Jaro-Winkler per word).

The review queue is at the top of `/admin`. Each case shows both identities side by side, every check with its result,
the decrypted documents (every view is logged; responses are `no-store`), and the full history. Admins can approve,
reject (the note is shown to the creator), send back to the creator to fix and resubmit, or run the checks again.

## What is stored, and the Aadhaar rules

- **Never stored:** the full Aadhaar number (not even hashed), the Aadhaar photo, address, XML or share code, the OTP.
  The full number goes to the provider for the OTP request and is dropped.
- **Aadhaar:** last 4 digits only (masked Aadhaar), name, date/year of birth, state, verification time.
- **PAN:** AES-256-GCM encrypted, last 4 for display, and a keyed HMAC to detect the same PAN on two accounts.
- **Documents:** encrypted with AES-256-GCM before they reach the database; deleted automatically
  `KYC_DOC_RETENTION_DAYS` (default 90) after the decision by the worker tick.
- **Audit log** (`kyc_events`): every consent, check, OTP request, decision and document view, without PAN or
  Aadhaar numbers (the e2e test asserts this).
- Aadhaar is voluntary (Supreme Court, Puttaswamy 2018): there is always a non-Aadhaar path.
- Rate limits: 5 PAN checks a day, 5 OTP requests a day, 60 s between OTPs, OTP valid 10 minutes, 5 tries per OTP.

**Check with your lawyer before launch:** UIDAI's offline-verification rules for private entities
(Aadhaar (Authentication and Offline Verification) Regulations 2021 and later amendments, including any
registration requirement for offline verification seeking entities), DPDP Act 2023 consent and retention,
and that your KYC provider is licensed for Aadhaar offline e-KYC.

## Providers

`KYC_PROVIDER=mock` (default) needs no keys:

| Input | Mock result |
|---|---|
| Any valid personal PAN | valid; registered name = name entered; linked to Aadhaar |
| PAN ending in `Y` | valid but not linked to Aadhaar → review |
| PAN ending in `Z` | not found |
| Aadhaar OTP `123456` | verified with the PAN name and DOB |
| Aadhaar ending in `9999` | verified, but belongs to "SOMEONE ELSE ENTIRELY" → review |

Mock is refused when `NODE_ENV=production` unless `KYC_ALLOW_MOCK=1` (for a staging server).

`KYC_PROVIDER=cashfree` uses Cashfree's Verification Suite (Secure ID): PAN verification, Aadhaar offline e-KYC
(OTP). Set `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_ENV`. The adapter is in
`src/lib/kyc/provider.ts`; **run it against the Cashfree sandbox once and check the field names** before going live.
Another provider (Surepass, Signzy, IDfy, Digio) is one more object implementing `KycProvider`.

## Tests

- `tests/kyc.test.ts`: PAN and Aadhaar inline checks, Verhoeff, DOB parsing, file sniffing, name matching, every decision rule.
- `tests/e2e/kyc.mjs`: the whole flow against a running app + Postgres (no LiveKit needed), including what is and isn't
  stored, duplicates, the non-Aadhaar path, the admin queue and document access.

## Not built yet

- DigiLocker as a second Aadhaar route (useful when the Aadhaar-linked mobile is lost).
- Selfie with liveness and face match against the Aadhaar photo.
- Bank account / UPI verification (penny drop) with name match against the verified PAN name.
- Email to the creator when a review is decided.
