import bcrypt from "bcryptjs";
import { one } from "@/lib/db";
import { handle, HttpError, readJson, setSessionCookie, type User } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const body = await readJson<{ email?: string; password?: string; name?: string; timezone?: string; remember?: boolean }>(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const name = String(body.name ?? "").trim().slice(0, 80);
  const timezone = String(body.timezone ?? "Asia/Colombo").slice(0, 64);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters");

  // Emails are stored lower-case and trimmed, and the column is UNIQUE, so the same person can't register twice.
  const exists = await one("SELECT 1 FROM users WHERE email = $1", [email]);
  if (exists) throw new HttpError(409, "This email is already registered. Please log in instead.");

  // Everyone signs up as a normal user. Admin access needs the admin PIN (see /api/admin/unlock).
  const role = "user";

  const hash = await bcrypt.hash(password, 10);
  // ON CONFLICT covers two sign-ups with the same email at the same moment.
  const user = await one<User>(
    `INSERT INTO users (email, name, password_hash, role, timezone) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, name, role, timezone, disabled, created_at`,
    [email, name, hash, role, timezone],
  );
  if (!user) throw new HttpError(409, "This email is already registered. Please log in instead.");
  await setSessionCookie(user, body.remember !== false);
  return Response.json({ user });
});
