import { NextRequest } from "next/server";
import { requireApiUser } from "@/lib/api";
import { listPaymentProducts } from "@/lib/payments/catalog";
import {
  isPitiEnabled,
  userCanAccessPitiCheckout,
} from "@/lib/payments/piti/config";
import { loadUserAccess } from "@/lib/user/load-user-access";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user } from "@/db/schema";

export async function GET(req: NextRequest) {
  const authResult = await requireApiUser(req);
  if ("error" in authResult) return authResult.error;

  const access = await loadUserAccess(authResult.user.id);
  if (!access) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const row = await db.query.user.findFirst({
    where: eq(user.id, authResult.user.id),
  });
  if (!row) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const enabled =
    isPitiEnabled() && userCanAccessPitiCheckout(row);

  return Response.json({
    enabled,
    products: enabled ? listPaymentProducts() : [],
  });
}