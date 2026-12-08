import { one } from "@/lib/db";
import { handle, requireUser } from "@/lib/auth";

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/water/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await one("DELETE FROM water_logs WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  return Response.json({ ok: true });
});
