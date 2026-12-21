import { z } from "zod";
import { handler } from "@/lib/api";
import { q, q1 } from "@/lib/db";
import { createObsIngress, ingressService } from "@/lib/livekit";
import { requireMember, HttpError } from "@/lib/session";
import { KYC } from "@/lib/config";
import { isVerified } from "@/lib/kyc/store";

interface Row { ingress_id: string; kind: "rtmp" | "whip"; url: string; stream_key: string }

export const GET = handler(async () => {
  const v = await requireMember();
  const row = await q1<Row>("select ingress_id, kind, url, stream_key from ingresses where creator_id = $1", [v.userId]);
  return { ingress: row ?? null };
});

const Body = z.object({ kind: z.enum(["rtmp", "whip"]) });

/** Create (or reset) the creator's OBS stream key. */
export const POST = handler(async (req: Request) => {
  const v = await requireMember();
  if (!v.profile.is_creator) throw new HttpError(403, "Turn on creator mode first");
  if (KYC.requiredToStream && !(await isVerified(v.userId))) throw new HttpError(403, "Verify your identity before going live");
  const { kind } = Body.parse(await req.json());
  const old = await q1<Row>("select ingress_id from ingresses where creator_id = $1", [v.userId]);
  if (old) await ingressService().deleteIngress(old.ingress_id).catch(() => {});
  const info = await createObsIngress(v.userId, v.profile.display_name, kind);
  const publicUrl = (kind === "rtmp" ? process.env.PUBLIC_RTMP_URL : process.env.PUBLIC_WHIP_URL) ?? info.url;
  await q(
    `insert into ingresses (creator_id, ingress_id, kind, url, stream_key) values ($1, $2, $3, $4, $5)
     on conflict (creator_id) do update set ingress_id = $2, kind = $3, url = $4, stream_key = $5, created_at = now()`,
    [v.userId, info.ingressId, kind, publicUrl, info.streamKey],
  );
  return { ingress: { ingress_id: info.ingressId, kind, url: publicUrl, stream_key: info.streamKey } };
});
