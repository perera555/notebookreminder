import { one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { NOTE_CATEGORIES as CATEGORIES } from "@/lib/validate";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/notes/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const b = await readJson<{ title?: string; body?: string; category?: string; pinned?: boolean }>(req);
  const category = b.category && CATEGORIES.includes(b.category) ? b.category : null;
  const note = await one(
    `UPDATE notes SET
       title = COALESCE($3, title), body = COALESCE($4, body),
       category = COALESCE($5, category), pinned = COALESCE($6, pinned), updated_at = now()
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [Number(id), user.id, b.title?.slice(0, 300) ?? null, b.body ?? null, category, b.pinned ?? null],
  );
  if (!note) throw new HttpError(404, "Note not found");
  return Response.json({ note });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/notes/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await one("DELETE FROM notes WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  return Response.json({ ok: true });
});
