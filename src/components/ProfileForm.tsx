"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/live/events";
import { SITE } from "@/lib/config";

interface Values {
  handle: string;
  displayName: string;
  mainGame: string | null;
  bio: string;
  isCreator: boolean;
  ageConfirmed: boolean;
}

export function ProfileForm({
  mode,
  next,
  games,
  initial,
}: {
  mode: "create" | "edit";
  next: string;
  games: { slug: string; name: string }[];
  initial: Values;
}) {
  const [v, setV] = useState(initial);
  const [handleState, setHandleState] = useState<{ ok: boolean; msg?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (mode === "edit" || v.handle.length < 3) return setHandleState(null);
    const t = setTimeout(async () => {
      const r = await api<{ available: boolean; reason?: string }>(`/api/handle-check?h=${encodeURIComponent(v.handle)}`);
      setHandleState({ ok: r.available, msg: r.available ? "Available" : r.reason });
    }, 300);
    return () => clearTimeout(t);
  }, [v.handle, mode]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/api/profile", { ...v, mainGame: v.mainGame || null });
      if (mode === "create") location.href = v.isCreator && next === "/" ? "/studio" : next;
      else setSaved(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="label">Handle</span>
        <div className="flex items-center gap-1">
          <span className="text-muted">@</span>
          <input
            className="input"
            required
            disabled={mode === "edit"}
            minLength={3}
            maxLength={24}
            pattern="[a-z0-9_]{3,24}"
            value={v.handle}
            onChange={(e) => setV({ ...v, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })}
          />
        </div>
        {handleState && <span className={`mt-1 block text-xs ${handleState.ok ? "text-aqua" : "text-yellow-300"}`}>{handleState.msg}</span>}
      </label>
      <label className="block">
        <span className="label">Display name</span>
        <input className="input" required maxLength={40} value={v.displayName} onChange={(e) => setV({ ...v, displayName: e.target.value })} />
      </label>
      <label className="block">
        <span className="label">What you teach or stream</span>
        <select className="input" value={v.mainGame ?? ""} onChange={(e) => setV({ ...v, mainGame: e.target.value || null })}>
          <option value="">Pick one (optional)</option>
          {games.map((g) => (
            <option key={g.slug} value={g.slug}>{g.name}</option>
          ))}
        </select>
      </label>
      {mode === "edit" && (
        <label className="block">
          <span className="label">About</span>
          <textarea className="input" rows={4} maxLength={500} value={v.bio} onChange={(e) => setV({ ...v, bio: e.target.value })} />
        </label>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={v.isCreator} disabled={mode === "edit" && initial.isCreator} onChange={(e) => setV({ ...v, isCreator: e.target.checked })} />
        <span>I want to stream (creator mode). You can turn this on later too.</span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" required checked={v.ageConfirmed} disabled={initial.ageConfirmed} onChange={(e) => setV({ ...v, ageConfirmed: e.target.checked })} />
        <span>I am 18 or older. {SITE.name} is for adults only.</span>
      </label>
      <button className="btn-primary w-full py-3" disabled={busy || (mode === "create" && handleState?.ok === false)}>
        {busy ? "Saving…" : mode === "create" ? "Continue" : "Save"}
      </button>
      {saved && <p className="text-sm text-aqua">Saved.</p>}
      {err && <p className="text-sm text-yellow-300" role="alert">{err}</p>}
    </form>
  );
}
