import { sql } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { recordPosition, type Visit } from "@/lib/places";

// GET ?days=7 → your visits (newest first) for the last N days.
export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 7));
  const visits = await sql<Visit>(
    `SELECT * FROM visits WHERE user_id = $1 AND last_seen_at >= now() - make_interval(days => $2)
     ORDER BY arrived_at DESC LIMIT 2000`,
    [user.id, days],
  );
  return Response.json({ visits, days });
});

// POST { lat, lng, accuracy? } → "I am here now".
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ lat?: number; lng?: number; accuracy?: number }>(req);
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || (b.lat === undefined || b.lng === undefined)) {
    throw new HttpError(400, "Bad location");
  }
  if (b.accuracy !== undefined && Number(b.accuracy) > 500) {
    throw new HttpError(422, "Location is not accurate enough yet. Try again outside or with GPS on.");
  }
  return Response.json(await recordPosition(user.id, lat, lng));
});

// DELETE → clear the whole place diary.
export const DELETE = handle(async () => {
  const user = await requireUser();
  await sql("DELETE FROM visits WHERE user_id = $1", [user.id]);
  return Response.json({ ok: true });
});
