import { z } from "zod";
import { handler } from "@/lib/api";
import { q1 } from "@/lib/db";
import { env } from "@/lib/env";
import { getViewer, HttpError } from "@/lib/session";

const Body = z.object({
  handle: z.string().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, "Handle: 3 to 24 letters, numbers or _"),
  displayName: z.string().trim().min(1).max(40),
  mainGame: z.string().max(40).nullable().optional(),
  bio: z.string().max(500).optional(),
  isCreator: z.boolean().optional(),
  ageConfirmed: z.boolean().optional(),
});

export const POST = handler(async (req: Request) => {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Please sign in");
  const b = Body.parse(await req.json());
  // The whole site is 18+: a profile can't be created without confirming age.
  if (!b.ageConfirmed && !v.profile?.age_confirmed_at) throw new HttpError(400, "Please confirm you are 18 or older");
  const role = env.adminEmails.includes(v.email.toLowerCase()) ? "admin" : "user";
  try {
    const row = await q1<{ handle: string }>(
      `insert into profiles (user_id, handle, display_name, avatar_url, main_game, bio, is_creator, role, age_confirmed_at)
       values ($1, $2, $3, $4, $5, coalesce($6, ''), coalesce($7, false), $8, case when $9 then now() end)
       on conflict (user_id) do update set
         display_name = excluded.display_name,
         main_game = excluded.main_game,
         bio = coalesce($6, profiles.bio),
         is_creator = profiles.is_creator or coalesce($7, false),
         age_confirmed_at = coalesce(profiles.age_confirmed_at, excluded.age_confirmed_at)
       returning handle`,
      [v.userId, b.handle, b.displayName, v.image, b.mainGame ?? null, b.bio ?? null, b.isCreator ?? null, role, b.ageConfirmed ?? false],
    );
    return { handle: row?.handle };
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new HttpError(409, "That handle is already taken");
    throw e;
  }
});
