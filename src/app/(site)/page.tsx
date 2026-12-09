import Link from "next/link";
import { StreamGrid } from "@/components/StreamCard";
import { LANGUAGES } from "@/lib/config";
import { games, liveStreams } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };

type Props = { searchParams: Promise<{ game?: string; lang?: string }> };

export default async function Home({ searchParams }: Props) {
  const sp = await searchParams;
  const [streams, allGames] = await Promise.all([liveStreams({ game: sp.game, language: sp.lang }), games()]);
  const href = (p: { game?: string; lang?: string }) => {
    const u = new URLSearchParams();
    const game = "game" in p ? p.game : sp.game;
    const lang = "lang" in p ? p.lang : sp.lang;
    if (game) u.set("game", game);
    if (lang) u.set("lang", lang);
    const s = u.toString();
    return s ? `/?${s}` : "/";
  };
  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full border px-3 py-1 text-sm ${active ? "border-ember bg-ember/15 text-ember" : "border-line bg-surface hover:bg-raised"}`;
  return (
    <>
      <h1 className="mb-1 text-2xl font-extrabold">Live now</h1>
      <p className="mb-4 text-sm text-muted">Gaming streams with about one second of delay. Chat, send gifts, join private shows.</p>
      <div className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1" role="list" aria-label="Filter by game">
        <Link className={chip(!sp.game)} href={href({ game: undefined })}>All games</Link>
        {allGames.map((g) => (
          <Link key={g.slug} className={chip(sp.game === g.slug)} href={href({ game: g.slug })}>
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
