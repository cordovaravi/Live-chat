"use client";

import { useState } from "react";
import { api } from "@/components/live/events";

export function AdminActions({ kind, id, banned }: { kind: "payout" | "report"; id: string; banned?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (action: string) => {
    if (action !== "dismiss" && !confirm(`${action} this ${kind}?`)) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/admin/${kind === "payout" ? "payouts" : "reports"}/${id}`, { action });
      location.reload();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <span className="flex items-center gap-2">
      {kind === "payout" ? (
        <>
          <button className="btn-primary px-3 py-1" disabled={busy} onClick={() => act("approve")}>Approve &amp; send</button>
          <button className="btn-ghost px-3 py-1" disabled={busy} onClick={() => act("reject")}>Reject</button>
        </>
      ) : (
        <>
          <button className="btn-ghost px-3 py-1" disabled={busy} onClick={() => act("dismiss")}>Dismiss</button>
          <button className="btn-primary px-3 py-1" disabled={busy} onClick={() => act(banned ? "unban" : "ban")}>{banned ? "Unban" : "Ban"}</button>
        </>
      )}
      {err && <span className="text-xs text-yellow-300">{err}</span>}
    </span>
  );
}
