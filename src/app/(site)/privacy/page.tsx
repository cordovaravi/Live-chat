import type { Metadata } from "next";
import { SITE } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-extrabold">Privacy</h1>
      <p className="rounded-lg bg-yellow-500/15 px-3 py-2 text-yellow-200">Draft for the MVP. Review before launch.</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>Chat messages and private sessions are never stored or recorded. They exist only while a stream is live.</li>
        <li>We keep records of payments, gifts and payouts because the law and our accounts require it.</li>
        <li>A message you report is saved with the report so our team can review it.</li>
        <li>Creator PAN and bank account numbers are encrypted and used only for payouts and tax.</li>
        <li>
          Creators verify their identity once. PAN is checked with the Income Tax database. Aadhaar is optional and checked by OTP through UIDAI
          offline e-KYC via our verification provider; we keep only its last 4 digits, the name, date of birth and state, never the full number,
          photo or address. Document photos are encrypted and deleted 90 days after the verification is decided.
        </li>
        <li>Payments are handled by Razorpay; we never see your card or UPI PIN.</li>
        <li>{SITE.name} is for adults (18+). We don’t knowingly collect data from anyone under 18 and close such accounts when we find them.</li>
        <li>We use essential cookies to keep you signed in and remember your age check, and optional cookies only if you accept them. See the <a className="underline" href="/cookies">cookie policy</a>.</li>
      </ul>
    </article>
  );
}
