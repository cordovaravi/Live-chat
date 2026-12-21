import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth";
import { q1 } from "./db";

export interface Profile {
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  main_game: string | null;
  is_creator: boolean;
  role: "user" | "admin";
  age_confirmed_at: string | null;
  banned_at: string | null;
  overlay_key: string;
  spent_coins: number;
}

export interface Viewer {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  profile: Profile | null;
}

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const profile = await q1<Profile>("select * from profiles where user_id = $1", [s.user.id]);
  return { userId: s.user.id, email: s.user.email, name: s.user.name, image: s.user.image ?? null, profile: profile ?? null };
});

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** For API routes: signed in, has a profile, not banned. */
export async function requireMember() {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Please sign in");
  if (!v.profile) throw new HttpError(403, "Finish setting up your profile first");
  if (v.profile.banned_at) throw new HttpError(403, "Your account is suspended");
  return v as Viewer & { profile: Profile };
}

export async function requireAdmin() {
  const v = await requireMember();
  if (v.profile.role !== "admin") throw new HttpError(403, "Admins only");
  return v;
}
