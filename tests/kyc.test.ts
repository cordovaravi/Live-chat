import { describe, expect, it } from "vitest";
import { decide, type DecisionInput } from "@/lib/kyc/decide";
import { nameMatchScore } from "@/lib/kyc/names";
import { ageOn, checkAadhaar, checkPan, panSurnameHint, parseDob, sniffMime, verhoeffDigit, verhoeffValid } from "@/lib/kyc/validate";

const aadhaarWithCheck = (eleven: string) => eleven + verhoeffDigit(eleven);

describe("PAN inline checks", () => {
  it("accepts a personal PAN and rejects bad shapes", () => {
    expect(checkPan("abcpe1234f").ok).toBe(true);
    expect(checkPan("ABCPE1234").ok).toBe(false);
    expect(checkPan("ABCP11234F").ok).toBe(false);
  });
  it("refuses company and firm PANs with a clear reason", () => {
    expect(checkPan("ABCCE1234F").message).toMatch(/company/);
    expect(checkPan("ABCFE1234F").message).toMatch(/firm/);
  });
  it("hints when the 5th letter does not match any name initial", () => {
    expect(panSurnameHint("ABCPK1234F", "Ravi Kumar")?.level).toBe("ok");
    expect(panSurnameHint("ABCPS1234F", "Ravi Kumar")?.level).toBe("warn");
  });
});

describe("Aadhaar inline checks", () => {
  it("validates the Verhoeff check digit", () => {
    const good = aadhaarWithCheck("23456789012");
    expect(verhoeffValid(good)).toBe(true);
    expect(checkAadhaar(good).ok).toBe(true);
    const typo = good.slice(0, 5) + ((Number(good[5]) + 1) % 10) + good.slice(6);
    expect(checkAadhaar(typo).ok).toBe(false);
    // Swapping two neighbouring digits is caught too (the reason Verhoeff is used).
    const swapped = good[1] + good[0] + good.slice(2);
    if (swapped !== good) expect(verhoeffValid(swapped)).toBe(false);
  });
  it("refuses numbers starting with 0 or 1 and wrong lengths", () => {
    expect(checkAadhaar(aadhaarWithCheck("13456789012")).ok).toBe(false);
    expect(checkAadhaar("2345 6789 01").ok).toBe(false);
  });
});

describe("dates and files", () => {
  it("parses the formats providers use", () => {
    expect(parseDob("1995-03-09")?.toISOString().slice(0, 10)).toBe("1995-03-09");
    expect(parseDob("09-03-1995")?.toISOString().slice(0, 10)).toBe("1995-03-09");
    expect(parseDob("31/02/1995")).toBeNull();
  });
  it("counts age to the day", () => {
    const today = new Date(Date.UTC(2026, 11, 21));
    expect(ageOn(new Date(Date.UTC(2008, 11, 21)), today)).toBe(18);
    expect(ageOn(new Date(Date.UTC(2008, 11, 22)), today)).toBe(17);
  });
  it("sniffs real file types", () => {
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffMime(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });
});

describe("name matching", () => {
  it("treats order, spacing, titles and initials as the same person", () => {
    expect(nameMatchScore("Ravi Kumar", "KUMAR RAVI")).toBe(1);
    expect(nameMatchScore("Raviraj Cordova", "RAVI RAJ CORDOVA")).toBe(1);
    expect(nameMatchScore("Mr. Ravi Kumar", "RAVI KUMAR")).toBe(1);
    expect(nameMatchScore("R Kumar", "RAVI KUMAR")).toBeGreaterThanOrEqual(0.85);
    expect(nameMatchScore("Mohammad Imran Khan", "MOHAMMED IMRAN KHAN")).toBeGreaterThanOrEqual(0.85);
  });
  it("scores different people low", () => {
    expect(nameMatchScore("Ravi Kumar", "Priya Sharma")).toBeLessThan(0.6);
    expect(nameMatchScore("Ravi Kumar", "SOMEONE ELSE ENTIRELY")).toBeLessThan(0.6);
  });
});

describe("automatic decision", () => {
  const today = new Date(Date.UTC(2026, 11, 21));
  const base: DecisionInput = {
    consent: true,
    pan: { pan: "ABCPK1234F", nameEntered: "Ravi Kumar", dobEntered: "1995-03-09", valid: true, registeredName: "RAVI KUMAR", aadhaarLinked: true },
    idRoute: "aadhaar",
    aadhaar: { name: "Ravi Kumar", dob: "09-03-1995", yob: 1995, verified: true },
    documents: { panCard: true, alternateId: false },
    duplicatePanAccounts: 0,
    duplicateAadhaarAccounts: 0,
    banned: false,
    today,
  };

  it("approves when every check passes", () => {
    const d = decide(base);
    expect(d.status).toBe("approved");
    expect(d.checks.every((c) => c.result === "pass")).toBe(true);
  });
  it("sends name mismatches, unlinked PANs, duplicates and other IDs to review", () => {
    expect(decide({ ...base, aadhaar: { ...base.aadhaar!, name: "Priya Sharma" } }).status).toBe("pending_review");
    expect(decide({ ...base, pan: { ...base.pan!, aadhaarLinked: false } }).status).toBe("pending_review");
    expect(decide({ ...base, pan: { ...base.pan!, aadhaarLinked: null } }).status).toBe("pending_review");
    expect(decide({ ...base, duplicatePanAccounts: 1 }).status).toBe("pending_review");
    expect(decide({ ...base, duplicateAadhaarAccounts: 1 }).status).toBe("pending_review");
    expect(decide({ ...base, idRoute: "alternate_id", aadhaar: null, documents: { panCard: true, alternateId: true } }).status).toBe("pending_review");
    expect(decide({ ...base, documents: { panCard: false, alternateId: false } }).status).toBe("pending_review");
  });
  it("flags a birth date that differs between documents", () => {
    const d = decide({ ...base, aadhaar: { ...base.aadhaar!, dob: "10-03-1995" } });
    expect(d.status).toBe("pending_review");
    expect(d.checks.find((c) => c.id === "dob_match")?.result).toBe("fail");
  });
  it("rejects a creator under 18 by their verified birth date", () => {
    const d = decide({ ...base, pan: { ...base.pan!, dobEntered: "2010-01-01" }, aadhaar: { ...base.aadhaar!, dob: "01-01-2010" } });
    expect(d.status).toBe("rejected");
  });
  it("never auto-approves a suspended account", () => {
    expect(decide({ ...base, banned: true }).status).toBe("pending_review");
  });
});
