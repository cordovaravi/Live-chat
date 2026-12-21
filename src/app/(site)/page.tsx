import Link from "next/link";
import { StreamGrid } from "@/components/StreamCard";
import { LANGUAGES } from "@/lib/config";
import { games, liveStreams } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };

type Props = { searchParams: Promise<{ cat?: string; lang?: string }> };

export default async function Home({ searchParams }: Props) {
  const sp = await searchParams;
  const [streams, allGames] = await Promise.all([liveStreams({ game: sp.cat, language: sp.lang }), games()]);
  const href = (p: { cat?: string; lang?: string }) => {
    const u = new URLSearchParams();
    const cat = "cat" in p ? p.cat : sp.cat;
    const lang = "lang" in p ? p.lang : sp.lang;
    if (cat) u.set("cat", cat);
    if (lang) u.set("lang", lang);
    const s = u.toString();
    return s ? `/?${s}` : "/";
  };
  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full border px-3 py-1 text-sm ${active ? "border-ember bg-ember/15 text-ember" : "border-line bg-surface hover:bg-raised"}`;
  return (
    <>
      <section className="card mb-6 grid gap-4 bg-gradient-to-br from-ember/15 via-surface to-aqua/10 p-5 md:grid-cols-[1.3fr_1fr] md:p-7">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ember">For teachers and creators</p>
          <h2 className="text-2xl font-extrabold leading-tight md:text-3xl">Go live, teach what you know, and earn extra on the side.</h2>
          <p className="text-sm text-muted">
            Run a live class, a doubt-clearing hour, a workshop or a show. Viewers ask questions in chat, support you with gifts, and book a
            private session with you during the stream, one-on-one or in a small group.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/studio" className="btn-primary">Start teaching live</Link>
            <Link href="/categories" className="btn-ghost">Browse categories</Link>
          </div>
        </div>
        <ul className="grid gap-2 text-sm">
          <li className="rounded-lg bg-ink/50 p-3"><span className="font-bold">🌐 Go live from your browser.</span> <span className="text-muted">Share slides, a whiteboard or code with camera and mic. OBS works too.</span></li>
          <li className="rounded-lg bg-ink/50 p-3"><span className="font-bold">💬 Connect directly.</span> <span className="text-muted">Paid private sessions by text, voice or video with a few seats.</span></li>
          <li className="rounded-lg bg-ink/50 p-3"><span className="font-bold">💸 Get paid to UPI or bank.</span> <span className="text-muted">Gifts, a tip menu and goals add up; withdraw your share.</span></li>
        </ul>
      </section>
      <h1 className="mb-1 text-2xl font-extrabold">Live now</h1>
      <p className="mb-4 text-sm text-muted">Live classes and creator streams with about one second of delay. Ask questions in chat, support the people you learn from, and book a private session.</p>
      <div className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1" role="list" aria-label="Filter by category">
        <Link className={chip(!sp.cat)} href={href({ cat: undefined })}>All categories</Link>
        {allGames.map((g) => (
          <Link key={g.slug} className={chip(sp.cat === g.slug)} href={href({ cat: g.slug })}>
            {g.name} {g.live > 0 && <span className="text-muted">· {g.live}</span>}
          </Link>
        ))}
      </div>
      <div className="-mx-3 mb-6 flex gap-2 overflow-x-auto px-3 pb-1" aria-label="Filter by language">
        <Link className={chip(!sp.lang)} href={href({ lang: undefined })}>Any language</Link>
        {LANGUAGES.map((l) => (
          <Link key={l.code} className={chip(sp.lang === l.code)} href={href({ lang: l.code })}>{l.name}</Link>
        ))}
      </div>
      <StreamGrid
        streams={streams}
        empty={
          <>
            Nobody is live with these filters right now.{" "}
            <Link className="text-ember underline" href="/studio">Be the first to go live</Link>.
          </>
        }
      />
    </>
  );
}
