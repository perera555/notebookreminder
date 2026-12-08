import { timingSafeEqual, createHash } from "node:crypto";
import { one } from "@/lib/db";
import {
  clearAdminUnlockCookie,
  handle,
  HttpError,
  readJson,
  requireUser,
  setAdminUnlockCookie,
  setSessionCookie,
} from "@/lib/auth";

const MAX_TRIES = 5;
const LOCK_MINUTES = 15;

function pinMatches(given: string, expected: string) {
  // Compare hashes so the comparison takes the same time whatever the input length.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Enter the admin PIN.
 * - An admin unlocks the Admin panel on this device for 12 hours.
 * - If no admin exists yet, the first person with the right PIN becomes the admin.
 * - Otherwise only an existing admin can make someone admin (from the Admin panel).
 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const expected = process.env.ADMIN_PIN?.trim();
  if (!expected) throw new HttpError(503, "ADMIN_PIN is not set on the server");

  const lock = await one<{ pin_fails: number; pin_locked_until: Date | null }>(
    "SELECT pin_fails, pin_locked_until FROM users WHERE id = $1",
    [user.id],
  );
  if (lock?.pin_locked_until && new Date(lock.pin_locked_until) > new Date()) {
    const mins = Math.ceil((new Date(lock.pin_locked_until).getTime() - Date.now()) / 60000);
    throw new HttpError(429, `Too many wrong PINs. Try again in ${mins} min.`);
  }

  const { pin } = await readJson<{ pin?: string }>(req);
  if (!pinMatches(String(pin ?? "").trim(), expected)) {
    const fails = (lock?.pin_fails ?? 0) + 1;
    const locked = fails >= MAX_TRIES;
    await one(
      `UPDATE users SET pin_fails = $2, pin_locked_until = $3 WHERE id = $1`,
      [user.id, locked ? 0 : fails, locked ? new Date(Date.now() + LOCK_MINUTES * 60000) : null],
    );
    throw new HttpError(
      401,
      locked ? `Wrong PIN. Locked for ${LOCK_MINUTES} minutes.` : `Wrong PIN. ${MAX_TRIES - fails} tr${MAX_TRIES - fails === 1 ? "y" : "ies"} left.`,
    );
  }
  await one("UPDATE users SET pin_fails = 0, pin_locked_until = NULL WHERE id = $1", [user.id]);

  if (user.role !== "admin") {
    // Becoming the very first admin. Atomic: only succeeds while no admin exists.
    const promoted = await one<{ id: number }>(
      `UPDATE users SET role = 'admin' WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')
       RETURNING id`,
      [user.id],
    );
    if (!promoted) throw new HttpError(403, "Only an admin can make you an admin. Ask an existing admin.");
    await setSessionCookie({ id: user.id, role: "admin" });
  }

  await setAdminUnlockCookie(user.id);
  return Response.json({ ok: true, becameAdmin: user.role !== "admin" });
});

/** Lock the Admin panel again on this device. */
export const DELETE = handle(async () => {
  await requireUser();
  await clearAdminUnlockCookie();
  return Response.json({ ok: true });
});
