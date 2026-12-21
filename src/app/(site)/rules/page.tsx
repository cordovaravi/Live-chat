import type { Metadata } from "next";
import { SITE } from "@/lib/config";

export const metadata: Metadata = { title: "Community rules", alternates: { canonical: "/rules" } };

export default function RulesPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-extrabold">Community rules</h1>
      <p>{SITE.name} is a place for teachers, coaches and creators to go live, and for adults who want to learn from them and support them. These rules apply to streams, chat and private sessions.</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>No harassment, hate speech, threats or bullying.</li>
        <li>No sexual content or nudity, anywhere, including private sessions.</li>
        <li>No sharing personal details (phone numbers, addresses) or asking people to pay outside {SITE.name}.</li>
        <li>No piracy (including sharing paid course material you don’t own), exam leaks, cheating services, gambling promotion or illegal activity on stream.</li>
        <li>Teachers and coaches: don’t promise guaranteed results, ranks or jobs, and don’t give medical, legal or financial advice you aren’t qualified to give.</li>
        <li>{SITE.name} is for adults only (18+). Accounts found to belong to anyone under 18 are closed.</li>
        <li>Private sessions are not recorded. Report anything that breaks these rules; repeated reports suspend an account automatically while we review.</li>
      </ul>
      <p>Creators can time out or ban people from their chat. Our team reviews reports and can suspend accounts.</p>
    </article>
  );
}
