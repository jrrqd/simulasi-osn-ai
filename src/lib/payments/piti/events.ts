export type PitiWebhookEvent = {
  id: string;
  type: string;
  mode: string;
  created?: number;
  data: Record<string, unknown>;
};

const HANDLED_TYPES = new Set([
  "payment.paid",
  "refund.succeeded",
  "refund.failed",
]);

export function isHandledPitiWebhookType(type: string): boolean {
  return HANDLED_TYPES.has(type);
}

export function parsePitiWebhookEvent(
  body: Record<string, unknown>,
): PitiWebhookEvent | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const id = typeof body.id === "string" ? body.id : "";
  const type = typeof body.type === "string" ? body.type : "";
  const mode = typeof body.mode === "string" ? body.mode : "";
  if (!id || !type) return null;
  const data =
    body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : {};
  return { id, type, mode, data };
}

export function paymentIdFromEvent(event: PitiWebhookEvent): string | null {
  const id = event.type.startsWith("refund.")
    ? event.data.payment_id ?? event.data.id
    : event.data.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}