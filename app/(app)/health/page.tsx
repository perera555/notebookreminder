"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtDate, fmtTime } from "@/components/api";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, cx, Empty, ErrorText, Field, PageHeader } from "@/components/ui";
import { VITAL_BY_KIND, VITALS, type Level, type VitalKind } from "@/lib/vitals";

type Vital = { id: number; kind: VitalKind; value1: number; value2: number | null; note: string; measured_at: string };
type WatchHr = { id: number; mode: string; distance_m: number; duration_s: number; avg_hr: number; max_hr: number | null; calories: number | null; started_at: string };

const LEVEL_STYLE: Record<Level, string> = {
  good: "bg-ok/15 text-ok",
  ok: "bg-water/15 text-water",
  warn: "bg-notes/15 text-notes",
  bad: "bg-danger/15 text-danger",
};

const GROUPS = [
  { id: "heart", label: "❤️ Heart" },
  { id: "blood", label: "🩸 Blood tests (sugar & cholesterol)" },
  { id: "body", label: "⚖️ Body" },
] as const;

const fmtValue = (v: Vital) => (v.kind === "bp" ? `${Math.round(v.value1)}/${Math.round(v.value2 ?? 0)}` : v.kind === "weight" || v.kind === "temp" ? v.value1.toFixed(1) : Math.round(v.value1));

