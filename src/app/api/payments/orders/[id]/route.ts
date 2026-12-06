import { NextRequest } from "next/server";
import { rateLimit, requireApiUser } from "@/lib/api";
import {
  getOrderForUser,
  reconcilePendingOrderIfStale,
  startNewPaymentAttempt,
} from "@/lib/payments/orders";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  const { id } = await ctx.params;
  if (!rateLimit(`piti-poll:${authResult.user.id}`, 30, 60_000)) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }
  const found = await reconcilePendingOrderIfStale(id, authResult.user.id);
  if (!found) {
    return Response.json({ error: "Not found" }, { status: 404 });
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

  if (body?.action === "new_payment") {
    if (!rateLimit(`piti-order:${authResult.user.id}`, 5, 60_000)) {
      return Response.json({ error: "Too many requests" }, { status: 429 });
    }
    const result = await startNewPaymentAttempt(id, authResult.user.id);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: "status" in result ? result.status : 400 });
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