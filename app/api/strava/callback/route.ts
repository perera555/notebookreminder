import { cookies } from "next/headers";
import { currentUser } from "@/lib/auth";
import { connectWithCode, syncStrava } from "@/lib/strava";

// Strava sends the user back here after they approve (or cancel).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (status: string) => Response.redirect(`${url.origin}/exercise?strava=${status}`, 302);

  const user = await currentUser();
  if (!user) return Response.redirect(`${url.origin}/login`, 302);

  const jar = await cookies();
  const expected = jar.get("strava_state")?.value;
  jar.delete({ name: "strava_state", path: "/api/strava" });

  if (url.searchParams.get("error")) return back("cancelled");
  const code = url.searchParams.get("code");
  if (!code || !expected || url.searchParams.get("state") !== expected) return back("failed");
  if (!(url.searchParams.get("scope") ?? "").includes("activity:read")) return back("no-permission");

  try {
    await connectWithCode(user.id, code);
    await syncStrava(user.id).catch(() => {}); // first import; the page can retry
    return back("connected");
  } catch (err) {
    console.error("strava connect failed", err);
    return back("failed");
  }
}
