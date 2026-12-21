import { z } from "zod";
import { handler } from "@/lib/api";
import { evaluate, reviewDecision } from "@/lib/kyc/store";
import { requireAdmin } from "@/lib/session";

type Ctx = { params: Promise<{ userId: string }> };
const Body = z.object({
  action: z.enum(["approve", "reject", "reopen", "recheck"]),
  note: z.string().trim().max(500).default(""),
});

/** Review queue decisions. "recheck" runs the automatic rules again (e.g. after a duplicate account was closed). */
export const POST = handler(async (req: Request, ctx: Ctx) => {
  const admin = await requireAdmin();
  const { userId } = await ctx.params;
  const b = Body.parse(await req.json());
  if (b.action === "recheck") return { status: (await evaluate(userId, admin.userId)).status };
  await reviewDecision(userId, admin.userId, b.action, b.note);
  return { ok: true };
});
