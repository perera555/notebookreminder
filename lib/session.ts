// Shared by proxy.ts and the server: signing and checking the session cookie.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "nr_session";
export const SESSION_DAYS = 30;

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set (at least 16 characters). See .env.example.");
  }
  return new TextEncoder().encode(secret);
}

export type SessionPayload = { uid: number; role: "user" | "admin" };

export async function signSession(payload: SessionPayload, days = SESSION_DAYS) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${days}d`)
    .sign(secretKey());
}

// Second cookie, set only after the admin PIN is entered. Short-lived.
export const ADMIN_COOKIE = "nr_admin";
export const ADMIN_UNLOCK_HOURS = 12;

export async function signAdminUnlock(uid: number) {
  return new SignJWT({ uid, adm: true })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_UNLOCK_HOURS}h`)
    .sign(secretKey());
}

export async function verifyAdminUnlock(token: string | undefined, uid: number): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return payload.adm === true && payload.uid === uid;
  } catch {
    return false;
  }
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (typeof payload.uid !== "number") return null;
    return { uid: payload.uid, role: payload.role === "admin" ? "admin" : "user" };
  } catch {
    return null;
  }
}
