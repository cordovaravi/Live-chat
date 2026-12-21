import { decryptBytes } from "@/lib/crypto";
import { q1 } from "@/lib/db";
import { logKyc } from "@/lib/kyc/store";
import { getViewer } from "@/lib/session";

type Ctx = { params: Promise<{ userId: string; docId: string }> };

/** Admins only: shows one decrypted document. Every view is logged. Never cached. */
export async function GET(_req: Request, ctx: Ctx) {
  const v = await getViewer();
  if (v?.profile?.role !== "admin") return new Response("Forbidden", { status: 403 });
  const { userId, docId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(docId)) return new Response("Not found", { status: 404 });
  const d = await q1<{ mime: string; content_encrypted: Buffer; kind: string }>(
    "select mime, content_encrypted, kind from kyc_documents where id = $1 and user_id = $2",
    [docId, userId],
  );
  if (!d) return new Response("Not found", { status: 404 });
  await logKyc(userId, "document_viewed", v.userId, { docId, kind: d.kind });
  return new Response(new Uint8Array(decryptBytes(d.content_encrypted)), {
    headers: {
      "Content-Type": d.mime,
      "Cache-Control": "no-store, private",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
