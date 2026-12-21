"use client";

export interface Alert {
  id: string;
  text: string;
  sub?: string;
  color: string;
}

export interface Pinned {
  id: string;
  name: string;
  text: string;
  coins: number;
  color: string;
  until: number;
}

/** Gift and tip-menu alerts that float over the player. */
export function AlertStack({ alerts }: { alerts: Alert[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-3" aria-live="polite">
      {alerts.slice(-3).map((a) => (
        <div key={a.id} className="alert-rise max-w-md rounded-xl px-4 py-2 text-center shadow-xl" style={{ background: a.color }}>
          <p className="font-bold text-black">{a.text}</p>
          {a.sub && <p className="text-sm text-black/80">{a.sub}</p>}
        </div>
      ))}
    </div>
  );
}

export function PinnedShoutouts({ items }: { items: Pinned[] }) {
  if (!items.length) return null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {items.map((p) => (
        <div key={p.id} className="min-w-48 max-w-72 shrink-0 rounded-lg px-3 py-2 text-black" style={{ background: p.color }}>
          <p className="text-xs font-bold">{p.name} · 🪙 {p.coins}</p>
          <p className="text-sm">{p.text}</p>
        </div>
      ))}
    </div>
  );
}

export function GoalBar({ label, raised, target }: { label: string; raised: number; target: number }) {
  const pct = Math.min(100, Math.round((raised / target) * 100));
  return (
    <div className="card px-3 py-2" role="progressbar" aria-valuenow={raised} aria-valuemin={0} aria-valuemax={target} aria-label={`Goal: ${label}`}>
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-semibold">🎯 {label}</span>
        <span className="text-muted">
          {raised.toLocaleString("en-IN")} / {target.toLocaleString("en-IN")} coins {pct >= 100 && "· reached!"}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full bg-gradient-to-r from-ember to-aqua transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
