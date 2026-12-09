// Client-side copies of the room event shapes sent by the server (see lib/livekit.ts).
export type RoomEventMsg =
  | { type: "chat"; id: string; userId: string; name: string; handle: string; text: string; badge?: "creator" | "mod"; level: number }
  | { type: "gift"; id: string; name: string; gift: string; emoji: string; coins: number }
  | { type: "superchat"; id: string; name: string; text: string; coins: number; color: string; pinSeconds: number }
  | { type: "tip_menu"; id: string; name: string; label: string; coins: number }
  | { type: "goal"; goalId: string | null; label?: string; raised?: number; target?: number; reached?: boolean }
  | { type: "moderation"; action: "delete_user_messages"; userId: string }
  | { type: "settings"; slowModeSeconds: number; followersOnly: boolean }
  | { type: "private_show"; status: "open" | "closed"; showId: string; mode?: string; pricing?: string; priceCoins?: number; seatsLeft?: number }
  | { type: "stream_ended" };

const decoder = new TextDecoder();
export function parseEvent(payload: Uint8Array): RoomEventMsg | null {
  try {
    return JSON.parse(decoder.decode(payload)) as RoomEventMsg;
  } catch {
    return null;
  }
}

export async function api<T = unknown>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status})`) as Error & { status: number; code?: string };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

export const LEVEL_COLORS = ["#94a3b8", "#94a3b8", "#38bdf8", "#34d399", "#facc15", "#f472b6", "#a78bfa"];
