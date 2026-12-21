import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { KYC, SITE } from "@/lib/config";
import { verificationStatus } from "@/lib/kyc/store";
import { q, q1 } from "@/lib/db";
import { games, liveStreamFor, openShowForStream } from "@/lib/queries";
import { getViewer } from "@/lib/session";
import { Studio } from "./Studio";

export const metadata: Metadata = { title: "Studio", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/studio");
  if (!v.profile) redirect("/onboarding?next=/studio");
  if (!v.profile.is_creator) redirect("/account?creator=1");
  if (KYC.requiredToStream && (await verificationStatus(v.userId)) !== "approved") redirect("/studio/verify");
  const live = await liveStreamFor(v.userId);
  const [gameList, ingress, tipMenu, show, goal] = await Promise.all([
    games(),
    q1<{ kind: "rtmp" | "whip"; url: string; stream_key: string }>("select kind, url, stream_key from ingresses where creator_id = $1", [v.userId]),
    q<{ id: string; label: string; coins: number }>("select id, label, coins from tip_menu_items where creator_id = $1 and active order by sort, coins", [v.userId]),
    live ? openShowForStream(live.id) : null,
    live
      ? q1<{ label: string; raised_coins: number; target_coins: number }>(
          "select label, raised_coins, target_coins from tip_goals where stream_id = $1 and status in ('active','reached') order by created_at desc limit 1",
          [live.id],
        )
      : null,
  ]);
  return (
    <Studio
      me={{ userId: v.userId, handle: v.profile.handle, displayName: v.profile.display_name, ageConfirmed: !!v.profile.age_confirmed_at }}
      games={gameList.map((g) => ({ slug: g.slug, name: g.name }))}
      defaultGame={v.profile.main_game}
      live={
        live
          ? { id: live.id, title: live.title, source: live.source, slowModeSeconds: live.slow_mode_seconds, followersOnly: live.followers_only }
          : null
      }
      ingress={ingress ?? null}
      tipMenu={tipMenu}
      openShow={show ? { showId: show.id, mode: show.mode, pricing: show.pricing, priceCoins: show.price_coins, seatsLeft: show.max_seats - show.seats_taken } : null}
      goal={goal ? { label: goal.label, raised: goal.raised_coins, target: goal.target_coins } : null}
      overlayUrl={`${SITE.url}/overlay/${v.profile.overlay_key}`}
    />
  );
}
