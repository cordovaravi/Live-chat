"use client";

import { ConnectionState, DisconnectReason, Participant, Room, RoomEvent, Track } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { ChatPanel, type ChatLine, type Me } from "./Chat";
import { parseEvent } from "./events";

function Tile({ p, big }: { p: Participant; big: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const cam = p.getTrackPublication(Track.Source.Camera);
  const track = cam?.track;
  useEffect(() => {
    if (track && ref.current) track.attach(ref.current);
    return () => {
      if (track && ref.current) track.detach(ref.current);
    };
  }, [track]);
  return (
    <div className={`relative overflow-hidden rounded-lg bg-raised ${big ? "col-span-2 row-span-2" : ""} aspect-video`}>
      {track && !cam?.isMuted ? (
        <video ref={ref} className="h-full w-full object-cover" playsInline autoPlay muted />
      ) : (
        <div className="flex h-full items-center justify-center text-3xl font-bold text-muted">{(p.name ?? "?").slice(0, 1).toUpperCase()}</div>
      )}
      <span className={`absolute bottom-1 left-1 rounded px-1.5 text-xs ${p.isSpeaking ? "bg-aqua text-black" : "bg-black/60"}`}>
        {p.isLocal ? "You" : p.name}
      </span>
    </div>
  );
}

/**
 * A private session call (text, voice or video). Used by viewers who bought a seat and by the hosting creator.
 */
export function PrivateCall({
  token,
  url,
  showId,
  streamId,
  creatorId,
  mode,
  me,
  isHost,
  priceLabel,
  onClose,
  onKick,
}: {
  token: string;
  url: string;
  showId: string;
  streamId: string;
  creatorId: string;
  mode: "text" | "voice" | "video";
  me: Me;
  isHost: boolean;
  priceLabel: string;
  onClose: (reason: "left" | "closed" | "removed") => void;
  onKick?: (userId: string) => void;
}) {
  const [room] = useState(() => new Room({ adaptiveStream: true, dynacast: true }));
  const [people, setPeople] = useState<Participant[]>([]);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [mic, setMic] = useState(false);
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const refresh = () => setPeople([room.localParticipant, ...room.remoteParticipants.values()]);
    room
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackSubscribed, (t) => {
        if (t.kind === Track.Kind.Audio) audioRef.current?.appendChild(t.attach());
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, (t) => {
        t.detach().forEach((el) => el.remove());
        refresh();
      })
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.DataReceived, (payload) => {
        const e = parseEvent(payload);
        if (e?.type === "chat")
          setLines((l) => [...l.slice(-150), { kind: "chat", id: e.id, userId: e.userId, name: e.name, handle: e.handle, text: e.text, badge: e.badge, level: e.level }]);
      })
      .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (reason === DisconnectReason.ROOM_DELETED) closeRef.current("closed");
        else if (reason === DisconnectReason.PARTICIPANT_REMOVED) closeRef.current("removed");
      });
    (async () => {
      try {
        await room.connect(url, token);
        if (mode !== "text") {
          await room.localParticipant.setMicrophoneEnabled(true);
          setMic(true);
        }
        if (mode === "video" && isHost) {
          await room.localParticipant.setCameraEnabled(true, { resolution: { width: 640, height: 360, frameRate: 24 } });
          setCam(true);
        }
        refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
    return () => {
      void room.disconnect();
    };
  }, [room, token, url, mode, isHost]);

  const toggleMic = async () => {
    await room.localParticipant.setMicrophoneEnabled(!mic);
    setMic(!mic);
  };
  const toggleCam = async () => {
    await room.localParticipant
      .setCameraEnabled(!cam, { resolution: { width: 640, height: 360, frameRate: 24 } })
      .catch((e: Error) => setErr(e.message));
    setCam(!cam);
  };

  const host = people.find((p) => p.identity === creatorId);
  const others = people.filter((p) => p.identity !== creatorId);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-ink/95 p-3 md:static md:z-auto md:rounded-xl md:border md:border-line md:p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="rounded bg-aqua px-2 py-0.5 text-xs font-bold uppercase text-black">Private · {mode}</span>
        <span className="text-xs text-muted">{priceLabel} · {people.length} in room · not recorded</span>
        <button className="btn-ghost ml-auto px-3 py-1" onClick={() => onClose("left")}>{isHost ? "End private session" : "Leave"}</button>
      </div>
      {err && <p className="mb-2 text-sm text-yellow-300">{err}</p>}
      {room.state === ConnectionState.Reconnecting && <p className="mb-2 text-sm text-muted">Reconnecting…</p>}
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
        {mode !== "text" && (
          <div className="grid flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            {host && <Tile p={host} big />}
            {others.map((p) => (
              <div key={p.identity} className="relative">
                <Tile p={p} big={false} />
                {isHost && !p.isLocal && onKick && (
                  <button className="absolute right-1 top-1 rounded bg-black/70 px-1.5 text-xs" onClick={() => onKick(p.identity)}>Remove</button>
                )}
              </div>
            ))}
          </div>
        )}
        <ChatPanel
          streamId={streamId}
          showId={showId}
          creatorId={creatorId}
          me={me}
          lines={lines}
          closed={false}
          title="Private chat"
          className={mode === "text" ? "flex-1" : "h-72 md:h-auto md:w-80"}
        />
      </div>
      {mode !== "text" && (
        <div className="mt-2 flex justify-center gap-2">
          <button className="btn-ghost" onClick={toggleMic}>{mic ? "🎙️ Mute" : "🔇 Unmute"}</button>
          {mode === "video" && <button className="btn-ghost" onClick={toggleCam}>{cam ? "📷 Camera off" : "📷 Camera on"}</button>}
        </div>
      )}
      <div ref={audioRef} hidden />
    </div>
  );
}
