import type { Metadata } from "next";

export const metadata: Metadata = { title: "Community rules", alternates: { canonical: "/rules" } };

export default function RulesPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-extrabold">Community rules</h1>
      <p>LiveChat is for gaming and the people who love it. These rules apply to streams, chat and private shows.</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>No harassment, hate speech, threats or bullying.</li>
        <li>No sexual content or nudity, anywhere, including private shows.</li>
        <li>No sharing personal details (phone numbers, addresses) or asking people to pay outside LiveChat.</li>
        <li>No cheating tools, piracy, gambling promotion or illegal activity on stream.</li>
        <li>Voice and video private shows are 18+ only. Text chat requires age 13+.</li>
        <li>Private shows are not recorded. Report anything that breaks these rules; repeated reports suspend an account automatically while we review.</li>
      </ul>
      <p>Creators can time out or ban people from their chat. Our team reviews reports and can suspend accounts.</p>
    </article>
  );
}
