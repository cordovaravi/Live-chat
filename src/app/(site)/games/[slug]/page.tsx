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
    title: `${g.name} live streams`,
    description: `Watch ${g.name} live on LiveChat. Low-delay streams from Indian creators, live chat, gifts and private shows.`,
    alternates: { canonical: `/games/${g.slug}` },
  };
}

export default async function GamePage({ params }: Props) {
  const g = await game((await params).slug);
  if (!g) notFound();
  const streams = await liveStreams({ game: g.slug });
  return (
    <>
      <h1 className="mb-4 text-2xl font-extrabold">{g.name} live</h1>
      <StreamGrid streams={streams} empty={`No one is streaming ${g.name} right now. Check back in the evening.`} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Games", item: `${SITE.url}/games` },
            { "@type": "ListItem", position: 2, name: g.name, item: `${SITE.url}/games/${g.slug}` },
          ],
        }}
      />
    </>
  );
}
