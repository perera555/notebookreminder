import { HttpError } from "./auth";
import { hmToMin, type Schedule } from "./schedule";

export const NOTE_CATEGORIES = ["learning", "daily", "work", "personal", "other"];
export const REMINDER_CATEGORIES = ["study", "work", "health", "water", "other"];

export type ReminderInput = {
  title?: string;
  details?: string;
  category?: string;
  kind?: string;
  interval_min?: number | null;
  time_of_day?: string | null;
  once_at?: string | null;
  window_start?: string | null;
  window_end?: string | null;
  days?: number[] | null;
  place_name?: string | null;
  place_address?: string | null;
  place_country?: string | null;
  place_lat?: number | null;
  place_lng?: number | null;
  enabled?: boolean;
};

export function cleanSchedule(b: ReminderInput): Schedule {
  const kind = b.kind === "daily" || b.kind === "once" ? b.kind : "interval";
  const s: Schedule = { kind };
  const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  s.days = days.length === 0 || days.length === 7 ? null : days;
  if (kind === "interval") {
    const iv = Math.round(Number(b.interval_min ?? 60));
    if (!(iv >= 5 && iv <= 24 * 60)) throw new HttpError(400, "Repeat every 5 minutes to 24 hours");
    s.interval_min = iv;
    s.window_start = hmToMin(b.window_start) !== null ? b.window_start : null;
    s.window_end = hmToMin(b.window_end) !== null ? b.window_end : null;
  } else if (kind === "daily") {
    if (hmToMin(b.time_of_day) === null) throw new HttpError(400, "Pick a time of day");
    s.time_of_day = b.time_of_day;
  } else {
    const t = b.once_at ? new Date(b.once_at) : null;
    if (!t || isNaN(t.getTime())) throw new HttpError(400, "Pick a date and time");
    s.once_at = t.toISOString();
  }
  return s;
}
