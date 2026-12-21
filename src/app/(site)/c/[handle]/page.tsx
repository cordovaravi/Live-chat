import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { FollowButton } from "@/components/FollowButton";
import { JsonLd } from "@/components/JsonLd";
import { Leaderboard } from "@/components/Leaderboard";
import { WatchRoom } from "@/components/live/WatchRoom";
import { SITE } from "@/lib/config";
import { q, q1 } from "@/lib/db";
import { walletCoins } from "@/lib/ledger";
import { channelByHandle, isFollowing, liveStreamFor, openShowForStream, pastStreams } from "@/lib/queries";
import { getViewer } from "@/lib/session";
import { topSupporters } from "@/lib/support";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await channelByHandle((await params).handle);
  if (!c) return { title: "Channel not found", robots: { index: false } };
  const live = await liveStreamFor(c.user_id);
  const title = live ? `${c.display_name} is live: ${live.title}` : `${c.display_name} (@${c.handle})`;
  const description = live
    ? `Watch ${c.display_name} live${live.game_name ? ` in ${live.game_name}` : ""} on ${SITE.name}. Low-delay stream with live chat.`
    : c.bio || `${c.display_name} goes live${c.main_game_name ? ` in ${c.main_game_name}` : ""} on ${SITE.name}. Follow to get notified when they go live.`;
  return {
    title,
    description,
    alternates: { canonical: `/c/${c.handle}` },
    openGraph: { title, description, type: live ? "video.other" : "profile", url: `/c/${c.handle}`, images: [{ url: `/og/${c.handle}`, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: [`/og/${c.handle}`] },
  };
}

function since(iso: string) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export default async function ChannelPage({ params }: Props) {
  const c = await channelByHandle((await params).handle);
  if (!c) notFound();
  const v = await getViewer();
  const [live, past, tipMenu, monthly] = await Promise.all([
    liveStreamFor(c.user_id),
    pastStreams(c.user_id, 8),
    q<{ id: string; label: string; coins: number }>("select id, label, coins from tip_menu_items where creator_id = $1 and active order by sort, coins", [c.user_id]),
    topSupporters(c.user_id, { days: 30 }),
  ]);
  const [following, balance, show, goal, streamTop] = await Promise.all([
    v?.profile ? isFollowing(v.userId, c.user_id) : false,
    v?.profile ? walletCoins(v.userId) : 0,
    live ? openShowForStream(live.id) : null,
    live
      ? q1<{ label: string; raised_coins: number; target_coins: number }>(
          "select label, raised_coins, target_coins from tip_goals where stream_id = $1 and status in ('active', 'reached') order by created_at desc limit 1",
          [live.id],
        )
      : null,
    live ? topSupporters(c.user_id, { streamStartedAt: live.started_at, limit: 5 }) : [],
  ]);
  const me = v?.profile
    ? { userId: v.userId, handle: v.profile.handle, displayName: v.profile.display_name, ageConfirmed: !!v.profile.age_confirmed_at }
    : null;
  const url = `${SITE.url}/c/${c.handle}`;

  return (
    <>
      {live ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Avatar src={c.avatar_url} name={c.display_name} size={44} />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-bold">{live.title}</h1>
              <p className="truncate text-sm text-muted">
                <Link href={`/c/${c.handle}`} className="font-semibold text-text">{c.display_name}</Link> ·{" "}
                {live.game_slug ? <Link href={`/categories/${live.game_slug}`} className="hover:underline">{live.game_name}</Link> : "General"} ·{" "}
                {live.viewer_count.toLocaleString("en-IN")} watching · live for {since(live.started_at)}
              </p>
            </div>
            <FollowButton creatorId={c.user_id} initial={following} signedIn={!!me} />
          </div>
          <WatchRoom
            streamId={live.id}
            title={live.title}
            creatorId={c.user_id}
            creatorName={c.display_name}
            me={me}
            balance={balance}
            tipMenu={tipMenu}
            goal={goal ? { label: goal.label, raised: goal.raised_coins, target: goal.target_coins } : null}
            show={
              show
                ? { showId: show.id, mode: show.mode, pricing: show.pricing, priceCoins: show.price_coins, seatsLeft: show.max_seats - show.seats_taken }
                : null
            }
            slowModeSeconds={live.slow_mode_seconds}
            followersOnly={live.followers_only}
          />
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <Leaderboard title="Top supporters this stream" rows={streamTop} />
            <Leaderboard title="Top supporters, last 30 days" rows={monthly} />
          </div>
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div>
            <div className="card flex flex-wrap items-center gap-4 p-5">
              <Avatar src={c.avatar_url} name={c.display_name} size={72} />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-extrabold">{c.display_name}</h1>
                <p className="text-sm text-muted">
                  @{c.handle} · {c.followers.toLocaleString("en-IN")} followers {c.main_game_name && `· ${c.main_game_name}`}
                </p>
              </div>
              <FollowButton creatorId={c.user_id} initial={following} signedIn={!!me} />
            </div>
            <p className="mt-3 rounded-lg bg-surface px-4 py-3 text-sm text-muted">Offline right now. Follow to see when {c.display_name} goes live.</p>
            {c.bio && (
              <section className="mt-6">
                <h2 className="mb-2 font-bold">About</h2>
                <p className="whitespace-pre-line text-sm">{c.bio}</p>
              </section>
            )}
            <section className="mt-6">
              <h2 className="mb-2 font-bold">Past streams</h2>
              {past.length === 0 ? (
                <p className="text-sm text-muted">No streams yet.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {past.map((p) => (
                    <li key={p.id} className="flex justify-between gap-3 px-4 py-2 text-sm">
                      <span className="truncate">{p.title} <span className="text-muted">· {p.game_name ?? "General"}</span></span>
                      <span className="shrink-0 text-muted">{new Date(p.started_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · peak {p.peak_viewers}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <aside className="space-y-4">
            {tipMenu.length > 0 && (
              <section className="card p-4">
                <h2 className="mb-2 font-bold">Tip menu</h2>
                <ul className="space-y-1 text-sm">
                  {tipMenu.map((t) => (
                    <li key={t.id} className="flex justify-between"><span>{t.label}</span><span className="font-semibold">🪙 {t.coins}</span></li>
                  ))}
                </ul>
              </section>
            )}
            <Leaderboard title="Top supporters, last 30 days" rows={monthly} />
          </aside>
        </div>
      )}

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "ProfilePage",
              "@id": `${url}#page`,
              url,
              mainEntity: {
                "@type": "Person",
                name: c.display_name,
                alternateName: `@${c.handle}`,
                description: c.bio || undefined,
                image: c.avatar_url || undefined,
                interactionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/FollowAction", userInteractionCount: c.followers },
              },
            },
            ...(live
              ? [
                  {
                    "@type": "VideoObject",
                    name: live.title,
                    description: `${c.display_name} live${live.game_name ? ` in ${live.game_name}` : ""} on ${SITE.name}`,
                    thumbnailUrl: `${SITE.url}/og/${c.handle}`,
                    uploadDate: live.started_at,
                    embedUrl: url,
                    publication: { "@type": "BroadcastEvent", isLiveBroadcast: true, startDate: live.started_at },
                  },
                ]
              : []),
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: SITE.name, item: SITE.url },
                { "@type": "ListItem", position: 2, name: c.display_name, item: url },
              ],
            },
          ],
        }}
      />
    </>
  );
}
