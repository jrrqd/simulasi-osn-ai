import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import {
  PITI_SIGNATURE_TOLERANCE_SEC,
  verifyPitiSignature,
} from "@/lib/payments/piti/signature";

const secret = "whsec_test_only";

function sign(body: string, t: number) {
  const v1 = createHmac("sha256", secret)
    .update(`${t}.${body}`)
    .digest("hex");
  return `t=${t},v1=${v1}`;
}

test("signature valid", () => {
  const raw = '{"id":"evt_1","type":"payment.paid"}';
  const now = 1_700_000_000;
  const result = verifyPitiSignature(sign(raw, now), raw, secret, now);
  assert.equal(result.ok, true);
});

test("signature expired timestamp", () => {
  const raw = "{}";
  const now = 1_700_000_000;
  const old = now - PITI_SIGNATURE_TOLERANCE_SEC - 1;
  const result = verifyPitiSignature(sign(raw, old), raw, secret, now);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "timestamp_expired");
});

test("signature wrong v1", () => {
  const raw = '{"a":1}';
  const now = 1000;
  const result = verifyPitiSignature(
    `t=${now},v1=deadbeef`,
    raw,
    secret,
    now,
  );
  assert.equal(result.ok, false);
});

test("signature body tampered", () => {
  const raw = '{"amount":50000}';
  const now = 2000;
  const header = sign(raw, now);
  const result = verifyPitiSignature(header, '{"amount":1}', secret, now);
  assert.equal(result.ok, false);
});

test("signature header missing", () => {
  const result = verifyPitiSignature(null, "{}", secret, 1);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "header_missing_or_malformed");
});