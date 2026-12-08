import "server-only";
import { one, sql } from "./db";
import { HttpError } from "./auth";

// Strava collects walks and runs from almost every watch (Apple Watch, Garmin, Samsung, Huawei,
// Amazfit, Coros, Polar, Suunto…). We read them with the Strava API.

const API = "https://www.strava.com";

export function stravaConfigured() {
  return Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET);
}

export function authorizeUrl(origin: string, state: string) {
  const u = new URL(`${API}/oauth/authorize`);
  u.searchParams.set("client_id", process.env.STRAVA_CLIENT_ID ?? "");
  u.searchParams.set("redirect_uri", `${origin}/api/strava/callback`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("approval_prompt", "auto");
  u.searchParams.set("scope", "read,activity:read_all");
  u.searchParams.set("state", state);
  return u.toString();
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string };
  message?: string;
};

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...params,
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok) throw new HttpError(502, `Strava: ${data.message ?? res.status}`);
  return data;
}

export async function connectWithCode(userId: number, code: string) {
  const t = await tokenRequest({ code, grant_type: "authorization_code" });
  if (!t.athlete) throw new HttpError(502, "Strava did not return an athlete");
  const name = [t.athlete.firstname, t.athlete.lastname].filter(Boolean).join(" ");
  await sql(
    `INSERT INTO strava_accounts (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id) DO UPDATE SET athlete_id = EXCLUDED.athlete_id, athlete_name = EXCLUDED.athlete_name,
       access_token = EXCLUDED.access_token, refresh_token = EXCLUDED.refresh_token, expires_at = EXCLUDED.expires_at`,
    [userId, t.athlete.id, name, t.access_token, t.refresh_token, t.expires_at],
  );
}

type Account = { user_id: number; access_token: string; refresh_token: string; expires_at: string; last_sync_at: Date | null };

async function freshToken(acc: Account) {
  if (Number(acc.expires_at) - 120 > Date.now() / 1000) return acc.access_token;
  const t = await tokenRequest({ refresh_token: acc.refresh_token, grant_type: "refresh_token" });
  await sql("UPDATE strava_accounts SET access_token=$2, refresh_token=$3, expires_at=$4 WHERE user_id=$1", [
    acc.user_id,
    t.access_token,
    t.refresh_token,
    t.expires_at,
  ]);
  return t.access_token;
}

type Activity = {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  start_date: string;
  has_heartrate?: boolean;
  average_heartrate?: number;
  max_heartrate?: number;
};

const WALK_TYPES = new Set(["Walk", "Hike"]);
const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

/** Imports new walks / runs since the last sync (first sync: last 60 days). Returns how many were added. */
export async function syncStrava(userId: number): Promise<{ imported: number; checked: number }> {
  const acc = await one<Account>("SELECT * FROM strava_accounts WHERE user_id = $1", [userId]);
  if (!acc) throw new HttpError(400, "Strava is not connected");
  const token = await freshToken(acc);

  const since = acc.last_sync_at
    ? Math.floor(new Date(acc.last_sync_at).getTime() / 1000) - 2 * 86400 // overlap: watches can upload late
    : Math.floor(Date.now() / 1000) - 60 * 86400;

  let imported = 0;
  let checked = 0;
  for (let page = 1; page <= 5; page++) {
    const res = await fetch(`${API}/api/v3/athlete/activities?after=${since}&per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.status === 429) throw new HttpError(429, "Strava rate limit reached — try again in 15 minutes");
    if (!res.ok) throw new HttpError(502, `Strava returned ${res.status}`);
    const list = (await res.json()) as Activity[];
    checked += list.length;
    for (const a of list) {
      const kind = a.sport_type ?? a.type ?? "";
      if (!WALK_TYPES.has(kind) && !RUN_TYPES.has(kind)) continue;
      const row = await one(
        `INSERT INTO walks (user_id, mode, distance_m, duration_s, source, started_at, ground_name, external_id, avg_hr, max_hr)
         VALUES ($1,$2,$3,$4,'strava',$5,$6,$7,$8,$9)
         ON CONFLICT (user_id, external_id) DO NOTHING RETURNING id`,
        [userId, RUN_TYPES.has(kind) ? "run" : "walk", a.distance, a.moving_time || a.elapsed_time, a.start_date, a.name?.slice(0, 100) ?? null, `strava:${a.id}`,
         a.has_heartrate && a.average_heartrate ? Math.round(a.average_heartrate) : null,
         a.has_heartrate && a.max_heartrate ? Math.round(a.max_heartrate) : null],
      );
      if (row) imported++;
    }
    if (list.length < 100) break;
  }
  await sql("UPDATE strava_accounts SET last_sync_at = now() WHERE user_id = $1", [userId]);
  return { imported, checked };
}

export async function disconnectStrava(userId: number) {
  const acc = await one<Account>("SELECT * FROM strava_accounts WHERE user_id = $1", [userId]);
  if (!acc) return;
  try {
    await fetch(`${API}/oauth/deauthorize`, {
      method: "POST",
      headers: { Authorization: `Bearer ${acc.access_token}` },
    });
  } catch {}
  await sql("DELETE FROM strava_accounts WHERE user_id = $1", [userId]);
}
