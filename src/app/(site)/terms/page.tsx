import type { Metadata } from "next";
import { CREATOR_SHARE_PERCENT, EARNINGS_HOLD_DAYS, SITE } from "@/lib/config";

export const metadata: Metadata = { title: "Terms and coins", alternates: { canonical: "/terms" } };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-extrabold">Terms and coins</h1>
      <p className="rounded-lg bg-yellow-500/15 px-3 py-2 text-yellow-200">Draft for the MVP. Have these reviewed by a lawyer and a CA before launch.</p>
      <h2 className="text-lg font-bold">Who can use {SITE.name}</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>You must be 18 or older to use {SITE.name}, whether you watch, chat, pay or go live. You confirm this when you first open the site and again when you create a profile.</li>
        <li>Teachers and creators are responsible for what they show and say on stream and in private sessions, and must follow the <a className="underline" href="/rules">community rules</a>.</li>
      </ul>
      <h2 className="text-lg font-bold">Coins</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>1 coin costs ₹1. Bonus coins come with bigger packs.</li>
        <li>Coins can only be spent on {SITE.name} (gifts, shoutouts, tip menu items, private sessions). They can’t be transferred, resold or exchanged for cash by viewers.</li>
        <li>Coins spent are not refundable, except where the law requires or a payment was made in error.</li>
      </ul>
      <h2 className="text-lg font-bold">Creator earnings</h2>
      <ul className="list-disc space-y-2 pl-5">
        <li>Creators receive {CREATOR_SHARE_PERCENT}% of the value of coins spent on them; {SITE.name} keeps the rest.</li>
        <li>Earnings are held for {EARNINGS_HOLD_DAYS} days, then can be withdrawn to UPI or a bank account after PAN and account checks.</li>
        <li>Taxes (such as TDS) may be deducted as required by law.</li>
      </ul>
    </article>
  );
}
