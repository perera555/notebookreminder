import { unstable_rethrow } from "next/navigation";
import "server-only";
import { cookies } from "next/headers";
import { one } from "./db";
import {
  ADMIN_COOKIE,
  ADMIN_UNLOCK_HOURS,
  SESSION_COOKIE,
  SESSION_DAYS,
  signAdminUnlock,
  signSession,
  verifyAdminUnlock,
  verifySession,
} from "./session";

export type User = {
  id: number;
  email: string;
  name: string;
  role: "user" | "admin";
  timezone: string;
  disabled: boolean;
  created_at: string;
};

/** remember = stay logged in for 30 days; otherwise the cookie ends when the browser closes (max 1 day). */
export async function setSessionCookie(user: Pick<User, "id" | "role">, remember = true) {
  const token = await signSession({ uid: user.id, role: user.role }, remember ? SESSION_DAYS : 1);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember ? { maxAge: SESSION_DAYS * 24 * 60 * 60 } : {}),
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(ADMIN_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const session = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await one<User>(
    `UPDATE users SET last_seen_at = now() WHERE id = $1
     RETURNING id, email, name, role, timezone, disabled, created_at`,
    [session.uid],
  );
  if (!user || user.disabled) return null;
  return user;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Please log in");
  return user;
}

/** Admin role AND a valid admin-PIN unlock on this device. 428 tells the page to show the PIN pad. */
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") throw new HttpError(403, "Admins only");
  const jar = await cookies();
  if (!(await verifyAdminUnlock(jar.get(ADMIN_COOKIE)?.value, user.id))) {
    throw new HttpError(428, "Enter the admin PIN");
  }
  return user;
}

export async function setAdminUnlockCookie(uid: number) {
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, await signAdminUnlock(uid), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_UNLOCK_HOURS * 3600,
  });
}

export async function clearAdminUnlockCookie() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
}

/** Wraps a route handler: turns thrown HttpErrors into JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      // Let Next.js's own signals (e.g. "stop prerendering, this route is dynamic") pass through.
      unstable_rethrow(err);
      if (err instanceof HttpError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      console.error(err);
      const message = err instanceof Error ? err.message : "Server error";
      return Response.json({ error: message }, { status: 500 });
    }
  };
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}
