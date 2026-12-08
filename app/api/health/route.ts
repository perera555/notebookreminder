import { one, sql } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { VITAL_BY_KIND, type VitalKind } from "@/lib/vitals";

/** Health readings plus heart-rate data from watch walks. */
export const GET = handle(async () => {
  const user = await requireUser();
  const [vitals, watchHr] = await Promise.all([
    sql("SELECT * FROM vitals WHERE user_id = $1 ORDER BY measured_at DESC LIMIT 500", [user.id]),
    sql(
      `SELECT id, mode, distance_m, duration_s, avg_hr, max_hr, calories, started_at FROM walks
       WHERE user_id = $1 AND avg_hr IS NOT NULL ORDER BY started_at DESC LIMIT 30`,
      [user.id],
    ),
  ]);
  return Response.json({ vitals, watchHr });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ kind?: string; value1?: number; value2?: number | null; note?: string; measured_at?: string }>(req);
  const def = VITAL_BY_KIND[b.kind as VitalKind];
  if (!def) throw new HttpError(400, "Unknown reading");
  const v1 = Number(b.value1);
  if (!(v1 >= def.range[0] && v1 <= def.range[1])) throw new HttpError(400, `${def.name} must be ${def.range[0]}–${def.range[1]} ${def.unit}`);
  let v2: number | null = null;
  if (def.range2) {
    v2 = Number(b.value2);
    if (!(v2 >= def.range2[0] && v2 <= def.range2[1])) throw new HttpError(400, `Lower number must be ${def.range2[0]}–${def.range2[1]}`);
  }
  const at = b.measured_at ? new Date(b.measured_at) : new Date();
  const row = await one(
    `INSERT INTO vitals (user_id, kind, value1, value2, note, measured_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [user.id, def.kind, v1, v2, String(b.note ?? "").slice(0, 300), isNaN(at.getTime()) ? new Date() : at],
  );
  return Response.json({ vital: row });
});

export const DELETE = handle(async (req: Request) => {
  const user = await requireUser();
  const id = Number(new URL(req.url).searchParams.get("id"));
  await one("DELETE FROM vitals WHERE id = $1 AND user_id = $2", [id, user.id]);
  return Response.json({ ok: true });
});
