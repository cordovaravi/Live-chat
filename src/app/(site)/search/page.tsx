import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { q } from "@/lib/db";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };
type Props = { searchParams: Promise<{ q?: string }> };

export default async function SearchPage({ searchParams }: Props) {
  const term = ((await searchParams).q ?? "").trim().slice(0, 60);
  const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const rows = term
    ? await q<{ handle: string; display_name: string; avatar_url: string | null; live: boolean }>(
        `select p.handle, p.display_name, p.avatar_url,
                exists (select 1 from streams s where s.creator_id = p.user_id and s.status = 'live') as live
         from profiles p where p.is_creator and p.banned_at is null and (p.handle ilike $1 or p.display_name ilike $1)
         order by live desc, p.handle limit 40`,
        [like],
      )
    : [];
  return (
    <>
      <form className="mb-6 flex max-w-lg gap-2" action="/search">
        <label htmlFor="q" className="sr-only">Search creators</label>
        <input id="q" name="q" defaultValue={term} className="input" placeholder="Search creators" />
        <button className="btn-primary">Search</button>
      </form>
      {term && !rows.length && <p className="text-muted">No creators match “{term}”.</p>}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.handle}>
            <Link href={`/c/${r.handle}`} className="card flex items-center gap-3 p-3 hover:border-ember">
              <Avatar src={r.avatar_url} name={r.display_name} />
              <span className="min-w-0 flex-1 truncate">{r.display_name} <span className="text-muted">@{r.handle}</span></span>
              {r.live && <span className="rounded bg-live px-1.5 text-[11px] font-bold uppercase">Live</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
