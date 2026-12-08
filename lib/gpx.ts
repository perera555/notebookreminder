// Reads walk / run files exported from any watch app (GPX from Apple Health exporters, Strava, Huawei,
// Amazfit, Samsung…; TCX from Garmin, Polar…). No DOM needed, so it also runs in tests.

export type ImportedWalk = {
  name: string;
  mode: "walk" | "run";
  distance_m: number;
  duration_s: number;
  started_at: string | null;
  points: number;
  external_id: string;
  avg_hr: number | null;
  max_hr: number | null;
  calories: number | null;
};

type Pt = { lat: number; lon: number; t: number | null; hr?: number };

function haversine(a: Pt, b: Pt) {
  const R = 6371000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const tag = (xml: string, name: string) => new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "i").exec(xml)?.[1]?.trim();
const time = (s: string | undefined) => {
  const t = s ? Date.parse(s) : NaN;
  return isNaN(t) ? null : t;
};

function gpxPoints(xml: string): Pt[] {
  const pts: Pt[] = [];
  const re = /<(?:\w+:)?trkpt\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trkpt>|<(?:\w+:)?trkpt\b([^>]*)\/>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1] ?? m[3] ?? "";
    const lat = Number(/lat="([-\d.]+)"/.exec(attrs)?.[1]);
    const lon = Number(/lon="([-\d.]+)"/.exec(attrs)?.[1]);
    if (isNaN(lat) || isNaN(lon)) continue;
    const hr = Number(/<(?:\w+:)?(?:hr|heartrate)>(\d+)</i.exec(m[2] ?? "")?.[1]); // Garmin TrackPointExtension & others
    pts.push({ lat, lon, t: time(tag(m[2] ?? "", "time")), hr: hr > 0 ? hr : undefined });
  }
  return pts;
}

function tcxPoints(xml: string): Pt[] {
  const pts: Pt[] = [];
  const re = /<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const lat = Number(tag(m[1], "LatitudeDegrees"));
    const lon = Number(tag(m[1], "LongitudeDegrees"));
    const t = time(tag(m[1], "Time"));
    const hrv = Number(/<(?:\w+:)?HeartRateBpm\b[^>]*>\s*<(?:\w+:)?Value>(\d+)</i.exec(m[1])?.[1]);
    const hr = hrv > 0 ? hrv : undefined;
    if (!isNaN(lat) && !isNaN(lon) && tag(m[1], "LatitudeDegrees")) pts.push({ lat, lon, t, hr });
    else if (t !== null) pts.push({ lat: NaN, lon: NaN, t, hr }); // indoor / treadmill: time only
  }
  return pts;
}

function sumDistance(pts: Pt[]) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    if (isNaN(pts[i].lat) || isNaN(pts[i - 1].lat)) continue;
    const step = haversine(pts[i - 1], pts[i]);
    if (step < 1000) d += step; // skip GPS glitches
  }
  return d;
}

export function parseWorkoutFile(fileName: string, xml: string): ImportedWalk {
  const isTcx = /<(?:\w+:)?TrainingCenterDatabase\b/i.test(xml);
  const isGpx = /<(?:\w+:)?gpx\b/i.test(xml);
  if (!isTcx && !isGpx) throw new Error(`${fileName}: not a GPX or TCX file`);

  const pts = isTcx ? tcxPoints(xml) : gpxPoints(xml);
  let distance = sumDistance(pts);
  const times = pts.map((p) => p.t).filter((t): t is number => t !== null);
  let start = times.length ? Math.min(...times) : null;
  let duration = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 1000 : 0;

  let typeText = "";
  let calories: number | null = null;
  if (isTcx) {
    // Garmin & co. store exact totals per lap — prefer them over recomputing from points.
    const laps = [...xml.matchAll(/<(?:\w+:)?Lap\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?Lap>/gi)];
    const lapDist = laps.reduce((s, l) => s + (Number(/<(?:\w+:)?DistanceMeters>([\d.]+)</i.exec(l[2].replace(/<(?:\w+:)?Track\b[\s\S]*<\/(?:\w+:)?Track>/gi, ""))?.[1]) || 0), 0);
    const lapTime = laps.reduce((s, l) => s + (Number(tag(l[2], "TotalTimeSeconds")) || 0), 0);
    if (lapDist > 0) distance = lapDist;
    if (lapTime > 0) duration = lapTime;
    const lapStart = time(/StartTime="([^"]+)"/.exec(laps[0]?.[1] ?? "")?.[1]);
    if (lapStart) start = lapStart;
    const kcal = laps.reduce((s, l) => s + (Number(/<(?:\w+:)?Calories>(\d+)</i.exec(l[2])?.[1]) || 0), 0);
    if (kcal > 0) calories = kcal;
    typeText = /<(?:\w+:)?Activity\b[^>]*Sport="([^"]+)"/i.exec(xml)?.[1] ?? "";
  } else {
    typeText = tag(xml, "type") ?? "";
  }

  if (distance <= 0 && duration <= 0) throw new Error(`${fileName}: no track points found`);

  const speed = duration > 0 ? distance / duration : 0; // m/s
  const t = typeText.toLowerCase();
  const mode: "walk" | "run" = /run|^9$/.test(t) ? "run" : /walk|hik|^10$/.test(t) ? "walk" : speed > 2.3 ? "run" : "walk";
  const name = (tag(xml, "name") ?? fileName.replace(/\.(gpx|tcx)$/i, "")).replace(/<!\[CDATA\[|\]\]>/g, "").slice(0, 80);
  const startedAt = start ? new Date(start).toISOString() : null;
  const hrs = pts.map((p) => p.hr).filter((h): h is number => h !== undefined && h > 25 && h < 250);

  return {
    name,
    mode,
    distance_m: Math.round(distance),
    duration_s: Math.round(duration),
    started_at: startedAt,
    points: pts.length,
    external_id: `file:${startedAt ?? fileName}:${Math.round(distance)}`,
    avg_hr: hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null,
    max_hr: hrs.length ? Math.max(...hrs) : null,
    calories,
  };
}
