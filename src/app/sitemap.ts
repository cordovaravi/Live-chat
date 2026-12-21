import type { MetadataRoute } from "next";
import { SITE } from "@/lib/config";
import { q } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [channels, gameRows] = await Promise.all([
    q<{ handle: string; updated: string; live: boolean }>(
      `select p.handle, greatest(p.created_at, coalesce(max(s.started_at), p.created_at)) as updated,
              bool_or(s.status = 'live') as live
       from profiles p left join streams s on s.creator_id = p.user_id
       where p.is_creator and p.banned_at is null group by p.user_id limit 45000`,
    ),
    q<{ slug: string }>("select slug from games"),
  ]);
  return [
    { url: `${SITE.url}/`, changeFrequency: "always", priority: 1 },
    { url: `${SITE.url}/categories`, changeFrequency: "hourly", priority: 0.8 },
    ...gameRows.map((g) => ({ url: `${SITE.url}/categories/${g.slug}`, changeFrequency: "hourly" as const, priority: 0.7 })),
    ...channels.map((c) => ({
      url: `${SITE.url}/c/${c.handle}`,
      lastModified: new Date(c.updated),
      changeFrequency: (c.live ? "always" : "daily") as "always" | "daily",
      priority: c.live ? 0.9 : 0.6,
    })),
  ];
}
