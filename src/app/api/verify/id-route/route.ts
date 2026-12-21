import { z } from "zod";
import { handler } from "@/lib/api";
import { q } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { logKyc } from "@/lib/kyc/store";

const Body = z.object({ route: z.enum(["aadhaar", "alternate_id"]) });

/** Aadhaar is voluntary. A creator can choose another government photo ID instead; a person then reviews it. */
export const POST = handler(async (req: Request) => {
  const { viewer } = await requireEditableVerification();
  const { route } = Body.parse(await req.json());
  if (route === "alternate_id")
    await q(
      `update creator_verifications set id_route = 'alternate_id', aadhaar_last4 = null, aadhaar_ref_id = null, aadhaar_name = null,
         aadhaar_dob = null, aadhaar_yob = null, aadhaar_state = null, aadhaar_verified_at = null, updated_at = now() where user_id = $1`,
      [viewer.userId],
    );
  else await q("update creator_verifications set id_route = 'aadhaar', updated_at = now() where user_id = $1", [viewer.userId]);
  await logKyc(viewer.userId, "id_route", "creator", { route });
  return verificationSnapshot(viewer.userId);
});
