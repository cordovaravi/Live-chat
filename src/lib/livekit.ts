import "server-only";
import {
  AccessToken,
  DataPacket_Kind,
  IngressClient,
  IngressInput,
  IngressVideoEncodingPreset,
  IngressVideoOptions,
  RoomServiceClient,
  TrackSource,
  WebhookReceiver,
} from "livekit-server-sdk";
import { env } from "./env";

let rooms: RoomServiceClient | null = null;
let ingress: IngressClient | null = null;

export function roomService() {
  rooms ??= new RoomServiceClient(env.livekitUrl, env.livekitKey, env.livekitSecret);
  return rooms;
}
export function ingressService() {
  ingress ??= new IngressClient(env.livekitUrl, env.livekitKey, env.livekitSecret);
  return ingress;
}
export function webhookReceiver() {
  return new WebhookReceiver(env.livekitKey, env.livekitSecret);
}

export const publicRoomName = (creatorId: string) => `ch_${creatorId}`;
export const privateRoomName = (showId: string) => `ps_${showId}`;

type Role =
  | { kind: "viewer" } // watch only; chat goes through our API
  | { kind: "creator" } // publishes game + camera + mic
  | { kind: "overlay" } // OBS overlay, hidden, data only
  | { kind: "private_guest"; mode: "text" | "voice" | "video" }
  | { kind: "private_host" };

export async function mintToken(opts: { room: string; identity: string; name: string; role: Role; ttl?: string }) {
  const at = new AccessToken(env.livekitKey, env.livekitSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: opts.ttl ?? "6h",
  });
  const r = opts.role;
  const sources: TrackSource[] = [];
  if (r.kind === "creator") sources.push(TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  if (r.kind === "private_host") sources.push(TrackSource.CAMERA, TrackSource.MICROPHONE);
  if (r.kind === "private_guest" && r.mode !== "text") sources.push(TrackSource.MICROPHONE);
  if (r.kind === "private_guest" && r.mode === "video") sources.push(TrackSource.CAMERA);
  at.addGrant({
    room: opts.room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: sources.length > 0,
    canPublishSources: sources,
    // Nobody publishes chat directly: every message goes through /api/chat for moderation.
    canPublishData: false,
    canUpdateOwnMetadata: false,
    hidden: r.kind === "overlay",
  });
  return at.toJwt();
}

export type RoomEvent =
  | { type: "chat"; id: string; userId: string; name: string; handle: string; text: string; badge?: "creator" | "mod"; level: number }
  | { type: "gift"; id: string; name: string; gift: string; emoji: string; coins: number }
  | { type: "superchat"; id: string; name: string; text: string; coins: number; color: string; pinSeconds: number }
  | { type: "tip_menu"; id: string; name: string; label: string; coins: number }
  | { type: "goal"; goalId: string | null; label?: string; raised?: number; target?: number; reached?: boolean }
  | { type: "moderation"; action: "delete_user_messages"; userId: string }
  | { type: "settings"; slowModeSeconds: number; followersOnly: boolean }
  | { type: "private_show"; status: "open" | "closed"; showId: string; mode?: string; pricing?: string; priceCoins?: number; seatsLeft?: number }
  | { type: "stream_ended" };

const encoder = new TextEncoder();

export async function broadcast(room: string, event: RoomEvent, onlyTo?: string[]) {
  try {
    await roomService().sendData(room, encoder.encode(JSON.stringify(event)), DataPacket_Kind.RELIABLE, {
      topic: event.type === "chat" ? "chat" : "event",
      destinationIdentities: onlyTo,
    });
  } catch (e) {
    // Room may not exist yet (no one joined). Data is ephemeral by design, so drop it.
    console.warn("broadcast failed", room, (e as Error).message);
  }
}

export async function closeRoom(room: string) {
  try {
    await roomService().deleteRoom(room);
  } catch {
    /* already gone */
  }
}

export async function createObsIngress(creatorId: string, displayName: string, kind: "rtmp" | "whip") {
  const room = publicRoomName(creatorId);
  if (kind === "whip") {
    // WHIP passes OBS's own encoding straight through: no server transcoding, lowest CPU.
    return ingressService().createIngress(IngressInput.WHIP_INPUT, {
      name: `obs-${creatorId}`,
      roomName: room,
      participantIdentity: `obs_${creatorId}`,
      participantName: displayName,
      enableTranscoding: false,
    });
  }
  // RTMP is transcoded into a 3-layer simulcast so weak networks get a lower layer.
  return ingressService().createIngress(IngressInput.RTMP_INPUT, {
    name: `obs-${creatorId}`,
    roomName: room,
    participantIdentity: `obs_${creatorId}`,
    participantName: displayName,
    enableTranscoding: true,
    video: new IngressVideoOptions({
      name: "game",
      source: TrackSource.SCREEN_SHARE,
      encodingOptions: { case: "preset", value: IngressVideoEncodingPreset.H264_720P_30FPS_3_LAYERS },
    }),
  });
}
