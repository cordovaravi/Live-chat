"use client";

import { useEffect, useState } from "react";
import { type ConsentChoice, CONSENT_COOKIE, readClientCookie, setClientCookie } from "@/lib/consent";

export function CookieSettings() {
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => setChoice(readClientCookie(CONSENT_COOKIE)), []);
  function choose(c: ConsentChoice) {
    setClientCookie(CONSENT_COOKIE, c);
    setChoice(c);
    window.dispatchEvent(new CustomEvent("consentchange", { detail: c }));
  }
  return (
    <div className="space-y-2">
      <p className="text-muted">Current choice: {choice === "all" ? "all cookies" : choice === "essential" ? "essential only" : "not chosen yet"}.</p>
      <div className="flex gap-2">
        <button className="btn-primary" onClick={() => choose("all")}>Accept all</button>
        <button className="btn-ghost" onClick={() => choose("essential")}>Essential only</button>
      </div>
    </div>
  );
}
