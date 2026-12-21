"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, LEVEL_COLORS } from "./events";

export type ChatLine =
  | { kind: "chat"; id: string; userId: string; name: string; handle: string; text: string; badge?: "creator" | "mod"; level: number }
  | { kind: "system"; id: string; text: string; color?: string };

export interface Me {
  userId: string;
  handle: string;
  displayName: string;
  ageConfirmed: boolean;
}

export function ChatPanel({
  streamId,
  showId,
  creatorId,
  me,
  lines,
  closed,
  title = "Live chat",
  slowModeSeconds = 0,
  followersOnly = false,
  className = "",
}: {
  streamId: string;
  showId?: string;
  creatorId: string;
  me: Me | null;
  lines: ChatLine[];
  closed: boolean;
  title?: string;
  slowModeSeconds?: number;
  followersOnly?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [menu, setMenu] = useState<Extract<ChatLine, { kind: "chat" }> | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const isCreator = me?.userId === creatorId;

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setError(null);
    try {
      await api("/api/chat", { streamId, showId, text: t });
      setText("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function moderate(userId: string, action: "timeout" | "ban") {
    setMenu(null);
    try {
      await api("/api/moderation", { streamId, userId, action, seconds: 300 });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function report(l: Extract<ChatLine, { kind: "chat" }>) {
    setMenu(null);
    const reason = window.prompt(`Why are you reporting ${l.name}?`);
    if (!reason) return;
    try {
      await api("/api/reports", { targetUserId: l.userId, streamId, showId, messageText: l.text, reason });
      setError("Thanks. Our team will review it.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className={`card flex min-h-0 flex-col ${className}`} aria-label={title}>
      <header className="flex items-center justify-between border-b border-line px-3 py-2 text-sm font-semibold">
        <span>{title}</span>
        <span className="text-xs font-normal text-muted">
          {slowModeSeconds > 0 && `Slow mode ${slowModeSeconds}s · `}
          {followersOnly && !showId && "Followers only · "}
          Not saved
        </span>
      </header>
      <ol
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2 text-sm"
        aria-live="polite"
      >
        {lines.length === 0 && <li className="text-muted">Say hi! Messages disappear when the stream ends.</li>}
        {lines.map((l) =>
          l.kind === "system" ? (
            <li key={l.id} className="rounded-md px-2 py-1 text-xs font-semibold" style={{ background: `${l.color ?? "#2a2f45"}33`, color: l.color ?? undefined }}>
              {l.text}
            </li>
          ) : (
            <li key={l.id} className="break-words leading-snug">
              <button className="font-semibold hover:underline" style={{ color: l.badge === "creator" ? "#ff6b3d" : LEVEL_COLORS[l.level] }} onClick={() => setMenu(l)}>
                {l.badge === "creator" && <span className="mr-1 rounded bg-ember px-1 text-[10px] text-white">HOST</span>}
                {l.level > 1 && l.badge !== "creator" && (
                  <span className="mr-1 rounded px-1 text-[10px] text-black" style={{ background: LEVEL_COLORS[l.level] }} title={`Level ${l.level}`}>
                    L{l.level}
                  </span>
                )}
                {l.name}
              </button>
              <span className="text-muted">: </span>
              <span>{l.text}</span>
            </li>
          ),
        )}
      </ol>
      {menu && (
        <div className="border-t border-line p-2 text-sm">
          <p className="mb-2">
            <Link className="font-semibold hover:underline" href={`/c/${menu.handle}`}>{menu.name}</Link>
          </p>
          <div className="flex flex-wrap gap-2">
            {isCreator && menu.userId !== me?.userId && (
              <>
                <button className="btn-ghost px-2 py-1" onClick={() => moderate(menu.userId, "timeout")}>Timeout 5 min</button>
                <button className="btn-ghost px-2 py-1" onClick={() => moderate(menu.userId, "ban")}>Ban from stream</button>
              </>
            )}
            {me && menu.userId !== me.userId && <button className="btn-ghost px-2 py-1" onClick={() => report(menu)}>Report</button>}
            <button className="btn-ghost px-2 py-1" onClick={() => setMenu(null)}>Close</button>
          </div>
        </div>
      )}
      <div className="border-t border-line p-2">
        {closed ? (
          <p className="py-2 text-center text-sm text-muted">Chat closed: the stream has ended.</p>
        ) : me ? (
          <form onSubmit={send} className="flex gap-2">
            <label htmlFor={`chat-${showId ?? streamId}`} className="sr-only">Message</label>
            <input
              id={`chat-${showId ?? streamId}`}
              className="input"
              maxLength={200}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Send a message"
              autoComplete="off"
              enterKeyHint="send"
            />
            <button className="btn-primary" disabled={sending || !text.trim()}>Chat</button>
          </form>
        ) : (
          <Link href="/signin" className="btn-primary w-full">Sign in to chat</Link>
        )}
        {error && <p className="mt-1 text-xs text-yellow-300" role="status">{error}</p>}
      </div>
    </section>
  );
}
