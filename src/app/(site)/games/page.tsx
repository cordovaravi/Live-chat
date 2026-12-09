import type { Metadata } from "next";
import Link from "next/link";
import { games } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Games",
  description: "Browse live gaming streams by game: BGMI, Free Fire, Valorant, GTA V, Minecraft and more.",
  alternates: { canonical: "/games" },
};

export default async function GamesPage() {
  const list = await games();
  return (
    <>
      <h1 className="mb-4 text-2xl font-extrabold">Games</h1>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {list.map((g) => (
          <li key={g.slug}>
            <Link href={`/games/${g.slug}`} className="card block p-4 hover:border-ember">
              <p className="font-bold">{g.name}</p>
              <p className="text-sm text-muted">{g.live > 0 ? `${g.live} live` : "No one live"}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
