import { one, sql } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";

/** Everything an admin sees on one user's page. Note bodies stay private; only titles are shown. */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/admin/users/[id]">) => {
  await requireAdmin();
  const id = Number((await ctx.params).id);
  const user = await one(
    `SELECT id, email, name, role, disabled, timezone, created_at, last_seen_at FROM users WHERE id = $1`,
    [id],
  );
  if (!user) throw new HttpError(404, "User not found");

  const tz = (user as { timezone: string }).timezone;
  const [totals, notes, reminders, walks, workouts, water, devices, strava] = await Promise.all([
    one(
      `SELECT
         (SELECT COUNT(*) FROM notes WHERE user_id = $1)::int AS notes,
         (SELECT COUNT(*) FROM reminders WHERE user_id = $1 AND enabled)::int AS reminders,
         (SELECT COALESCE(SUM(distance_m),0) FROM walks WHERE user_id = $1)::float AS walk_m_total,
         (SELECT COALESCE(SUM(distance_m),0) FROM walks WHERE user_id = $1 AND started_at > now() - interval '7 days')::float AS walk_m_week,
         (SELECT COUNT(*) FROM workouts WHERE user_id = $1)::int AS workouts,
         -- Counts only: admins never see a user's places, recordings, health values or eye photos.
         (SELECT COUNT(*) FROM vitals WHERE user_id = $1)::int AS vitals,
         (SELECT COUNT(*) FROM eye_checks WHERE user_id = $1)::int AS eye_checks,
         (SELECT COUNT(*) FROM note_recordings WHERE user_id = $1)::int AS recordings,
         (SELECT COUNT(*) FROM visits WHERE user_id = $1)::int AS visits,
         (SELECT COALESCE(SUM(amount_ml),0) FROM water_logs WHERE user_id = $1
            AND (logged_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date)::int AS water_today,
         COALESCE((SELECT goal_ml FROM water_settings WHERE user_id = $1), 2500) AS water_goal`,
      [id, tz],
    ),
    sql(`SELECT id, title, category, pinned, updated_at FROM notes WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 20`, [id]),
    sql(
      `SELECT id, title, category, kind, interval_min, time_of_day, window_start, window_end, enabled, next_at
       FROM reminders WHERE user_id = $1 ORDER BY enabled DESC, next_at ASC NULLS LAST LIMIT 30`,
      [id],
    ),
    sql(`SELECT id, mode, distance_m, duration_s, source, started_at FROM walks WHERE user_id = $1 ORDER BY started_at DESC LIMIT 15`, [id]),
    sql(`SELECT id, type, minutes, performed_at FROM workouts WHERE user_id = $1 ORDER BY performed_at DESC LIMIT 15`, [id]),
    sql<{ day: string; total: string }>(
      `SELECT to_char((logged_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day, SUM(amount_ml) AS total
       FROM water_logs WHERE user_id = $1 AND logged_at > now() - interval '8 days' GROUP BY 1 ORDER BY 1`,
      [id, tz],
    ),
    one(`SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE user_id = $1`, [id]),
    one(`SELECT athlete_name, last_sync_at FROM strava_accounts WHERE user_id = $1`, [id]),
  ]);

  return Response.json({
    user,
    totals,
    notes,
    reminders,
    walks,
    workouts,
    water: water.map((w) => ({ day: w.day, total: Number(w.total) })),
    devices: (devices as { n: number } | null)?.n ?? 0,
    strava,
  });
});
