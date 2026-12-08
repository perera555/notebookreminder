"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtDate } from "@/components/api";
import { Icon } from "@/components/Icon";
import { fmtDuration, WalkTracker, type Ground } from "@/components/WalkTracker";
import { WatchSync } from "@/components/WatchSync";
import { Button, Card, CardTitle, Chip, cx, Empty, ErrorText, Field, PageHeader, Stat } from "@/components/ui";

type Walk = {
  id: number;
  mode: "walk" | "run";
  distance_m: number;
  duration_s: number;
  steps: number;
  laps: number;
  lap_m: number | null;
  ground_name: string | null;
  source: string;
  started_at: string;
  avg_hr: number | null;
  max_hr: number | null;
  calories: number | null;
};
type Workout = { id: number; type: string; minutes: number; sets: number; reps: number; notes: string; performed_at: string };
type Data = {
  walks: Walk[];
  workouts: Workout[];
  grounds: Ground[];
  totals: { weekKm: number; weekMinutes: number; weekSteps: number; workoutMinutes: number; todayKm: number };
};

const WORKOUTS = ["Push-ups", "Sit-ups", "Squats", "Plank", "Yoga", "Stretching", "Skipping", "Cycling", "Swimming", "Gym", "Dance", "Cricket", "Football"];

export default function ExercisePage() {
  const [tab, setTab] = useState<"track" | "watch" | "workout" | "history">("track");
  const [data, setData] = useState<Data | null>(null);
  const [stravaMsg, setStravaMsg] = useState<string | null>(null);

  const load = useCallback(() => api<Data>("/api/exercise").then(setData), []);
  useEffect(() => {
    load();
    // Coming back from Strava: /exercise?strava=connected
    const s = new URLSearchParams(location.search).get("strava");
    if (s) {
      setStravaMsg(s);
      setTab("watch");
      history.replaceState(null, "", "/exercise");
    }
    const on = () => setTab("track");
    window.addEventListener("exercise-autostart", on);
    return () => window.removeEventListener("exercise-autostart", on);
  }, [load]);

  async function del(kind: "walk" | "workout" | "ground", id: number) {
    if (!confirm("Delete this?")) return;
    await api(`/api/exercise?kind=${kind}&id=${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div>
      <PageHeader title="Exercise" subtitle="Walk, run, ground rounds and workouts" icon="run" color="exercise" />

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Today" value={(data?.totals.todayKm ?? 0).toFixed(2)} unit="km" color="exercise" />
        <Stat label="This week" value={(data?.totals.weekKm ?? 0).toFixed(1)} unit="km" />
        <Stat label="Steps (week)" value={(data?.totals.weekSteps ?? 0).toLocaleString()} />
        <Stat label="Workouts (week)" value={data?.totals.workoutMinutes ?? 0} unit="min" />
      </div>

      <div className="mb-5 grid grid-cols-4 gap-1 rounded-xl bg-surface-2 p-1 sm:w-fit">
        {(
          [
            ["track", "🚶 Walk / Run"],
            ["watch", "⌚ Watch"],
            ["workout", "🏋️ Workouts"],
            ["history", "📈 History"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cx("rounded-lg px-2 py-2 text-xs sm:px-4 sm:text-sm", tab === id ? "bg-surface font-medium shadow-sm" : "text-muted")}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "track" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <WalkTracker grounds={data?.grounds ?? []} onSaved={load} />
          <div className="space-y-5">
            <ManualEntry grounds={data?.grounds ?? []} onSaved={load} />
            <Card>
              <CardTitle>My grounds</CardTitle>
              {data?.grounds.length === 0 && <p className="text-sm text-muted">Tap “Measure a ground” to save your ground&apos;s round distance.</p>}
              <ul className="divide-y divide-line">
                {data?.grounds.map((g) => (
                  <li key={g.id} className="flex items-center py-2 text-sm">
                    <span className="flex-1">{g.name}</span>
                    <span className="tabular-nums text-muted">{Math.round(g.lap_m)} m / round</span>
                    <button onClick={() => del("ground", g.id)} className="ml-2 p-1 text-muted hover:text-danger">
                      <Icon name="x" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      )}

      {tab === "watch" && <WatchSync onImported={load} initialMessage={stravaMsg} />}

      {tab === "workout" &&<WorkoutLogger workouts={data?.workouts ?? []} onSaved={load} onDelete={(id) => del("workout", id)} />}

      {tab === "history" && (
        <Card>
          <CardTitle>Walks & runs</CardTitle>
          {data?.walks.length === 0 && <Empty icon="run" title="No walks yet" text="Start the tracker or add rounds manually." />}
          <ul className="divide-y divide-line">
            {data?.walks.map((w) => (
              <li key={w.id} className="flex items-center gap-3 py-3">
                <span className="text-2xl">{w.mode === "run" ? "🏃" : "🚶"}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium tabular-nums">
                    {(w.distance_m / 1000).toFixed(2)} km
                    <span className="ml-2 text-sm font-normal text-muted">{fmtDuration(w.duration_s)}</span>
                  </div>
                  <div className="text-xs text-muted">
                    {fmtDate(w.started_at)}
                    {w.ground_name && ` · ${w.ground_name}`}
                    {w.laps > 0 && ` · ${w.laps} rounds`}
                    {w.steps > 0 && ` · ${w.steps.toLocaleString()} steps`}
                    {w.avg_hr && ` · ❤️ ${w.avg_hr}${w.max_hr ? `/${w.max_hr}` : ""} bpm`}
                    {w.calories && ` · ${w.calories} kcal`}
                    {w.source === "manual" && " · manual"}
                    {w.source === "strava" && " · ⌚ watch (Strava)"}
                    {w.source === "gpx" && " · ⌚ watch file"}
                  </div>
                </div>
                <button onClick={() => del("walk", w.id)} className="p-1 text-muted hover:text-danger">
                  <Icon name="trash" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function ManualEntry({ grounds, onSaved }: { grounds: Ground[]; onSaved: () => void }) {
  const [by, setBy] = useState<"rounds" | "km">("rounds");
  const [groundId, setGroundId] = useState<string>("");
  const [lapM, setLapM] = useState("400");
  const [rounds, setRounds] = useState("");
  const [km, setKm] = useState("");
  const [minutes, setMinutes] = useState("");
  const [mode, setMode] = useState<"walk" | "run">("walk");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const g = grounds.find((x) => String(x.id) === groundId);
  const lap = g?.lap_m ?? Number(lapM);
  const distance = by === "rounds" ? Number(rounds) * lap : Number(km) * 1000;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!(distance > 0)) return setError("Enter rounds or kilometres");
    try {
      await api("/api/exercise", {
        body: {
          kind: "walk",
          mode,
          distance_m: distance,
          duration_s: Number(minutes || 0) * 60,
          laps: by === "rounds" ? Number(rounds) : 0,
          lap_m: by === "rounds" ? lap : null,
          ground_name: g?.name ?? null,
          source: "manual",
        },
      });
      setMsg(`Added ${(distance / 1000).toFixed(2)} km ✓`);
      setRounds("");
      setKm("");
      setMinutes("");
      onSaved();
      setTimeout(() => setMsg(null), 3000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card>
      <CardTitle>Add manually</CardTitle>
      <form onSubmit={save} className="space-y-3">
        <div className="flex gap-1.5">
          <Chip active={by === "rounds"} onClick={() => setBy("rounds")} color="exercise">
            Ground rounds
          </Chip>
          <Chip active={by === "km"} onClick={() => setBy("km")} color="exercise">
            Kilometres
          </Chip>
          <Chip active={mode === "run"} onClick={() => setMode(mode === "run" ? "walk" : "run")} color="danger">
            Run
          </Chip>
        </div>
        {by === "rounds" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Ground">
                <select className="input" value={groundId} onChange={(e) => setGroundId(e.target.value)}>
                  <option value="">Custom size</option>
                  {grounds.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!g ? (
                <Field label="One round (m)">
                  <input type="number" className="input" value={lapM} onChange={(e) => setLapM(e.target.value)} />
                </Field>
              ) : (
                <Field label="One round">
                  <div className="input text-muted">{Math.round(g.lap_m)} m</div>
                </Field>
              )}
            </div>
            <Field label="How many rounds?">
              <input type="number" className="input" value={rounds} onChange={(e) => setRounds(e.target.value)} placeholder="e.g. 10" />
            </Field>
          </>
        ) : (
          <Field label="Distance (km)">
            <input type="number" step="0.01" className="input" value={km} onChange={(e) => setKm(e.target.value)} />
          </Field>
        )}
        <Field label="Time (minutes, optional)">
          <input type="number" className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        {distance > 0 && (
          <p className="text-sm">
            = <b>{(distance / 1000).toFixed(2)} km</b>
            {Number(minutes) > 0 && ` · ${(distance / 1000 / (Number(minutes) / 60)).toFixed(1)} km/h`}
          </p>
        )}
        <ErrorText error={error} />
        {msg && <p className="text-sm text-ok">{msg}</p>}
        <Button type="submit" className="w-full" style={{ background: "var(--exercise)", color: "white" }}>
          Save
        </Button>
      </form>
    </Card>
  );
}

function WorkoutLogger({ workouts, onSaved, onDelete }: { workouts: Workout[]; onSaved: () => void; onDelete: (id: number) => void }) {
  const [type, setType] = useState("Push-ups");
  const [custom, setCustom] = useState("");
  const [minutes, setMinutes] = useState("");
  const [sets, setSets] = useState("");
  const [reps, setReps] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Stopwatch
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  function toggleTimer() {
    if (running) {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
      setMinutes(String(Math.max(1, Math.round(elapsed / 60))));
    } else {
      timer.current = setInterval(() => setElapsed((s) => s + 1), 1000);
      setRunning(true);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/exercise", {
        body: { kind: "workout", type: type === "Other" ? custom : type, minutes: Number(minutes || 0), sets: Number(sets || 0), reps: Number(reps || 0), notes },
      });
      setMinutes("");
      setSets("");
      setReps("");
      setNotes("");
      setElapsed(0);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <Card>
        <CardTitle>Log a workout</CardTitle>
        <form onSubmit={save} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[...WORKOUTS, "Other"].map((w) => (
              <Chip key={w} active={type === w} onClick={() => setType(w)} color="exercise">
                {w}
              </Chip>
            ))}
          </div>
          {type === "Other" && <input className="input" placeholder="Exercise name" value={custom} onChange={(e) => setCustom(e.target.value)} />}

          <div className="flex items-center gap-4 rounded-2xl bg-surface-2 p-3">
            <div className="flex-1">
              <div className="text-xs text-muted">Timer</div>
              <div className="text-3xl font-semibold tabular-nums">{fmtDuration(elapsed)}</div>
            </div>
            <Button type="button" onClick={toggleTimer} style={{ background: running ? "var(--danger)" : "var(--exercise)", color: "white" }}>
              <Icon name={running ? "pause" : "play"} className="size-4" /> {running ? "Stop" : "Start"}
            </Button>
            {!running && elapsed > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setElapsed(0)}>
                Reset
              </Button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Field label="Minutes">
              <input type="number" className="input" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Field>
            <Field label="Sets">
              <input type="number" className="input" value={sets} onChange={(e) => setSets(e.target.value)} />
            </Field>
            <Field label="Reps / set">
              <input type="number" className="input" value={reps} onChange={(e) => setReps(e.target.value)} />
            </Field>
          </div>
          <Field label="Notes">
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" />
          </Field>
          <ErrorText error={error} />
          <Button type="submit" className="w-full" style={{ background: "var(--exercise)", color: "white" }}>
            <Icon name="dumbbell" className="size-4" /> Save workout
          </Button>
        </form>
      </Card>

      <Card>
        <CardTitle>Recent workouts</CardTitle>
        {workouts.length === 0 && <Empty icon="dumbbell" title="No workouts yet" />}
        <ul className="divide-y divide-line">
          {workouts.map((w) => (
            <li key={w.id} className="flex items-center gap-3 py-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-exercise/15 text-exercise">
                <Icon name="dumbbell" className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{w.type}</div>
                <div className="text-xs text-muted">
                  {fmtDate(w.performed_at)}
                  {w.minutes > 0 && ` · ${w.minutes} min`}
                  {w.sets > 0 && ` · ${w.sets} sets`}
                  {w.reps > 0 && ` × ${w.reps}`}
                  {w.notes && ` · ${w.notes}`}
                </div>
              </div>
              <button onClick={() => onDelete(w.id)} className="p-1 text-muted hover:text-danger">
                <Icon name="trash" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
