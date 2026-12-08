"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, fmtTime, relative } from "@/components/api";
import { useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Card, CardTitle } from "@/components/ui";
import { Ring } from "@/components/Ring";
import { InstallBanner } from "@/components/InstallApp";

type Note = { id: number; title: string; body: string; category: string; updated_at: string };
type Reminder = { id: number; title: string; category: string; next_at: string | null; enabled: boolean };
type Water = { settings: { goal_ml: number }; today: { amount_ml: number }[] };
type Ex = { totals: { todayKm: number; weekKm: number; workoutMinutes: number; weekSteps: number } };

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default function Dashboard() {
  const { me } = useMe();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [reminders, setReminders] = useState<Reminder[] | null>(null);
  const [water, setWater] = useState<Water | null>(null);
  const [ex, setEx] = useState<Ex | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const load = () => {
      api<{ notes: Note[] }>("/api/notes").then((r) => setNotes(r.notes)).catch(() => {});
      api<{ reminders: Reminder[] }>("/api/reminders").then((r) => setReminders(r.reminders)).catch(() => {});
      api<Water>("/api/water").then(setWater).catch(() => {});
      api<Ex>("/api/exercise").then(setEx).catch(() => {});
    };
    load();
    const evs = ["water-changed", "reminders-fired", "notes-changed"];
    evs.forEach((e) => window.addEventListener(e, load));
    return () => evs.forEach((e) => window.removeEventListener(e, load));
  }, []);

  const drank = water?.today.reduce((s, l) => s + l.amount_ml, 0) ?? 0;
  const goal = water?.settings.goal_ml ?? 2500;
  const pct = Math.min(100, Math.round((drank / goal) * 100));
  const upcoming = (reminders ?? []).filter((r) => r.enabled && r.next_at).slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <p className="min-h-5 text-sm text-muted">
          {now?.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          {now ? greeting(now) : "Hello"}
          {me?.name ? `, ${me.name.split(" ")[0]}` : ""} 👋
        </h1>
      </div>

      <InstallBanner />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <QuickTile href="/notes" icon="notes" color="notes" label="Notes" value={notes?.length ?? "–"} />
        <QuickTile href="/reminders" icon="bell" color="remind" label="Active reminders" value={reminders?.filter((r) => r.enabled).length ?? "–"} />
        <QuickTile href="/water" icon="drop" color="water" label="Water today" value={`${pct}%`} />
        <QuickTile href="/exercise" icon="run" color="exercise" label="Walked today" value={`${(ex?.totals.todayKm ?? 0).toFixed(2)} km`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle right={<Link href="/reminders" className="text-sm text-brand">All</Link>}>Coming up</CardTitle>
          {upcoming.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              No reminders yet. Tap the <Icon name="mic" className="inline size-4" /> and say “Remind me to study every hour”.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2.5">
                  <span
                    className="grid size-9 place-items-center rounded-xl text-white"
                    style={{ background: `var(--${r.category === "water" ? "water" : "remind"})` }}
                  >
                    <Icon name={r.category === "water" ? "drop" : "bell"} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <span className="text-right text-sm tabular-nums">
                    {fmtTime(r.next_at)}
                    <span className="block text-xs text-muted">{relative(r.next_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle right={<Link href="/water" className="text-sm text-brand">Open</Link>}>Water</CardTitle>
          <div className="flex items-center gap-5">
            <Ring pct={pct} />
            <div>
              <div className="text-2xl font-semibold tabular-nums">
                {drank} <span className="text-sm font-normal text-muted">/ {goal} ml</span>
              </div>
              <p className="text-sm text-muted">{Math.max(0, goal - drank)} ml to go today</p>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <CardTitle right={<Link href="/notes" className="text-sm text-brand">All notes</Link>}>Recent notes</CardTitle>
        {notes && notes.length === 0 && <p className="py-6 text-center text-sm text-muted">Your notebook is empty.</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(notes ?? []).slice(0, 6).map((n) => (
            <Link key={n.id} href={`/notes?open=${n.id}`} className="rounded-xl border border-line bg-surface-2/50 p-3 transition hover:border-notes">
              <div className="truncate font-medium">{n.title || "Untitled"}</div>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{n.body}</p>
            </Link>
          ))}
        </div>
      </Card>

      {ex && (
        <Card>
          <CardTitle>This week</CardTitle>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="text-2xl font-semibold tabular-nums text-exercise">{ex.totals.weekKm.toFixed(1)}</div>
              <div className="text-xs text-muted">km walked / run</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tabular-nums">{ex.totals.weekSteps.toLocaleString()}</div>
              <div className="text-xs text-muted">steps</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tabular-nums">{ex.totals.workoutMinutes}</div>
              <div className="text-xs text-muted">workout minutes</div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function QuickTile({ href, icon, color, label, value }: { href: string; icon: string; color: string; label: string; value: React.ReactNode }) {
  return (
    <Link href={href} className="card-3d lift-3d group rounded-2xl border p-4">
      <span className="tile-3d grid size-11 place-items-center rounded-xl text-white" style={{ background: `var(--${color})` }}>
        <Icon name={icon} />
      </span>
      <div className="mt-3 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm text-muted">{label}</div>
    </Link>
  );
}
