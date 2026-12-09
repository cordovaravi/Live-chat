"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "./live/events";

export function FollowButton({ creatorId, initial, signedIn }: { creatorId: string; initial: boolean; signedIn: boolean }) {
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  if (!signedIn) return <Link className="btn-ghost" href="/signin">⭐ Follow</Link>;
  return (
    <button
      className={following ? "btn-ghost" : "btn-primary"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ following: boolean }>("/api/follow", { creatorId, follow: !following });
          setFollowing(r.following);
        } finally {
          setBusy(false);
        }
      }}
    >
      {following ? "✓ Following" : "⭐ Follow"}
    </button>
  );
}
