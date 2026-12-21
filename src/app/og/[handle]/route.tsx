import { ImageResponse } from "next/og";
import { channelByHandle, liveStreamFor } from "@/lib/queries";
import { SITE } from "@/lib/config";

const size = { width: 1200, height: 630 };

/** Social preview image for a channel (also used as the live VideoObject thumbnail). */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const c = await channelByHandle((await params).handle);
  const live = c ? await liveStreamFor(c.user_id) : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: "linear-gradient(135deg, #1d2133, #0c0e16)", color: "#e8ebf5", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 36, fontWeight: 800 }}>
          <div style={{ width: 44, height: 36, borderRadius: 10, background: "#ff6b3d" }} />
          <span>Live</span>
          <span style={{ color: "#ff6b3d", marginLeft: -16 }}>Chat</span>
          {live && <span style={{ marginLeft: 24, background: "#ef4444", color: "#fff", padding: "4px 14px", borderRadius: 8, fontSize: 28 }}>LIVE</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.1 }}>{live?.title ?? c?.display_name ?? SITE.name}</div>
          <div style={{ display: "flex", fontSize: 34, color: "#8b93b0" }}>
            {[c ? `@${c.handle}` : "", live?.game_name ?? c?.main_game_name ?? ""].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}
