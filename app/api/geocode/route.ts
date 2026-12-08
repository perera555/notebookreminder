import { handle, HttpError, requireUser } from "@/lib/auth";
import { reverseGeocode, searchPlaces } from "@/lib/geocode";

// GET ?lat=..&lng=..  → the address of a GPS point
// GET ?q=School Road   → up to 5 matching places
export const GET = handle(async (req: Request) => {
  // Read the request first: it marks this handler as dynamic before cookies() are touched.
  const url = new URL(req.url);
  await requireUser();
  const q = url.searchParams.get("q");
  if (q !== null) return Response.json({ places: await searchPlaces(q) });
  if (!url.searchParams.get("lat") || !url.searchParams.get("lng")) throw new HttpError(400, "Give lat and lng, or q");
  const place = await reverseGeocode(Number(url.searchParams.get("lat")), Number(url.searchParams.get("lng")));
  return Response.json({ place });
});
