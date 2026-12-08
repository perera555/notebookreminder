"use client";

import { useCallback, useEffect, useState } from "react";
import { api, fmtTime, relative } from "@/components/api";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, Chip, cx, Empty, ErrorText, Field, PageHeader, Toggle } from "@/components/ui";
import { describeSchedule, type Schedule } from "@/lib/schedule";
import { downloadIcs, reminderToIcs } from "@/lib/ics";

type Reminder = Schedule & {
  id: number;
  title: string;
  details: string;
  category: string;
  next_at: string | null;
  last_fired_at: string | null;
  enabled: boolean;
};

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
};

export default function RemindersPage() {
  const [list, setList] = useState<Reminder[] | null>(null);
  const [form, setForm] = useState(blank);
  const [customMin, setCustomMin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
              <Field label="Every day at">
                <input type="time" className="input" value={form.time_of_day} onChange={(e) => set("time_of_day", e.target.value)} />
              </Field>
            )}
            {form.kind === "once" && (
              <Field label="Date and time">
                <input type="datetime-local" className="input" value={form.once_at} onChange={(e) => set("once_at", e.target.value)} required />
              </Field>
            )}

            <ErrorText error={error} />
            <Button type="submit" className="w-full" disabled={busy} style={{ background: "var(--remind)", color: "white" }}>
              <Icon name="plus" className="size-4" /> Add reminder
            </Button>
          </form>
        </Card>

        <div className="space-y-3">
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
                <Button variant="danger" size="sm" className="ml-auto" onClick={() => remove(r)}>
                  <Icon name="trash" className="size-4" />
                </Button>
              </div>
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
