import bcrypt from "bcryptjs";
import { one } from "@/lib/db";
import { handle, HttpError, readJson, requireUser, type User } from "@/lib/auth";

export const GET = handle(async () => {
  const user = await requireUser();
  return Response.json({ user });
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireUser();
  const body = await readJson<{ name?: string; timezone?: string; currentPassword?: string; newPassword?: string }>(req);

  if (body.newPassword) {
    if (body.newPassword.length < 6) throw new HttpError(400, "New password must be at least 6 characters");
    const row = await one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [me.id]);
    if (!row || !(await bcrypt.compare(String(body.currentPassword ?? ""), row.password_hash))) {
      throw new HttpError(400, "Current password is wrong");
    }
    await one("UPDATE users SET password_hash = $2 WHERE id = $1", [me.id, await bcrypt.hash(body.newPassword, 10)]);
  }

  const user = await one<User>(
    `UPDATE users SET name = COALESCE($2, name), timezone = COALESCE($3, timezone) WHERE id = $1
     RETURNING id, email, name, role, timezone, disabled, created_at`,
    [me.id, body.name?.slice(0, 80) ?? null, body.timezone?.slice(0, 64) ?? null],
  );
  return Response.json({ user });
});