export default function HealthPage() {
  const [vitals, setVitals] = useState<Vital[] | null>(null);
  const [watchHr, setWatchHr] = useState<WatchHr[]>([]);
  const [adding, setAdding] = useState<VitalKind | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ vitals: Vital[]; watchHr: WatchHr[] }>("/api/health");
    setVitals(r.vitals);
    setWatchHr(r.watchHr);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function del(id: number) {
    if (!confirm("Delete this reading?")) return;
    await api(`/api/health?id=${id}`, { method: "DELETE" });
    load();
  }

  const byKind = (k: VitalKind) => (vitals ?? []).filter((v) => v.kind === k);

  return (
    <div>
      <PageHeader title="Health" subtitle="Heart rate, blood pressure, sugar, cholesterol and more" icon="heart" color="health" />

      <Link
        href="/eyes"
        className="mb-5 flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 transition hover:border-water hover:shadow-md"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-water text-white">
          <Icon name="eye" className="size-6" />
        </span>
        <div className="flex-1">
          <div className="font-semibold">Eye check</div>
          <div className="text-sm text-muted">Vision % test, camera eye check, Amsler grid, contrast & eye disease guide</div>
        </div>
        <span className="text-muted">›</span>
      </Link>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {GROUPS.map((g) => (
            <section key={g.id}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{g.label}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {VITALS.filter((d) => d.group === g.id).map((d) => {
                  const list = byKind(d.kind);
                  const latest = list[0];
                  const rating = latest ? d.rate(latest.value1, latest.value2) : null;
                  return (
                    <div key={d.kind} className="rounded-2xl border border-line bg-surface p-4">
                      <div className="flex items-start gap-2">
                        <span className="text-xl">{d.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium">{d.name}</div>
                          {latest ? (
                            <>
                              <div className="mt-1 text-2xl font-semibold tabular-nums">
                                {fmtValue(latest)} <span className="text-sm font-normal text-muted">{d.unit}</span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                                {rating && <span className={cx("rounded-full px-2 py-0.5 font-medium", LEVEL_STYLE[rating.level])}>{rating.label}</span>}
                                <span className="text-muted">
                                  {fmtDate(latest.measured_at)} {fmtTime(latest.measured_at)}
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="mt-1 text-sm text-muted">No reading yet</div>
                          )}
                        </div>
                        <button
                          onClick={() => setAdding(d.kind)}
                          className="grid size-9 shrink-0 place-items-center rounded-xl bg-health/10 text-health hover:bg-health/20"
                          aria-label={`Add ${d.name}`}
                        >
                          <Icon name="plus" className="size-4" />
                        </button>
                      </div>
                      {list.length > 1 && <Spark values={list.slice(0, 12).reverse().map((v) => v.value1)} second={d.kind === "bp" ? list.slice(0, 12).reverse().map((v) => v.value2 ?? 0) : undefined} />}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <Card>
            <CardTitle right={vitals && vitals.length > 8 && <button className="text-sm text-brand" onClick={() => setShowAll((s) => !s)}>{showAll ? "Show less" : "Show all"}</button>}>
              All readings
            </CardTitle>
            {vitals?.length === 0 && <Empty icon="heart" title="No readings yet" text="Tap + on any card to add one." />}
            <ul className="divide-y divide-line">
              {(showAll ? vitals ?? [] : (vitals ?? []).slice(0, 8)).map((v) => {
                const d = VITAL_BY_KIND[v.kind];
                if (!d) return null;
                const rating = d.rate(v.value1, v.value2);
                return (
                  <li key={v.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span>{d.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <div>
                        <b className="tabular-nums">{fmtValue(v)}</b> {d.unit} <span className="text-muted">· {d.name}</span>
                      </div>
                      <div className="text-xs text-muted">
                        {fmtDate(v.measured_at)} {fmtTime(v.measured_at)}
                        {v.note && ` · ${v.note}`}
                      </div>
                    </div>
                    {rating && <span className={cx("hidden rounded-full px-2 py-0.5 text-xs sm:inline", LEVEL_STYLE[rating.level])}>{rating.label}</span>}
                    <button onClick={() => del(v.id)} className="p-1 text-muted hover:text-danger" aria-label="Delete">
                      <Icon name="trash" className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <PulseCounter onSaved={load} />

          <Card>
            <CardTitle>⌚ Heart rate from your watch</CardTitle>
            {watchHr.length === 0 ? (
              <p className="text-sm text-muted">
                Walks and runs imported from your watch (Exercise → Watch) show their average and maximum heart rate here.
              </p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {watchHr.map((w) => (
                  <li key={w.id} className="flex items-center gap-2 py-2">
                    <span>{w.mode === "run" ? "🏃" : "🚶"}</span>
                    <div className="flex-1">
                      <div className="tabular-nums">
                        ❤️ <b>{w.avg_hr}</b> avg{w.max_hr ? ` · ${w.max_hr} max` : ""} bpm
                      </div>
                      <div className="text-xs text-muted">
                        {(w.distance_m / 1000).toFixed(2)} km · {Math.round(w.duration_s / 60)} min{w.calories ? ` · ${w.calories} kcal` : ""}
                      </div>
                    </div>
                    <span className="text-xs text-muted">{fmtDate(w.started_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted">
            ⚕️ Labels use common adult reference ranges and are for information only — not a diagnosis. Your doctor&apos;s advice comes first.
            Cholesterol and sugar need a blood test or a home meter; enter the numbers from your report.
          </p>
        </div>
      </div>

      {adding && <AddReading kind={adding} onClose={() => setAdding(null)} onSaved={load} />}
    </div>
  );
}

/** Tiny trend line of the last readings. */
function Spark({ values, second }: { values: number[]; second?: number[] }) {
  const all = [...values, ...(second ?? [])];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const path = (vs: number[]) =>
    vs.map((v, i) => `${i === 0 ? "M" : "L"}${(i / Math.max(1, vs.length - 1)) * 100},${28 - ((v - min) / span) * 24}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-3 h-8 w-full">
      <path d={path(values)} fill="none" stroke="var(--health)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {second && <path d={path(second)} fill="none" stroke="var(--health)" strokeOpacity="0.45" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />}
    </svg>
  );
}

function AddReading({ kind, onClose, onSaved }: { kind: VitalKind; onClose: () => void; onSaved: () => void }) {
  const d = VITAL_BY_KIND[kind];
  const [v1, setV1] = useState("");
  const [v2, setV2] = useState("");
  const [note, setNote] = useState("");
  const [when, setWhen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const preview = v1 ? d.rate(Number(v1), v2 ? Number(v2) : null) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/api/health", {
        body: { kind, value1: Number(v1), value2: d.range2 ? Number(v2) : null, note, measured_at: when ? new Date(when).toISOString() : undefined },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 backdrop-blur-[2px] sm:items-center" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{d.emoji}</span>
          <h2 className="flex-1 text-lg font-semibold">{d.name}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-surface-2">
            <Icon name="x" />
          </button>
        </div>
        {d.range2 ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Upper (systolic)">
              <input className="input text-xl" type="number" inputMode="numeric" autoFocus required placeholder="120" value={v1} onChange={(e) => setV1(e.target.value)} />
            </Field>
            <Field label="Lower (diastolic)">
              <input className="input text-xl" type="number" inputMode="numeric" required placeholder="80" value={v2} onChange={(e) => setV2(e.target.value)} />
            </Field>
          </div>
        ) : (
          <Field label={`Value (${d.unit})`} hint={d.hint}>
            <input
              className="input text-xl"
              type="number"
              inputMode="decimal"
              step={d.step}
              autoFocus
              required
              placeholder={d.placeholder}
              value={v1}
              onChange={(e) => setV1(e.target.value)}
            />
          </Field>
        )}
        {preview && <p className={cx("rounded-xl px-3 py-2 text-sm font-medium", LEVEL_STYLE[preview.level])}>{preview.label}</p>}
        <Field label="When (optional)">
          <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <Field label="Note (optional)">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. after walking, lab report" />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" className="w-full" style={{ background: "var(--health)", color: "white" }}>
          Save
        </Button>
      </form>
    </div>
  );
}

/** Measure pulse without a watch: tap with each heartbeat for 15 seconds. */
function PulseCounter({ onSaved }: { onSaved: () => void }) {
  const [phase, setPhase] = useState<"idle" | "counting" | "done">("idle");
  const [beats, setBeats] = useState(0);
  const [left, setLeft] = useState(15);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  function tap() {
    if (phase === "done") return;
    if (phase === "idle") {
      setPhase("counting");
      setBeats(1);
      setLeft(15);
      setSaved(false);
      timer.current = setInterval(() => {
        setLeft((s) => {
          if (s <= 1) {
            if (timer.current) clearInterval(timer.current);
            setPhase("done");
            navigator.vibrate?.(200);
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    } else {
      setBeats((b) => b + 1);
    }
    navigator.vibrate?.(15);
  }

  const bpm = beats * 4;

  async function save() {
    await api("/api/health", { body: { kind: "pulse", value1: bpm, note: "Tap counter" } });
    setSaved(true);
    onSaved();
  }

  return (
    <Card>
      <CardTitle>Measure my pulse</CardTitle>
      <p className="mb-3 text-sm text-muted">
        Put two fingers on your wrist or neck. Tap the heart with <b>every beat</b> — it counts for 15 seconds.
      </p>
      <div className="flex flex-col items-center gap-3">
        <button
          onClick={tap}
          disabled={phase === "done"}
          className={cx(
            "grid size-36 place-items-center rounded-full text-white shadow-lg transition active:scale-90",
            phase === "counting" ? "bg-health" : "bg-health/80",
          )}
        >
          <div className="text-center">
            <Icon name="heart" className={cx("mx-auto size-10", phase === "counting" && "animate-pulse")} />
            <div className="mt-1 text-sm font-medium">{phase === "idle" ? "Tap to start" : phase === "counting" ? `${beats} beats · ${left}s` : "Done"}</div>
          </div>
        </button>
        {phase === "done" && (
          <>
            <div className="text-4xl font-semibold tabular-nums">
              {bpm} <span className="text-base font-normal text-muted">bpm</span>
            </div>
            {VITAL_BY_KIND.pulse.rate(bpm) && (
              <span className={cx("rounded-full px-3 py-1 text-sm", LEVEL_STYLE[VITAL_BY_KIND.pulse.rate(bpm)!.level])}>{VITAL_BY_KIND.pulse.rate(bpm)!.label}</span>
            )}
            <div className="flex gap-2">
              <Button onClick={save} disabled={saved} style={{ background: "var(--health)", color: "white" }}>
                {saved ? "Saved ✓" : "Save"}
              </Button>
              <Button variant="soft" onClick={() => setPhase("idle")}>
                Again
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
