import { one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { renamePlace } from "@/lib/places";

// PATCH { name } → rename this place (e.g. "Home", "School"). Every visit at the same spot gets the name.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/places/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { name } = await readJson<{ name?: string }>(req);
  const clean = String(name ?? "").trim().slice(0, 100);
  if (!clean) throw new HttpError(400, "Give the place a name");
  const updated = await renamePlace(user.id, Number(id), clean);
  if (!updated) throw new HttpError(404, "Place not found");
  return Response.json({ updated });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/places/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await one("DELETE FROM visits WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  return Response.json({ ok: true });
});
