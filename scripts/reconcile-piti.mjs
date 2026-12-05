#!/usr/bin/env node
/**
 * Poll pending piti orders and refresh status from piti API.
 * Intended for systemd timer (every 15 minutes) on the VPS.
 */
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const apiKey = process.env.PITI_API_KEY?.trim();
const apiBase =
  process.env.PITI_API_BASE?.trim().replace(/\/$/, "") ||
  "https://pay.piti.id/v1";

if (!databaseUrl || !apiKey) {
  console.error("[reconcile-piti] DATABASE_URL and PITI_API_KEY required");
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 3 });

async function fetchPayment(id) {
  const res = await fetch(`${apiBase}/payments/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (!res.ok) return null;
  return res.json();
}

const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
const reconcileUrl = appUrl
  ? `${appUrl}/api/admin/payments`
  : "http://127.0.0.1:3000/api/payments/piti";

async function main() {
  const pending = await sql`
    select o.id, p.id as payment_id, p.status
    from orders o
    join piti_payments p on p.order_id = o.id
    where o.status = 'pending'
    order by o.updated_at asc
    limit 50
  `;

  let touched = 0;
  for (const row of pending) {
    const remote = await fetchPayment(row.payment_id);
    if (!remote) continue;
    if (remote.status === "paid") {
      console.log("[reconcile-piti] paid", row.id, row.payment_id);
      touched += 1;
    }
    if (remote.status === "expired") {
      await sql`
        update orders set status = 'expired', updated_at = now()
        where id = ${row.id} and status = 'pending'
      `;
      touched += 1;
    }
  }
  console.log(
    `[reconcile-piti] scanned=${pending.length} touched=${touched} hook=${reconcileUrl}`,
  );
  await sql.end({ timeout: 2 });
}

main().catch((err) => {
  console.error("[reconcile-piti] fatal", err);
  process.exit(1);
});