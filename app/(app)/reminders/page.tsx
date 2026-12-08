"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, fmtTime, relative } from "@/components/api";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, Chip, cx, Empty, ErrorText, Field, PageHeader, Toggle } from "@/components/ui";
import { describeDays, describeSchedule, occurrencesOn, type Schedule } from "@/lib/schedule";
import { downloadIcs, reminderToIcs } from "@/lib/ics";

type Reminder = Schedule & {
  id: number;
  title: string;
  details: string;
  category: string;
  next_at: string | null;
  last_fired_at: string | null;
  enabled: boolean;
} & PlaceValue;

type PlaceValue = {
  place_name: string | null;
  place_address: string | null;
  place_country: string | null;
  place_lat: number | null;
  place_lng: number | null;
};
const NO_PLACE: PlaceValue = { place_name: null, place_address: null, place_country: null, place_lat: null, place_lng: null };

const CATS = [
  { id: "study", label: "📚 Study / teacher's work" },
  { id: "work", label: "💼 Work" },
  { id: "health", label: "💊 Health" },
  { id: "other", label: "🔔 Other" },
];

const REPEATS = [
  { min: 30, label: "Every 30 min" },
  { min: 60, label: "Every hour" },
  { min: 90, label: "Every 1½ hours" },
  { min: 120, label: "Every 2 hours" },
  { min: 180, label: "Every 3 hours" },
];

const blank = {
  title: "",
  details: "",
  category: "study",
  kind: "interval" as "interval" | "daily" | "once",
  interval_min: 60,
  window_start: "08:00",
  window_end: "21:00",
  allDay: false,
  time_of_day: "07:00",
  once_at: "",
  days: [] as number[],
  place: NO_PLACE,
};

