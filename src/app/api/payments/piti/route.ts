import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { webhookEvents } from "@/db/schema";
import { rateLimit } from "@/lib/api";
import { getPitiPayment } from "@/lib/payments/piti/client";
import {
  getPitiMode,
  pitiPaymentsConfigured,
} from "@/lib/payments/piti/config";
import {
  isHandledPitiWebhookType,
  parsePitiWebhookEvent,
  paymentIdFromEvent,
} from "@/lib/payments/piti/events";
import {
  fulfillPaidPayment,
  handleRefundSucceeded,
} from "@/lib/payments/piti/fulfill";
import { verifyPitiSignature } from "@/lib/payments/piti/signature";

export const runtime = "nodejs";

function clientIp(req: NextRequest) {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function POST(req: NextRequest) {
  if (!pitiPaymentsConfigured()) {
    return Response.json({ error: "Webhook not configured" }, { status: 503 });
  }

  const raw = await req.text();
  const secret = process.env.PITI_WEBHOOK_SECRET?.trim() ?? "";
  const sig = verifyPitiSignature(
    req.headers.get("LayerbeatPay-Signature"),
    raw,
    secret,
  );

  if (!sig.ok) {
    if (
      rateLimit(`piti-sig-fail:${clientIp(req)}`, 30, 60_000)
    ) {
      try {
        const db = await getDb();
        // Never reserve a provider event ID or retain an unauthenticated body.
        await db.insert(webhookEvents).values({
          id: `invalid-${randomUUID()}`,
          type: "unknown", mode: "unknown", signatureOk: false,
          status: "error", error: sig.reason, raw: {},
        });
      } catch {
        // ignore logging failures
      }
    }
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (!rateLimit(`piti-wh:${clientIp(req)}`, 120, 60_000)) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const event = parsePitiWebhookEvent(body);
  if (!event) {
    return Response.json({ error: "Invalid event" }, { status: 400 });
  }

  const db = await getDb();
  await db
    .insert(webhookEvents)
    .values({
      id: event.id,
      type: event.type,
      mode: event.mode,
      paymentId: paymentIdFromEvent(event),
      signatureOk: true,
      status: "received",
      raw: body,
    })
    .onConflictDoNothing();

  const existing = await db.query.webhookEvents.findFirst({
    where: eq(webhookEvents.id, event.id),
  });
  if (existing?.status === "processed") {
    return Response.json({ ok: true, duplicate: true });
  }

  const mark = async (
    status: string,
    error?: string,
  ) => {
    await db
      .update(webhookEvents)
      .set({
        status,
        error: error ?? null,
        processedAt: new Date(),
      })
      .where(eq(webhookEvents.id, event.id));
  };

  if (event.type === "webhook.test") {
    await mark("ignored");
    return Response.json({ ok: true, ignored: true });
  }

  if (event.mode !== getPitiMode()) {
    await mark("ignored", "mode_mismatch");
    return Response.json({ ok: true, ignored: true, reason: "mode_mismatch" });
  }

  if (!isHandledPitiWebhookType(event.type)) {
    await mark("ignored");
    return Response.json({ ok: true, ignored: true });
  }

  const paymentId = paymentIdFromEvent(event);
  if (!paymentId) {
    await mark("error", "payment_id_missing");
    return Response.json({ ok: true, ignored: true, reason: "no_payment_id" });
  }

  const remote = await getPitiPayment(paymentId).catch(() => null);
  if (!remote) {
    await mark("error", "upstream_unavailable");
    return Response.json({ error: "Upstream error" }, { status: 500 });
  }
  if (!remote.ok) {
    await mark("error", remote.error);
    return Response.json({ error: "Upstream error" }, { status: 500 });
  }

  try {
    if (event.type === "payment.paid") {
      const result = await fulfillPaidPayment(remote.payment);
      if (!result.ok && !result.permanent) {
        await mark("error", result.reason);
        return Response.json({ error: "Fulfillment failed" }, { status: 500 });
      }
      if (!result.ok && result.permanent) {
        await mark("processed", result.reason);
        return Response.json({ ok: true, needs_review: true });
      }
      await mark("processed");
      return Response.json({ ok: true, orderId: result.orderId });
    }

    if (event.type === "refund.succeeded") {
      const refundId =
        typeof event.data.id === "string" ? event.data.id : `ref-${paymentId}`;
      const result = await handleRefundSucceeded(
        remote.payment,
        refundId,
      );
      if (!result.ok) {
        await mark(result.permanent ? "processed" : "error", result.reason);
        return result.permanent
          ? Response.json({ ok: true, needs_review: true })
          : Response.json({ error: "Refund not confirmed" }, { status: 500 });
      }
      await mark("processed");
      return Response.json({ ok: true, orderId: result.orderId });
    }

    await mark("ignored");
    return Response.json({ ok: true, ignored: true });
  } catch {
    console.error("[piti-webhook] handler error");
    await mark("error", "handler_exception");
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}