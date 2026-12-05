import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, pitiPayments } from "@/db/schema";
import { requireApiAdmin } from "@/lib/api";
import { getPitiPayment } from "@/lib/payments/piti/client";
import { fulfillPaidPayment } from "@/lib/payments/piti/fulfill";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orderId: string }> },
) {
  const authResult = await requireApiAdmin(req);
  if ("error" in authResult) return authResult.error;

  const { orderId } = await ctx.params;
  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const [pay] = await db
    .select()
    .from(pitiPayments)
    .where(eq(pitiPayments.orderId, orderId))
    .limit(1);
  if (!pay) {
    return Response.json({ error: "No piti payment" }, { status: 400 });
  }

  const remote = await getPitiPayment(pay.id);
  if (!remote.ok) {
    return Response.json({ error: remote.error }, { status: 502 });
  }

  if (remote.payment.status === "paid") {
    const result = await fulfillPaidPayment(remote.payment);
    return Response.json({ ok: true, result });
  }

  return Response.json({
    ok: true,
    status: remote.payment.status,
  });
}