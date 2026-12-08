import { sql, one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { nextRun } from "@/lib/schedule";
import { cleanPlace } from "@/lib/geocode";
import { cleanSchedule, REMINDER_CATEGORIES as CATS, type ReminderInput } from "@/lib/validate";

export const GET = handle(async () => {
  const user = await requireUser();
  const reminders = await sql(
    `SELECT * FROM reminders WHERE user_id = $1
     ORDER BY enabled DESC, next_at ASC NULLS LAST, created_at DESC`,
    [user.id],
  );
  return Response.json({ reminders });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<ReminderInput>(req);
  const title = String(b.title ?? "").trim().slice(0, 200);
  if (!title) throw new HttpError(400, "Give the reminder a title");
  const s = cleanSchedule(b);
  const category = CATS.includes(String(b.category)) && b.category !== "water" ? b.category : "other";
  const next = nextRun(s, new Date(), user.timezone);
  const pl = cleanPlace(b);
  const reminder = await one(
    `INSERT INTO reminders (user_id, title, details, category, kind, interval_min, time_of_day, once_at, window_start, window_end, next_at, enabled, days,
       place_name, place_address, place_country, place_lat, place_lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
    [
      user.id,
      title,
      String(b.details ?? "").slice(0, 2000),
      category,
      s.kind,
      s.interval_min ?? null,
      s.time_of_day ?? null,
      s.once_at ?? null,
      s.window_start ?? null,
      s.window_end ?? null,
      next,
      next !== null,
      s.days ?? null,
      pl.place_name,
      pl.place_address,
      pl.place_country,
      pl.place_lat,
      pl.place_lng,
    ],
  );
  return Response.json({ reminder });
});
