"use client";

import {
  ConnectionQuality,
  DisconnectReason,
  RemoteTrack,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoQuality,
} from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, parseEvent, type RoomEventMsg } from "./events";

type Quality = "auto" | "high" | "medium" | "low" | "audio";
const QUALITY_LABEL: Record<Quality, string> = {
  auto: "Auto",
  high: "720p",
  medium: "480p",
  low: "Data saver",
  audio: "Audio only",
};

function defaultQuality(): Quality {
  if (typeof window === "undefined") return "auto";
  const saved = localStorage.getItem("lc_quality") as Quality | null;
  if (saved && saved in QUALITY_LABEL) return saved;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || conn?.effectiveType === "2g" || conn?.effectiveType === "slow-2g") return "low";
  // Phones default to 480p (decided to save ~35% bandwidth); Wi-Fi/desktop users can pick 720p.
  return window.matchMedia("(max-width: 768px)").matches ? "medium" : "auto";
}

/**
 * The public stream player. Subscribes to the creator's shared screen (main) and camera (picture-in-picture).
 * All room events (chat, gifts, goals...) are passed up through onEvent.
 */
export function Player({
  streamId,
  title,
  onEvent,
  onEnded,
  muted: startMuted = false,
  compact = false,
}: {
  streamId: string;
  title: string;
  onEvent: (e: RoomEventMsg) => void;
  onEnded: () => void;
  muted?: boolean;
  compact?: boolean;
}) {
  const mainRef = useRef<HTMLVideoElement>(null);
  const pipRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);
  const [status, setStatus] = useState<"connecting" | "live" | "waiting" | "reconnecting" | "ended" | "error">("connecting");
  const [quality, setQuality] = useState<Quality>("auto");
  const [poorNet, setPoorNet] = useState(false);
  const [muted, setMuted] = useState(startMuted);
  const [hasPip, setHasPip] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const qualityRef = useRef<Quality>("auto");
  const mutedRef = useRef(startMuted);
  const eventRef = useRef(onEvent);
  const endedRef = useRef(onEnded);
  eventRef.current = onEvent;
  endedRef.current = onEnded;

  const applyQuality = useCallback((q: Quality) => {
    const room = roomRef.current;
    if (!room) return;
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.videoTrackPublications.values()) {
        pub.setSubscribed(q !== "audio");
        if (q === "high") pub.setVideoQuality(VideoQuality.HIGH);
        else if (q === "medium") pub.setVideoQuality(VideoQuality.MEDIUM);
        else if (q === "low") pub.setVideoQuality(VideoQuality.LOW);
        else if (q === "auto") pub.setVideoQuality(VideoQuality.HIGH); // adaptive stream still steps down on weak links
        // The camera picture-in-picture never needs more than the low layer.
        if (pub.source === Track.Source.Camera && q !== "audio") pub.setVideoQuality(VideoQuality.LOW);
      }
    }
  }, []);

  useEffect(() => {
    setQuality(defaultQuality());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const room = new Room({ adaptiveStream: { pixelDensity: "screen" }, dynacast: false });
    roomRef.current = room;

    const placeTracks = () => {
      const pubs: RemoteTrackPublication[] = [];
      for (const p of room.remoteParticipants.values()) pubs.push(...p.videoTrackPublications.values());
      const screen = pubs.find((p) => p.source === Track.Source.ScreenShare && p.track);
      const cam = pubs.find((p) => p.source === Track.Source.Camera && p.track);
      const main = screen ?? cam ?? pubs.find((p) => p.track);
      const pip = screen && cam ? cam : undefined;
      if (main?.track && mainRef.current) main.track.attach(mainRef.current);
      if (pip?.track && pipRef.current) pip.track.attach(pipRef.current);
      setHasPip(!!pip);
      setStatus(main ? "live" : "waiting");
    };

    room
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio && audioRef.current) {
          const el = track.attach();
          el.muted = mutedRef.current;
          audioRef.current.appendChild(el);
        }
        placeTracks();
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        track.detach().forEach((el) => {
          if (el.tagName === "AUDIO") el.remove();
        });
        placeTracks();
      })
      .on(RoomEvent.TrackPublished, () => applyQuality(qualityRef.current))
      .on(RoomEvent.TrackUnpublished, placeTracks)
      .on(RoomEvent.DataReceived, (payload) => {
        const e = parseEvent(payload);
        if (!e) return;
        if (e.type === "stream_ended") {
          setStatus("ended");
          endedRef.current();
        }
        eventRef.current(e);
      })
      .on(RoomEvent.Reconnecting, () => setStatus("reconnecting"))
      .on(RoomEvent.Reconnected, placeTracks)
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsTap(!room.canPlaybackAudio))
      .on(RoomEvent.ConnectionQualityChanged, (q: ConnectionQuality, p) => {
        if (p.isLocal) setPoorNet(q === ConnectionQuality.Poor || q === ConnectionQuality.Lost);
      })
      .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (cancelled) return;
        if (reason === DisconnectReason.ROOM_DELETED) {
          setStatus("ended");
          endedRef.current();
        } else setStatus("error");
      });

    (async () => {
      try {
        const { token, url } = await api<{ token: string; url: string }>(`/api/streams/${streamId}/token`);
        if (cancelled) return;
        await room.connect(url, token, { autoSubscribe: true });
        applyQuality(qualityRef.current);
        placeTracks();
        setNeedsTap(!room.canPlaybackAudio);
      } catch (e) {
        if (!cancelled) setStatus((e as { status?: number }).status === 404 ? "ended" : "error");
        if ((e as { status?: number }).status === 404) endedRef.current();
      }
    })();

    return () => {
      cancelled = true;
      void room.disconnect();
      roomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamId]);

  useEffect(() => {
    qualityRef.current = quality;
    applyQuality(quality);
  }, [quality, applyQuality]);

  useEffect(() => {
    mutedRef.current = muted;
    audioRef.current?.querySelectorAll("audio").forEach((a) => (a.muted = muted));
  }, [muted]);

  const pick = (q: Quality) => {
    setQuality(q);
    localStorage.setItem("lc_quality", q);
  };

  return (
    <div className={`relative w-full overflow-hidden bg-black ${compact ? "aspect-video rounded-lg" : "aspect-video rounded-xl"}`}>
      <video ref={mainRef} className={`h-full w-full object-contain ${quality === "audio" ? "invisible" : ""}`} playsInline autoPlay muted aria-label={title} />
      {/* Always mounted so the camera track can attach before React re-renders. */}
      <video
        ref={pipRef}
        className={`absolute bottom-12 right-3 w-1/4 max-w-48 rounded-lg border border-white/20 shadow-lg ${hasPip && quality !== "audio" ? "" : "hidden"}`}
        playsInline
        autoPlay
        muted
      />
      <div ref={audioRef} hidden />

      {status !== "live" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 p-4 text-center">
          {status === "connecting" && <p>Connecting…</p>}
          {status === "waiting" && <p>Waiting for the creator’s video…</p>}
          {status === "reconnecting" && <p>Network dropped. Reconnecting…</p>}
          {status === "ended" && (
            <>
              <p className="text-lg font-bold">Stream ended</p>
              <p className="text-sm text-muted">Chat and private sessions have closed. Follow to know when they’re back.</p>
            </>
          )}
          {status === "error" && (
            <>
              <p>Couldn’t connect to the stream.</p>
              <button className="btn-ghost" onClick={() => location.reload()}>Try again</button>
            </>
          )}
        </div>
      )}
      {quality === "audio" && status === "live" && (
        <div className="absolute inset-0 flex items-center justify-center text-center text-sm text-muted">
          Audio only. Video is paused to save data.
        </div>
      )}
      {needsTap && status === "live" && (
        <button className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 btn-primary" onClick={() => void roomRef.current?.startAudio()}>
          🔊 Tap for sound
        </button>
      )}
      {status === "live" && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-2 text-xs">
          <span className="rounded bg-live px-1.5 py-0.5 font-bold uppercase">Live</span>
          <button className="rounded bg-black/50 px-2 py-1" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"}>
            {muted ? "🔇" : "🔊"}
          </button>
          {poorNet && quality !== "audio" && quality !== "low" && (
            <button className="rounded bg-yellow-500/90 px-2 py-1 font-semibold text-black" onClick={() => pick("low")}>
              Weak network: switch to data saver
            </button>
          )}
          <label className="ml-auto flex items-center gap-1">
            <span className="sr-only">Quality</span>
            <select value={quality} onChange={(e) => pick(e.target.value as Quality)} className="rounded bg-black/60 px-1 py-1">
              {(Object.keys(QUALITY_LABEL) as Quality[]).map((q) => (
                <option key={q} value={q}>{QUALITY_LABEL[q]}</option>
              ))}
            </select>
          </label>
          <button
            className="rounded bg-black/50 px-2 py-1"
            aria-label="Full screen"
            onClick={() => mainRef.current?.parentElement?.requestFullscreen?.().catch(() => {})}
          >
            ⛶
          </button>
        </div>
      )}
    </div>
  );
}
