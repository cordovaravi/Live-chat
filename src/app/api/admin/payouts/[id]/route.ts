import { z } from "zod";
import { handler } from "@/lib/api";
import { approvePayout, failPayout } from "@/lib/payouts";
import { requireAdmin, HttpError } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ action: z.enum(["approve", "reject"]), reason: z.string().max(300).optional() });

export const POST = handler(async (req: Request, ctx: Ctx) => {
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  const b = Body.parse(await req.json());
  if (b.action === "reject") {
    await failPayout(id, b.reason ?? "Rejected by admin", "rejected");
    return { status: "rejected" };
  }
  try {
    const out = await approvePayout(id, admin.userId);
    return { status: out.status };
  } catch (e) {
    throw new HttpError(502, (e as Error).message);
  }
});
