import { fulfillPaidPayment } from "@/lib/payments/piti/fulfill";
import { and, desc, eq, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "@/db";
import { orders, pitiPayments, user } from "@/db/schema";
import {
  getPaymentProduct,
  type PaymentProduct,
} from "@/lib/payments/catalog";
import {
  createPitiPayment,
  getPitiPayment,
} from "@/lib/payments/piti/client";
import {
  getPitiMode,
  userCanAccessPitiCheckout,
  isPitiEnabled,
  PITI_PAYMENT_EXPIRES_SEC,
  pitiPaymentsConfigured,
  pitiReturnUrl,
} from "@/lib/payments/piti/config";

export type CreateOrderInput = {
  userId: string;
  productCode: string;
  guardianAcknowledged: boolean;
  payerName?: string;
  payerEmail?: string;
  payerPhone?: string;
};

export type CreateOrderResult =
  | {
      ok: true;
      orderId: string;
      checkoutUrl: string;
      expiresAt: string | null;
      product: PaymentProduct;
      status: string;
      reused: boolean;
    }
  | { ok: false; error: string; status?: number };

function idempotencyKey(orderId: string, attempt: number) {
  return `osn:${orderId}:${attempt}`;
}

async function latestOpenOrder(
  userId: string,
  productCode: string,
  now: Date,
) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.productCode, productCode),
        eq(orders.status, "pending"),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(3);

  for (const row of rows) {
    const [pay] = await db
      .select()
      .from(pitiPayments)
      .where(eq(pitiPayments.orderId, row.id))
      .orderBy(desc(pitiPayments.attempt))
      .limit(1);
    if (pay?.mode === getPitiMode() && pay.expiresAt && pay.expiresAt.getTime() > now.getTime()) {
      return { order: row, payment: pay };
    }
  }
  return null;
}

export async function createCheckoutOrder(
  input: CreateOrderInput,
): Promise<CreateOrderResult> {
  if (!isPitiEnabled() || !pitiPaymentsConfigured()) {
    return { ok: false, error: "Pembayaran belum tersedia", status: 503 };
  }
  if (!input.guardianAcknowledged) {
    return {
      ok: false,
      error: "Konfirmasi persetujuan wali diperlukan",
      status: 400,
    };
  }

  const product = getPaymentProduct(input.productCode);
  if (!product) {
    return { ok: false, error: "Produk tidak dikenal", status: 400 };
  }

  const db = await getDb();
  const account = await db.query.user.findFirst({
    where: eq(user.id, input.userId),
  });
  if (!account) {
    return { ok: false, error: "User tidak ditemukan", status: 404 };
  }

  if (!userCanAccessPitiCheckout(account)) return { ok: false, error: "Forbidden", status: 403 };
  const now = new Date();
  const existing = await latestOpenOrder(
    input.userId,
    product.code,
    now,
  );
  if (existing?.payment.checkoutUrl) {
    return {
      ok: true,
      orderId: existing.order.id,
      checkoutUrl: existing.payment.checkoutUrl,
      expiresAt: existing.payment.expiresAt?.toISOString() ?? null,
      product,
      status: existing.order.status,
      reused: true,
    };
  }

  const orderId = nanoid();
  const attempt = 1;
  const customerEmail =
    input.payerEmail?.trim() || account.email;
  const customerName = input.payerName?.trim() || account.name;

  await db.insert(orders).values({
    id: orderId,
    userId: input.userId,
    productCode: product.code,
    productSnapshot: {
      code: product.code,
      name: product.name,
      amountIdr: product.amountIdr,
      vipDays: product.vipDays,
    },
    amountIdr: product.amountIdr,
    status: "created",
    payerName: input.payerName?.trim() || null,
    payerEmail: input.payerEmail?.trim() || null,
    payerPhone: input.payerPhone?.trim() || null,
    guardianAckAt: now,
    project: "osn-ai",
  });

  const pitiResult = await createPitiPayment({
    amount: product.amountIdr,
    reference: orderId,
    description: `Simulasi OSN AI — ${product.name}`,
    customer: { name: customerName, email: customerEmail, phone: input.payerPhone },
    metadata: { project: "osn-ai", order_id: orderId },
    returnUrl: pitiReturnUrl(orderId),
    expiresInSec: PITI_PAYMENT_EXPIRES_SEC,
    idempotencyKey: idempotencyKey(orderId, attempt),
  });

  if (!pitiResult.ok) {
    return {
      ok: false,
      error: "Gagal membuat tagihan. Coba lagi dalam beberapa saat.",
      status: pitiResult.status >= 500 ? 503 : 502,
    };
  }

  const { payment, raw } = pitiResult;
  const expiresAt = payment.expires_at
    ? new Date(payment.expires_at)
    : new Date(now.getTime() + PITI_PAYMENT_EXPIRES_SEC * 1000);

  await db.insert(pitiPayments).values({
    id: payment.id,
    orderId,
    attempt,
    idempotencyKey: idempotencyKey(orderId, attempt),
    mode: payment.mode ?? getPitiMode(),
    method: payment.method ?? null,
    status: payment.status,
    amount: payment.amount,
    fee: payment.fee ?? null,
    net: payment.net ?? null,
    checkoutUrl: payment.checkout_url!,
    expiresAt,
    paidLate: payment.paid_late ?? false,
    raw,
  });

  await db
    .update(orders)
    .set({ status: "pending", updatedAt: now })
    .where(and(eq(orders.id, orderId), eq(orders.status, "created"), isNull(orders.fulfilledAt)));

  return {
    ok: true,
    orderId,
    checkoutUrl: payment.checkout_url!,
    expiresAt: expiresAt.toISOString(),
    product,
    status: "pending",
    reused: false,
  };
}