export default function RemindersPage() {
  const [list, setList] = useState<Reminder[] | null>(null);
  const [form, setForm] = useState(blank);
  const [customMin, setCustomMin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);

  const load = useCallback(() => api<{ reminders: Reminder[] }>("/api/reminders").then((r) => setList(r.reminders)), []);
  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener("reminders-fired", on);
    return () => window.removeEventListener("reminders-fired", on);
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/reminders", {
        body: {
          title: form.title,
          details: form.details,
          category: form.category,
          kind: form.kind,
          interval_min: form.interval_min,
          window_start: form.allDay ? null : form.window_start,
          window_end: form.allDay ? null : form.window_end,
          time_of_day: form.time_of_day,
          once_at: form.once_at ? new Date(form.once_at).toISOString() : null,
          days: form.days,
          ...form.place,
        },
      });
      setForm({ ...blank, category: form.category });
      await load();
      maybeAskNotifications();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(r: Reminder) {
    await api(`/api/reminders/${r.id}`, { method: "PATCH", body: { enabled: !r.enabled } });
    load();
  }
  async function saveEdit(r: Reminder, days: number[], place: PlaceValue) {
    await api(`/api/reminders/${r.id}`, { method: "PATCH", body: { ...(r.kind !== "once" ? { days } : {}), ...place, place_name: place.place_name ?? "" } });
    setEditing(null);
    load();
  }
  async function remove(r: Reminder) {
    if (!confirm(`Delete “${r.title}”?`)) return;
    await api(`/api/reminders/${r.id}`, { method: "DELETE" });
    load();
  }

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const own = (list ?? []).filter((r) => r.category !== "water");

  return (
    <div>
      <PageHeader title="Reminders" subtitle="Every half hour, hour, 1½ hours — always on time" icon="bell" color="remind" />

      <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
        <Card>
          <CardTitle>New reminder</CardTitle>
          <form onSubmit={create} className="space-y-4">
            <Field label="What should I remind you?">
              <input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Do the teacher's assignment" required />
            </Field>
            <Field label="Details (optional)">
              <input className="input" value={form.details} onChange={(e) => set("details", e.target.value)} placeholder="Chapter 4, exercises 1–10" />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {CATS.map((c) => (
                <Chip key={c.id} active={form.category === c.id} onClick={() => set("category", c.id)} color="remind">
                  {c.label}
                </Chip>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
              {(["interval", "daily", "once"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set("kind", k)}
                  className={cx("rounded-lg py-1.5 text-sm", form.kind === k ? "bg-surface font-medium shadow-sm" : "text-muted")}
                >
                  {k === "interval" ? "Repeat" : k === "daily" ? "Daily" : "Once"}
                </button>
              ))}
            </div>

            {form.kind === "interval" && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {REPEATS.map((r) => (
                    <Chip
                      key={r.min}
                      active={!customMin && form.interval_min === r.min}
                      onClick={() => {
                        setCustomMin(false);
                        set("interval_min", r.min);
                      }}
                      color="remind"
                    >
                      {r.label}
                    </Chip>
                  ))}
                  <Chip active={customMin} onClick={() => setCustomMin(true)} color="remind">
                    Custom
                  </Chip>
                </div>
                {customMin && (
                  <Field label="Repeat every (minutes)">
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      className="input"
                      value={form.interval_min}
                      onChange={(e) => set("interval_min", Number(e.target.value))}
                    />
                  </Field>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.allDay} onChange={(e) => set("allDay", e.target.checked)} className="size-4 accent-[var(--remind)]" />
                  All day and night (24 hours)
                </label>
                {!form.allDay && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="From">
                      <input type="time" className="input" value={form.window_start} onChange={(e) => set("window_start", e.target.value)} />
                    </Field>
                    <Field label="Until">
                      <input type="time" className="input" value={form.window_end} onChange={(e) => set("window_end", e.target.value)} />
                    </Field>
                  </div>
                )}
              </>
            )}
            {form.kind === "daily" && (
              <Field label="At">
                <input type="time" className="input" value={form.time_of_day} onChange={(e) => set("time_of_day", e.target.value)} />
              </Field>
            )}
            {form.kind === "once" && (
              <Field label="Date and time">
                <input type="datetime-local" className="input" value={form.once_at} onChange={(e) => set("once_at", e.target.value)} required />
              </Field>
            )}

            <Field label="Where? (optional)">
              <PlaceField value={form.place} onChange={(v) => set("place", v)} />
            </Field>

            {form.kind !== "once" && (
              <Field label="On these days">
                <DayPicker days={form.days} onChange={(d) => set("days", d)} />
              </Field>
            )}

            <ErrorText error={error} />
            <Button type="submit" className="w-full" disabled={busy} style={{ background: "var(--remind)", color: "white" }}>
              <Icon name="plus" className="size-4" /> Add reminder
            </Button>
          </form>
        </Card>

        <div className="space-y-3">
          <TodaySchedule list={list ?? []} />
          {list && own.length === 0 && (
            <Card>
              <Empty icon="bell" title="No reminders yet" text="Add one here, or tap the mic and say “Remind me to do homework every hour”." />
            </Card>
          )}
          {own.map((r) => (
            <Card key={r.id} className={cx(!r.enabled && "opacity-60")}>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-remind/15 text-remind">
                  <Icon name="bell" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{r.title}</div>
                  {r.details && <div className="text-sm text-muted">{r.details}</div>}
                  <div className="mt-1 text-sm text-muted">{describeSchedule(r)}</div>
                  {r.place_name && <PlaceLine p={r} />}
                  {r.enabled && r.next_at && (
                    <div className="mt-1 text-sm">
                      Next: <b className="tabular-nums">{fmtTime(r.next_at)}</b> <span className="text-muted">({relative(r.next_at)})</span>
                    </div>
                  )}
                </div>
                <Toggle on={r.enabled} onClick={() => toggle(r)} />
              </div>
              <div className="mt-3 flex gap-1 border-t border-line pt-2">
                <Button variant="ghost" size="sm" onClick={() => downloadIcs(r.title, reminderToIcs(r))} title="Add to phone / watch calendar">
                  <Icon name="calendar" className="size-4" /> Add to calendar
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditing(editing === r.id ? null : r.id)}>
                  <Icon name="timer" className="size-4" /> {r.kind === "once" ? "Place" : "Days & place"}
                </Button>
                <Button variant="danger" size="sm" className="ml-auto" onClick={() => remove(r)}>
                  <Icon name="trash" className="size-4" />
                </Button>
              </div>
              {editing === r.id && (
                <EditSchedule
                  showDays={r.kind !== "once"}
                  initialDays={r.days ?? []}
                  initialPlace={r}
                  onSave={(d, p) => saveEdit(r, d, p)}
                  onCancel={() => setEditing(null)}
                />
              )}
            </Card>
          ))}
          <p className="px-1 text-xs text-muted">
            Tip: turn on notifications in <a href="/profile" className="underline">My account</a> so reminders reach your phone even when the app is closed.
            “Add to calendar” also makes your phone and Apple Watch ring at each time.
          </p>
        </div>
      </div>
    </div>
  );
}

function maybeAskNotifications() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    Notification.requestPermission().catch(() => {});
  }
}

// Week starts on Monday in the picker (Sri Lanka school / work week).
const PICK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PRESETS = [
  { label: "Every day", days: [] as number[] },
  { label: "Mon–Fri", days: [1, 2, 3, 4, 5] },
  { label: "Weekends", days: [0, 6] },
];
const sameDays = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join();

