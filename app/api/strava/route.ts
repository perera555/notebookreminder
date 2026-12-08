import { one } from "@/lib/db";
import { handle, requireUser } from "@/lib/auth";
import { disconnectStrava, stravaConfigured, syncStrava } from "@/lib/strava";

/** Connection status for the Exercise page. */
export const GET = handle(async () => {
  const user = await requireUser();
  const acc = await one<{ athlete_name: string; last_sync_at: string | null }>(
    "SELECT athlete_name, last_sync_at FROM strava_accounts WHERE user_id = $1",
    [user.id],
  );
  return Response.json({ configured: stravaConfigured(), connected: Boolean(acc), athlete: acc?.athlete_name ?? null, lastSync: acc?.last_sync_at ?? null });
});

/** Import new watch walks / runs now. */
export const POST = handle(async () => {
  const user = await requireUser();
  const result = await syncStrava(user.id);
  return Response.json(result);
});

export const DELETE = handle(async () => {
  const user = await requireUser();
  await disconnectStrava(user.id);
  return Response.json({ ok: true });
});
