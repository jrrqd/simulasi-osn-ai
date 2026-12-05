import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";

const DAY_MS = 24 * 60 * 60 * 1000;
const TZ_OFFSET_HOURS = 7;
const DRIFT_TOLERANCE_MS = 60_000;

function resetPgliteDb() {
  process.env.USE_PGLITE = "true";
  delete process.env.DATABASE_URL;
  process.env.PGLITE_SESSION_TIMEZONE = "Etc/GMT-7";
  const g = globalThis as typeof globalThis & {
    __osnaiDb?: unknown;
    __osnaiDbInit?: unknown;
  };
  g.__osnaiDb = undefined;
  g.__osnaiDbInit = undefined;
}

test("vipExpiresAt read/write stable under non-UTC PGlite session (stacked grants)", async () => {
  resetPgliteDb();
  const { getDb } = await import("@/db");
  const { user } = await import("@/db/schema");
  const { grantVipMembership } = await import("@/lib/user/set-user-type");

  const db = await getDb();
  const userId = nanoid();
  const anchor = new Date();

  await db.insert(user).values({
    id: userId,
    name: "TZ Test",
    email: `tz-${nanoid(8)}@example.com`,
    userType: "free",
  });

  const g30 = await grantVipMembership(userId, 30, anchor);
  assert.equal(g30.ok, true);

  const g90 = await grantVipMembership(userId, 90, anchor);
  assert.equal(g90.ok, true);

  const g30b = await grantVipMembership(userId, 30, anchor);
  assert.equal(g30b.ok, true);

  const row = await db.query.user.findFirst({
    where: eq(user.id, userId),
  });
  assert.ok(row?.vipExpiresAt);

  const expectedMs = anchor.getTime() + (30 + 90 + 30) * DAY_MS;
  const driftMs = row.vipExpiresAt.getTime() - expectedMs;
  assert.ok(
    Math.abs(driftMs) < DRIFT_TOLERANCE_MS,
    `expected ~0 drift, got ${driftMs}ms (${driftMs / 3600000}h)`,
  );
  assert.ok(
    Math.abs(driftMs) < TZ_OFFSET_HOURS * 3600_000 - 60_000,
    "drift looks like session timezone offset regression",
  );
});