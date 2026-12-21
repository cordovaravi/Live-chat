// The automatic decision. Pure, so every rule is unit tested.
// Approved only when every check passes. Anything uncertain goes to a person; only a creator who is
// under 18 by their verified date of birth is refused automatically.

import { NAME_MATCH, nameMatchScore } from "./names";
import { ageOn, checkPan, parseDob } from "./validate";

export type CheckResult = "pass" | "warn" | "fail";
export interface Check {
  id: string;
  label: string;
  result: CheckResult;
  detail: string;
}

export interface DecisionInput {
  consent: boolean;
  pan: {
    pan: string;
    nameEntered: string;
    dobEntered: string | null;
    valid: boolean | null;
    registeredName: string | null;
    aadhaarLinked: boolean | null;
  } | null;
  idRoute: "aadhaar" | "alternate_id" | null;
  aadhaar: { name: string; dob: string | null; yob: number | null; verified: boolean } | null;
  documents: { panCard: boolean; alternateId: boolean };
  duplicatePanAccounts: number;
  duplicateAadhaarAccounts: number;
  banned: boolean;
  today?: Date;
}

export interface Decision {
  status: "approved" | "pending_review" | "rejected";
  checks: Check[];
  reason: string;
}

export function decide(i: DecisionInput): Decision {
  const checks: Check[] = [];
  const add = (id: string, label: string, result: CheckResult, detail: string) => checks.push({ id, label, result, detail });

  add("consent", "Consent recorded", i.consent ? "pass" : "fail", i.consent ? "Creator agreed to the verification terms" : "No consent");
  add("account", "Account in good standing", i.banned ? "fail" : "pass", i.banned ? "Account is suspended" : "No suspension");

  // ---- PAN ----
  if (!i.pan) {
    add("pan_valid", "PAN verified with the Income Tax database", "fail", "PAN not checked yet");
  } else {
    const fmt = checkPan(i.pan.pan);
    add("pan_format", "PAN format and holder type", fmt.ok ? "pass" : "fail", fmt.message);
    add(
      "pan_valid",
      "PAN verified with the Income Tax database",
      i.pan.valid ? "pass" : "fail",
      i.pan.valid ? "PAN is valid and active" : "PAN could not be verified",
    );
    if (i.pan.registeredName) {
      const s = nameMatchScore(i.pan.nameEntered, i.pan.registeredName);
      add(
        "pan_name",
        "Name entered matches the PAN record",
        s >= NAME_MATCH.pass ? "pass" : "warn",
        `Match ${Math.round(s * 100)}%`,
      );
    }
    add(
      "pan_aadhaar_link",
      "PAN is linked to Aadhaar",
      i.pan.aadhaarLinked === true ? "pass" : i.pan.aadhaarLinked === false ? "fail" : "warn",
      i.pan.aadhaarLinked === true ? "Linked" : i.pan.aadhaarLinked === false ? "Not linked (PAN may be inoperative)" : "Link status unknown",
    );
  }
  add(
    "duplicate_pan",
    "PAN not used by another account",
    i.duplicatePanAccounts > 0 ? "fail" : "pass",
    i.duplicatePanAccounts > 0 ? `Also on ${i.duplicatePanAccounts} other account(s)` : "Unique",
  );

  // ---- Identity document ----
  let verifiedDob: Date | null = null;
  if (i.idRoute === "aadhaar") {
    if (!i.aadhaar?.verified) {
      add("aadhaar", "Aadhaar verified by OTP (offline e-KYC)", "fail", "Aadhaar OTP not completed");
    } else {
      add("aadhaar", "Aadhaar verified by OTP (offline e-KYC)", "pass", "Verified with UIDAI offline e-KYC");
      const ref = i.pan?.registeredName ?? i.pan?.nameEntered ?? "";
      const s = nameMatchScore(ref, i.aadhaar.name);
      add(
        "name_match",
        "Name on PAN matches name on Aadhaar",
        s >= NAME_MATCH.pass ? "pass" : s >= NAME_MATCH.review ? "warn" : "fail",
        `Match ${Math.round(s * 100)}%`,
      );
      verifiedDob = parseDob(i.aadhaar.dob);
      const entered = parseDob(i.pan?.dobEntered);
      if (verifiedDob && entered) {
        const same = verifiedDob.getTime() === entered.getTime();
        add("dob_match", "Date of birth matches", same ? "pass" : "fail", same ? "Same date on both" : "Dates differ");
      } else if (i.aadhaar.yob && entered) {
        const same = i.aadhaar.yob === entered.getUTCFullYear();
        add("dob_match", "Date of birth matches", same ? "warn" : "fail", same ? "Aadhaar gives only the year, and it matches" : "Birth years differ");
      } else {
        add("dob_match", "Date of birth matches", "warn", "Not enough data to compare");
      }
    }
    add(
      "duplicate_aadhaar",
      "Aadhaar identity not used by another account",
      i.duplicateAadhaarAccounts > 0 ? "warn" : "pass",
      i.duplicateAadhaarAccounts > 0 ? "Same name, birth date and last 4 digits on another account" : "Unique",
    );
  } else if (i.idRoute === "alternate_id") {
    add(
      "alternate_id",
      "Other government photo ID (creator chose not to use Aadhaar)",
      i.documents.alternateId ? "warn" : "fail",
      i.documents.alternateId ? "Uploaded; needs a person to check it" : "Not uploaded",
    );
  } else {
    add("aadhaar", "Identity document", "fail", "Choose Aadhaar OTP or upload another ID");
  }

  add("pan_card", "PAN card photo uploaded", i.documents.panCard ? "pass" : "fail", i.documents.panCard ? "Uploaded" : "Missing");

  // ---- Age (18+) ----
  const today = i.today ?? new Date();
  const ageFrom = verifiedDob ?? parseDob(i.pan?.dobEntered);
  const age = ageFrom ? ageOn(ageFrom, today) : i.aadhaar?.yob ? today.getUTCFullYear() - i.aadhaar.yob : null;
  const ageVerified = !!verifiedDob || !!i.aadhaar?.yob;
  if (age === null) add("age", "18 or older", "fail", "No date of birth");
  else if (age < 18) add("age", "18 or older", "fail", `Age ${age}`);
  else add("age", "18 or older", ageVerified ? "pass" : "warn", ageVerified ? `Age ${age} (verified)` : `Age ${age} (self-declared)`);

  const minor = ageVerified && age !== null && age < 18;
  if (minor) return { status: "rejected", checks, reason: "Creators must be 18 or older" };
  const fails = checks.filter((c) => c.result === "fail");
  const warns = checks.filter((c) => c.result === "warn");
  if (!fails.length && !warns.length) return { status: "approved", checks, reason: "All checks passed" };
  const first = fails[0] ?? warns[0];
  return { status: "pending_review", checks, reason: `${first.label}: ${first.detail}` };
}
