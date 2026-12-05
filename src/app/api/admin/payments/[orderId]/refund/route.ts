import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pitiPayments } from "@/db/schema";
import { requireApiAdmin } from "@/lib/api";
import { createPitiRefund } from "@/lib/payments/piti/client";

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
  const [pay] = await db
    .select()
    .from(pitiPayments)
    .where(eq(pitiPayments.orderId, orderId))
    .limit(1);
  if (!pay) {
    return Response.json({ error: "No piti payment" }, { status: 400 });
  }

  const result = await createPitiRefund({
    paymentId: pay.id,
    reason,
    idempotencyKey: `osn-refund:${orderId}:${Date.now()}`,
  });
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return Response.json({ ok: true, refund: result.refund });
}