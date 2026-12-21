import type { Metadata } from "next";
import { SITE } from "@/lib/config";
import { AGE_COOKIE, CONSENT_COOKIE } from "@/lib/consent";
import { CookieSettings } from "./CookieSettings";

export const metadata: Metadata = { title: "Cookie policy", alternates: { canonical: "/cookies" } };

const ROWS: [string, string, string, string][] = [
  ["better-auth.session_token (and related better-auth.* cookies)", "Essential", "Keeps you signed in", "Up to 30 days"],
  [AGE_COOKIE, "Essential", "Remembers that you confirmed you are 18 or older", "1 year"],
  [CONSENT_COOKIE, "Essential", "Remembers your cookie choice", "1 year"],
  ["Razorpay checkout cookies", "Essential", "Set by Razorpay on its own domain when you buy coins, for payment security and fraud checks", "Set by Razorpay"],
];

export default function CookiesPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-extrabold">Cookie policy</h1>
      <p className="rounded-lg bg-yellow-500/15 px-3 py-2 text-yellow-200">Draft for the MVP. Review before launch.</p>
      <p>
        Cookies are small files your browser keeps for a website. {SITE.name} uses as few as possible. Essential cookies are always on
        because the site can’t work without them. Optional cookies (for example, analytics to see which pages are used) are only set if
        you choose “Accept all”. Today we don’t run any analytics or advertising cookies; if we add them, they will follow your choice.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-muted">
            <tr><th className="py-2 pr-3">Cookie</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Why</th><th className="py-2">Kept for</th></tr>
          </thead>
          <tbody>
            {ROWS.map(([n, t, w, d]) => (
              <tr key={n} className="border-t border-line align-top">
                <td className="py-2 pr-3 font-mono">{n}</td><td className="py-2 pr-3">{t}</td><td className="py-2 pr-3">{w}</td><td className="py-2">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="text-lg font-bold">Change your choice</h2>
      <CookieSettings />
    </article>
  );
}
