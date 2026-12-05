import { NextRequest } from "next/server";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { orders, pitiPayments, user } from "@/db/schema";
import { requireApiAdmin } from "@/lib/api";

export async function GET(req: NextRequest) {
  const authResult = await requireApiAdmin(req);
  if ("error" in authResult) return authResult.error;

  const status = req.nextUrl.searchParams.get("status")?.trim();
  const from = req.nextUrl.searchParams.get("from")?.trim();
  const to = req.nextUrl.searchParams.get("to")?.trim();
  const format = req.nextUrl.searchParams.get("format")?.trim();

  const db = await getDb();
  const conditions = [];
  if (status) conditions.push(eq(orders.status, status));
  if (from) conditions.push(gte(orders.createdAt, new Date(from)));
  if (to) conditions.push(lte(orders.createdAt, new Date(to)));

  const rows = await db
    .select({
      id: orders.id,
      userId: orders.userId,
      email: user.email,
      name: user.name,
      productCode: orders.productCode,
      productName: orders.productSnapshot,
      amountIdr: orders.amountIdr,
      status: orders.status,
      paidAt: orders.paidAt,
      paidLate: orders.paidLate,
      fulfilledAt: orders.fulfilledAt,
      createdAt: orders.createdAt,
      payerEmail: orders.payerEmail,
      project: orders.project,
    })
    .from(orders)
    .innerJoin(user, eq(orders.userId, user.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(orders.createdAt))
    .limit(500);

  const orderIds = rows.map((r) => r.id);
  const payRows =
    orderIds.length === 0
      ? []
      : await db
          .select()
          .from(pitiPayments)
          .where(inArray(pitiPayments.orderId, orderIds));
  const payByOrder = new Map(payRows.map((p) => [p.orderId, p]));

  const items = rows.map((r) => {
    const pay = payByOrder.get(r.id);
    return {
      ...r,
      productName: r.productName?.name ?? r.productCode,
      createdAt: r.createdAt.toISOString(),
      paidAt: r.paidAt?.toISOString() ?? null,
      fulfilledAt: r.fulfilledAt?.toISOString() ?? null,
      pitiPaymentId: pay?.id ?? null,
      pitiFee: pay?.fee ?? null,
      pitiNet: pay?.net ?? null,
      reviewReason: pay?.reviewReason ?? null,
    };
  });

  if (format === "csv") {
    const header =
      "order_id,email,product,amount_idr,status,paid_at,project,piti_fee,piti_net,paid_late";
    const lines = items.map((i) =>
      [
        i.id,
        i.email,
        i.productName,
        i.amountIdr,
        i.status,
        i.paidAt ?? "",
        i.project,
        i.pitiFee ?? "",
        i.pitiNet ?? "",
        i.paidLate,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(","),
    );
    return new Response([header, ...lines].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="orders-piti.csv"',
      },
    });
  }

  return Response.json({ orders: items });
}