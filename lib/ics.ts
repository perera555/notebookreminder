// Builds an .ics calendar file for a reminder. Phone/computer calendars then alert you even when the
// app is closed — and on iPhone those alerts also appear on a paired Apple Watch.
import { hmToMin, intervalSlots, minToHm, type Schedule } from "./schedule";

const pad = (n: number) => String(n).padStart(2, "0");
const local = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

function event(uid: string, title: string, details: string, start: Date, rrule?: string) {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@notebookreminder`,
    `DTSTAMP:${local(new Date())}`,
    `DTSTART:${local(start)}`,
    `DTEND:${local(new Date(start.getTime() + 5 * 60_000))}`,
    `SUMMARY:${esc(title)}`,
    details ? `DESCRIPTION:${esc(details)}` : "",
    rrule ? `RRULE:${rrule}` : "",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ]
    .filter(Boolean)
    .join("\r\n");
}

export function reminderToIcs(r: Schedule & { id: number; title: string; details?: string }): string {
  const events: string[] = [];
  const today = new Date();
  const at = (min: number) => {
    const d = new Date(today);
    d.setHours(Math.floor(min / 60), min % 60, 0, 0);
    return d;
  };
  if (r.kind === "once" && r.once_at) {
    events.push(event(`r${r.id}`, r.title, r.details ?? "", new Date(r.once_at)));
  } else if (r.kind === "daily") {
    events.push(event(`r${r.id}`, r.title, r.details ?? "", at(hmToMin(r.time_of_day) ?? 480), "FREQ=DAILY"));
  } else {
    // One daily-repeating event per time slot (e.g. 08:00, 09:30, 11:00 … for every 1½ hours).
    for (const slot of intervalSlots(r)) {
      events.push(event(`r${r.id}-${minToHm(slot).replace(":", "")}`, r.title, r.details ?? "", at(slot), "FREQ=DAILY"));
    }
  }
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Notebook Reminder//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].join("\r\n");
}

export function downloadIcs(name: string, ics: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w\- ]+/g, "").trim() || "reminder"}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
