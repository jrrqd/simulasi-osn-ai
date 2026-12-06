import { NextRequest } from "next/server";
import { grantOrderManually } from "@/lib/payments/piti/fulfill";
import { requireApiAdmin } from "@/lib/api";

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

  const result = await grantOrderManually(orderId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ ...result, reason });
}
