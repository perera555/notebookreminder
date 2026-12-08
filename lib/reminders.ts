import "server-only";
import { sql, one } from "./db";
import { nextRun, type Schedule } from "./schedule";
import { pushToUser } from "./push";

export type ReminderRow = {
  id: number;
  user_id: number;
  title: string;
  details: string;
  category: string;
  kind: "interval" | "daily" | "once";
  interval_min: number | null;
  time_of_day: string | null;
  once_at: string | null;
  window_start: string | null;
  window_end: string | null;
  next_at: string | null;
  last_fired_at: string | null;
  enabled: boolean;
  created_at: string;
  days: number[] | null;
  place_name: string | null;
};

export type FiredReminder = { id: number; title: string; body: string; category: string };

async function waterProgress(userId: number, tz: string) {
  const row = await one<{ drank: string; goal: number }>(
    `SELECT COALESCE((SELECT SUM(amount_ml) FROM water_logs
              WHERE user_id = $1
                AND (logged_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date), 0) AS drank,
            COALESCE((SELECT goal_ml FROM water_settings WHERE user_id = $1), 2500) AS goal`,
    [userId, tz],
  );
  return { drank: Number(row?.drank ?? 0), goal: Number(row?.goal ?? 2500) };
}

/**
 * Finds due reminders (optionally for one user), claims each one by moving next_at forward
 * (so two callers never fire the same reminder twice), and sends push notifications.
 */
export async function processDueReminders(userId?: number): Promise<FiredReminder[]> {
  const due = await sql<ReminderRow & { timezone: string }>(
    `SELECT r.*, u.timezone FROM reminders r JOIN users u ON u.id = r.user_id
     WHERE r.enabled AND r.next_at IS NOT NULL AND r.next_at <= now() AND NOT u.disabled
       ${userId ? "AND r.user_id = $1" : ""}
     ORDER BY r.next_at LIMIT 500`,
    userId ? [userId] : [],
  );

  const fired: FiredReminder[] = [];
  const now = new Date();
  for (const r of due) {
    const next = nextRun(r as Schedule, now, r.timezone);
    const claimed = await one<{ id: number }>(
      `UPDATE reminders SET next_at = $2, last_fired_at = now(), enabled = $3
       WHERE id = $1 AND next_at = $4 RETURNING id`,
      [r.id, next, r.kind === "once" ? false : true, r.next_at],
    );
    if (!claimed) continue; // someone else already fired it

    let body = r.details || "Reminder";
    if (r.category === "water") {
      const { drank, goal } = await waterProgress(r.user_id, r.timezone);
      const left = Math.max(0, goal - drank);
      body =
        left > 0
          ? `Time to drink water 💧 ${drank} / ${goal} ml today — ${left} ml to go.`
          : `Goal reached (${drank} ml) — keep sipping steadily 💧`;
    }
    if (r.place_name) body += ` · 📍 ${r.place_name}`;
    const url = r.category === "water" ? "/water" : "/reminders";
    await pushToUser(r.user_id, { title: r.title, body, url, tag: `reminder-${r.id}`, reminderId: r.id, category: r.category });
    fired.push({ id: r.id, title: r.title, body, category: r.category });
  }
  return fired;
}

/** Keeps the single water reminder row in step with the user's water settings. */
export async function upsertWaterReminder(
  userId: number,
  tz: string,
  opts: { enabled: boolean; interval_min: number; window_start: string; window_end: string },
) {
  const existing = await one<{ id: number }>(
    "SELECT id FROM reminders WHERE user_id = $1 AND category = 'water' LIMIT 1",
    [userId],
  );
  const sched: Schedule = { kind: "interval", ...opts };
  const next = opts.enabled ? nextRun(sched, new Date(), tz) : null;
  if (existing) {
    await sql(
      `UPDATE reminders SET interval_min=$2, window_start=$3, window_end=$4, enabled=$5, next_at=$6, kind='interval'
       WHERE id=$1`,
      [existing.id, opts.interval_min, opts.window_start, opts.window_end, opts.enabled, next],
    );
  } else {
    await sql(
      `INSERT INTO reminders (user_id, title, details, category, kind, interval_min, window_start, window_end, enabled, next_at)
       VALUES ($1, 'Drink water 💧', 'Doctor''s advice: drink a glass of water', 'water', 'interval', $2, $3, $4, $5, $6)`,
      [userId, opts.interval_min, opts.window_start, opts.window_end, opts.enabled, next],
    );
  }
}
