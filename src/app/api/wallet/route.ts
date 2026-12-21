import { handler } from "@/lib/api";
import { walletCoins } from "@/lib/ledger";
import { requireMember } from "@/lib/session";

export const GET = handler(async () => {
  const v = await requireMember();
  return { coins: await walletCoins(v.userId) };
});
