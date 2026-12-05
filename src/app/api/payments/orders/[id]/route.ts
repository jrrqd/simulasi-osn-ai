import { NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api";
import {
  getOrderForUser,
  reconcilePendingOrderIfStale,
  startNewPaymentAttempt,
} from "@/lib/payments/orders";
import { fulfillPaidPayment } from "@/lib/payments/piti/fulfill";
import { getPitiPayment } from "@/lib/payments/piti/client";
import { pitiPaymentsConfigured } from "@/lib/payments/piti/config";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  const { id } = await ctx.params;
  const found = await reconcilePendingOrderIfStale(id, authResult.user.id);
  if (!found) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  if (
    found.order.status === "pending" &&
    found.payment &&
    pitiPaymentsConfigured()
  ) {
    const remote = await getPitiPayment(found.payment.id);
    if (
      remote.ok &&
      remote.payment.status === "paid" &&
      found.order.status === "pending"
    ) {
      await fulfillPaidPayment(remote.payment);
      const refreshed = await getOrderForUser(id, authResult.user.id);
      if (refreshed) {
        return formatOrderResponse(refreshed);
      }
    }
  }

  return formatOrderResponse(found);
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  const { id } = await ctx.params;
  let body: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body.action === "new_payment") {
    const result = await startNewPaymentAttempt(id, authResult.user.id);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: 400 });
    }
    return Response.json({
      checkoutUrl: result.checkoutUrl,
      expiresAt: result.expiresAt,
    });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}

function formatOrderResponse(found: NonNullable<
  Awaited<ReturnType<typeof getOrderForUser>>
>) {
  return Response.json({
    order: {
      id: found.order.id,
      productCode: found.order.productCode,
      productName: found.order.productSnapshot.name,
      amountIdr: found.order.amountIdr,
      status: found.order.status,
      paidAt: found.order.paidAt?.toISOString() ?? null,
      paidLate: found.order.paidLate,
      fulfilledAt: found.order.fulfilledAt?.toISOString() ?? null,
      createdAt: found.order.createdAt.toISOString(),
    },
    payment: found.payment
      ? {
          id: found.payment.id,
          checkoutUrl: found.payment.checkoutUrl,
          status: found.payment.status,
          expiresAt: found.payment.expiresAt?.toISOString() ?? null,
        }
      : null,
  });
}