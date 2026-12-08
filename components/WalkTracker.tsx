"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import { Button, Card, CardTitle, cx, ErrorText, Field, Stat } from "./ui";

export type Ground = { id: number; name: string; lap_m: number };

type Status = "idle" | "running" | "paused";

function haversine(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function fmtDuration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

function pace(distM: number, secs: number) {
  if (distM < 20 || secs < 5) return "–";
  const sPerKm = secs / (distM / 1000);
  return `${Math.floor(sPerKm / 60)}:${String(Math.round(sPerKm % 60)).padStart(2, "0")}`;
}

/**
 * GPS walk / run tracker with lap counting for a ground (track) of known size,
 * a phone step counter, and a "measure this ground" mode.
 */
export function WalkTracker({ grounds, onSaved }: { grounds: Ground[]; onSaved: () => void }) {
  const [mode, setMode] = useState<"walk" | "run">("walk");
  const [status, setStatus] = useState<Status>("idle");
  const [measuring, setMeasuring] = useState(false);
  const [groundId, setGroundId] = useState<number | "none">("none");
  const [customLap, setCustomLap] = useState("");
  const [dist, setDist] = useState(0);
  const [secs, setSecs] = useState(0);
  const [laps, setLaps] = useState(0);
  const [steps, setSteps] = useState(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [groundName, setGroundName] = useState("");

  const watchId = useRef<number | null>(null);
  const last = useRef<GeolocationCoordinates | null>(null);
  const startedAt = useRef<Date | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);
  const stepState = useRef({ avg: 9.8, lastStep: 0, above: false });

  const ground = groundId === "none" ? null : grounds.find((g) => g.id === groundId) ?? null;
  const lapM = ground?.lap_m ?? (Number(customLap) > 0 ? Number(customLap) : null);
  const gpsLaps = lapM ? Math.floor(dist / lapM) : 0;
  const lapDistance = lapM && laps > 0 ? laps * lapM : null;
  const bestDistance = lapDistance ?? dist;

  useEffect(() => {
    const auto = sessionStorage.getItem("autostart");
    if (auto === "walk" || auto === "run") {
      sessionStorage.removeItem("autostart");
      setMode(auto);
      start();
    }
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMotion = useCallback((e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    const mag = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    const st = stepState.current;
    st.avg = st.avg * 0.95 + mag * 0.05;
    const now = Date.now();
    if (!st.above && mag > st.avg + 1.6 && now - st.lastStep > 280) {
      st.above = true;
      st.lastStep = now;
      setSteps((s) => s + 1);
    } else if (st.above && mag < st.avg) {
      st.above = false;
    }
  }, []);

  async function start() {
    setError(null);
    setResult(null);
    if (!("geolocation" in navigator)) {
      setError("This device has no GPS / location support.");
      return;
    }
    // iPhone needs explicit permission for motion (step counting).
    const DM = (typeof DeviceMotionEvent !== "undefined" ? DeviceMotionEvent : null) as unknown as {
      requestPermission?: () => Promise<string>;
    } | null;
    try {
      if (DM?.requestPermission) await DM.requestPermission();
    } catch {}
    window.addEventListener("devicemotion", onMotion);

    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      wakeLock.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}

    if (!startedAt.current) startedAt.current = new Date();
    last.current = null;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const c = pos.coords;
        setAccuracy(Math.round(c.accuracy));
        if (c.accuracy > 30) return; // too imprecise, wait for a better fix
        const prev = last.current;
        if (!prev) {
          last.current = c;
          return;
        }
        const d = haversine(prev, c);
        // Ignore GPS jitter while standing still, and impossible jumps.
        if (d < Math.max(3, c.accuracy * 0.4)) return;
        if (d > 60) {
          last.current = c;
          return;
        }
        last.current = c;
        setDist((x) => x + d);
      },
      (err) =>
        setError(
          err.code === 1
            ? "Location permission is blocked. Allow location for this site in your browser settings."
            : "Waiting for GPS… go outside for a better signal.",
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    tickRef.current = setInterval(() => setSecs((s) => s + 1), 1000);
    setStatus("running");
  }

  function cleanup() {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    window.removeEventListener("devicemotion", onMotion);
    wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }

  function pause() {
    cleanup();
    setStatus("paused");
  }

  function reset() {
    cleanup();
    setStatus("idle");
    setDist(0);
    setSecs(0);
    setLaps(0);
    setSteps(0);
    setAccuracy(null);
    startedAt.current = null;
  }

  async function finish() {
    cleanup();
    if (measuring) {
      setStatus("paused");
      return; // the "save ground" form appears
    }
    if (bestDistance < 1 && secs < 10) {
      reset();
      return;
    }
    try {
      await api("/api/exercise", {
        body: {
          kind: "walk",
          mode,
          distance_m: bestDistance,
          duration_s: secs,
          steps,
          laps: laps || gpsLaps,
          lap_m: lapM,
          ground_name: ground?.name ?? null,
          source: "gps",
          started_at: startedAt.current?.toISOString(),
        },
      });
      setResult(`Saved: ${(bestDistance / 1000).toFixed(2)} km in ${fmtDuration(secs)} 🎉`);
      reset();
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveGround() {
    try {
      await api("/api/exercise", { body: { kind: "ground", name: groundName, lap_m: Math.round(dist) } });
      setMeasuring(false);
      setGroundName("");
      reset();
      setResult("Ground saved. Choose it next time to count laps.");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const color = mode === "run" ? "danger" : "exercise";

  return (
    <Card>
      <CardTitle
        right={
          status === "idle" && (
            <button onClick={() => setMeasuring((m) => !m)} className={cx("text-sm", measuring ? "text-exercise" : "text-muted underline")}>
              {measuring ? "Cancel measuring" : "Measure a ground"}
            </button>
          )
        }
      >
        {measuring ? "Measure one round of the ground" : "Walk / run tracker"}
      </CardTitle>

      {measuring && status === "idle" && (
        <p className="mb-4 rounded-xl bg-exercise/10 p-3 text-sm">
          Stand at your start point, tap <b>Start</b>, walk exactly <b>one round</b> of the ground, then tap <b>Finish</b>. The
          distance becomes the ground&apos;s lap length.
        </p>
      )}

      {!measuring && status === "idle" && (
        <div className="mb-4 space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
            {(["walk", "run"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={cx("rounded-lg py-2 text-sm", mode === m ? "bg-surface font-medium shadow-sm" : "text-muted")}
              >
                {m === "walk" ? "🚶 Walk" : "🏃 Run"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Ground / track">
              <select className="input" value={groundId} onChange={(e) => setGroundId(e.target.value === "none" ? "none" : Number(e.target.value))}>
                <option value="none">No ground (road)</option>
                {grounds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} · {Math.round(g.lap_m)} m
                  </option>
                ))}
              </select>
            </Field>
            {groundId === "none" && (
              <Field label="Or lap length (m)">
                <input type="number" className="input" placeholder="e.g. 400" value={customLap} onChange={(e) => setCustomLap(e.target.value)} />
              </Field>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Distance" value={(bestDistance / 1000).toFixed(2)} unit="km" color={color} />
        <Stat label="Time" value={fmtDuration(secs)} />
        <Stat label="Pace" value={pace(bestDistance, secs)} unit="min/km" />
        <Stat label="Steps" value={steps.toLocaleString()} />
      </div>

      {lapM && !measuring && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border border-line p-3">
          <div className="flex-1">
            <div className="text-xs text-muted">Rounds (tap each time you pass the start)</div>
            <div className="text-3xl font-semibold tabular-nums">
              {laps} <span className="text-sm font-normal text-muted">× {Math.round(lapM)} m = {((laps * lapM) / 1000).toFixed(2)} km</span>
            </div>
            <div className="text-xs text-muted">GPS estimate: {gpsLaps} rounds · {(dist / 1000).toFixed(2)} km</div>
          </div>
          <div className="flex flex-col gap-1">
            <button
              onClick={() => {
                setLaps((l) => l + 1);
                navigator.vibrate?.(60);
              }}
              disabled={status === "idle"}
              className="grid size-16 place-items-center rounded-2xl bg-exercise text-lg font-bold text-white disabled:opacity-40"
            >
              +1
            </button>
            <button onClick={() => setLaps((l) => Math.max(0, l - 1))} className="text-xs text-muted">
              undo
            </button>
          </div>
        </div>
      )}

      {accuracy !== null && status === "running" && (
        <p className={cx("mt-2 text-xs", accuracy > 30 ? "text-danger" : "text-muted")}>
          GPS accuracy ±{accuracy} m {accuracy > 30 && "— weak signal, distance paused"}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        {status === "idle" && (
          <Button size="lg" className="flex-1" onClick={start} style={{ background: `var(--${color})`, color: "white" }}>
            <Icon name="play" /> Start {measuring ? "measuring" : mode}
          </Button>
        )}
        {status === "running" && (
          <>
            <Button size="lg" variant="soft" className="flex-1" onClick={pause}>
              <Icon name="pause" /> Pause
            </Button>
            <Button size="lg" className="flex-1" onClick={finish}>
              <Icon name="flag" /> Finish
            </Button>
          </>
        )}
        {status === "paused" && !measuring && (
          <>
            <Button size="lg" variant="soft" className="flex-1" onClick={start}>
              <Icon name="play" /> Resume
            </Button>
            <Button size="lg" className="flex-1" onClick={finish}>
              <Icon name="check" /> Save
            </Button>
            <Button size="lg" variant="danger" onClick={reset}>
              <Icon name="trash" />
            </Button>
          </>
        )}
      </div>

      {measuring && status === "paused" && (
        <div className="mt-4 space-y-2 rounded-2xl bg-surface-2 p-3">
          <p className="text-sm">
            One round measured: <b>{Math.round(dist)} m</b>
          </p>
          <div className="flex gap-2">
            <input className="input" placeholder="Ground name, e.g. School ground" value={groundName} onChange={(e) => setGroundName(e.target.value)} />
            <Button onClick={saveGround} disabled={!groundName}>
              Save
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={reset}>
            Measure again
          </Button>
        </div>
      )}

      <div className="mt-3 space-y-2">
        <ErrorText error={error} />
        {result && <p className="rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">{result}</p>}
        <p className="text-xs text-muted">
          Keep the app open while tracking — the screen stays on. Phones stop GPS for web apps when the screen locks. On a ground, tapping
          +1 each round is the most accurate.
        </p>
      </div>
    </Card>
  );
}
