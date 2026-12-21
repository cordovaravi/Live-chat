"use client";

import { useState } from "react";
import { api } from "@/components/live/events";

export function ReviewActions({ userId, status }: { userId: string; status: string }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (action: "approve" | "reject" | "reopen" | "recheck") => {
    if (action === "reject" && !note.trim()) return setErr("Write a reason the creator will see");
    if (action !== "recheck" && !confirm(`${action} this verification?`)) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/admin/verifications/${encodeURIComponent(userId)}`, { action, note });
      location.reload();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-bold">Decision</h2>
      <textarea
        className="input min-h-20"
        maxLength={500}
        placeholder="Note (shown to the creator if rejected)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy || status === "approved"} onClick={() => act("approve")}>Approve</button>
        <button className="btn-ghost" disabled={busy || status === "rejected"} onClick={() => act("reject")}>Reject</button>
        <button className="btn-ghost" disabled={busy} onClick={() => act("reopen")} title="Lets the creator edit and resubmit">Send back to creator</button>
        <button className="btn-ghost" disabled={busy || status === "draft"} onClick={() => act("recheck")}>Run checks again</button>
      </div>
      {err && <p className="text-sm text-yellow-300">{err}</p>}
    </section>
  );
}
