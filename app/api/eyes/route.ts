import { one, sql } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";

const TESTS = ["acuity", "amsler", "astigmatism", "contrast", "photo", "symptoms"];

export const GET = handle(async () => {
  const user = await requireUser();
  const checks = await sql(
    `SELECT id, test, eye, score_pct, result, level, details, photo, created_at
     FROM eye_checks WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [user.id],
  );
  return Response.json({ checks });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{
    test?: string;
    eye?: string;
    score_pct?: number | null;
    result?: string;
    level?: string;
    details?: Record<string, unknown>;
    photo?: string | null;
  }>(req);
  if (!TESTS.includes(String(b.test))) throw new HttpError(400, "Unknown test");
  const eye = ["left", "right", "both"].includes(String(b.eye)) ? b.eye : "both";
  const level = ["good", "ok", "warn", "bad"].includes(String(b.level)) ? b.level : "ok";
  let photo: string | null = null;
  if (b.photo) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo)) throw new HttpError(400, "Photo must be a JPEG");
    if (b.photo.length > 400_000) throw new HttpError(413, "Photo too large");
    photo = b.photo;
  }
  const score = b.score_pct === null || b.score_pct === undefined ? null : Math.max(0, Math.min(120, Math.round(Number(b.score_pct))));
  const row = await one(
    `INSERT INTO eye_checks (user_id, test, eye, score_pct, result, level, details, photo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id, test, eye, score_pct, result, level, details, photo, created_at`,
    [user.id, b.test, eye, score, String(b.result ?? "").slice(0, 300), level, JSON.stringify(b.details ?? {}).slice(0, 5000), photo],
  );
  return Response.json({ check: row });
});

export const DELETE = handle(async (req: Request) => {
  const user = await requireUser();
  const id = Number(new URL(req.url).searchParams.get("id"));
  await one("DELETE FROM eye_checks WHERE id = $1 AND user_id = $2", [id, user.id]);
  return Response.json({ ok: true });
});
