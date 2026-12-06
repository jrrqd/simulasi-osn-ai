import { and, eq, isNull, ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "@/db";
import {
  entitlementGrants,
  orders,
  pitiPayments,
  refunds,
  user,
} from "@/db/schema";
import type { PitiPaymentRecord } from "@/lib/payments/piti/client";
import { getPitiMode } from "@/lib/payments/piti/config";
import {
  grantVipMembership,
  revokeVipDays,
} from "@/lib/user/set-user-type";
import { sendVipConfirmationEmail } from "@/lib/email/send";

export type FulfillResult =
  | { ok: true; alreadyFulfilled: boolean; orderId: string }
  | { ok: false; reason: string; permanent: boolean; orderId?: string };

export function validatePaidPaymentAgainstOrder(
  order: typeof orders.$inferSelect,
  payment: PitiPaymentRecord,
  pitiRow: typeof pitiPayments.$inferSelect | undefined,
  expectedMode: ReturnType<typeof getPitiMode>,
): { ok: true } | { ok: false; reason: string } {
  if (payment.status !== "paid") {
    return { ok: false, reason: "payment_not_paid" };
  }
  return validateBinding(order, payment, pitiRow, expectedMode);
}

function validateBinding(
  order: typeof orders.$inferSelect,
  payment: PitiPaymentRecord,
  pitiRow: typeof pitiPayments.$inferSelect | undefined,
  expectedMode: ReturnType<typeof getPitiMode>,
): { ok: true } | { ok: false; reason: string } {
  if (payment.reference !== order.id) {
    return { ok: false, reason: "reference_mismatch" };
  }
  if (payment.amount !== order.amountIdr) {
    return { ok: false, reason: "amount_mismatch" };
  }
  if (payment.mode !== expectedMode) {
    return { ok: false, reason: "mode_mismatch" };
  }
  if (!pitiRow || pitiRow.id !== payment.id || pitiRow.orderId !== order.id) {
    return { ok: false, reason: "piti_payment_unknown" };
  }
  if (pitiRow.mode !== expectedMode || pitiRow.amount !== order.amountIdr || payment.review_reason) {
    return { ok: false, reason: "payment_needs_review" };
  }
  return { ok: true };
}

export async function markOrderNeedsReview(
  orderId: string,
  reason: string,
  paymentId?: string,
): Promise<void> {
  const db = await getDb();
  await db
    .update(orders)
    .set({ status: "needs_review", updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), isNull(orders.fulfilledAt), ne(orders.status, "refunded")));
  if (paymentId) {
    await db
      .update(pitiPayments)
      .set({ reviewReason: reason, updatedAt: new Date() })
      .where(and(eq(pitiPayments.id, paymentId), eq(pitiPayments.orderId, orderId)));
  }
}

export async function fulfillPaidPayment(
  payment: PitiPaymentRecord,
): Promise<FulfillResult> {
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, payment.reference),
  });
  if (!order) {
    return { ok: false, reason: "order_not_found", permanent: true };
  }

  const pitiRow = await db.query.pitiPayments.findFirst({
    where: eq(pitiPayments.id, payment.id),
  });

  const check = validatePaidPaymentAgainstOrder(
    order,
    payment,
    pitiRow ?? undefined,
    getPitiMode(),
  );
  if (!check.ok) {
    await markOrderNeedsReview(order.id, check.reason, payment.id);
    return {
      ok: false,
      reason: check.reason,
      permanent: true,
      orderId: order.id,
    };
  }

  const vipDays = order.productSnapshot.vipDays;
  if (!vipDays || vipDays <= 0) {
    await markOrderNeedsReview(order.id, "invalid_product", payment.id);
    return {
      ok: false,
      reason: "invalid_product",
      permanent: true,
      orderId: order.id,
    };
  }

  const now = new Date();
  const paidAt = payment.paid_at ? new Date(payment.paid_at) : now;

  let alreadyFulfilled = false;
  let grantedVipExpiresAt: Date | null = null;

  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
      .for("update");
    if (!locked) {
      throw new Error("order_missing");
    }
    if (locked.fulfilledAt || locked.status === "refunded" || locked.status === "cancelled") {
      alreadyFulfilled = true;
      return;
    }

    const vipGrant = await grantVipMembership(locked.userId, vipDays, now, {
      db: tx,
      lockUser: true,
    });
    if (!vipGrant.ok) {
      throw new Error(vipGrant.error);
    }
    grantedVipExpiresAt = vipGrant.vipExpiresAt;

    const grantId = nanoid();
    const endsAt = vipGrant.vipExpiresAt;
    await tx
      .insert(entitlementGrants)
      .values({
        id: grantId,
        userId: locked.userId,
        orderId: locked.id,
        kind: "vip_days",
        amount: vipDays,
        startsAt: now,
        endsAt,
        source: "piti",
      });

    await tx
      .update(orders)
      .set({
        status: "paid",
        paidAt,
        paidLate: payment.paid_late ?? false,
        fulfilledAt: now,
        updatedAt: now,
      })
      .where(eq(orders.id, locked.id));

    await tx
      .update(pitiPayments)
      .set({
        status: payment.status,
        paidAt,
        paidLate: payment.paid_late ?? false,
        fee: payment.fee ?? null,
        net: payment.net ?? null,
        updatedAt: now,
      })
      .where(eq(pitiPayments.id, payment.id));
  });

  if (alreadyFulfilled) {
    return { ok: true, alreadyFulfilled: true, orderId: order.id };
  }

  if (grantedVipExpiresAt) {
    const userRow = await db.query.user.findFirst({
      where: eq(user.id, order.userId),
    });
    if (userRow) {
      void sendVipConfirmationEmail({
        to: order.payerEmail ?? userRow.email,
        name: userRow.name,
        vipExpiresAt: grantedVipExpiresAt,
        productName: order.productSnapshot.name,
        amountIdr: order.amountIdr,
      });
    }
  }

  return { ok: true, alreadyFulfilled: false, orderId: order.id };
}

