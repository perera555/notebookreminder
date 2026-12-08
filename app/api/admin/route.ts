import bcrypt from "bcryptjs";
import { sql, one } from "@/lib/db";
import { handle, HttpError, readJson, requireAdmin } from "@/lib/auth";
import { pushToUser } from "@/lib/push";

/** Admin overview: totals and the user list with per-user counts. */
export const GET = handle(async () => {
  await requireAdmin();
  const stats = await one(
    `SELECT
       (SELECT COUNT(*) FROM users)::int AS users,
       (SELECT COUNT(*) FROM users WHERE last_seen_at > now() - interval '7 days')::int AS active_week,
       (SELECT COUNT(*) FROM notes)::int AS notes,
       (SELECT COUNT(*) FROM reminders WHERE enabled)::int AS reminders,
       (SELECT COALESCE(SUM(amount_ml),0) FROM water_logs WHERE logged_at > now() - interval '1 day')::int AS water_ml_24h,
       (SELECT COALESCE(SUM(distance_m),0) FROM walks WHERE started_at > now() - interval '7 days')::float AS walk_m_week,
       (SELECT COUNT(*) FROM workouts WHERE performed_at > now() - interval '7 days')::int AS workouts_week,
       (SELECT COUNT(*) FROM push_subscriptions)::int AS devices`,
  );
  const users = await sql(
    `SELECT u.id, u.email, u.name, u.role, u.disabled, u.created_at, u.last_seen_at, u.timezone,
       (SELECT COUNT(*) FROM notes n WHERE n.user_id = u.id)::int AS notes,
       (SELECT COUNT(*) FROM reminders r WHERE r.user_id = u.id AND r.enabled)::int AS reminders,
       (SELECT COUNT(*) FROM walks w WHERE w.user_id = u.id)::int AS walks,
       (SELECT COUNT(*) FROM push_subscriptions p WHERE p.user_id = u.id)::int AS devices
     FROM users u ORDER BY u.created_at DESC LIMIT 1000`,
  );
  return Response.json({ stats, users });
});

/** Update a user (role / disabled) or broadcast a notification. */
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await readJson<{
    action?: string;
    userId?: number;
    role?: string;
    disabled?: boolean;
    title?: string;
    message?: string;
    newPassword?: string;
  }>(req);

  if (b.action === "update") {
    if (b.userId === admin.id && (b.role === "user" || b.disabled)) {
      throw new HttpError(400, "You can't remove your own admin access");
    }
    await sql(
      `UPDATE users SET role = COALESCE($2, role), disabled = COALESCE($3, disabled) WHERE id = $1`,
      [b.userId, b.role === "admin" || b.role === "user" ? b.role : null, typeof b.disabled === "boolean" ? b.disabled : null],
    );
    return Response.json({ ok: true });
  }

  if (b.action === "reset-password") {
    const pw = String(b.newPassword ?? "");
    if (pw.length < 6) throw new HttpError(400, "New password must be at least 6 characters");
    const done = await one("UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id", [b.userId, await bcrypt.hash(pw, 10)]);
    if (!done) throw new HttpError(404, "User not found");
    return Response.json({ ok: true });
  }

  if (b.action === "delete") {
    if (b.userId === admin.id) throw new HttpError(400, "You can't delete yourself");
    await sql("DELETE FROM users WHERE id = $1", [b.userId]);
    return Response.json({ ok: true });
  }

  if (b.action === "broadcast") {
    const title = String(b.title ?? "").trim().slice(0, 100);
    const message = String(b.message ?? "").trim().slice(0, 500);
    if (!title || !message) throw new HttpError(400, "Title and message are required");
    const users = await sql<{ id: number }>("SELECT DISTINCT user_id AS id FROM push_subscriptions");
    let sent = 0;
    for (const u of users) sent += await pushToUser(u.id, { title, body: message, url: "/" });
    return Response.json({ sent });
  }

  throw new HttpError(400, "Unknown action");
});
