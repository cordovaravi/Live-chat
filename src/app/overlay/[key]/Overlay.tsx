"use client";

import { Room, RoomEvent } from "livekit-client";
import { useEffect, useState } from "react";
import { AlertStack, GoalBar, type Alert } from "@/components/live/Alerts";
import { api, parseEvent } from "@/components/live/events";

/** OBS browser source: shows gift / tip / shoutout alerts and the goal bar on a transparent background. */
export function Overlay({ overlayKey }: { overlayKey: string }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [goal, setGoal] = useState<{ label: string; raised: number; target: number } | null>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    let room: Room | null = null;
    let stop = false;
    const push = (a: Alert) => {
      setAlerts((x) => [...x.slice(-4), a]);
      setTimeout(() => setAlerts((x) => x.filter((y) => y.id !== a.id)), 5200);
    };
    const start = async () => {
      while (!stop) {
        try {
          const { token, url } = await api<{ token: string; url: string }>(`/api/overlay/${overlayKey}`);
          room = new Room();
          room.on(RoomEvent.DataReceived, (payload) => {
            const e = parseEvent(payload);
            if (!e) return;
            if (e.type === "gift") push({ id: e.id, text: `${e.emoji} ${e.name} sent ${e.gift}`, sub: `🪙 ${e.coins}`, color: "#ffb38a" });
            if (e.type === "tip_menu") push({ id: e.id, text: `${e.name}: ${e.label}`, sub: `🪙 ${e.coins}`, color: "#7dd3fc" });
            if (e.type === "superchat") push({ id: e.id, text: `📣 ${e.name}: ${e.text}`, sub: `🪙 ${e.coins}`, color: e.color });
            if (e.type === "goal") setGoal(e.goalId ? { label: e.label!, raised: e.raised!, target: e.target! } : null);
          });
          await room.connect(url, token, { autoSubscribe: false });
          await new Promise<void>((resolve) => room!.once(RoomEvent.Disconnected, () => resolve()));
        } catch {
          /* retry below */
        }
        await new Promise((r) => setTimeout(r, 5000));
      }
    };
    void start();
    return () => {
      stop = true;
      void room?.disconnect();
    };
  }, [overlayKey]);

  return (
    <div className="fixed inset-0">
      <AlertStack alerts={alerts} />
      {goal && (
        <div className="absolute inset-x-6 bottom-6 max-w-xl">
          <GoalBar {...goal} />
        </div>
      )}
    </div>
  );
}
