"use client";

import Link from "next/link";
import { useState } from "react";
import { type ConsentChoice, CONSENT_COOKIE, setClientCookie } from "@/lib/consent";

/** Cookie consent. Rendered by the server only when no choice is saved yet. */
export function CookieBanner() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  function choose(c: ConsentChoice) {
    setClientCookie(CONSENT_COOKIE, c);
    setOpen(false);
    window.dispatchEvent(new CustomEvent("consentchange", { detail: c }));
  }
  return (
    <div className="fixed inset-x-2 bottom-16 z-40 md:inset-x-auto md:bottom-4 md:right-4 md:max-w-md" role="region" aria-label="Cookie choices">
      <div className="card space-y-3 p-4 shadow-2xl shadow-black/50">
        <p className="text-sm">
          <span className="font-bold">We use cookies.</span> Essential ones keep you signed in, remember your age check and make
          payments work. With your OK we may also use cookies to understand how the site is used and improve it.{" "}
          <Link className="text-ember underline" href="/cookies">Cookie policy</Link>
        </p>
        <div className="flex gap-2">
          <button className="btn-primary flex-1" onClick={() => choose("all")}>Accept all</button>
          <button className="btn-ghost flex-1" onClick={() => choose("essential")}>Essential only</button>
        </div>
      </div>
    </div>
  );
}
