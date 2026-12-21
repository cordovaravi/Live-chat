import { NextResponse } from "next/server";
import { q1 } from "@/lib/db";

const RESERVED = new Set(["admin", "api", "studio", "wallet", "settings", "support", "livechat", "cityevening", "city_evening", "official", "help", "games", "categories", "cookies", "c"]);

export async function GET(req: Request) {
  const h = (new URL(req.url).searchParams.get("h") ?? "").toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(h)) return NextResponse.json({ available: false, reason: "3 to 24 letters, numbers or _" });
  if (RESERVED.has(h)) return NextResponse.json({ available: false, reason: "That handle is reserved" });
  const taken = await q1("select 1 from profiles where handle = $1", [h]);
  return NextResponse.json({ available: !taken, reason: taken ? "Already taken" : undefined });
}
