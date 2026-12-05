import { NextRequest } from "next/server";
import { requireApiUser, rateLimit } from "@/lib/api";
import {
  createCheckoutOrder,
  listOrdersForUser,
} from "@/lib/payments/orders";
import { loadUserAccess } from "@/lib/user/load-user-access";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user } from "@/db/schema";
import { userCanAccessPitiCheckout } from "@/lib/payments/piti/config";

export async function GET(req: NextRequest) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  const orders = await listOrdersForUser(authResult.user.id);
  return Response.json({
    orders: orders.map((o) => ({
      id: o.id,
      productCode: o.productCode,
      productName: o.productName?.name ?? o.productCode,
      amountIdr: o.amountIdr,
      status: o.status,
      paidAt: o.paidAt?.toISOString() ?? null,
      paidLate: o.paidLate,
      createdAt: o.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  if (
    !rateLimit(`piti-order:${authResult.user.id}`, 5, 60_000)
  ) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }

  const access = await loadUserAccess(authResult.user.id);
  if (!access || access.isAdmin) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const row = await db.query.user.findFirst({
    where: eq(user.id, authResult.user.id),
  });
  if (!row || !userCanAccessPitiCheckout(row)) {
    return Response.json(
      { error: "Pembayaran belum tersedia untuk akun ini" },
      { status: 403 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const productCode =
    typeof body.productCode === "string" ? body.productCode : "";
  const guardianAcknowledged = body.guardianAcknowledged === true;
  const payerEmail =
    typeof body.payerEmail === "string" ? body.payerEmail : undefined;
  const payerName =
    typeof body.payerName === "string" ? body.payerName : undefined;
  const payerPhone =
    typeof body.payerPhone === "string" ? body.payerPhone : undefined;

  const result = await createCheckoutOrder({
    userId: authResult.user.id,
    productCode,
    guardianAcknowledged,
    payerEmail,
    payerName,
    payerPhone,
  });

  if (!result.ok) {
    return Response.json(
      { error: result.error },
      { status: result.status ?? 400 },
    );
  }

  return Response.json({
    orderId: result.orderId,
    checkoutUrl: result.checkoutUrl,
    expiresAt: result.expiresAt,
    status: result.status,
    product: result.product,
    reused: result.reused,
  });
}