export async function listOrdersForUser(userId: string, limit = 20) {
  const db = await getDb();
  return db
    .select({
      id: orders.id,
      productCode: orders.productCode,
      productName: orders.productSnapshot,
      amountIdr: orders.amountIdr,
      status: orders.status,
      paidAt: orders.paidAt,
      paidLate: orders.paidLate,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
}

export async function getOrderForUser(orderId: string, userId: string) {
  const db = await getDb();
  const row = await db.query.orders.findFirst({
    where: and(eq(orders.id, orderId), eq(orders.userId, userId)),
  });
  if (!row) return null;
  const [payment] = await db
    .select()
    .from(pitiPayments)
    .where(eq(pitiPayments.orderId, orderId))
    .orderBy(desc(pitiPayments.attempt))
    .limit(1);
  return { order: row, payment };
}

export async function reconcilePendingOrderIfStale(
  orderId: string,
  userId: string,
) {
  const found = await getOrderForUser(orderId, userId);
  if (!found?.payment || found.order.status !== "pending") {
    return found;
  }
  if (!pitiPaymentsConfigured() || found.payment.mode !== getPitiMode() ||
      Date.now() - found.payment.updatedAt.getTime() < 30_000) return found;
  const remote = await getPitiPayment(found.payment.id);
  if (!remote.ok || remote.payment.reference !== orderId ||
      remote.payment.amount !== found.order.amountIdr) return found;
  if (remote.payment.status === "paid") {
    await fulfillPaidPayment(remote.payment);
  } else if (["pending", "expired", "failed"].includes(remote.payment.status)) {
    const db = await getDb();
    const now = new Date();
    await db.transaction(async (tx) => {
      const [current] = await tx.update(orders)
        .set({ status: remote.payment.status, updatedAt: now })
        .where(and(eq(orders.id, orderId), eq(orders.status, "pending"),
          eq(orders.updatedAt, found.order.updatedAt), isNull(orders.fulfilledAt)))
        .returning();
      if (current) await tx.update(pitiPayments)
        .set({ status: remote.payment.status, updatedAt: now })
        .where(eq(pitiPayments.id, found.payment!.id));
    });
  }
  return getOrderForUser(orderId, userId);
}

export async function startNewPaymentAttempt(orderId: string, userId: string) {
  const db = await getDb();
  const row = await db.query.orders.findFirst({
    where: and(eq(orders.id, orderId), eq(orders.userId, userId)),
  });
  if (!row) return { ok: false as const, error: "Order tidak ditemukan" };
  if (row.fulfilledAt || !row.guardianAckAt || (row.status !== "expired" && row.status !== "failed")) {
    return { ok: false as const, error: "Order masih aktif" };
  }

  const [lastPay] = await db
    .select()
    .from(pitiPayments)
    .where(eq(pitiPayments.orderId, orderId))
    .orderBy(desc(pitiPayments.attempt))
    .limit(1);
  const attempt = (lastPay?.attempt ?? 0) + 1;
  const product = row.productSnapshot;
  const account = await db.query.user.findFirst({
    where: eq(user.id, userId),
  });
  if (!account || !userCanAccessPitiCheckout(account) || !pitiPaymentsConfigured() ||
      lastPay?.mode !== getPitiMode()) {
    return { ok: false as const, error: "Forbidden", status: 403 };
  }

  const pitiResult = await createPitiPayment({
    amount: row.amountIdr,
    reference: orderId,
    description: `Simulasi OSN AI — ${product.name}`,
    customer: {
      name: row.payerName || account.name,
      email: row.payerEmail || account.email,
      phone: row.payerPhone ?? undefined,
    },
    metadata: { project: "osn-ai", order_id: orderId },
    returnUrl: pitiReturnUrl(orderId),
    expiresInSec: PITI_PAYMENT_EXPIRES_SEC,
    idempotencyKey: idempotencyKey(orderId, attempt),
  });
  if (!pitiResult.ok) {
    return { ok: false as const, error: "Gagal membuat tagihan baru" };
  }

  const { payment, raw } = pitiResult;
  const expiresAt = payment.expires_at
    ? new Date(payment.expires_at)
  : new Date(Date.now() + PITI_PAYMENT_EXPIRES_SEC * 1000);

  await db.insert(pitiPayments).values({
    id: payment.id,
    orderId,
    attempt,
    idempotencyKey: idempotencyKey(orderId, attempt),
    mode: payment.mode,
    method: payment.method ?? null,
    status: payment.status,
    amount: payment.amount,
    fee: payment.fee ?? null,
    net: payment.net ?? null,
    checkoutUrl: payment.checkout_url!,
    expiresAt,
    raw,
  });
  const [changed] = await db.update(orders)
    .set({ status: "pending", updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.status, row.status), isNull(orders.fulfilledAt)))
    .returning();
  if (!changed) return { ok: false as const, error: "Status order berubah", status: 409 };

  return {
    ok: true as const,
    checkoutUrl: payment.checkout_url!,
    expiresAt: expiresAt.toISOString(),
  };
}