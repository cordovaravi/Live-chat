import { createHash } from "node:crypto";
import { handler } from "@/lib/api";
import { encryptBytes } from "@/lib/crypto";
import { q, tx } from "@/lib/db";
import { requireEditableVerification, verificationSnapshot } from "@/lib/kyc/guard";
import { logKyc } from "@/lib/kyc/store";
import { MAX_DOC_BYTES, sniffMime } from "@/lib/kyc/validate";
import { HttpError } from "@/lib/session";

const KINDS = ["pan_card", "alternate_id"] as const;

/** Upload a PAN card photo (or another government ID). Encrypted before it touches the database. */
export const POST = handler(async (req: Request) => {
  const { viewer } = await requireEditableVerification();
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_DOC_BYTES + 64 * 1024) throw new HttpError(413, "File is too big (max 5 MB)");
  const form = await req.formData().catch(() => null);
  if (!form) throw new HttpError(400, "Send the file as a form upload");
  const kind = String(form.get("kind") ?? "");
  if (!(KINDS as readonly string[]).includes(kind)) throw new HttpError(400, "Unknown document type");
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) throw new HttpError(400, "Choose a file");
  if (file.size > MAX_DOC_BYTES) throw new HttpError(413, "File is too big (max 5 MB)");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf.subarray(0, 16));
  if (!mime) throw new HttpError(415, "Upload a JPG, PNG, WebP or PDF");
  if (buf.length < 2048) throw new HttpError(400, "This file is too small to be a readable photo of the document");
  const sha256 = createHash("sha256").update(buf).digest("hex");
  await tx(async (c) => {
    await c.query("delete from kyc_documents where user_id = $1 and kind = $2", [viewer.userId, kind]);
    await c.query(
      "insert into kyc_documents (user_id, kind, mime, size_bytes, sha256, content_encrypted) values ($1, $2, $3, $4, $5, $6)",
      [viewer.userId, kind, mime, buf.length, sha256, encryptBytes(buf)],
    );
  });
  await logKyc(viewer.userId, "document", "creator", { kind, mime, size: buf.length });
  return verificationSnapshot(viewer.userId);
});

export const DELETE = handler(async (req: Request) => {
  const { viewer } = await requireEditableVerification();
  const kind = new URL(req.url).searchParams.get("kind") ?? "";
  await q("delete from kyc_documents where user_id = $1 and kind = $2", [viewer.userId, kind]);
  return verificationSnapshot(viewer.userId);
});
