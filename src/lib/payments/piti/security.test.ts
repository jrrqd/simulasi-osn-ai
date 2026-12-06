import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user, orders, pitiPayments, webhookEvents, entitlementGrants } from "@/db/schema";
import { fulfillPaidPayment, grantOrderManually, handleRefundSucceeded } from "./fulfill";
import { userCanAccessPitiCheckout } from "./config";
import { paymentIdFromEvent } from "./events";
import { getPitiPayment } from "./client";
import { startNewPaymentAttempt } from "../orders";

process.env.USE_PGLITE = "true";
process.env.PITI_MODE = "test";
process.env.PITI_ENABLED = "true";
process.env.PITI_TEST_ALLOWED_EMAILS = "";
delete process.env.PGLITE_DATA_DIR;
delete process.env.DATABASE_URL;
delete process.env.RESEND_API_KEY;

const day = 86_400_000;
async function fixture() {
  const db = await getDb();
  const userId = randomUUID();
  const reference = randomUUID();
  const id = randomUUID();
  const expiry = new Date(Date.now() + 60 * day);
  await db.insert(user).values({
    id: userId, email: userId + "@example.com", name: "Test",
    userType: "vip", vipExpiresAt: expiry,
  });
  await db.insert(orders).values({
    id: reference, userId, productCode: "vip_30", amountIdr: 50000,
    productSnapshot: { code: "vip_30", name: "VIP", amountIdr: 50000, vipDays: 30 },
    status: "expired", guardianAckAt: new Date(),
  });
  await db.insert(pitiPayments).values({
    id, orderId: reference, attempt: 1, idempotencyKey: id, mode: "test",
    status: "expired", amount: 50000, checkoutUrl: "https://example.com/",
  });
  const payment = { id, reference, amount: 50000, mode: "test", status: "paid", paid_late: true } as const;
  const until = async () => (await db.query.user.findFirst({ where: eq(user.id, userId) }))?.vipExpiresAt?.getTime();
  return { db, userId, reference, payment, until, initial: expiry.getTime() };
}

test("late payment and concurrent refund deliveries change expiry once", async () => {
  const { db, reference, payment, until, initial } = await fixture();
  await Promise.all([fulfillPaidPayment(payment), fulfillPaidPayment(payment)]);
  assert.equal(await until(), initial + 30 * day);
  assert.equal((await db.query.orders.findFirst({ where: eq(orders.id, reference) }))?.paidLate, true);
  assert.equal((await handleRefundSucceeded(payment, "unconfirmed")).ok, false);
  assert.equal(await until(), initial + 30 * day);
  const refunded = { ...payment, status: "refunded" } as const;
  const results = await Promise.all(["one", "two"].map(id => handleRefundSucceeded(refunded, id)));
  assert.equal(results.filter(r => r.ok && !r.alreadyFulfilled).length, 1);
  assert.equal(await until(), initial);
  await fulfillPaidPayment(payment);
  assert.equal((await grantOrderManually(reference)).ok, false);
  assert.equal(await until(), initial);
  assert.equal((await db.query.orders.findFirst({ where: eq(orders.id, reference) }))?.status, "refunded");
});

test("refund arriving before a stale paid notification prevents reactivation", async () => {
  const { payment, until, initial } = await fixture();
  await handleRefundSucceeded({ ...payment, status: "refunded" }, randomUUID());
  await fulfillPaidPayment(payment);
  assert.equal(await until(), initial);
});

test("manual grants and concurrent webhooks share the same lock", async () => {
  const { db, reference, payment, until, initial } = await fixture();
  await Promise.all([grantOrderManually(reference), grantOrderManually(reference), fulfillPaidPayment(payment)]);
  assert.equal(await until(), initial + 30 * day);
  assert.equal((await db.select().from(entitlementGrants).where(eq(entitlementGrants.orderId, reference))).length, 1);
});

test("wrong binding, amount, mode and review hold cannot grant or revoke", async () => {
  const { payment, until, initial } = await fixture();
  const other = await fixture();
  for (const change of [{ id: other.payment.id }, { amount: 1 }, { mode: "live" as const }, { review_reason: "hold" }]) {
    assert.equal((await fulfillPaidPayment({ ...payment, ...change })).ok, false);
    assert.equal((await handleRefundSucceeded({ ...payment, ...change, status: "refunded" }, randomUUID())).ok, false);
  }
  assert.equal(await until(), initial);
  assert.equal(await other.until(), other.initial);
});

