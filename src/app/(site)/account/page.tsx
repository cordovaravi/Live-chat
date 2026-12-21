import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/ProfileForm";
import { levelFor, LEVELS } from "@/lib/config";
import { games } from "@/lib/queries";
import { getViewer } from "@/lib/session";
import { SignOutButton } from "./SignOutButton";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

export default async function AccountPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/account");
  if (!v.profile) redirect("/onboarding?next=/account");
  const p = v.profile;
  const lvl = levelFor(Number(p.spent_coins));
  const nextLvl = LEVELS.find((l) => l.min > Number(p.spent_coins));
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold">Your account</h1>
        <span className="rounded px-2 py-0.5 text-xs font-bold text-black" style={{ background: lvl.color }}>
          Level {lvl.level} · {lvl.name}
        </span>
        <div className="ml-auto"><SignOutButton /></div>
      </div>
      {nextLvl && (
        <p className="text-sm text-muted">
          {(nextLvl.min - Number(p.spent_coins)).toLocaleString("en-IN")} more coins in support to reach {nextLvl.name}.
        </p>
      )}
      <nav className="flex flex-wrap gap-2">
        <Link className="btn-ghost" href={`/c/${p.handle}`}>View channel</Link>
        <Link className="btn-ghost" href="/wallet">Wallet</Link>
        {p.is_creator && <Link className="btn-ghost" href="/studio">Studio</Link>}
        {p.is_creator && <Link className="btn-ghost" href="/earnings">Earnings &amp; payouts</Link>}
        {p.role === "admin" && <Link className="btn-ghost" href="/admin">Admin</Link>}
      </nav>
      <section className="card p-5">
        <h2 className="mb-4 font-bold">Profile</h2>
        <ProfileForm
          mode="edit"
          next="/account"
          games={(await games()).map((g) => ({ slug: g.slug, name: g.name }))}
          initial={{ handle: p.handle, displayName: p.display_name, mainGame: p.main_game, bio: p.bio, isCreator: p.is_creator, ageConfirmed: !!p.age_confirmed_at }}
        />
      </section>
    </div>
  );
}