function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  const all = days.length === 0 || days.length === 7;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <Chip key={p.label} active={p.days.length === 0 ? all : sameDays(days, p.days)} onClick={() => onChange(p.days)} color="remind">
            {p.label}
          </Chip>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {PICK_ORDER.map((d) => {
          const on = all || days.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const cur = all ? [0, 1, 2, 3, 4, 5, 6] : days;
                const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d];
                onChange(next.length === 7 ? [] : next);
              }}
              className={cx(
                "rounded-lg border py-1.5 text-xs font-medium transition",
                on ? "border-transparent bg-remind text-white" : "border-line text-muted hover:bg-surface-2",
              )}
            >
              {DAY_NAMES[d]}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">{days.length > 0 && days.length < 7 ? `Only on: ${describeDays(days)}` : "Runs every day"}</p>
    </div>
  );
}

function EditSchedule({
  showDays,
  initialDays,
  initialPlace,
  onSave,
  onCancel,
}: {
  showDays: boolean;
  initialDays: number[];
  initialPlace: PlaceValue;
  onSave: (d: number[], p: PlaceValue) => void;
  onCancel: () => void;
}) {
  const [days, setDays] = useState(initialDays);
  const [place, setPlace] = useState<PlaceValue>({
    place_name: initialPlace.place_name,
    place_address: initialPlace.place_address,
    place_country: initialPlace.place_country,
    place_lat: initialPlace.place_lat,
    place_lng: initialPlace.place_lng,
  });
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      {showDays && <DayPicker days={days} onChange={setDays} />}
      <PlaceField value={place} onChange={setPlace} />
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onSave(days, place)} style={{ background: "var(--remind)", color: "white" }}>
          <Icon name="check" className="size-4" /> Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const mapUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

function PlaceLine({ p }: { p: PlaceValue }) {
  const text = [p.place_name, p.place_address && p.place_address !== p.place_name ? p.place_address : null].filter(Boolean).join(" · ");
  return (
    <div className="mt-1 flex items-start gap-1 text-sm">
      <Icon name="pin" className="mt-0.5 size-4 shrink-0 text-remind" />
      <span className="min-w-0">
        {p.place_lat !== null && p.place_lng !== null ? (
          <a href={mapUrl(p.place_lat, p.place_lng)} target="_blank" rel="noreferrer" className="hover:underline">
            {text}
          </a>
        ) : (
          text
        )}
        {p.place_country && !(p.place_address ?? "").endsWith(p.place_country) && <span className="text-muted"> · 🌍 {p.place_country}</span>}
      </span>
    </div>
  );
}

type KnownPlace = { name: string; address: string; country: string; lat: number; lng: number };

/** Type a place, pick one you've been to (from your Places diary), or tap "Here" to grab it from GPS. */
function PlaceField({ value, onChange }: { value: PlaceValue; onChange: (v: PlaceValue) => void }) {
  const [known, setKnown] = useState<KnownPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<{ visits: KnownPlace[] }>("/api/places?days=365")
      .then((r) => {
        const seen = new Map<string, KnownPlace>();
        for (const v of r.visits) if (!seen.has(v.name)) seen.set(v.name, v);
        setKnown([...seen.values()]);
      })
      .catch(() => {});
  }, []);

  function typed(name: string) {
    const k = known.find((p) => p.name === name);
    onChange(
      k
        ? { place_name: k.name, place_address: k.address, place_country: k.country, place_lat: k.lat, place_lng: k.lng }
        : { ...NO_PLACE, place_name: name },
    );
  }

  function here() {
    if (!("geolocation" in navigator)) return setErr("This device has no location (GPS).");
    setBusy(true);
    setErr(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lng } = pos.coords;
          const r = await api<{ place: KnownPlace }>(`/api/geocode?lat=${lat}&lng=${lng}`).catch(() => null);
          const mine = known.find((k) => Math.abs(k.lat - lat) < 0.0013 && Math.abs(k.lng - lng) < 0.0013);
          onChange({
            place_name: mine?.name ?? r?.place.name ?? "My location",
            place_address: r?.place.address ?? mine?.address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            place_country: r?.place.country ?? mine?.country ?? null,
            place_lat: lat,
            place_lng: lng,
          });
        } finally {
          setBusy(false);
        }
      },
      (e) => {
        setBusy(false);
        setErr(e.code === 1 ? "Location permission is off. Allow it in the browser settings." : "Could not get your location.");
      },
      { enableHighAccuracy: true, timeout: 30_000, maximumAge: 60_000 },
    );
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          className="input flex-1"
          list="known-places"
          value={value.place_name ?? ""}
          onChange={(e) => typed(e.target.value)}
          placeholder="e.g. Home, School, Office"
        />
        <Button type="button" variant="ghost" onClick={here} disabled={busy} title="Use where I am now">
          <Icon name="pin" className="size-4" /> {busy ? "…" : "Here"}
        </Button>
      </div>
      <datalist id="known-places">
        {known.map((k) => (
          <option key={k.name} value={k.name}>
            {k.address}
          </option>
        ))}
      </datalist>
      {value.place_name && (value.place_address || value.place_country) && (
        <p className="mt-1 text-xs text-muted">
          📍 {value.place_address}
          {value.place_country && !(value.place_address ?? "").endsWith(value.place_country) ? ` · ${value.place_country}` : ""}
        </p>
      )}
      {err && <p className="mt-1 text-xs text-danger">{err}</p>}
    </div>
  );
}
type Slot = { at: Date; items: Reminder[] };

