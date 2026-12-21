import Link from "next/link";
import { walletCoins } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { Avatar } from "./Avatar";
import { Logo } from "./Logo";
import { SITE } from "@/lib/config";

export async function Header() {
  const v = await getViewer();
  const coins = v?.profile ? await walletCoins(v.userId) : 0;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-3 sm:px-5">
        <Link href="/" aria-label={`${SITE.name} home`}>
          <Logo className="text-lg" />
        </Link>
        <nav className="hidden items-center gap-1 text-sm md:flex" aria-label="Main">
          <Link className="rounded-md px-3 py-1.5 hover:bg-surface" href="/">Live</Link>
          <Link className="rounded-md px-3 py-1.5 hover:bg-surface" href="/categories">Categories</Link>
          {v?.profile && <Link className="rounded-md px-3 py-1.5 hover:bg-surface" href="/following">Following</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {v?.profile ? (
            <>
              <Link href="/wallet" className="rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold" title="Your coins">
                <span aria-hidden="true">🪙</span> {coins.toLocaleString("en-IN")}
              </Link>
              <Link href="/studio" className="btn-primary hidden sm:inline-flex">Go live</Link>
              <Link href="/account" aria-label="Your account">
                <Avatar src={v.profile.avatar_url} name={v.profile.display_name} size={32} />
              </Link>
            </>
          ) : v ? (
            <Link href="/onboarding" className="btn-primary">Finish profile</Link>
          ) : (
            <Link href="/signin" className="btn-primary">Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function BottomTabs({ signedIn }: { signedIn: boolean }) {
  const tab = "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-muted hover:text-text";
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-ink/95 backdrop-blur md:hidden" aria-label="Tabs">
      <Link className={tab} href="/"><span aria-hidden="true" className="text-lg">🏠</span>Home</Link>
      <Link className={tab} href={signedIn ? "/following" : "/signin"}><span aria-hidden="true" className="text-lg">⭐</span>Following</Link>
      <Link className={tab} href="/studio"><span aria-hidden="true" className="text-lg">🔴</span>Go Live</Link>
      <Link className={tab} href={signedIn ? "/account" : "/signin"}><span aria-hidden="true" className="text-lg">👤</span>Profile</Link>
    </nav>
  );
}
