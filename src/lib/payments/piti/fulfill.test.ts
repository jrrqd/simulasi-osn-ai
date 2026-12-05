import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  validatePaidPaymentAgainstOrder,
} from "@/lib/payments/piti/fulfill";

test("validatePaidPaymentAgainstOrder catches amount mismatch", () => {
  const order = {
    id: "ord1",
    amountIdr: 50_000,
    productSnapshot: { code: "vip_30", name: "VIP", amountIdr: 50_000, vipDays: 30 },
  } as const;
  const payment = {
    id: "pay_1",
    status: "paid" as const,
    amount: 49_000,
    reference: "ord1",
    mode: "test" as const,
  };
  const pitiRow = {
    id: "pay_1",
    orderId: "ord1",
  } as const;
  const res = validatePaidPaymentAgainstOrder(
    order as never,
    payment,
    pitiRow as never,
    "test",
  );
  assert.equal(res.ok, false);
});

test("grantVipMembership extends from active vipExpiresAt", async () => {
  process.env.USE_PGLITE = "true";
  delete process.env.DATABASE_URL;
  const g = globalThis as typeof globalThis & {
    __osnaiDb?: unknown;
    __osnaiDbInit?: unknown;
  };
  g.__osnaiDb = undefined;
  g.__osnaiDbInit = undefined;

  const { getDb } = await import("@/db");
  const { user, orders, pitiPayments } = await import("@/db/schema");
  const { fulfillPaidPayment } = await import("@/lib/payments/piti/fulfill");

  const db = await getDb();
  const userId = nanoid();
  const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  await db.insert(user).values({
    id: userId,
    name: "Tes",
    email: `test-${nanoid(6)}@example.com`,
    userType: "vip",
    vipExpiresAt: future,
  });

  const orderId = nanoid();
  await db.insert(orders).values({
    id: orderId,
    userId,
    productCode: "vip_30",
    productSnapshot: {
      code: "vip_30",
      name: "VIP 30 hari",
      amountIdr: 50_000,
      vipDays: 30,
    },
    amountIdr: 50_000,
    status: "pending",
  });
  await db.insert(pitiPayments).values({
    id: "pay_test_1",
    orderId,
    attempt: 1,
    idempotencyKey: `osn:${orderId}:1`,
    mode: "test",
    status: "pending",
    amount: 50_000,
    checkoutUrl: "https://pay.piti.id/pay/pay_test_1",
  });

  const payment = {
    id: "pay_test_1",
    status: "paid" as const,
    amount: 50_000,
    reference: orderId,
    mode: "test" as const,
    paid_late: true,
  };

  const first = await fulfillPaidPayment(payment);
  assert.equal(first.ok, true);
  const second = await fulfillPaidPayment(payment);
  assert.equal(second.ok, true);
  if (second.ok) assert.equal(second.alreadyFulfilled, true);

  const row = await db.query.user.findFirst({
    where: eq(user.id, userId),
  });
  assert.ok(row?.vipExpiresAt);
  const expectedMin = future.getTime() + 29 * 24 * 60 * 60 * 1000;
  assert.ok(row.vipExpiresAt.getTime() >= expectedMin);
});

test("fulfill unknown order is permanent failure", async () => {
  process.env.USE_PGLITE = "true";
  delete process.env.DATABASE_URL;
  const g = globalThis as typeof globalThis & {
    __osnaiDb?: unknown;
    __osnaiDbInit?: unknown;
  };
  g.__osnaiDb = undefined;
  g.__osnaiDbInit = undefined;
  const { fulfillPaidPayment } = await import("@/lib/payments/piti/fulfill");
  const result = await fulfillPaidPayment({
    id: "pay_x",
    status: "paid",
    amount: 50_000,
    reference: "missing-order",
    mode: "test",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, "order_not_found");
});