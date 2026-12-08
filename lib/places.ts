import "server-only";
import { one, sql } from "./db";
import { reverseGeocode } from "./geocode";

export type Visit = {
  id: number;
  lat: number;
  lng: number;
  name: string;
  address: string;
  country: string;
  arrived_at: string;
  last_seen_at: string;
};

/** Same place if closer than this (metres). */
export const SAME_PLACE_M = 150;
/** A new stay starts if you were away from the app longer than this, even at the same place. */
const NEW_STAY_AFTER_MS = 6 * 60 * 60_000;

export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Earlier visits near a point (a ~300 m box, then exact distance), newest first. */
async function nearby(userId: number, lat: number, lng: number) {
  const dLat = 0.003;
  const dLng = 0.003 / Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const rows = await sql<Visit>(
    `SELECT * FROM visits WHERE user_id = $1 AND lat BETWEEN $2 AND $3 AND lng BETWEEN $4 AND $5
     ORDER BY arrived_at DESC LIMIT 50`,
    [userId, lat - dLat, lat + dLat, lng - dLng, lng + dLng],
  );
  return rows.filter((v) => distanceM(lat, lng, v.lat, v.lng) < SAME_PLACE_M);
}

/**
 * Records that the user is at (lat, lng) now. Still at the last place → only last_seen_at moves on.
 * Somewhere new → a new visit. A place you have been before keeps its name (e.g. one you renamed "Home");
 * otherwise the address is looked up on the map.
 */
export async function recordPosition(userId: number, lat: number, lng: number): Promise<{ visit: Visit; isNew: boolean }> {
  const last = await one<Visit>("SELECT * FROM visits WHERE user_id = $1 ORDER BY arrived_at DESC LIMIT 1", [userId]);
  if (
    last &&
    distanceM(lat, lng, last.lat, last.lng) < SAME_PLACE_M &&
    Date.now() - new Date(last.last_seen_at).getTime() < NEW_STAY_AFTER_MS
  ) {
    const visit = await one<Visit>("UPDATE visits SET last_seen_at = now() WHERE id = $1 RETURNING *", [last.id]);
    return { visit: visit!, isNew: false };
  }

  let place = { name: "", address: "", country: "" };
  const known = (await nearby(userId, lat, lng))[0];
  if (known) place = { name: known.name, address: known.address, country: known.country };
  else {
    try {
      const p = await reverseGeocode(lat, lng);
      place = { name: p.name, address: p.address, country: p.country };
    } catch {
      place = { name: "Unknown place", address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, country: "" };
    }
  }
  const visit = await one<Visit>(
    `INSERT INTO visits (user_id, lat, lng, name, address, country) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [userId, lat, lng, place.name, place.address, place.country],
  );
  return { visit: visit!, isNew: true };
}

/** Renames a place: this visit and every other visit at the same spot. */
export async function renamePlace(userId: number, id: number, name: string): Promise<number> {
  const v = await one<Visit>("SELECT * FROM visits WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!v) return 0;
  const ids = (await nearby(userId, v.lat, v.lng)).map((x) => x.id);
  if (!ids.includes(v.id)) ids.push(v.id);
  const rows = await sql("UPDATE visits SET name = $3 WHERE user_id = $1 AND id = ANY($2::int[]) RETURNING id", [userId, ids, name]);
  return rows.length;
}
