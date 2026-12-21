"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertStack, GoalBar, PinnedShoutouts, type Alert, type Pinned } from "./Alerts";
import { ChatPanel, type ChatLine, type Me } from "./Chat";
import { api, type RoomEventMsg } from "./events";
import { Player } from "./Player";
import { PrivateCall } from "./PrivateCall";
import { SupportSheet, type TipItem } from "./SupportSheet";

export interface ShowInfo {
  showId: string;
  mode: "text" | "voice" | "video";
  pricing: "per_minute" | "per_seat";
  priceCoins: number;
  seatsLeft: number;
}

export interface GoalInfo {
  label: string;
  raised: number;
  target: number;
}

export function priceLabel(s: { pricing: string; priceCoins: number }) {
  return s.pricing === "per_minute" ? `🪙 ${s.priceCoins}/min` : `🪙 ${s.priceCoins} per seat`;
}

export function WatchRoom(props: {
  streamId: string;
  title: string;
  creatorId: string;
  creatorName: string;
  me: Me | null;
  balance: number;
  tipMenu: TipItem[];
  goal: GoalInfo | null;
  show: ShowInfo | null;
  slowModeSeconds: number;
  followersOnly: boolean;
}) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [pinned, setPinned] = useState<Pinned[]>([]);
  const [goal, setGoal] = useState(props.goal);
  const [show, setShow] = useState(props.show);
  const [ended, setEnded] = useState(false);
  const [settings, setSettings] = useState({ slow: props.slowModeSeconds, followersOnly: props.followersOnly });
  const [call, setCall] = useState<{ token: string; url: string; info: ShowInfo } | null>(null);
  const [joinStep, setJoinStep] = useState<"idle" | "rules" | "joining">("idle");
  const [joinErr, setJoinErr] = useState<string | null>(null);

  const pushLine = (l: ChatLine) => setLines((prev) => [...prev.slice(-199), l]);
  const pushAlert = (a: Alert) => {
    setAlerts((prev) => [...prev.slice(-5), a]);
    setTimeout(() => setAlerts((prev) => prev.filter((x) => x.id !== a.id)), 5200);
  };

  // Drop expired pinned shoutouts.
  useEffect(() => {
    const t = setInterval(() => setPinned((p) => p.filter((x) => x.until > Date.now())), 5000);
    return () => clearInterval(t);
  }, []);

  const onEvent = useCallback((e: RoomEventMsg) => {
    switch (e.type) {
      case "chat":
        pushLine({ kind: "chat", id: e.id, userId: e.userId, name: e.name, handle: e.handle, text: e.text, badge: e.badge, level: e.level });
        break;
      case "gift":
        pushAlert({ id: e.id, text: `${e.emoji} ${e.name} sent ${e.gift}`, sub: `🪙 ${e.coins}`, color: "#ffb38a" });
        pushLine({ kind: "system", id: e.id, text: `${e.emoji} ${e.name} sent ${e.gift} (🪙 ${e.coins})`, color: "#ff6b3d" });
        break;
      case "tip_menu":
        pushAlert({ id: e.id, text: `${e.name} requested: ${e.label}`, sub: `🪙 ${e.coins}`, color: "#7dd3fc" });
        pushLine({ kind: "system", id: e.id, text: `📋 ${e.name} requested “${e.label}” (🪙 ${e.coins})`, color: "#38bdf8" });
        break;
      case "superchat":
        pushLine({ kind: "system", id: e.id, text: `📣 ${e.name} (🪙 ${e.coins}): ${e.text}`, color: e.color });
        if (e.pinSeconds > 0) setPinned((p) => [...p, { id: e.id, name: e.name, text: e.text, coins: e.coins, color: e.color, until: Date.now() + e.pinSeconds * 1000 }]);
        break;
      case "goal":
        if (!e.goalId) setGoal(null);
        else {
          setGoal({ label: e.label!, raised: e.raised!, target: e.target! });
          if (e.reached) pushAlert({ id: `goal-${e.goalId}`, text: `🎯 Goal reached: ${e.label}`, color: "#5eead4" });
        }
        break;
      case "moderation":
        setLines((prev) => prev.filter((l) => !(l.kind === "chat" && l.userId === e.userId)));
        break;
      case "settings":
        setSettings({ slow: e.slowModeSeconds, followersOnly: e.followersOnly });
        break;
      case "private_show":
        if (e.status === "closed") setShow(null);
        else setShow({ showId: e.showId, mode: e.mode as ShowInfo["mode"], pricing: e.pricing as ShowInfo["pricing"], priceCoins: e.priceCoins!, seatsLeft: e.seatsLeft! });
        break;
      case "stream_ended":
        setEnded(true);
        break;
    }
  }, []);

  async function join() {
    if (!show) return;
    setJoinStep("joining");
    setJoinErr(null);
    try {
      const r = await api<{ token: string; url: string }>(`/api/private-shows/${show.showId}/join`, {});
      setCall({ token: r.token, url: r.url, info: show });
      setJoinStep("idle");
    } catch (e) {
      setJoinErr((e as Error).message);
      setJoinStep("rules");
    }
  }

  async function leaveCall(reason: "left" | "closed" | "removed") {
    if (call && reason === "left") await api(`/api/private-shows/${call.info.showId}/leave`, {}).catch(() => {});
    setCall(null);
    if (reason === "closed") pushLine({ kind: "system", id: crypto.randomUUID(), text: "The private session has ended." });
    if (reason === "removed") pushLine({ kind: "system", id: crypto.randomUUID(), text: "You left the private session (removed or out of coins)." });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3">
        <div className="relative">
          <Player streamId={props.streamId} title={props.title} onEvent={onEvent} onEnded={() => setEnded(true)} muted={!!call} />
          <AlertStack alerts={alerts} />
        </div>
        {goal && <GoalBar {...goal} />}
        <PinnedShoutouts items={pinned} />
        <div className="flex flex-wrap items-center gap-2">
          <SupportSheet streamId={props.streamId} initialBalance={props.balance} tipMenu={props.tipMenu} signedIn={!!props.me} disabled={ended} />
          {show && !ended && !call && props.me?.userId !== props.creatorId && (
            <button className="btn-ghost border-aqua text-aqua" onClick={() => (props.me ? setJoinStep("rules") : (location.href = "/signin"))}>
              🔒 Join private {show.mode} show · {priceLabel(show)} · {show.seatsLeft} seat{show.seatsLeft === 1 ? "" : "s"} left
            </button>
          )}
        </div>
        {call && props.me && (
          <PrivateCall
            token={call.token}
            url={call.url}
            showId={call.info.showId}
            streamId={props.streamId}
            creatorId={props.creatorId}
            mode={call.info.mode}
            me={props.me}
            isHost={false}
            priceLabel={priceLabel(call.info)}
            onClose={leaveCall}
          />
        )}
      </div>
      <ChatPanel
        streamId={props.streamId}
        creatorId={props.creatorId}
        me={props.me}
        lines={lines}
        closed={ended}
        slowModeSeconds={settings.slow}
        followersOnly={settings.followersOnly}
        className="h-[60vh] lg:sticky lg:top-18 lg:h-[calc(100dvh-6rem)]"
      />

      {joinStep !== "idle" && show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Join private session">
          <div className="card max-w-md space-y-3 p-5">
            <h2 className="text-lg font-bold">Join {props.creatorName}’s private {show.mode} show</h2>
            <p className="text-sm">
              Price: <b>{priceLabel(show)}</b>.{" "}
              {show.pricing === "per_minute"
                ? "The first minute is charged now, then once a minute while you stay. You leave automatically when your coins run out."
                : "Charged once when you join."}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              <li>Be respectful. No harassment, hate or sexual content.</li>
              <li>Don’t share personal details or payment requests.</li>
              <li>Shows are not recorded. Use Report if anything goes wrong.</li>
              {show.mode !== "text" && <li>Voice and video shows are for 18+ only.</li>}
            </ul>
            {joinErr && (
              <p className="text-sm text-yellow-300">
                {joinErr} {/coins/i.test(joinErr) && <Link className="text-ember underline" href="/wallet">Buy coins</Link>}
                {/18\+/.test(joinErr) && <Link className="text-ember underline" href="/account">Open profile</Link>}
              </p>
            )}
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={join} disabled={joinStep === "joining"}>
                {joinStep === "joining" ? "Joining…" : "Agree and join"}
              </button>
              <button className="btn-ghost" onClick={() => setJoinStep("idle")}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
