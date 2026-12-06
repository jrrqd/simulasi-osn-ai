import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user } from "@/db/schema";
import { getAuth } from "@/lib/auth";

test("bootstrap never promotes an existing student by matching email", async () => {
  process.env.USE_PGLITE = "true";
  delete process.env.PGLITE_DATA_DIR;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID();
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  process.env.ADMIN_PASSWORD = randomUUID();
  process.env.ADMIN_EMAIL = randomUUID() + "@example.com";
  const db = await getDb();
  const id = randomUUID();
  await db.insert(user).values({ id, name: "Test", email: process.env.ADMIN_EMAIL });
  await getAuth();
  const current = await db.query.user.findFirst({ where: eq(user.id, id) });
  assert.equal(current?.role, "student");
});
