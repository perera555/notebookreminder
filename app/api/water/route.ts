import { sql, one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { upsertWaterReminder } from "@/lib/reminders";
import { hmToMin } from "@/lib/schedule";

export const GET = handle(async () => {
  const user = await requireUser();
  const tz = user.timezone;
  const settings =
    (await one<{ goal_ml: number; glass_ml: number }>(
      "SELECT goal_ml, glass_ml FROM water_settings WHERE user_id = $1",
      [user.id],
    )) ?? { goal_ml: 2500, glass_ml: 250 };
  const reminder = await one(
    "SELECT id, enabled, interval_min, window_start, window_end, next_at FROM reminders WHERE user_id = $1 AND category = 'water' LIMIT 1",
    [user.id],
  );
  const today = await sql(
    `SELECT id, amount_ml, logged_at FROM water_logs
     WHERE user_id = $1 AND (logged_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date
     ORDER BY logged_at DESC`,
    [user.id, tz],
  );
  const week = await sql<{ day: string; total: string }>(
    `SELECT to_char((logged_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day, SUM(amount_ml) AS total
     FROM water_logs
     WHERE user_id = $1 AND logged_at > now() - interval '8 days'
     GROUP BY 1 ORDER BY 1`,
    [user.id, tz],
  );
  return Response.json({
    settings,
    reminder,
    today,
    week: week.map((w) => ({ day: w.day, total: Number(w.total) })),
  });
});

/** Log a drink (no amount = one glass of the user's glass size). Returns today's level. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ amount_ml?: number }>(req);
  const settings = await one<{ goal_ml: number; glass_ml: number }>("SELECT goal_ml, glass_ml FROM water_settings WHERE user_id = $1", [user.id]);
  const goal = settings?.goal_ml ?? 2500;
  const ml = b.amount_ml === undefined || b.amount_ml === null ? settings?.glass_ml ?? 250 : Math.round(Number(b.amount_ml));
  if (!(ml > 0 && ml <= 3000)) throw new HttpError(400, "Amount must be 1–3000 ml");
  const log = await one(
    "INSERT INTO water_logs (user_id, amount_ml) VALUES ($1,$2) RETURNING id, amount_ml, logged_at",
    [user.id, ml],
  );
  const today = await one<{ drank: string }>(
    `SELECT COALESCE(SUM(amount_ml),0) AS drank FROM water_logs
     WHERE user_id = $1 AND (logged_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date`,
    [user.id, user.timezone],
  );
  const drank = Number(today?.drank ?? 0);
  return Response.json({ log, drank, goal, left: Math.max(0, goal - drank), pct: Math.min(100, Math.round((drank / goal) * 100)) });
});

/** Save the doctor's goal and the reminder schedule. */
export const PUT = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{
    goal_ml?: number;
    glass_ml?: number;
    reminder_enabled?: boolean;
    interval_min?: number;
    window_start?: string;
    window_end?: string;
  }>(req);
  const goal = Math.round(Number(b.goal_ml ?? 2500));
  const glass = Math.round(Number(b.glass_ml ?? 250));
  if (!(goal >= 250 && goal <= 10000)) throw new HttpError(400, "Daily goal must be 250–10000 ml");
  if (!(glass >= 50 && glass <= 2000)) throw new HttpError(400, "Glass size must be 50–2000 ml");
  await sql(
    `INSERT INTO water_settings (user_id, goal_ml, glass_ml) VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET goal_ml = EXCLUDED.goal_ml, glass_ml = EXCLUDED.glass_ml`,
    [user.id, goal, glass],
  );
  const iv = Math.round(Number(b.interval_min ?? 60));
  if (!(iv >= 15 && iv <= 240)) throw new HttpError(400, "Remind every 15–240 minutes");
  const ws = hmToMin(b.window_start) !== null ? b.window_start! : "07:00";
  const we = hmToMin(b.window_end) !== null ? b.window_end! : "21:00";
  await upsertWaterReminder(user.id, user.timezone, {
    enabled: b.reminder_enabled !== false,
    interval_min: iv,
    window_start: ws,
    window_end: we,
  });
  return Response.json({ ok: true });
});
