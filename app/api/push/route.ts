import { sql } from "@/lib/db";
import { handle, HttpError, readJson, requireUser } from "@/lib/auth";
import { pushEnabled, pushToUser } from "@/lib/push";

/** Save this device's push subscription. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>(req);
  if (!b.endpoint || !b.keys?.p256dh || !b.keys?.auth) throw new HttpError(400, "Bad subscription");
  await sql(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [user.id, b.endpoint, b.keys.p256dh, b.keys.auth],
  );
  return Response.json({ ok: true });
});

export const DELETE = handle(async (req: Request) => {
  const user = await requireUser();
  const b = await readJson<{ endpoint?: string }>(req);
  await sql("DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2", [user.id, b.endpoint ?? ""]);
  return Response.json({ ok: true });
});

/** Send a test notification to all of my devices. */
export const PUT = handle(async () => {
  const user = await requireUser();
  if (!pushEnabled()) throw new HttpError(503, "Push is not configured on the server (VAPID keys missing)");
  const sent = await pushToUser(user.id, {
    title: "Test notification ✅",
    body: "Notifications are working on this device.",
    url: "/settings",
  });
  return Response.json({ sent });
});
