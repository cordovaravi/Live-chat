import Link from "next/link";
import { levelFor } from "@/lib/config";
import type { Supporter } from "@/lib/support";
import { Avatar } from "./Avatar";

export function Leaderboard({ title, rows }: { title: string; rows: Supporter[] }) {
  return (
    <section className="card p-4">
      <h2 className="mb-3 font-bold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No supporters yet. Send a gift to top the board.</p>
      ) : (
        <ol className="space-y-2">
          {rows.map((r, i) => {
            const lvl = levelFor(Number(r.spent_coins));
            return (
              <li key={r.user_id} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-right font-bold text-muted">{i + 1}</span>
                <Avatar src={r.avatar_url} name={r.display_name} size={26} />
                <Link href={`/c/${r.handle}`} className="min-w-0 flex-1 truncate hover:underline">{r.display_name}</Link>
                <span className="rounded px-1 text-[10px] text-black" style={{ background: lvl.color }} title={lvl.name}>L{lvl.level}</span>
                <span className="font-semibold">🪙 {r.coins.toLocaleString("en-IN")}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
