import { sql, one } from "@/lib/db";
import { handle, readJson, requireUser } from "@/lib/auth";
import { NOTE_CATEGORIES as CATEGORIES } from "@/lib/validate";

export const GET = handle(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const category = url.searchParams.get("category");
  const params: unknown[] = [user.id];
  let where = "user_id = $1";
  if (category && CATEGORIES.includes(category)) {
    params.push(category);
    where += ` AND category = $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (title ILIKE $${params.length} OR body ILIKE $${params.length})`;
  }
  const notes = await sql(
    `SELECT * FROM notes WHERE ${where} ORDER BY pinned DESC, updated_at DESC LIMIT 500`,
    params,
  );
  return Response.json({ notes });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ title?: string; body?: string; category?: string; pinned?: boolean }>(req);
  const category = CATEGORIES.includes(String(b.category)) ? b.category : "daily";
  const note = await one(
    `INSERT INTO notes (user_id, title, body, category, pinned) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [user.id, String(b.title ?? "").slice(0, 300), String(b.body ?? ""), category, !!b.pinned],
  );
  return Response.json({ note });
});