export async function handleRefundSucceeded(
  payment: PitiPaymentRecord,
  refundId: string,
): Promise<FulfillResult> {
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, payment.reference),
  });
  if (!order) {
    return { ok: false, reason: "order_not_found", permanent: true };
  }

  const pay = await db.query.pitiPayments.findFirst({
    where: eq(pitiPayments.id, payment.id),
  });
  const check = validateBinding(order, payment, pay, getPitiMode());
  if (!check.ok) {
    return { ok: false, reason: check.reason, permanent: true, orderId: order.id };
  }
  if (payment.status !== "refunded") {
    return { ok: false, reason: "refund_not_confirmed", permanent: false, orderId: order.id };
  }
  return db.transaction(async (tx): Promise<FulfillResult> => {
    const [locked] = await tx.select().from(orders)
      .where(eq(orders.id, order.id)).for("update");
    if (!locked) throw new Error("order_missing");
    if (locked.status === "refunded") {
      return { ok: true, alreadyFulfilled: true, orderId: order.id };
    }
    // A refund for another payment attempt must not reverse the paid attempt.
    const [paid] = await tx.select().from(pitiPayments).where(and(
      eq(pitiPayments.orderId, order.id), eq(pitiPayments.status, "paid"),
      ne(pitiPayments.id, payment.id),
    )).limit(1);
    if (paid) return { ok: false, reason: "different_paid_attempt", permanent: true, orderId: order.id };

    const now = new Date();
    const [grant] = await tx.update(entitlementGrants)
      .set({ reversedAt: now, reversalReason: "refund_succeeded" })
      .where(and(eq(entitlementGrants.orderId, order.id),
        eq(entitlementGrants.kind, "vip_days"), isNull(entitlementGrants.reversedAt)))
      .returning();
    if (grant) {
      const result = await revokeVipDays(locked.userId, grant.amount, now, tx);
      if (!result.ok) throw new Error(result.error);
    }
    await tx.insert(refunds).values({
      id: refundId, orderId: order.id, amount: payment.amount, status: "succeeded",
    });
    await tx.update(pitiPayments).set({ status: "refunded", updatedAt: now })
      .where(eq(pitiPayments.id, payment.id));
    await tx.update(orders).set({ status: "refunded", updatedAt: now })
      .where(eq(orders.id, order.id));
    return { ok: true, alreadyFulfilled: false, orderId: order.id };
  });
}

export async function grantOrderManually(orderId: string) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) return { ok: false, status: 404, error: "Order tidak ditemukan" } as const;
    if (order.fulfilledAt || ["paid", "refunded", "cancelled"].includes(order.status)) {
      return { ok: false, status: 409, error: "Order sudah selesai" } as const;
    }
    const now = new Date();
    const days = order.productSnapshot.vipDays;
    const grant = await grantVipMembership(order.userId, days, now, { db: tx, lockUser: true });
    if (!grant.ok) return { ok: false, status: 409, error: grant.error } as const;
    await tx.insert(entitlementGrants).values({
      id: nanoid(), userId: order.userId, orderId, kind: "vip_days", amount: days,
      startsAt: now, endsAt: grant.vipExpiresAt, source: "admin",
    });
    await tx.update(orders).set({
      status: "paid", fulfilledAt: now, paidAt: now, updatedAt: now,
    }).where(eq(orders.id, orderId));
    return { ok: true, grant } as const;
  });
}
