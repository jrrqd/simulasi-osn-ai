import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "@/db";
import { entitlementGrants, orders } from "@/db/schema";
import { requireApiAdmin } from "@/lib/api";
import { grantVipMembership } from "@/lib/user/set-user-type";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orderId: string }> },
) {
  const authResult = await requireApiAdmin(req);
  if ("error" in authResult) return authResult.error;

  const { orderId } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const reason =
    typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 4) {
    return Response.json({ error: "Alasan wajib diisi" }, { status: 400 });
  }

  const db = await getDb();
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const vipDays = order.productSnapshot.vipDays;
  const now = new Date();
  await db
    .insert(entitlementGrants)
    .values({
      id: nanoid(),
      userId: order.userId,
      orderId: order.id,
      kind: "vip_days",
      amount: vipDays,
      startsAt: now,
      endsAt: new Date(now.getTime() + vipDays * 24 * 60 * 60 * 1000),
      source: "admin",
    })
    .onConflictDoNothing({
      target: [entitlementGrants.orderId, entitlementGrants.kind],
    });

  const granted = await grantVipMembership(order.userId, vipDays, now);
  await db
    .update(orders)
    .set({
      status: "paid",
      fulfilledAt: now,
      paidAt: now,
      updatedAt: now,
    })
    .where(eq(orders.id, orderId));

  return Response.json({
    ok: true,
    reason,
    grant: granted,
  });
}