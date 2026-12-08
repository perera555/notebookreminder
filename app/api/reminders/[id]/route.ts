import { one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { nextRun, type Schedule } from "@/lib/schedule";
import { cleanSchedule, type ReminderInput } from "@/lib/validate";
import { cleanPlace } from "@/lib/geocode";

type Row = Schedule & { id: number; title: string; details: string; category: string; enabled: boolean };

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/reminders/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const current = await one<Row>("SELECT * FROM reminders WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  if (!current) throw new HttpError(404, "Reminder not found");
  const b = await readJson<ReminderInput>(req);

  const touchesSchedule = ["kind", "interval_min", "time_of_day", "once_at", "window_start", "window_end", "days"].some(
    (k) => k in b,
  );
  const s = touchesSchedule ? cleanSchedule({ ...current, ...b } as ReminderInput) : (current as Schedule);
  const enabled = b.enabled ?? current.enabled;
  const next = enabled ? nextRun(s, new Date(), user.timezone) : null;
  // Sending place_name changes the place (empty removes it); otherwise the place stays.
  const pl = cleanPlace("place_name" in b ? b : (current as ReminderInput));

  const reminder = await one(
    `UPDATE reminders SET title=$3, details=$4, kind=$5, interval_min=$6, time_of_day=$7, once_at=$8,
       window_start=$9, window_end=$10, enabled=$11, next_at=$12, days=$13,
       place_name=$14, place_address=$15, place_country=$16, place_lat=$17, place_lng=$18
     WHERE id=$1 AND user_id=$2 RETURNING *`,
    [
      current.id,
      user.id,
      b.title?.trim().slice(0, 200) || current.title,
      b.details ?? current.details,
      s.kind,
      s.interval_min ?? null,
      s.time_of_day ?? null,
      s.once_at ?? null,
      s.window_start ?? null,
      s.window_end ?? null,
      enabled && next !== null,
      next,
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

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/reminders/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await one("DELETE FROM reminders WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  return Response.json({ ok: true });
});
