import { eq } from "drizzle-orm";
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
  if (payment.reference !== order.id) {
    return { ok: false, reason: "reference_mismatch" };
  }
  if (payment.amount !== order.amountIdr) {
    return { ok: false, reason: "amount_mismatch" };
  }
  if (payment.mode !== expectedMode) {
    return { ok: false, reason: "mode_mismatch" };
  }
  if (!pitiRow || pitiRow.id !== payment.id) {
    return { ok: false, reason: "piti_payment_unknown" };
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
    .where(eq(orders.id, orderId));
  if (paymentId) {
    await db
      .update(pitiPayments)
      .set({ reviewReason: reason, updatedAt: new Date() })
      .where(eq(pitiPayments.id, paymentId));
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
    if (locked.fulfilledAt) {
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
      })
      .onConflictDoNothing({
        target: [entitlementGrants.orderId, entitlementGrants.kind],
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

  const grant = await db.query.entitlementGrants.findFirst({
    where: eq(entitlementGrants.orderId, order.id),
  });
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({ status: "refunded", updatedAt: now })
      .where(eq(orders.id, order.id));
    await tx
      .insert(refunds)
      .values({
        id: refundId,
        orderId: order.id,
        amount: payment.amount,
        status: "succeeded",
      })
      .onConflictDoNothing();
    if (grant && !grant.reversedAt) {
      await tx
        .update(entitlementGrants)
        .set({
          reversedAt: now,
          reversalReason: "refund_succeeded",
        })
        .where(eq(entitlementGrants.id, grant.id));
    }
  });

  if (grant && grant.kind === "vip_days") {
    await revokeVipDays(order.userId, grant.amount, now);
  }

  return { ok: true, alreadyFulfilled: false, orderId: order.id };
}