import { sql, one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";

/** Everything the Exercise page needs: walks/runs, workouts, saved grounds, and weekly totals. */
export const GET = handle(async () => {
  const user = await requireUser();
  const [walks, workouts, grounds, totals] = await Promise.all([
    sql("SELECT * FROM walks WHERE user_id = $1 ORDER BY started_at DESC LIMIT 60", [user.id]),
    sql("SELECT * FROM workouts WHERE user_id = $1 ORDER BY performed_at DESC LIMIT 60", [user.id]),
    sql("SELECT * FROM grounds WHERE user_id = $1 ORDER BY name", [user.id]),
    one<{ week_m: string; week_s: string; week_steps: string; workout_min: string; today_m: string }>(
      `SELECT
         COALESCE((SELECT SUM(distance_m) FROM walks WHERE user_id = $1 AND started_at > now() - interval '7 days'),0) AS week_m,
         COALESCE((SELECT SUM(duration_s) FROM walks WHERE user_id = $1 AND started_at > now() - interval '7 days'),0) AS week_s,
         COALESCE((SELECT SUM(steps) FROM walks WHERE user_id = $1 AND started_at > now() - interval '7 days'),0) AS week_steps,
         COALESCE((SELECT SUM(minutes) FROM workouts WHERE user_id = $1 AND performed_at > now() - interval '7 days'),0) AS workout_min,
         COALESCE((SELECT SUM(distance_m) FROM walks WHERE user_id = $1
                    AND (started_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date),0) AS today_m`,
      [user.id, user.timezone],
    ),
  ]);
  return Response.json({
    walks,
    workouts,
    grounds,
    totals: {
      weekKm: Number(totals?.week_m ?? 0) / 1000,
      weekMinutes: Math.round(Number(totals?.week_s ?? 0) / 60),
      weekSteps: Number(totals?.week_steps ?? 0),
      workoutMinutes: Number(totals?.workout_min ?? 0),
      todayKm: Number(totals?.today_m ?? 0) / 1000,
    },
  });
});

type Body =
  | {
      kind: "walk";
      mode?: string;
      distance_m?: number;
      duration_s?: number;
      steps?: number;
      laps?: number;
      lap_m?: number | null;
      ground_name?: string | null;
      source?: string;
      started_at?: string;
      external_id?: string;
      avg_hr?: number | null;
      max_hr?: number | null;
      calories?: number | null;
    }
  | { kind: "workout"; type?: string; minutes?: number; sets?: number; reps?: number; notes?: string }
  | { kind: "ground"; name?: string; lap_m?: number };

const n = (v: unknown, max: number) => Math.max(0, Math.min(max, Number(v) || 0));

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<Body>(req);

  if (b.kind === "walk") {
    const started = b.started_at ? new Date(b.started_at) : new Date();
    const source = ["manual", "gpx"].includes(String(b.source)) ? String(b.source) : "gps";
    const externalId = source === "gpx" && b.external_id ? String(b.external_id).slice(0, 120) : null;
    const row = await one(
      `INSERT INTO walks (user_id, mode, distance_m, duration_s, steps, laps, lap_m, ground_name, source, started_at, external_id, avg_hr, max_hr, calories)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (user_id, external_id) DO NOTHING RETURNING *`,
      [
        user.id,
        b.mode === "run" ? "run" : "walk",
        n(b.distance_m, 200_000),
        Math.round(n(b.duration_s, 86_400)),
        Math.round(n(b.steps, 200_000)),
        Math.round(n(b.laps, 10_000)),
        b.lap_m ? n(b.lap_m, 10_000) : null,
        b.ground_name?.slice(0, 100) ?? null,
        source,
        isNaN(started.getTime()) ? new Date() : started,
        externalId,
        b.avg_hr ? Math.round(n(b.avg_hr, 250)) || null : null,
        b.max_hr ? Math.round(n(b.max_hr, 250)) || null : null,
        b.calories ? Math.round(n(b.calories, 20000)) || null : null,
      ],
    );
    return Response.json({ walk: row, duplicate: row === null });
  }

  if (b.kind === "workout") {
    const type = String(b.type ?? "").trim().slice(0, 60);
    if (!type) throw new HttpError(400, "Choose an exercise");
    const row = await one(
      `INSERT INTO workouts (user_id, type, minutes, sets, reps, notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [user.id, type, Math.round(n(b.minutes, 1440)), Math.round(n(b.sets, 1000)), Math.round(n(b.reps, 100_000)), String(b.notes ?? "").slice(0, 1000)],
    );
    return Response.json({ workout: row });
  }

  if (b.kind === "ground") {
    const name = String(b.name ?? "").trim().slice(0, 100);
    const lap = n(b.lap_m, 20_000);
    if (!name || lap < 20) throw new HttpError(400, "Give the ground a name and a lap of at least 20 m");
    const row = await one("INSERT INTO grounds (user_id, name, lap_m) VALUES ($1,$2,$3) RETURNING *", [user.id, name, lap]);
    return Response.json({ ground: row });
  }

  throw new HttpError(400, "Unknown kind");
});

export const DELETE = handle(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  const table = { walk: "walks", workout: "workouts", ground: "grounds" }[url.searchParams.get("kind") ?? ""];
  if (!table || !id) throw new HttpError(400, "Missing kind or id");
  await one(`DELETE FROM ${table} WHERE id = $1 AND user_id = $2`, [id, user.id]);
  return Response.json({ ok: true });
});
