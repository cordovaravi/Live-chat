"use client";

import Link from "next/link";
import { Room, RoomEvent, Track, VideoPresets } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { GoalBar } from "@/components/live/Alerts";
import { ChatPanel, type ChatLine, type Me } from "@/components/live/Chat";
import { api, parseEvent } from "@/components/live/events";
import { PrivateCall } from "@/components/live/PrivateCall";
import { priceLabel, type GoalInfo, type ShowInfo } from "@/components/live/WatchRoom";

interface LiveInfo {
  id: string;
  title: string;
  source: "browser" | "obs";
  slowModeSeconds: number;
  followersOnly: boolean;
}
interface Ingress {
  kind: "rtmp" | "whip";
  url: string;
  stream_key: string;
}
interface TipItem {
  id: string;
  label: string;
  coins: number;
}

const LANGS = [
  ["en", "English"], ["hi", "Hindi"], ["ta", "Tamil"], ["te", "Telugu"], ["bn", "Bengali"], ["mr", "Marathi"],
] as const;

function Copy({ value, secret = false }: { value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  return (
    <div className="flex gap-2">
      <input readOnly className="input font-mono text-xs" type={shown ? "text" : "password"} value={value} onFocus={(e) => e.currentTarget.select()} />
      {secret && <button type="button" className="btn-ghost px-2" onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</button>}
      <button type="button" className="btn-ghost px-2" onClick={() => navigator.clipboard.writeText(value)}>Copy</button>
    </div>
  );
}

export function Studio(props: {
  me: Me;
  games: { slug: string; name: string }[];
  defaultGame: string | null;
  live: LiveInfo | null;
  ingress: Ingress | null;
  tipMenu: TipItem[];
  openShow: ShowInfo | null;
  goal: GoalInfo | null;
  overlayUrl: string;
}) {
  const [live, setLive] = useState(props.live);
  const [form, setForm] = useState({ title: "", gameSlug: props.defaultGame ?? "", language: "en", tags: "", source: (props.ingress ? "obs" : "browser") as "browser" | "obs" });
  const [ingress, setIngress] = useState(props.ingress);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [earned, setEarned] = useState(0);
  const [goal, setGoal] = useState(props.goal);
  const [goalForm, setGoalForm] = useState({ label: "", target: 1000 });
  const [tipMenu, setTipMenu] = useState(props.tipMenu);
  const [tipForm, setTipForm] = useState({ label: "", coins: 50 });
  const [settings, setSettings] = useState({ slow: props.live?.slowModeSeconds ?? 0, followersOnly: props.live?.followersOnly ?? false });
  const [showForm, setShowForm] = useState({ mode: "video" as ShowInfo["mode"], pricing: "per_minute" as ShowInfo["pricing"], priceCoins: 20, maxSeats: 4 });
  const [show, setShow] = useState<(ShowInfo & { token?: string; url?: string }) | null>(props.openShow);
  const [publishing, setPublishing] = useState({ screen: false, camera: false, mic: false });
  const roomRef = useRef<Room | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);

  const onData = useCallback((payload: Uint8Array) => {
    const e = parseEvent(payload);
    if (!e) return;
    if (e.type === "chat") setLines((l) => [...l.slice(-199), { kind: "chat", ...e }]);
    else if (e.type === "gift") {
      setEarned((x) => x + e.coins);
      setLines((l) => [...l, { kind: "system", id: e.id, text: `${e.emoji} ${e.name} sent ${e.gift} (🪙 ${e.coins})`, color: "#ff6b3d" }]);
    } else if (e.type === "tip_menu") {
      setEarned((x) => x + e.coins);
      setLines((l) => [...l, { kind: "system", id: e.id, text: `📋 ${e.name} requested “${e.label}” (🪙 ${e.coins})`, color: "#38bdf8" }]);
    } else if (e.type === "superchat") {
      setEarned((x) => x + e.coins);
      setLines((l) => [...l, { kind: "system", id: e.id, text: `📣 ${e.name} (🪙 ${e.coins}): ${e.text}`, color: e.color }]);
    } else if (e.type === "goal") setGoal(e.goalId ? { label: e.label!, raised: e.raised!, target: e.target! } : null);
    else if (e.type === "moderation") setLines((l) => l.filter((x) => !(x.kind === "chat" && x.userId === e.userId)));
    else if (e.type === "private_show" && e.status === "open")
      setShow((s) => (s && s.showId === e.showId ? { ...s, seatsLeft: e.seatsLeft ?? s.seatsLeft } : s));
    else if (e.type === "stream_ended") {
      setLive(null);
      setShow(null);
    }
  }, []);

  const updatePreview = useCallback(() => {
    const room = roomRef.current;
    if (!room || !previewRef.current) return;
    const lp = room.localParticipant;
    const pub = lp.getTrackPublication(Track.Source.ScreenShare) ?? lp.getTrackPublication(Track.Source.Camera);
    pub?.videoTrack?.attach(previewRef.current);
    setPublishing({
      screen: !!lp.getTrackPublication(Track.Source.ScreenShare)?.track,
      camera: !!lp.getTrackPublication(Track.Source.Camera)?.track && !lp.getTrackPublication(Track.Source.Camera)?.isMuted,
      mic: !!lp.getTrackPublication(Track.Source.Microphone)?.track && !lp.getTrackPublication(Track.Source.Microphone)?.isMuted,
    });
  }, []);

  const connect = useCallback(
    async (token: string, url: string, publish: boolean) => {
      const room = new Room({
        dynacast: true,
        adaptiveStream: false,
        publishDefaults: {
          simulcast: true,
          // Three layers: 180p for very weak networks, 540p (phones' default "480p" choice), 720p top.
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h540],
          screenShareSimulcastLayers: [VideoPresets.h180, VideoPresets.h540],
          screenShareEncoding: VideoPresets.h720.encoding,
          videoCodec: "h264",
        },
      });
      roomRef.current = room;
      room
        .on(RoomEvent.DataReceived, onData)
        .on(RoomEvent.LocalTrackPublished, updatePreview)
        .on(RoomEvent.LocalTrackUnpublished, updatePreview)
        .on(RoomEvent.TrackMuted, updatePreview)
        .on(RoomEvent.TrackUnmuted, updatePreview);
      await room.connect(url, token);
      if (publish) {
        try {
          await room.localParticipant.setScreenShareEnabled(true, { audio: true, resolution: { width: 1280, height: 720, frameRate: 30 }, contentHint: "motion" });
        } catch {
          setErr("Screen sharing was cancelled. You can start it from the controls below.");
        }
        await room.localParticipant.setCameraEnabled(true, { resolution: VideoPresets.h360.resolution }).catch(() => {});
        await room.localParticipant.setMicrophoneEnabled(true, { echoCancellation: true, noiseSuppression: true }).catch(() => {});
      }
      updatePreview();
    },
    [onData, updatePreview],
  );

  // Resume after a page refresh while live.
  useEffect(() => {
    if (!props.live) return;
    (async () => {
      const r = await api<{ streamId: string | null; token?: string; url?: string }>("/api/streams");
      if (r.streamId && r.token && r.url) await connect(r.token, r.url, props.live!.source === "browser");
    })().catch((e) => setErr((e as Error).message));
    return () => void roomRef.current?.disconnect();
  }, [props.live, connect]);

  async function goLive(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ streamId: string; token: string; url: string }>("/api/streams", {
        title: form.title,
        gameSlug: form.gameSlug || null,
        language: form.language,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5),
        source: form.source,
      });
      setLive({ id: r.streamId, title: form.title, source: form.source, slowModeSeconds: 0, followersOnly: false });
      await connect(r.token, r.url, form.source === "browser");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function endLive() {
    if (!live || !confirm("End the stream? Chat and any 1:1 session will close for everyone.")) return;
    setBusy(true);
    try {
      await api(`/api/streams/${live.id}`, undefined, "DELETE");
      await roomRef.current?.disconnect();
      roomRef.current = null;
      setLive(null);
      setShow(null);
      setLines([]);
      setGoal(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(next: { slow: number; followersOnly: boolean }) {
    if (!live) return;
    setSettings(next);
    await api(`/api/streams/${live.id}`, { slowModeSeconds: next.slow, followersOnly: next.followersOnly }, "PATCH").catch((e) => setErr(e.message));
  }

  async function makeKey(kind: "rtmp" | "whip") {
    if (ingress && !confirm("Create a new stream key? The old one stops working.")) return;
    setBusy(true);
    try {
      const r = await api<{ ingress: Ingress }>("/api/ingress", { kind });
      setIngress(r.ingress);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openShow(e: React.FormEvent) {
    e.preventDefault();
    if (!live) return;
    setErr(null);
    try {
      // Default model: the shared screen stays public; the creator's camera and mic move to the private room.
      if (showForm.mode !== "text" && roomRef.current) {
        await roomRef.current.localParticipant.setCameraEnabled(false);
        await roomRef.current.localParticipant.setMicrophoneEnabled(false);
      }
      const r = await api<{ showId: string; token: string; url: string }>("/api/private-shows", { streamId: live.id, ...showForm });
      setShow({ showId: r.showId, mode: showForm.mode, pricing: showForm.pricing, priceCoins: showForm.priceCoins, seatsLeft: showForm.maxSeats, token: r.token, url: r.url });
    } catch (e) {
      setErr((e as Error).message);
      await restorePublicMedia();
    }
  }

  async function rejoinShow() {
    if (!show) return;
    if (show.mode !== "text" && roomRef.current) {
      await roomRef.current.localParticipant.setCameraEnabled(false);
      await roomRef.current.localParticipant.setMicrophoneEnabled(false);
    }
    const r = await api<{ token: string; url: string }>(`/api/private-shows/${show.showId}`);
    setShow({ ...show, token: r.token, url: r.url });
  }

  async function restorePublicMedia() {
    const room = roomRef.current;
    if (!room || live?.source !== "browser") return;
    await room.localParticipant.setCameraEnabled(true, { resolution: VideoPresets.h360.resolution }).catch(() => {});
    await room.localParticipant.setMicrophoneEnabled(true).catch(() => {});
  }

  async function closeShow() {
    if (!show) return;
    await api(`/api/private-shows/${show.showId}`, undefined, "DELETE").catch(() => {});
    setShow(null);
    await restorePublicMedia();
  }

  async function addTip(e: React.FormEvent) {
    e.preventDefault();
    try {
      const item = await api<TipItem>("/api/tip-menu", { label: tipForm.label, coins: tipForm.coins });
      setTipMenu((m) => [...m, item]);
      setTipForm({ label: "", coins: tipForm.coins });
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const lp = roomRef.current?.localParticipant;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-extrabold">Studio</h1>
        {live && <span className="rounded bg-live px-2 py-0.5 text-xs font-bold uppercase">Live</span>}
        <Link href={`/c/${props.me.handle}`} className="ml-auto text-sm text-muted underline">Your channel</Link>
        <Link href="/earnings" className="text-sm text-muted underline">Earnings</Link>
      </div>
      {err && <p className="rounded-lg bg-yellow-500/15 px-3 py-2 text-sm text-yellow-200" role="alert">{err}</p>}

      {!live ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={goLive} className="card space-y-3 p-5">
            <h2 className="font-bold">Go live in 3 steps</h2>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>Name your class or stream and pick a category.</li>
              <li>Choose browser (no install) or OBS.</li>
              <li>Press Go live. Followers can watch right away.</li>
            </ol>
            <label className="block">
              <span className="label">Title</span>
              <input className="input" required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Class 12 physics: doubt-clearing hour" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label">Category</span>
                <select className="input" value={form.gameSlug} onChange={(e) => setForm({ ...form, gameSlug: e.target.value })}>
                  <option value="">General</option>
                  {props.games.map((g) => (
                    <option key={g.slug} value={g.slug}>{g.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="label">Language</span>
                <select className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                  {LANGS.map(([c, n]) => (
                    <option key={c} value={c}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="label">Tags (comma separated, up to 5)</span>
              <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="neet, tamil, beginners" />
            </label>
            <fieldset className="flex gap-2">
              <legend className="label">Stream from</legend>
              {(["browser", "obs"] as const).map((s) => (
                <label key={s} className={`btn-ghost flex-1 cursor-pointer ${form.source === s ? "border-ember" : ""}`}>
                  <input type="radio" className="sr-only" name="source" checked={form.source === s} onChange={() => setForm({ ...form, source: s })} />
                  {s === "browser" ? "🌐 Browser" : "🎛️ OBS"}
                </label>
              ))}
            </fieldset>
            {form.source === "obs" && !ingress && <p className="text-sm text-yellow-200">Create an OBS stream key first (right).</p>}
            <button className="btn-primary w-full py-3" disabled={busy || (form.source === "obs" && !ingress)}>
              {busy ? "Starting…" : "🔴 Go live"}
            </button>
            <p className="text-xs text-muted">Browser mode shares your screen (slides, whiteboard, code or anything else) plus camera and mic. Use Chrome or Edge on a computer.</p>
          </form>

          <div className="space-y-4">
            <section className="card space-y-3 p-5">
              <h2 className="font-bold">OBS setup</h2>
              {ingress ? (
                <>
                  <p className="text-sm text-muted">
                    In OBS: Settings → Stream → Service “{ingress.kind === "rtmp" ? "Custom…" : "WHIP"}”. Paste these. Start streaming in OBS, then press Go live here.
                  </p>
                  <span className="label">Server</span>
                  <Copy value={ingress.url} />
                  <span className="label">{ingress.kind === "rtmp" ? "Stream key" : "Bearer token"}</span>
                  <Copy value={ingress.stream_key} secret />
                  <p className="text-xs text-muted">Weak upload? Use 720p, 30 fps, 2500 kbps, keyframe every 2 s.</p>
                </>
              ) : (
                <p className="text-sm text-muted">Create a key once and reuse it for every stream.</p>
              )}
              <div className="flex gap-2">
                <button className="btn-ghost flex-1" disabled={busy} onClick={() => makeKey("rtmp")}>{ingress ? "New RTMP key" : "Create RTMP key"}</button>
                <button className="btn-ghost flex-1" disabled={busy} onClick={() => makeKey("whip")}>{ingress ? "New WHIP key" : "Create WHIP key"}</button>
              </div>
              <span className="label">Alerts overlay (OBS browser source, 1280×720)</span>
              <Copy value={props.overlayUrl} secret />
            </section>
            <TipMenuEditor items={tipMenu} setItems={setTipMenu} form={tipForm} setForm={setTipForm} onAdd={addTip} />
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            {live.source === "browser" ? (
              <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
                <video ref={previewRef} className="h-full w-full object-contain" autoPlay playsInline muted />
                <div className="absolute bottom-2 left-2 flex flex-wrap gap-2 text-xs">
                  <button className="rounded bg-black/70 px-2 py-1" onClick={async () => { await lp?.setScreenShareEnabled(!publishing.screen, { audio: true }).catch(() => {}); updatePreview(); }}>
                    {publishing.screen ? "🖥️ Stop screen" : "🖥️ Share screen"}
                  </button>
                  <button className="rounded bg-black/70 px-2 py-1" disabled={!!show?.token && show.mode !== "text"} onClick={async () => { await lp?.setCameraEnabled(!publishing.camera).catch(() => {}); updatePreview(); }}>
                    {publishing.camera ? "📷 Camera off" : "📷 Camera on"}
                  </button>
                  <button className="rounded bg-black/70 px-2 py-1" disabled={!!show?.token && show.mode !== "text"} onClick={async () => { await lp?.setMicrophoneEnabled(!publishing.mic).catch(() => {}); updatePreview(); }}>
                    {publishing.mic ? "🎙️ Mute" : "🔇 Unmute"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="card p-5 text-sm">
                <p className="font-semibold">Streaming from OBS.</p>
                <p className="text-muted">Viewers see your OBS output. Open your channel in another tab to check it.</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm">Earned this stream: <b>🪙 {earned.toLocaleString("en-IN")}</b></span>
              <label className="flex items-center gap-1 text-sm">
                Slow mode
                <select className="input w-auto py-1" value={settings.slow} onChange={(e) => saveSettings({ ...settings, slow: Number(e.target.value) })}>
                  {[0, 5, 10, 30, 60].map((s) => (
                    <option key={s} value={s}>{s ? `${s}s` : "Off"}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={settings.followersOnly} onChange={(e) => saveSettings({ ...settings, followersOnly: e.target.checked })} />
                Followers-only chat
              </label>
              <button className="btn ml-auto bg-live text-white hover:bg-red-600" onClick={endLive} disabled={busy}>End stream</button>
            </div>

            {show?.token && show.url ? (
              <PrivateCall
                token={show.token}
                url={show.url}
                showId={show.showId}
                streamId={live.id}
                creatorId={props.me.userId}
                mode={show.mode}
                me={props.me}
                isHost
                priceLabel={`${priceLabel(show)} · ${show.seatsLeft} seats left`}
                onClose={() => void closeShow()}
                onKick={(userId) => void api(`/api/private-shows/${show.showId}/kick`, { userId }).catch((e) => setErr(e.message))}
              />
            ) : show ? (
              <div className="card flex items-center gap-3 p-4">
                <span className="text-sm">Your {show.mode} 1:1 session is open.</span>
                <button className="btn-primary" onClick={() => void rejoinShow().catch((e) => setErr(e.message))}>Rejoin</button>
                <button className="btn-ghost" onClick={() => void closeShow()}>Close it</button>
              </div>
            ) : (
              <form onSubmit={openShow} className="card grid gap-3 p-4 sm:grid-cols-5 sm:items-end">
                <h2 className="font-bold sm:col-span-5">Open a 1:1 session</h2>
                <label className="block">
                  <span className="label">Mode</span>
                  <select className="input" value={showForm.mode} onChange={(e) => setShowForm({ ...showForm, mode: e.target.value as ShowInfo["mode"] })}>
                    <option value="text">Text</option>
                    <option value="voice">Voice</option>
                    <option value="video">Video</option>
                  </select>
                </label>
                <label className="block">
                  <span className="label">Pricing</span>
                  <select className="input" value={showForm.pricing} onChange={(e) => setShowForm({ ...showForm, pricing: e.target.value as ShowInfo["pricing"] })}>
                    <option value="per_minute">Per minute</option>
                    <option value="per_seat">Per seat</option>
                  </select>
                </label>
                <label className="block">
                  <span className="label">Coins</span>
                  <input className="input" type="number" min={1} max={10000} value={showForm.priceCoins} onChange={(e) => setShowForm({ ...showForm, priceCoins: Number(e.target.value) })} />
                </label>
                <label className="block">
                  <span className="label">Seats</span>
                  <input className="input" type="number" min={1} max={8} value={showForm.maxSeats} onChange={(e) => setShowForm({ ...showForm, maxSeats: Number(e.target.value) })} />
                </label>
                <button className="btn-primary">Open</button>
                <p className="text-xs text-muted sm:col-span-5">
                  Your shared screen stays on the public stream. For voice and video, your camera and mic move to the private room until you close it.
                  {live.source === "obs" && " Streaming from OBS? Mute the OBS mic so the public stream doesn’t hear the private call."}
                </p>
              </form>
            )}

            <section className="card space-y-3 p-4">
              <h2 className="font-bold">Community goal</h2>
              {goal && <GoalBar {...goal} />}
              <form
                className="flex flex-wrap gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api("/api/goals", { streamId: live.id, label: goalForm.label, targetCoins: goalForm.target }).catch((x) => setErr(x.message));
                  setGoal({ label: goalForm.label, raised: 0, target: goalForm.target });
                }}
              >
                <input className="input flex-1" required maxLength={80} placeholder="Goal, e.g. New microphone for class" value={goalForm.label} onChange={(e) => setGoalForm({ ...goalForm, label: e.target.value })} />
                <input className="input w-28" type="number" min={10} value={goalForm.target} onChange={(e) => setGoalForm({ ...goalForm, target: Number(e.target.value) })} />
                <button className="btn-primary">{goal ? "Replace goal" : "Set goal"}</button>
                {goal && (
                  <button type="button" className="btn-ghost" onClick={async () => { await api("/api/goals", { streamId: live.id, clear: true }); setGoal(null); }}>
                    Clear
                  </button>
                )}
              </form>
            </section>
            <TipMenuEditor items={tipMenu} setItems={setTipMenu} form={tipForm} setForm={setTipForm} onAdd={addTip} />
          </div>
          <ChatPanel
            streamId={live.id}
            creatorId={props.me.userId}
            me={props.me}
            lines={lines}
            closed={false}
            slowModeSeconds={settings.slow}
            followersOnly={settings.followersOnly}
            className="h-[60vh] lg:sticky lg:top-18 lg:h-[calc(100dvh-6rem)]"
          />
        </div>
      )}
    </div>
  );
}

function TipMenuEditor({
  items,
  setItems,
  form,
  setForm,
  onAdd,
}: {
  items: TipItem[];
  setItems: (f: (i: TipItem[]) => TipItem[]) => void;
  form: { label: string; coins: number };
  setForm: (f: { label: string; coins: number }) => void;
  onAdd: (e: React.FormEvent) => void;
}) {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-bold">Requests</h2>
      <p className="text-xs text-muted">Fixed-price requests viewers can buy during your stream, like “Song request” or “Doubt solved”.</p>
      <ul className="space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-2">
            <span>{i.label}</span>
            <span className="flex items-center gap-2">
              🪙 {i.coins}
              <button
                className="text-xs text-muted underline"
                onClick={async () => {
                  await api(`/api/tip-menu/${i.id}`, undefined, "DELETE");
                  setItems((m) => m.filter((x) => x.id !== i.id));
                }}
              >
                remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={onAdd} className="flex gap-2">
        <input className="input flex-1" required maxLength={60} placeholder="New request, e.g. Doubt solved" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        <input className="input w-24" type="number" min={1} max={50000} value={form.coins} onChange={(e) => setForm({ ...form, coins: Number(e.target.value) })} />
        <button className="btn-ghost">Add</button>
      </form>
    </section>
  );
}
