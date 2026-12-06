import { and, eq, lte } from "drizzle-orm";
import { getDb, type DbExecutor } from "@/db";
import { user } from "@/db/schema";
import { isUserType, type UserType } from "@/lib/user/user-type";

export const VIP_DURATION_DAYS = Number(
  process.env.VIP_DURATION_DAYS ?? "30",
);
export const VIP_PRICE_IDR = Number(process.env.VIP_PRICE_IDR ?? "50000");

/**
 * Set a student's tier (free | vip | test). Admins keep role=admin and
 * are not switched via this helper.
 */
export async function setUserType(
  userId: string,
  userType: UserType,
): Promise<{ ok: true; userType: UserType } | { ok: false; error: string }> {
  if (!isUserType(userType)) {
    return { ok: false, error: "Tipe user tidak valid" };
  }
  const db = await getDb();
  const row = await db.query.user.findFirst({
    where: eq(user.id, userId),
  });
  if (!row) {
    return { ok: false, error: "User tidak ditemukan" };
  }
  if (row.role === "admin") {
    return {
      ok: false,
      error: "Akun admin tidak memakai tier siswa; ubah role lewat Pengguna",
    };
  }
  if (userType === "vip") {
    return grantVipMembership(userId, VIP_DURATION_DAYS);
  }

  const patch: Partial<typeof user.$inferInsert> = {
    userType,
    vipExpiresAt: null,
    updatedAt: new Date(),
  };
  await db.update(user).set(patch).where(eq(user.id, userId));
  return { ok: true, userType };
}

/** Extend or start a paid VIP window by `days` (default 30). */
export async function grantVipMembership(
  userId: string,
  days: number = VIP_DURATION_DAYS,
  now: Date = new Date(),
  options?: { db?: DbExecutor; lockUser?: boolean },
): Promise<
  | { ok: true; userType: "vip"; vipExpiresAt: Date }
  | { ok: false; error: string }
> {
  if (!Number.isFinite(days) || days <= 0) {
    return { ok: false, error: "Durasi VIP tidak valid" };
  }
  const db = options?.db ?? (await getDb());
  const row = options?.lockUser
    ? (
        await db
          .select()
          .from(user)
          .where(eq(user.id, userId))
          .for("update")
      )[0]
    : await db.query.user.findFirst({
        where: eq(user.id, userId),
      });
  if (!row) {
    return { ok: false, error: "User tidak ditemukan" };
  }
  if (row.role === "admin") {
    return { ok: false, error: "Akun admin tidak memakai VIP berjangka" };
  }

  const vipExpiresAt = extendVipExpiresAt(row, days, now);

  await db
    .update(user)
    .set({
      userType: "vip",
      vipExpiresAt,
      updatedAt: now,
    })
    .where(eq(user.id, userId));

  return { ok: true, userType: "vip", vipExpiresAt };
}

export function extendVipExpiresAt(
  row: { userType: string; vipExpiresAt: Date | null },
  days: number,
  now: Date,
): Date {
  const base =
    row.userType === "vip" &&
    row.vipExpiresAt &&
    row.vipExpiresAt.getTime() > now.getTime()
      ? row.vipExpiresAt
      : now;
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Shorten an active VIP window by `days` (refunds); floor is `now`. */
export async function revokeVipDays(
  userId: string,
  days: number,
  now: Date,
  db: DbExecutor,
): Promise<{ ok: true; vipExpiresAt: Date | null } | { ok: false; error: string }> {
  if (!Number.isFinite(days) || days <= 0) {
    return { ok: false, error: "Durasi tidak valid" };
  }
  const [row] = await db.select().from(user).where(eq(user.id, userId)).for("update");
  if (!row) {
    return { ok: false, error: "User tidak ditemukan" };
  }
  if (row.userType !== "vip" || !row.vipExpiresAt) {
    return { ok: true, vipExpiresAt: null };
  }
  const ms = days * 24 * 60 * 60 * 1000;
  const next = new Date(row.vipExpiresAt.getTime() - ms);
  const vipExpiresAt =
    next.getTime() <= now.getTime() ? null : next;
  const patch: Partial<typeof user.$inferInsert> = {
    updatedAt: now,
    vipExpiresAt,
    userType: vipExpiresAt ? "vip" : "free",
  };
  await db.update(user).set(patch).where(eq(user.id, userId));
  return { ok: true, vipExpiresAt };
}

/** @deprecated Prefer grantVipMembership for paid upgrades. */
export async function upgradeUserToVip(userId: string) {
  return grantVipMembership(userId, VIP_DURATION_DAYS);
}

/**
 * If a timed VIP has expired, demote to free. Returns the effective userType
 * after any demotion.
 */
export async function expireVipIfNeeded(
  userId: string,
  now: Date = new Date(),
): Promise<UserType | null> {
  const db = await getDb();
  const row = await db.query.user.findFirst({
    where: eq(user.id, userId),
  });
  if (!row || row.role === "admin") {
    return row ? (row.userType as UserType) : null;
  }
  if (
    row.userType === "vip" &&
    row.vipExpiresAt &&
    row.vipExpiresAt.getTime() <= now.getTime()
  ) {
    await db
      .update(user)
      .set({
        userType: "free",
        vipExpiresAt: null,
        updatedAt: now,
      })
      .where(and(eq(user.id, userId), eq(user.userType, "vip"), lte(user.vipExpiresAt, now)));
    const current = await db.query.user.findFirst({ where: eq(user.id, userId) });
    return current ? (current.userType as UserType) : null;
  }
  return isUserType(row.userType) ? row.userType : "free";
}
