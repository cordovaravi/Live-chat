import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { StreamGrid } from "@/components/StreamCard";
import { SITE } from "@/lib/config";
import { game, liveStreams } from "@/lib/queries";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await game((await params).slug);
  if (!g) return {};
  return {
    title: `${g.name}: live now`,
    description: `${g.name} live on ${SITE.name}. Low-delay classes and streams from Indian teachers and creators, with live chat and private sessions.`,
    alternates: { canonical: `/categories/${g.slug}` },
  };
}

export default async function CategoryPage({ params }: Props) {
  const g = await game((await params).slug);
  if (!g) notFound();
  const streams = await liveStreams({ game: g.slug });
  return (
    <>
      <h1 className="mb-4 text-2xl font-extrabold">{g.name} live</h1>
      <StreamGrid streams={streams} empty={`No one is live in ${g.name} right now. Check back in the evening.`} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Categories", item: `${SITE.url}/categories` },
            { "@type": "ListItem", position: 2, name: g.name, item: `${SITE.url}/categories/${g.slug}` },
          ],
        }}
      />
    </>
  );
}