/** A timetable of every reminder that rings today (or tomorrow), in time order. */
function TodaySchedule({ list }: { list: Reminder[] }) {
  const [now, setNow] = useState<Date | null>(null);
  const [tomorrow, setTomorrow] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);

  // The clock is read after the page loads (never while rendering) and refreshed every minute.
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const slots = useMemo(() => {
    if (!now) return [];
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const day = tomorrow ? new Date(now.getTime() + 24 * 60 * 60_000) : now;
    const map = new Map<number, Slot>();
    for (const r of list) {
      if (!r.enabled) continue;
      for (const at of occurrencesOn(r, day, tz)) {
        const key = at.getTime();
        const slot = map.get(key) ?? { at, items: [] };
        slot.items.push(r);
        map.set(key, slot);
      }
    }
    return [...map.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [list, now, tomorrow]);

  if (!now) return null;
  const nowMs = now.getTime();
  const nextIdx = tomorrow ? -1 : slots.findIndex((s) => s.at.getTime() > nowMs);
  const pastCount = tomorrow ? 0 : nextIdx === -1 ? slots.length : nextIdx;
  const hidden = showEarlier ? 0 : Math.max(0, pastCount - 1);
  const visible = slots.slice(hidden);

  return (
    <Card>
      <CardTitle
        right={
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
          {[false, true].map((t) => (
            <button
              key={String(t)}
              type="button"
              onClick={() => setTomorrow(t)}
              className={cx("rounded-lg px-3 py-1", tomorrow === t ? "bg-surface font-medium shadow-sm" : "text-muted")}
            >
              {t ? "Tomorrow" : "Today"}
            </button>
          ))}
        </div>
        }
      >
        {tomorrow ? "Tomorrow's schedule" : "Today's schedule"}
      </CardTitle>

      {slots.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Nothing scheduled {tomorrow ? "tomorrow" : "today"}. Free day! 🎉</p>
      ) : (
        <>
          {hidden > 0 && (
            <button type="button" onClick={() => setShowEarlier(true)} className="mb-2 text-sm text-remind underline">
              Show {hidden} earlier
            </button>
          )}
          <ol className="relative max-h-[420px] space-y-1 overflow-y-auto border-l-2 border-line pl-4">
            {visible.map((s) => {
              const i = slots.indexOf(s);
              const past = !tomorrow && s.at.getTime() <= nowMs;
              const next = i === nextIdx;
              return (
                <li key={s.at.getTime()} className={cx("relative rounded-lg px-2 py-1.5", past && "opacity-45", next && "bg-remind/10")}>
                  <span
                    className={cx(
                      "absolute -left-[23px] top-3 size-3 rounded-full border-2 border-surface",
                      next ? "bg-remind" : past ? "bg-line" : "bg-muted",
                    )}
                  />
                  <div className="flex items-baseline gap-3">
                    <span className="w-14 shrink-0 font-semibold tabular-nums">{fmtTime(s.at.toISOString())}</span>
                    <div className="min-w-0 flex-1 text-sm">
                      {s.items.map((r) => (
                        <div key={r.id} className="truncate">
                          {r.category === "water" ? "💧" : r.category === "study" ? "📚" : r.category === "work" ? "💼" : r.category === "health" ? "💊" : "🔔"}{" "}
                          {r.title}
                          {r.place_name && <span className="text-muted"> · 📍 {r.place_name}</span>}
                        </div>
                      ))}
                    </div>
                    {next && <span className="shrink-0 rounded-full bg-remind px-2 py-0.5 text-xs font-medium text-white">Next</span>}
                    {past && <Icon name="check" className="size-4 shrink-0 text-ok" />}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-xs text-muted">
            {slots.length} reminder{slots.length === 1 ? "" : "s"} {tomorrow ? "tomorrow" : "today"}
            {!tomorrow && pastCount < slots.length ? ` · ${slots.length - pastCount} still to come` : ""}
          </p>
        </>
      )}
    </Card>
  );
}