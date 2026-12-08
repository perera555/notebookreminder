import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { currentUser } from "@/lib/auth";
import { authorizeUrl, stravaConfigured } from "@/lib/strava";

// Sends the user to Strava to approve access. A random state cookie protects the callback.
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const user = await currentUser();
  if (!user) return Response.redirect(`${origin}/login`, 302);
  if (!stravaConfigured()) return Response.redirect(`${origin}/exercise?strava=not-configured`, 302);

  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  jar.set("strava_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/strava",
    maxAge: 600,
  });
  return Response.redirect(authorizeUrl(origin, state), 302);
}
