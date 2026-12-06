import "server-only";
import { getPitiApiBase, getPitiMode, type PitiMode } from "./config";

export type PitiPaymentStatus =
  | "pending"
  | "paid"
  | "expired"
  | "failed"
  | "refunded";

export type PitiPaymentRecord = {
  id: string;
  status: PitiPaymentStatus;
  amount: number;
  reference: string;
  mode: PitiMode;
  method?: string;
  checkout_url?: string;
  expires_at?: string;
  paid_at?: string;
  paid_late?: boolean;
  fee?: number;
  net?: number;
  review_reason?: string;
};

const REQUEST_TIMEOUT_MS = 8_000;

function apiKey(): string {
  const key = process.env.PITI_API_KEY?.trim();
  if (!key) throw new Error("PITI_API_KEY not configured");
  return key;
}

async function pitiFetch(
  path: string,
  init: RequestInit & { idempotencyKey?: string } = {},
): Promise<Response> {
  const { idempotencyKey, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set("Authorization", `Bearer ${apiKey()}`);
  headers.set("Accept", "application/json");
  if (idempotencyKey) {
    headers.set("Idempotency-Key", idempotencyKey);
  }
  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${getPitiApiBase()}${path}`, {
      ...rest,
      redirect: "error",
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function parsePayment(json: Record<string, unknown>): PitiPaymentRecord | null {
  if (!json || typeof json.id !== "string" || !Number.isSafeInteger(json.amount)) return null;
  const mode =
    json.mode === "live" || json.mode === "test"
      ? json.mode
      : null;
  if (!mode || mode !== getPitiMode()) return null;
  return {
    id: String(json.id ?? ""),
    status: String(json.status ?? "pending") as PitiPaymentStatus,
    amount: Number(json.amount ?? 0),
    reference: String(json.reference ?? ""),
    mode,
    method: typeof json.method === "string" ? json.method : undefined,
    checkout_url:
      typeof json.checkout_url === "string" ? json.checkout_url : undefined,
    expires_at:
      typeof json.expires_at === "string" ? json.expires_at : undefined,
    paid_at: typeof json.paid_at === "string" ? json.paid_at : undefined,
    paid_late: Boolean(json.paid_late),
    fee: json.fee != null ? Number(json.fee) : undefined,
    net: json.net != null ? Number(json.net) : undefined,
    review_reason:
      typeof json.review_reason === "string" ? json.review_reason : undefined,
  };
}

export async function createPitiPayment(input: {
  amount: number;
  reference: string;
  description: string;
  customer: { name: string; email: string; phone?: string };
  metadata?: Record<string, string>;
  returnUrl?: string;
  expiresInSec: number;
  idempotencyKey: string;
}): Promise<
  | { ok: true; payment: PitiPaymentRecord; raw: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const body: Record<string, unknown> = {
    amount: input.amount,
    reference: input.reference,
    method: "any",
    expires_in: input.expiresInSec,
    description: input.description.slice(0, 255),
    customer: {
      name: input.customer.name.slice(0, 120),
      email: input.customer.email.slice(0, 254),
      ...(input.customer.phone
        ? { phone: input.customer.phone.slice(0, 32) }
        : {}),
    },
    metadata: input.metadata ?? {},
  };
  if (input.returnUrl) body.return_url = input.returnUrl;

  const res = await pitiFetch("/payments", {
    method: "POST",
    body: JSON.stringify(body),
    idempotencyKey: input.idempotencyKey,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err =
      typeof json.error === "string"
        ? json.error
        : typeof json.message === "string"
          ? json.message
          : `piti_http_${res.status}`;
    return { ok: false, status: res.status, error: err };
  }
  const payment = parsePayment(json);
  if (!payment?.id || !payment.checkout_url || !/^https:\/\//i.test(payment.checkout_url) ||
      payment.amount !== input.amount || payment.reference !== input.reference) {
    return { ok: false, status: 502, error: "invalid_piti_response" };
  }
  return { ok: true, payment, raw: json };
}

export async function getPitiPayment(
  paymentId: string,
): Promise<
  | { ok: true; payment: PitiPaymentRecord; raw: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const res = await pitiFetch(`/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err =
      typeof json.error === "string" ? json.error : `piti_http_${res.status}`;
    return { ok: false, status: res.status, error: err };
  }
  const payment = parsePayment(json);
  if (!payment || payment.id !== paymentId) {
    return { ok: false, status: 502, error: "invalid_piti_response" };
  }
  return { ok: true, payment, raw: json };
}

export async function createPitiRefund(input: {
  paymentId: string;
  amount?: number;
  reason?: string;
  idempotencyKey: string;
}): Promise<
  | { ok: true; refund: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const body: Record<string, unknown> = {};
  if (input.amount != null) body.amount = input.amount;
  if (input.reason) body.reason = input.reason.slice(0, 500);

  const res = await pitiFetch(
    `/payments/${encodeURIComponent(input.paymentId)}/refunds`,
    {
      method: "POST",
      body: JSON.stringify(body),
      idempotencyKey: input.idempotencyKey,
    },
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err =
      typeof json.error === "string" ? json.error : `piti_http_${res.status}`;
    return { ok: false, status: res.status, error: err };
  }
  return { ok: true, refund: json };
}