"use client";

import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  return (
    <button className="btn-ghost" onClick={async () => { await authClient.signOut(); location.href = "/"; }}>
      Sign out
    </button>
  );
}
