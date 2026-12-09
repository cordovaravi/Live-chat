import Link from "next/link";
import type { LiveCard } from "@/lib/queries";
import { Avatar } from "./Avatar";

function hueFor(s: string) {
  return [...s].reduce((h, c) => (h * 33 + c.charCodeAt(0)) % 360, 11);
}

export function StreamCard({ s }: { s: LiveCard }) {
  const hue = hueFor(s.game_slug ?? s.handle);
  return (
    <Link href={`/c/${s.handle}`} className="group block" prefetch={false}>
      <div
        className="relative aspect-video overflow-hidden rounded-xl border border-line"
        style={{ background: `linear-gradient(135deg, hsl(${hue} 60% 22%), hsl(${(hue + 50) % 360} 55% 12%))` }}
      >
        <span className="absolute left-2 top-2 rounded bg-live px-1.5 py-0.5 text-[11px] font-bold uppercase text-white">Live</span>
        <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-xs">
          {s.viewer_count.toLocaleString("en-IN")} watching
        </span>
        <span className="absolute inset-0 flex items-center justify-center px-6 text-center text-lg font-extrabold text-white/80 transition group-hover:scale-105">
          {s.game_name ?? "Live"}
        </span>
      </div>
      <div className="mt-2 flex gap-2">
        <Avatar src={s.avatar_url} name={s.display_name} size={34} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold group-hover:text-ember">{s.title}</p>
          <p className="truncate text-xs text-muted">
            {s.display_name} · {s.game_name ?? "Just chatting"} · {s.language.toUpperCase()}
          </p>
        </div>
      </div>
    </Link>
  );
}

export function StreamGrid({ streams, empty }: { streams: LiveCard[]; empty: React.ReactNode }) {
  if (!streams.length) return <div className="card p-8 text-center text-muted">{empty}</div>;
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {streams.map((s) => (
        <StreamCard key={s.id} s={s} />
      ))}
    </div>
  );
}
