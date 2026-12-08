// Address lookup with OpenStreetMap Nominatim (free, no key). Called from our server only, when the user
// taps "Use my location" or searches an address. Policy: identify the app and stay under 1 request/second.
import { HttpError } from "./auth";

export type Place = { name: string; address: string; country: string; lat: number; lng: number };

const BASE = "https://nominatim.openstreetmap.org";
const HEADERS = { "User-Agent": "NotebookReminder/1.0 (personal reminders app)", "Accept-Language": "en" };

type NominatimHit = {
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
};

function toPlace(h: NominatimHit): Place {
  const a = h.address ?? {};
  const name =
    h.name ||
    a.amenity ||
    a.building ||
    a.road ||
    a.suburb ||
    a.village ||
    a.town ||
    a.city ||
    (h.display_name ?? "").split(",")[0] ||
    "Here";
  return {
    name: name.slice(0, 100),
    address: (h.display_name ?? "").slice(0, 300),
    country: (a.country ?? "").slice(0, 80),
    lat: Number(h.lat),
    lng: Number(h.lon),
  };
}

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res || !res.ok) throw new HttpError(502, "Address lookup is not available right now. Type the place instead.");
  return res.json();
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place> {
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new HttpError(400, "Bad location");
  const hit = (await get(`${BASE}/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}`)) as NominatimHit & { error?: string };
  if (!hit || hit.error) throw new HttpError(404, "No address found here");
  return { ...toPlace(hit), lat, lng };
}

export async function searchPlaces(q: string): Promise<Place[]> {
  const query = q.trim().slice(0, 200);
  if (query.length < 3) return [];
  const hits = (await get(`${BASE}/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(query)}`)) as NominatimHit[];
  return Array.isArray(hits) ? hits.map(toPlace) : [];
}

/** Checks the place fields sent with a reminder. Returns null when no place is given. */
export function cleanPlace(b: {
  place_name?: unknown;
  place_address?: unknown;
  place_country?: unknown;
  place_lat?: unknown;
  place_lng?: unknown;
}) {
  const name = String(b.place_name ?? "").trim().slice(0, 100);
  if (!name) return { place_name: null, place_address: null, place_country: null, place_lat: null, place_lng: null };
  const lat = b.place_lat === null || b.place_lat === undefined || b.place_lat === "" ? NaN : Number(b.place_lat);
  const lng = b.place_lng === null || b.place_lng === undefined || b.place_lng === "" ? NaN : Number(b.place_lng);
  const hasPos = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return {
    place_name: name,
    place_address: String(b.place_address ?? "").trim().slice(0, 300) || null,
    place_country: String(b.place_country ?? "").trim().slice(0, 80) || null,
    place_lat: hasPos ? lat : null,
    place_lng: hasPos ? lng : null,
  };
}