test("retry cannot bypass the checkout gate", async () => {
  const { userId, reference } = await fixture();
  assert.equal(userCanAccessPitiCheckout({ role: "admin", userType: "test", email: "test@example.com" }), false);
  assert.equal((await startNewPaymentAttempt(reference, userId)).ok, false);
  assert.equal((await startNewPaymentAttempt(reference, randomUUID())).ok, false);
});

test("provider responses must identify the requested payment and mode", async (t) => {
  process.env.PITI_API_KEY = randomUUID();
  for (const change of [{ mode: undefined }, { mode: "live" }, { id: "other" }]) {
    const mock = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ id: "pay", mode: "test", amount: 50000, ...change }));
    assert.equal((await getPitiPayment("pay")).ok, false);
    mock.mock.restore();
  }
  assert.equal(paymentIdFromEvent({ id: "evt", mode: "test", type: "refund.succeeded",
    data: { id: "refund", payment_id: "payment" } }), "payment");
});

test("unsigned body cannot reserve an event ID or persist payload, signed wrong mode is ignored", async () => {
  const { POST } = await import("@/app/api/payments/piti/route");
  const db = await getDb();
  const secret = randomUUID();
  process.env.PITI_API_KEY = randomUUID();
  process.env.PITI_WEBHOOK_SECRET = secret;
  const id = randomUUID();
  const raw = JSON.stringify({ id, mode: "live", type: "payment.paid", data: { id: "pay" } });
  const ts = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", secret).update(ts + "." + raw).digest("hex");
  const request = (sig: string) => new Request("https://example.com/", {
    method: "POST", headers: { "LayerbeatPay-Signature": sig }, body: raw,
  }) as Parameters<typeof POST>[0];
  assert.equal((await POST(request("bad"))).status, 400);
  const invalid = await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.signatureOk, false) });
  assert.ok(invalid);
  assert.notEqual(invalid.id, id);
  assert.deepEqual(invalid.raw, {});
  const response = await POST(request("t=" + ts + ",v1=" + digest));
  assert.equal((await response.json()).reason, "mode_mismatch");
  assert.equal((await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.id, id) }))?.signatureOk, true);
});

test("signed webhook rechecks the provider and reverses only once across different event IDs", async (t) => {
  const { POST } = await import("@/app/api/payments/piti/route");
  const { payment, until, initial } = await fixture();
  const secret = randomUUID();
  process.env.PITI_API_KEY = randomUUID();
  process.env.PITI_WEBHOOK_SECRET = secret;
  let state = "paid";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.ok(url.endsWith("/payments/" + payment.id));
    return Response.json({ ...payment, status: state });
  });
  async function deliver(type: string, id = randomUUID()) {
    const data = type === "payment.paid" ? payment : { id: "refund-" + payment.id, payment_id: payment.id };
    const raw = JSON.stringify({ id, mode: "test", type, data });
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", secret).update(ts + "." + raw).digest("hex");
    return POST(new Request("https://example.com/", {
      method: "POST", headers: { "LayerbeatPay-Signature": "t=" + ts + ",v1=" + sig }, body: raw,
    }) as Parameters<typeof POST>[0]);
  }
  const event = randomUUID();
  assert.equal((await deliver("payment.paid", event)).status, 200);
  assert.equal((await (await deliver("payment.paid", event)).json()).duplicate, true);
  assert.equal(await until(), initial + 30 * day);
  const retry = randomUUID();
  assert.equal((await deliver("refund.succeeded", retry)).status, 500);
  state = "refunded";
  assert.equal((await deliver("refund.succeeded", retry)).status, 200);
  assert.equal((await deliver("refund.succeeded")).status, 200);
  assert.equal(await until(), initial);
});

test("legacy concurrent deliveries grant once and require a valid token", async () => {
  const { POST } = await import("@/app/api/payments/trakteer/route");
  const { userId, initial, until } = await fixture();
  const token = randomUUID();
  process.env.TRAKTEER_WEBHOOK_TOKEN = token;
  const raw = JSON.stringify({
    type: "tip", price: 50000, quantity: 1, transaction_id: randomUUID(),
    supporter_message: userId + "@example.com",
  });
  const deliver = (value: string) => POST(new Request("https://example.com/", {
    method: "POST", headers: { "x-webhook-token": value }, body: raw,
  }) as Parameters<typeof POST>[0]);
  assert.equal((await deliver("wrong")).status, 401);
  const responses = await Promise.all([deliver(token), deliver(token)]);
  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  assert.equal(await until(), initial + 30 * day);
});
