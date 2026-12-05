import { createHmac, timingSafeEqual } from "node:crypto";

export const PITI_SIGNATURE_TOLERANCE_SEC = 300;

export type SignatureVerifyResult =
  | { ok: true; timestamp: number }
  | { ok: false; reason: string };

function parseSignatureHeader(header: string | null | undefined): {
  t: string;
  v1: string;
} | null {
  if (!header?.trim()) return null;
  const parts = header.split(",");
  let t = "";
  let v1 = "";
  for (const part of parts) {
    const [key, value] = part.split("=", 2);
    if (key?.trim() === "t") t = value?.trim() ?? "";
    if (key?.trim() === "v1") v1 = value?.trim() ?? "";
  }
  if (!t || !v1) return null;
  return { t, v1 };
}

/**
 * Verify LayerbeatPay-Signature: HMAC-SHA256(secret, t + "." + rawBody) hex.
 */
export function verifyPitiSignature(
  header: string | null | undefined,
  rawBody: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): SignatureVerifyResult {
  const parsed = parseSignatureHeader(header);
  if (!parsed) {
    return { ok: false, reason: "header_missing_or_malformed" };
  }
  const timestamp = Number(parsed.t);
  if (!Number.isFinite(timestamp)) {
    return { ok: false, reason: "timestamp_invalid" };
  }
  if (Math.abs(nowSec - timestamp) > PITI_SIGNATURE_TOLERANCE_SEC) {
    return { ok: false, reason: "timestamp_expired" };
  }
  if (!secret) {
    return { ok: false, reason: "secret_not_configured" };
  }

  const expected = createHmac("sha256", secret)
    .update(`${parsed.t}.${rawBody}`)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(parsed.v1, "utf8");
  if (a.length !== b.length) {
    return { ok: false, reason: "signature_mismatch" };
  }
  if (!timingSafeEqual(a, b)) {
    return { ok: false, reason: "signature_mismatch" };
  }
  return { ok: true, timestamp };
}