// Works out when a reminder should fire next. Used by the server (cron + tick) and the browser (preview, .ics).

export type ReminderKind = "interval" | "daily" | "once";

export type Schedule = {
  kind: ReminderKind;
  interval_min?: number | null;
  time_of_day?: string | null; // "HH:MM" for daily
  once_at?: string | Date | null; // for once
  window_start?: string | null; // "HH:MM" active hours (interval only)
  window_end?: string | null;
  days?: number[] | null; // allowed weekdays, 0 = Sunday … 6 = Saturday; null/empty = every day
};

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Weekday (0 = Sunday) of `d` in time zone `tz`. */
export function localWeekday(d: Date, tz: string): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
  return WEEKDAYS.indexOf(name);
}

const everyDay = (days?: number[] | null) => !days || days.length === 0 || days.length === 7;

export function describeDays(days?: number[] | null): string {
  if (everyDay(days)) return "Every day";
  const set = [...new Set(days)].sort();
  if (set.join() === "1,2,3,4,5") return "Mon–Fri";
  if (set.join() === "0,6") return "Weekends";
  return set.map((d) => WEEKDAYS[d]).join(", ");
}

export function hmToMin(hm: string | null | undefined): number | null {
  if (!hm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function minToHm(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Minutes since local midnight (with fractions) of `d` in time zone `tz`. */
export function localMinutes(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute") + get("second") / 60;
}

/** The slots (minutes since midnight) at which an interval reminder fires each day. */
export function intervalSlots(s: Schedule): number[] {
  const iv = Math.max(5, Math.round(s.interval_min ?? 60));
  let start = hmToMin(s.window_start) ?? 0;
  let end = hmToMin(s.window_end) ?? 24 * 60 - 1;
  if (end <= start) {
    start = 0;
    end = 24 * 60 - 1;
  }
  const slots: number[] = [];
  for (let m = start; m <= end; m += iv) slots.push(m);
  return slots;
}

/** Next time strictly after `after` that the reminder should fire, or null if it never will again. */
export function nextRun(s: Schedule, after: Date, tz: string): Date | null {
  let t = nextRunAnyDay(s, after, tz);
  if (s.kind === "once" || everyDay(s.days)) return t;
  // Skip days that aren't selected (e.g. weekends for a Mon–Fri reminder).
  for (let i = 0; i < 8 && t; i++) {
    if (s.days!.includes(localWeekday(t, tz))) return t;
    const endOfDay = new Date(t.getTime() + (24 * 60 - localMinutes(t, tz)) * 60_000 - 1000);
    t = nextRunAnyDay(s, endOfDay, tz);
  }
  return null;
}

/** All times the reminder fires on the local day containing `day` (for the timetable view). */
export function occurrencesOn(s: Schedule, day: Date, tz: string): Date[] {
  const startMin = localMinutes(day, tz);
  const dayStart = new Date(day.getTime() - startMin * 60_000 - 1000);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000);
  const out: Date[] = [];
  let t = nextRun(s, dayStart, tz);
  while (t && t < dayEnd && out.length < 300) {
    out.push(t);
    if (s.kind === "once") break;
    t = nextRun(s, t, tz);
  }
  return out;
}

function nextRunAnyDay(s: Schedule, after: Date, tz: string): Date | null {
  if (s.kind === "once") {
    if (!s.once_at) return null;
    const t = new Date(s.once_at);
    return t.getTime() > after.getTime() ? t : null;
  }

  const nowMin = localMinutes(after, tz);
  const slots = s.kind === "daily" ? [hmToMin(s.time_of_day) ?? 8 * 60] : intervalSlots(s);
  if (slots.length === 0) return null;

  // Find the first slot today later than now; otherwise the first slot tomorrow.
  let deltaMin: number;
  const today = slots.find((m) => m > nowMin + 1 / 120);
  if (today !== undefined) deltaMin = today - nowMin;
  else deltaMin = 24 * 60 - nowMin + slots[0];

  const t = new Date(after.getTime() + deltaMin * 60_000);
  t.setUTCSeconds(0, 0);
  if (t.getTime() <= after.getTime()) t.setTime(t.getTime() + 60_000);
  return t;
}

export function describeSchedule(s: Schedule): string {
  if (s.kind === "once") {
    return s.once_at ? `Once · ${new Date(s.once_at).toLocaleString()}` : "Once";
  }
  const days = everyDay(s.days) ? "" : ` · ${describeDays(s.days)}`;
  if (s.kind === "daily") return `${everyDay(s.days) ? "Every day" : describeDays(s.days)} at ${s.time_of_day ?? "08:00"}`;
  const iv = s.interval_min ?? 60;
  const every =
    iv === 30
      ? "Every 30 min"
      : iv === 60
        ? "Every hour"
        : iv === 90
          ? "Every 1½ hours"
          : iv % 60 === 0
            ? `Every ${iv / 60} hours`
            : `Every ${iv} min`;
  const win = s.window_start && s.window_end ? ` · ${s.window_start}–${s.window_end}` : " · all day";
  return every + win + days;
}
