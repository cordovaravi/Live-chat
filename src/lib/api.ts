import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { InsufficientCoins, LedgerRuleError } from "./ledger";
import { HttpError } from "./session";

/** Wrap a route handler: turns known errors into clean JSON responses. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response | unknown>) {
  return async (...args: A): Promise<Response> => {
    try {
      const out = await fn(...args);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? "Invalid input" }, { status: 400 });
      if (e instanceof LedgerRuleError) return NextResponse.json({ error: e.message }, { status: 400 });
      if (e instanceof InsufficientCoins)
        return NextResponse.json({ error: "Not enough coins", balance: e.balanceCoins, code: "INSUFFICIENT_COINS" }, { status: 402 });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}
