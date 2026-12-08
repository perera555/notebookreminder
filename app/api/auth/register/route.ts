import bcrypt from "bcryptjs";
import { one } from "@/lib/db";
import { handle, HttpError, readJson, setSessionCookie, type User } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const body = await readJson<{ email?: string; password?: string; name?: string; timezone?: string }>(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const name = String(body.name ?? "").trim().slice(0, 80);
  const timezone = String(body.timezone ?? "Asia/Colombo").slice(0, 64);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters");

  const exists = await one("SELECT 1 FROM users WHERE email = $1", [email]);
  if (exists) throw new HttpError(409, "An account with this email already exists");

  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const hasAdmin = await one("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");
  // The first account becomes admin, as does any email listed in ADMIN_EMAILS.
  const role = !hasAdmin || adminEmails.includes(email) ? "admin" : "user";

  const hash = await bcrypt.hash(password, 10);
  const user = await one<User>(
    `INSERT INTO users (email, name, password_hash, role, timezone) VALUES ($1,$2,$3,$4,$5)
     RETURNING id, email, name, role, timezone, disabled, created_at`,
    [email, name, hash, role, timezone],
  );
  if (!user) throw new HttpError(500, "Could not create account");
  await setSessionCookie(user);
  return Response.json({ user });
});
