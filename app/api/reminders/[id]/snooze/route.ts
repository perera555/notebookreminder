import { one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";

/** "Remind me again in N minutes": moves the next alert. The normal schedule continues after it. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/reminders/[id]/snooze">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { minutes } = await readJson<{ minutes?: number }>(req);
  const m = Math.round(Number(minutes ?? 30));
  if (!(m >= 1 && m <= 24 * 60)) throw new HttpError(400, "Snooze 1 minute to 24 hours");
  const row = await one<{ next_at: string }>(
    `UPDATE reminders SET next_at = now() + make_interval(mins => $3), enabled = true
     WHERE id = $1 AND user_id = $2 RETURNING next_at`,
    [Number(id), user.id, m],
  );
  if (!row) throw new HttpError(404, "Reminder not found");
  return Response.json({ next_at: row.next_at });
});
