import bcrypt from "bcryptjs";
import { one } from "@/lib/db";
import { handle, HttpError, readJson, setSessionCookie, type User } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const body = await readJson<{ email?: string; password?: string; timezone?: string; remember?: boolean }>(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const row = await one<User & { password_hash: string }>(
    "SELECT id, email, name, role, timezone, disabled, created_at, password_hash FROM users WHERE email = $1",
    [email],
  );
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    throw new HttpError(401, "Wrong email or password");
  }
  if (row.disabled) throw new HttpError(403, "This account has been disabled by an admin");
  if (body.timezone && body.timezone !== row.timezone) {
    await one("UPDATE users SET timezone = $2 WHERE id = $1", [row.id, String(body.timezone).slice(0, 64)]);
  }
  await setSessionCookie(row, body.remember !== false);
  const { password_hash: _omit, ...user } = row;
  void _omit;
  return Response.json({ user });
});
