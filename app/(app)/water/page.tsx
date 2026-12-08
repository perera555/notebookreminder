"use client";

import { useCallback, useEffect, useState } from "react";
import { api, fmtTime, relative } from "@/components/api";
import { Icon } from "@/components/Icon";
import { Ring } from "@/components/Ring";
import { Button, Card, CardTitle, ErrorText, Field, PageHeader, Toggle } from "@/components/ui";
import { downloadIcs, reminderToIcs } from "@/lib/ics";

type WaterData = {
  settings: { goal_ml: number; glass_ml: number };
  reminder: { id: number; enabled: boolean; interval_min: number; window_start: string; window_end: string; next_at: string | null } | null;
  today: { id: number; amount_ml: number; logged_at: string }[];
  week: { day: string; total: number }[];
  loadedAt: number;
};

export default function WaterPage() {
  const [data, setData] = useState<WaterData | null>(null);
  const [custom, setCustom] = useState("");
  const [form, setForm] = useState({ goal_ml: 2500, glass_ml: 250, reminder_enabled: true, interval_min: 60, window_start: "07:00", window_end: "21:00" });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await api<WaterData>("/api/water");
    d.loadedAt = Date.now();
    setData(d);
    setForm({
      goal_ml: d.settings.goal_ml,
      glass_ml: d.settings.glass_ml,
      reminder_enabled: d.reminder?.enabled ?? false,
      interval_min: d.reminder?.interval_min ?? 60,
      window_start: d.reminder?.window_start ?? "07:00",
      window_end: d.reminder?.window_end ?? "21:00",
    });
  }, []);

  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener("water-changed", on);
    return () => window.removeEventListener("water-changed", on);
  }, [load]);

  async function drink(ml: number) {
    if (!(ml > 0)) return;
    await api("/api/water", { body: { amount_ml: ml } });
    navigator.vibrate?.(30);
    load();
  }

  async function undo(id: number) {
    await api(`/api/water/${id}`, { method: "DELETE" });
    load();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/water", { method: "PUT", body: form });
      setMsg("Saved ✓ — reminders updated");
      setTimeout(() => setMsg(null), 2500);
      if (form.reminder_enabled && typeof Notification !== "undefined" && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const drank = data?.today.reduce((s, l) => s + l.amount_ml, 0) ?? 0;
  const goal = data?.settings.goal_ml ?? 2500;
  const glass = data?.settings.glass_ml ?? 250;
  const pct = Math.min(100, Math.round((drank / goal) * 100));
  const glassesLeft = Math.max(0, Math.ceil((goal - drank) / glass));

  // Last 7 days, including empty days (only once data has loaded on the client).
  const days = Array.from({ length: data ? 7 : 0 }, (_, i) => {
    const d = new Date(data!.loadedAt);
    d.setDate(d.getDate() - (6 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { key, label: d.toLocaleDateString([], { weekday: "short" }), total: data?.week.find((w) => w.day === key)?.total ?? 0 };
  });
  const maxBar = Math.max(goal, ...days.map((d) => d.total));

  return (
    <div>
      <PageHeader title="Water" subtitle="Your doctor's daily goal, hour by hour" icon="drop" color="water" />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <div className="flex flex-col items-center gap-2 py-2">
            <Ring pct={pct} size={180} />
            <div className="text-3xl font-semibold tabular-nums">
              {drank} <span className="text-base font-normal text-muted">/ {goal} ml</span>
            </div>
            <p className="text-sm text-muted">
              {pct >= 100 ? "🎉 Daily goal reached!" : `${goal - drank} ml to go · about ${glassesLeft} glass${glassesLeft === 1 ? "" : "es"}`}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {[100, glass, 500, 1000].filter((v, i, a) => a.indexOf(v) === i).map((ml) => (
              <button
                key={ml}
                onClick={() => drink(ml)}
                className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-water/10 py-3 font-medium text-water transition hover:bg-water/20 active:scale-95"
              >
                <Icon name="drop" />
                {ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input type="number" placeholder="Other amount (ml)" value={custom} onChange={(e) => setCustom(e.target.value)} className="input" />
            <Button
              onClick={() => {
                drink(Number(custom));
                setCustom("");
              }}
              style={{ background: "var(--water)", color: "white" }}
            >
              Add
            </Button>
          </div>

          {data?.reminder?.enabled && data.reminder.next_at && (
            <p className="mt-4 rounded-xl bg-surface-2 px-3 py-2 text-sm">
              ⏰ Next water reminder at <b>{fmtTime(data.reminder.next_at)}</b> ({relative(data.reminder.next_at)})
            </p>
          )}
        </Card>

        <Card>
          <CardTitle>Today</CardTitle>
          {data?.today.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing logged yet today.</p>}
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">
            {data?.today.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <Icon name="drop" className="size-4 text-water" />
                <span className="flex-1 font-medium tabular-nums">{l.amount_ml} ml</span>
                <span className="text-sm text-muted">{fmtTime(l.logged_at)}</span>
                <button onClick={() => undo(l.id)} className="rounded-lg p-1 text-muted hover:text-danger" title="Remove">
                  <Icon name="x" className="size-4" />
                </button>
              </li>
            ))}
          </ul>

          <CardTitle>Last 7 days</CardTitle>
          <div className="flex h-36 items-end gap-2">
            {days.map((d) => (
              <div key={d.key} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] tabular-nums text-muted">{d.total ? (d.total / 1000).toFixed(1) : ""}</span>
                <div
                  className="w-full rounded-t-lg"
                  style={{
                    height: `${Math.max(3, (d.total / maxBar) * 100)}px`,
                    background: d.total >= goal ? "var(--water)" : "color-mix(in oklab, var(--water) 45%, transparent)",
                  }}
                />
                <span className="text-xs text-muted">{d.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Darker bars = goal reached (litres).</p>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Doctor&apos;s plan & reminders</CardTitle>
          <form onSubmit={saveSettings} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Daily goal (ml)" hint="What your doctor recommended, e.g. 2500 ml = 2.5 L">
              <input type="number" className="input" value={form.goal_ml} onChange={(e) => setForm({ ...form, goal_ml: Number(e.target.value) })} />
            </Field>
            <Field label="My glass / bottle size (ml)">
              <input type="number" className="input" value={form.glass_ml} onChange={(e) => setForm({ ...form, glass_ml: Number(e.target.value) })} />
            </Field>
            <Field label="Remind me every">
              <select className="input" value={form.interval_min} onChange={(e) => setForm({ ...form, interval_min: Number(e.target.value) })}>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>1 hour</option>
                <option value={90}>1½ hours</option>
                <option value={120}>2 hours</option>
              </select>
            </Field>
            <Field label="From">
              <input type="time" className="input" value={form.window_start} onChange={(e) => setForm({ ...form, window_start: e.target.value })} />
            </Field>
            <Field label="Until">
              <input type="time" className="input" value={form.window_end} onChange={(e) => setForm({ ...form, window_end: e.target.value })} />
            </Field>
            <div className="flex items-end gap-3 pb-1">
              <Toggle on={form.reminder_enabled} onClick={() => setForm({ ...form, reminder_enabled: !form.reminder_enabled })} />
              <span className="text-sm">Hourly water reminders {form.reminder_enabled ? "on" : "off"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="submit" style={{ background: "var(--water)", color: "white" }}>
                Save plan
              </Button>
              {data?.reminder && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    downloadIcs(
                      "Drink water",
                      reminderToIcs({ id: data.reminder!.id, title: "Drink water 💧", kind: "interval", ...form }),
                    )
                  }
                >
                  <Icon name="calendar" className="size-4" /> Add to calendar / watch
                </Button>
              )}
              {msg && <span className="text-sm text-ok">{msg}</span>}
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <ErrorText error={error} />
            </div>
          </form>
          {form.goal_ml > 0 && (
            <p className="mt-3 text-sm text-muted">
              With reminders every {form.interval_min} min from {form.window_start} to {form.window_end}, drink about{" "}
              <b>{Math.round(form.goal_ml / Math.max(1, slotCount(form)))} ml</b> each time.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

function slotCount(f: { interval_min: number; window_start: string; window_end: string }) {
  const toMin = (s: string) => Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]);
  const span = toMin(f.window_end) - toMin(f.window_start);
  return span > 0 ? Math.floor(span / f.interval_min) + 1 : 1;
}
