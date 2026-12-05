export type PitiMode = "test" | "live";

export function isPitiEnabled(): boolean {
  return process.env.PITI_ENABLED?.trim() === "true";
}

export function getPitiMode(): PitiMode {
  return process.env.PITI_MODE?.trim() === "live" ? "live" : "test";
}

export function getPitiApiBase(): string {
  return (
    process.env.PITI_API_BASE?.trim().replace(/\/$/, "") ||
    "https://pay.piti.id/v1"
  );
}

export function pitiPaymentsConfigured(): boolean {
  return Boolean(
    process.env.PITI_API_KEY?.trim() && process.env.PITI_WEBHOOK_SECRET?.trim(),
  );
}

export function testAllowedEmails(): Set<string> {
  const raw = process.env.PITI_TEST_ALLOWED_EMAILS?.trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** In test mode, only admins, test-tier users, or allowlisted emails see checkout. */
export function userCanAccessPitiCheckout(user: {
  email: string;
  userType: string;
  role: string;
}): boolean {
  if (!isPitiEnabled()) return false;
  if (getPitiMode() === "live") return true;
  if (user.role === "admin" || user.userType === "test") return true;
  return testAllowedEmails().has(user.email.trim().toLowerCase());
}

export function pitiReturnUrl(orderId: string): string | undefined {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (
    process.env.NODE_ENV !== "production" ||
    !base ||
    !base.startsWith("https://")
  ) {
    return undefined;
  }
  const path = base.replace(/\/$/, "");
  return `${path}/settings/upgrade?order=${encodeURIComponent(orderId)}`;
}

export const PITI_PAYMENT_EXPIRES_SEC = 259_200;