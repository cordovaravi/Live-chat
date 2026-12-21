"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SITE } from "@/lib/config";
import { AGE_COOKIE, setClientCookie, UNGATED_PATHS } from "@/lib/consent";
import { Logo } from "./Logo";

/**
 * Full-screen 18+ confirmation shown on the first visit. The server decides whether to render it
 * (cookie missing and the signed-in profile hasn't confirmed age), so there is no flash for returning visitors.
 */
export function AgeGate() {
  const path = usePathname();
  const [state, setState] = useState<"ask" | "ok" | "under">("ask");

  useEffect(() => {
    if (state !== "ask") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [state]);

  if (state === "ok" || UNGATED_PATHS.includes(path)) return null;

  function confirm() {
    setClientCookie(AGE_COOKIE, "1");
    setState("ok");
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/95 p-4 backdrop-blur" role="dialog" aria-modal="true" aria-labelledby="age-title">
      <div className="card w-full max-w-md space-y-4 p-6 text-center">
        <Logo className="justify-center text-xl" />
        {state === "ask" ? (
          <>
            <h2 id="age-title" className="text-xl font-extrabold">Are you 18 or older?</h2>
            <p className="text-sm text-muted">
              {SITE.name} is for adults only. Teachers and creators go live here, take questions, and run paid private sessions, so
              everyone who watches, chats or pays must be 18+.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button className="btn-primary flex-1 py-3" onClick={confirm} autoFocus>Yes, I’m 18 or older</button>
              <button className="btn-ghost flex-1 py-3" onClick={() => setState("under")}>No, I’m under 18</button>
            </div>
            <p className="text-xs text-muted">
              By continuing you agree to the <Link className="underline" href="/terms">terms</Link>,{" "}
              <Link className="underline" href="/rules">community rules</Link> and{" "}
              <Link className="underline" href="/privacy">privacy policy</Link>. We save your answer in a cookie so we don’t ask every time.
            </p>
          </>
        ) : (
          <>
            <h2 id="age-title" className="text-xl font-extrabold">Sorry, you can’t use {SITE.name} yet</h2>
            <p className="text-sm text-muted">This site is only for people aged 18 and over. Please come back when you’re 18.</p>
            <button className="btn-ghost w-full" onClick={() => setState("ask")}>I chose the wrong answer</button>
          </>
        )}
      </div>
    </div>
  );
}
