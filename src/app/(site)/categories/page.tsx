import type { Metadata } from "next";
import Link from "next/link";
import { games } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Categories",
  description: "Browse live classes and creator streams by category: exam prep, coding, languages, music, art, cooking, fitness and more.",
  alternates: { canonical: "/categories" },
};

export default async function CategoriesPage() {
  const list = await games();
  return (
    <>
      <h1 className="mb-4 text-2xl font-extrabold">Categories</h1>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {list.map((g) => (
          <li key={g.slug}>
            <Link href={`/categories/${g.slug}`} className="card block p-4 hover:border-ember">
              <p className="font-bold">{g.name}</p>
              <p className="text-sm text-muted">{g.live > 0 ? `${g.live} live` : "No one live"}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
