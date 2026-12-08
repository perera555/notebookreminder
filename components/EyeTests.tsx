"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ACUITY_LEVELS,
  acuityLabel,
  acuityPercent,
  CONTRAST_STEPS,
  contrastLabel,
  EYE_SIGNS,
  letterMm,
  snellen,
  URGENCY_INFO,
  type Urgency,
} from "@/lib/eyes";
import { api } from "./api";
import { Icon } from "./Icon";
import { Button, cx, ErrorText } from "./ui";
import { useSpeech } from "./useSpeech";

export type Level = "good" | "ok" | "warn" | "bad";
export const LEVEL_STYLE: Record<Level, string> = {
  good: "bg-ok/15 text-ok",
  ok: "bg-water/15 text-water",
  warn: "bg-notes/15 text-notes",
  bad: "bg-danger/15 text-danger",
};

type Eye = "right" | "left";
type Dir = "right" | "down" | "left" | "up";
const DIRS: Dir[] = ["right", "down", "left", "up"];
const ROT: Record<Dir, number> = { right: 0, down: 90, left: 180, up: 270 };
const randDir = (not?: Dir) => {
  const options = DIRS.filter((d) => d !== not);
  return options[Math.floor(Math.random() * options.length)];
};

// ---------- Screen calibration (needed so letters are the right real-world size) ----------

const CARD_MM = 85.6; // bank / ID card width (ISO/IEC 7810 ID-1)

export function usePxPerMm() {
  const [pxPerMm, setPx] = useState<number | null>(null);
  useEffect(() => {
    const v = Number(localStorage.getItem("eye-px-per-mm"));
    if (v > 1) setPx(v);
  }, []);
  const save = (v: number) => {
    localStorage.setItem("eye-px-per-mm", String(v));
    setPx(v);
  };
  return [pxPerMm, save] as const;
}

export function Calibrate({ onDone }: { onDone: (pxPerMm: number) => void }) {
  const [width, setWidth] = useState(320);
  return (
    <div className="space-y-4">
      <p className="text-sm">
        Hold a <b>bank card or ID card</b> flat against the screen and move the slider until the blue box is exactly the same width as the card.
        This makes the letters the correct real size on your device.
      </p>
      <div className="overflow-hidden rounded-xl bg-white p-4">
        <div
          className="mx-auto rounded-[10px] border-2 border-[#2f5bea] bg-[#2f5bea]/10"
          style={{ width, height: width * (53.98 / CARD_MM) }}
        />
      </div>
      <input type="range" min={150} max={700} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-full accent-[var(--brand)]" />
      <div className="flex gap-2">
        <Button variant="soft" size="sm" onClick={() => setWidth((w) => w - 1)}>
          −
        </Button>
        <Button variant="soft" size="sm" onClick={() => setWidth((w) => w + 1)}>
          +
        </Button>
        <Button className="ml-auto" onClick={() => onDone(width / CARD_MM)}>
          <Icon name="check" className="size-4" /> It matches
        </Button>
      </div>
    </div>
  );
}

// ---------- Tumbling E ----------

function TumblingE({ dir, sizePx, color = "#000" }: { dir: Dir; sizePx: number; color?: string }) {
  return (
    <svg width={sizePx} height={sizePx} viewBox="0 0 5 5" style={{ transform: `rotate(${ROT[dir]}deg)`, shapeRendering: "crispEdges" }} aria-hidden>
      <path d="M0 0h5v1H0zM0 2h5v1H0zM0 4h5v1H0zM0 0h1v5H0z" fill={color} />
    </svg>
  );
}

function AnswerPad({ onAnswer, voice, onVoiceToggle, listening }: { onAnswer: (d: Dir | null) => void; voice: boolean; onVoiceToggle: () => void; listening: boolean }) {
  const btn = "grid size-16 place-items-center rounded-2xl border border-line bg-surface text-2xl shadow-sm active:scale-95";
  return (
    <div className="flex flex-col items-center gap-2">
      <button className={btn} onClick={() => onAnswer("up")} aria-label="Up">↑</button>
      <div className="flex gap-2">
        <button className={btn} onClick={() => onAnswer("left")} aria-label="Left">←</button>
        <button className={cx(btn, "text-sm")} onClick={() => onAnswer(null)}>Can&apos;t see</button>
        <button className={btn} onClick={() => onAnswer("right")} aria-label="Right">→</button>
      </div>
      <button className={btn} onClick={() => onAnswer("down")} aria-label="Down">↓</button>
      <button onClick={onVoiceToggle} className={cx("mt-1 flex items-center gap-1 rounded-full px-3 py-1 text-xs", voice ? "bg-danger text-white" : "bg-surface-2 text-muted")}>
        <Icon name="mic" className={cx("size-3.5", listening && "animate-pulse")} /> {voice ? "Voice on — say up / down / left / right" : "Answer by voice"}
      </button>
    </div>
  );
}

function parseDir(text: string): Dir | null | undefined {
  const w = text.toLowerCase();
  const m = [...w.matchAll(/\b(up|top|upward|down|bottom|downward|left|right|can'?t|cannot|no|don'?t know)\b/g)].pop()?.[1];
  if (!m) return undefined;
  if (/up|top/.test(m)) return "up";
  if (/down|bottom/.test(m)) return "down";
  if (m === "left") return "left";
  if (m === "right") return "right";
  return null;
}

/** Hook: answer with keyboard arrows or voice. */
function useAnswers(active: boolean, onAnswer: (d: Dir | null) => void) {
  const [voice, setVoice] = useState(false);
  const cb = useRef(onAnswer);
  useEffect(() => {
    cb.current = onAnswer;
  });
  const speech = useSpeech((t) => {
    const d = parseDir(t);
    if (d !== undefined) cb.current(d);
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
      if (map[e.key]) {
        e.preventDefault();
        cb.current(map[e.key]);
      } else if (e.key === " " || e.key === "Escape") cb.current(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
  // Keep recognition running while voice mode is on (browsers stop it after a pause).
  useEffect(() => {
    if (active && voice && !speech.listening) {
      const t = setTimeout(() => speech.start("en-US"), 300);
      return () => clearTimeout(t);
    }
    if ((!active || !voice) && speech.listening) speech.stop();
  }, [active, voice, speech]);
  return { voice, toggleVoice: () => setVoice((v) => !v), listening: speech.listening, error: speech.error };
}

// ---------- Visual acuity ----------

type AcuityResult = { eye: Eye; logMAR: number | null; pct: number; mode: "near" | "distance"; distanceM: number };

export function AcuityTest({ pxPerMm, onSaved }: { pxPerMm: number; onSaved: () => void }) {
  const [mode, setMode] = useState<"near" | "distance">("near");
  const [distanceM, setDistanceM] = useState(0.4);
  const [phase, setPhase] = useState<"setup" | "cover" | "test" | "done">("setup");
  const [eye, setEye] = useState<Eye>("right");
  const [levelIdx, setLevelIdx] = useState(0);
  const [dir, setDir] = useState<Dir>("right");
  const [score, setScore] = useState({ right: 0, wrong: 0 });
  const [lastPassed, setLastPassed] = useState<number | null>(null);
  const [results, setResults] = useState<AcuityResult[]>([]);
  const [saved, setSaved] = useState(false);
  const [flash, setFlash] = useState(false);

  // Only test levels whose letter fits on screen and is big enough to draw sharply.
  const levels = ACUITY_LEVELS.filter((l) => {
    const px = letterMm(l, distanceM) * pxPerMm;
    return px >= 5 && px <= Math.min(typeof window !== "undefined" ? window.innerWidth : 400, 420) * 0.8;
  });
  const level = levels[levelIdx];
  const sizePx = level !== undefined ? letterMm(level, distanceM) * pxPerMm : 0;

  const finishEye = useCallback(
    (passed: number | null) => {
      const lm = passed ?? (levels[0] ?? 1) + 0.1;
      const r: AcuityResult = { eye, logMAR: passed, pct: acuityPercent(lm), mode, distanceM };
      setResults((rs) => [...rs.filter((x) => x.eye !== eye), r]);
      if (eye === "right") {
        setEye("left");
        setPhase("cover");
      } else setPhase("done");
    },
    [eye, levels, mode, distanceM],
  );

  const answer = useCallback(
    (d: Dir | null) => {
      if (phase !== "test" || level === undefined) return;
      setFlash(true);
      setTimeout(() => setFlash(false), 120);
      const correct = d === dir;
      const s = { right: score.right + (correct ? 1 : 0), wrong: score.wrong + (correct ? 0 : 1) };
      if (s.right >= 3) {
        // passed this line → next smaller
        setLastPassed(level);
        if (levelIdx + 1 >= levels.length) finishEye(level);
        else {
          setLevelIdx(levelIdx + 1);
          setScore({ right: 0, wrong: 0 });
        }
      } else if (s.wrong >= 3) {
        finishEye(lastPassed);
      } else setScore(s);
      setDir((prev) => randDir(prev));
    },
    [phase, level, dir, score, levelIdx, levels.length, finishEye, lastPassed],
  );

  const ans = useAnswers(phase === "test", answer);

  function startEye() {
    setLevelIdx(0);
    setScore({ right: 0, wrong: 0 });
    setLastPassed(null);
    setDir(randDir());
    setPhase("test");
  }

  async function save() {
    for (const r of results) {
      const lm = r.logMAR ?? (levels[0] ?? 1) + 0.1;
      const sn = snellen(lm);
      const lab = acuityLabel(r.pct);
      await api("/api/eyes", {
        body: {
          test: "acuity",
          eye: r.eye,
          score_pct: r.pct,
          level: lab.level,
          result: `${r.pct}% · ${sn.metric} (${sn.us}) · ${lab.text}`,
          details: { logMAR: r.logMAR, mode: r.mode, distanceM: r.distanceM },
        },
      });
    }
    setSaved(true);
    onSaved();
  }

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["near", "📱 Near (40 cm)", "Hold the phone at reading distance. Tap the arrows."],
              ["distance", "🖥️ Distance (2–3 m)", "Put the screen far away. Answer by voice or a helper taps."],
            ] as const
          ).map(([m, title, text]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setDistanceM(m === "near" ? 0.4 : 3);
              }}
              className={cx("rounded-2xl border p-3 text-left", mode === m ? "border-brand bg-brand/5" : "border-line")}
            >
              <div className="font-medium">{title}</div>
              <div className="mt-1 text-xs text-muted">{text}</div>
            </button>
          ))}
        </div>
        {mode === "distance" && (
          <label className="block text-sm">
            Distance from screen to your eyes
            <select className="input mt-1" value={distanceM} onChange={(e) => setDistanceM(Number(e.target.value))}>
              <option value={2}>2 metres</option>
              <option value={3}>3 metres (best)</option>
              <option value={4}>4 metres</option>
            </select>
          </label>
        )}
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Wear your glasses/lenses if you normally use them (test again without them if you like).</li>
          <li>Good light, screen brightness up, no glare.</li>
          <li>Measure the distance — it changes the result.</li>
        </ul>
        <Button className="w-full" size="lg" onClick={() => setPhase("cover")} disabled={levels.length === 0}>
          Start
        </Button>
        {levels.length === 0 && <p className="text-sm text-danger">This screen is too small for this distance. Choose a shorter distance.</p>}
      </div>
    );
  }

  if (phase === "cover") {
    return (
      <div className="space-y-4 py-6 text-center">
        <div className="text-6xl">{eye === "right" ? "🫲👁️" : "👁️🫱"}</div>
        <h3 className="text-xl font-semibold">Cover your {eye === "right" ? "LEFT" : "RIGHT"} eye</h3>
        <p className="text-sm text-muted">
          We are testing your <b>{eye} eye</b>. Cover the other eye with your palm (don&apos;t press on it).
        </p>
        <Button size="lg" onClick={startEye}>
          I&apos;m ready
        </Button>
      </div>
    );
  }

  if (phase === "test" && level !== undefined) {
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="flex w-full items-center justify-between text-xs text-muted">
          <span>
            {eye === "right" ? "Right" : "Left"} eye · line {levelIdx + 1}/{levels.length}
          </span>
          <span>Which way do the E&apos;s legs point?</span>
        </div>
        {/* White card so contrast is the same in dark mode */}
        <div className={cx("grid h-64 w-full place-items-center rounded-2xl bg-white transition-opacity", flash && "opacity-30")}>
          <TumblingE dir={dir} sizePx={sizePx} />
        </div>
        <AnswerPad onAnswer={answer} voice={ans.voice} onVoiceToggle={ans.toggleVoice} listening={ans.listening} />
        {ans.error && <p className="text-xs text-danger">{ans.error}</p>}
        <p className="text-xs text-muted">Keyboard: arrow keys · Space = can&apos;t see</p>
      </div>
    );
  }

  // done
  return (
    <div className="space-y-4">
      <h3 className="text-center text-lg font-semibold">Your vision result</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["right", "left"] as Eye[]).map((e) => {
          const r = results.find((x) => x.eye === e);
          if (!r) return null;
          const lm = r.logMAR ?? (levels[0] ?? 1) + 0.1;
          const sn = snellen(lm);
          const lab = acuityLabel(r.pct);
          return (
            <div key={e} className="rounded-2xl border border-line p-4 text-center">
              <div className="text-sm text-muted">{e === "right" ? "Right eye" : "Left eye"}</div>
              <div className="my-1 text-5xl font-semibold tabular-nums">{r.pct}%</div>
              <div className="text-sm">
                {sn.metric} <span className="text-muted">({sn.us})</span>
              </div>
              <span className={cx("mt-2 inline-block rounded-full px-3 py-1 text-xs font-medium", LEVEL_STYLE[lab.level])}>{lab.text}</span>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        {mode === "near" ? "Near vision at 40 cm." : `Distance vision at ${distanceM} m.`} 100% = normal 6/6 (20/20). Home tests are approximate — screens and
        lighting vary. A difference of 10% or more between eyes, or under 85%, is a good reason for a proper eye test.
      </p>
      <div className="flex gap-2">
        <Button onClick={save} disabled={saved} className="flex-1">
          {saved ? "Saved ✓" : "Save result"}
        </Button>
        <Button
          variant="soft"
          onClick={() => {
            setResults([]);
            setEye("right");
            setSaved(false);
            setPhase("setup");
          }}
        >
          Test again
        </Button>
      </div>
    </div>
  );
}

// ---------- Amsler grid ----------

export function AmslerTest({ pxPerMm, onSaved }: { pxPerMm: number; onSaved: () => void }) {
  const [eye, setEye] = useState<Eye>("right");
  const [marks, setMarks] = useState<Record<Eye, number[]>>({ right: [], left: [] });
  const [answers, setAnswers] = useState<Record<Eye, Record<string, boolean>>>({ right: {}, left: {} });
  const [saved, setSaved] = useState(false);
  const cell = Math.max(10, Math.min(5 * pxPerMm, 18)); // 5 mm squares when they fit
  const N = 20;
  const Q = [
    { id: "dot", text: "I can see the black dot in the centre" },
    { id: "corners", text: "I can see all four corners and sides of the grid" },
    { id: "straight", text: "All lines look straight (none wavy or bent)" },
    { id: "complete", text: "No squares are missing, blurry or darker" },
  ];
  const a = answers[eye];
  const normal = (e: Eye) => Q.every((q) => answers[e][q.id] === true) && marks[e].length === 0;
  const doneEye = (e: Eye) => Q.every((q) => answers[e][q.id] !== undefined);

  async function save() {
    for (const e of ["right", "left"] as Eye[]) {
      if (!doneEye(e)) continue;
      const ok = normal(e);
      await api("/api/eyes", {
        body: {
          test: "amsler",
          eye: e,
          level: ok ? "good" : "warn",
          result: ok ? "Normal — no distortion seen" : "Distortion or missing areas — see an eye doctor soon",
          details: { answers: answers[e], marked: marks[e] },
        },
      });
    }
    setSaved(true);
    onSaved();
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Hold the screen at <b>30 cm</b> (reading distance) with your reading glasses on. Cover one eye and look <b>only at the centre dot</b>. Tap any squares that look
        wavy, blurry or missing.
      </p>
      <div className="flex gap-2">
        {(["right", "left"] as Eye[]).map((e) => (
          <button key={e} onClick={() => setEye(e)} className={cx("flex-1 rounded-xl py-2 text-sm", eye === e ? "bg-brand text-brand-ink" : "bg-surface-2 text-muted")}>
            {e === "right" ? "Right eye (cover left)" : "Left eye (cover right)"} {doneEye(e) && "✓"}
          </button>
        ))}
      </div>
      <div className="grid place-items-center rounded-2xl bg-white p-3">
        <svg width={cell * N} height={cell * N} className="max-w-full touch-manipulation">
          {Array.from({ length: N * N }).map((_, i) => {
            const x = (i % N) * cell;
            const y = Math.floor(i / N) * cell;
            const marked = marks[eye].includes(i);
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={cell}
                height={cell}
                fill={marked ? "rgba(220,38,38,0.35)" : "white"}
                stroke="black"
                strokeWidth={0.8}
                onClick={() =>
                  setMarks((m) => ({ ...m, [eye]: m[eye].includes(i) ? m[eye].filter((v) => v !== i) : [...m[eye], i] }))
                }
              />
            );
          })}
          <circle cx={(cell * N) / 2} cy={(cell * N) / 2} r={Math.max(3, cell / 3)} fill="black" />
        </svg>
      </div>
      <ul className="space-y-2">
        {Q.map((q) => (
          <li key={q.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{q.text}</span>
            {[true, false].map((v) => (
              <button
                key={String(v)}
                onClick={() => setAnswers((s) => ({ ...s, [eye]: { ...s[eye], [q.id]: v } }))}
                className={cx("rounded-lg px-3 py-1", a[q.id] === v ? (v ? "bg-ok text-white" : "bg-danger text-white") : "bg-surface-2 text-muted")}
              >
                {v ? "Yes" : "No"}
              </button>
            ))}
          </li>
        ))}
      </ul>
      {(["right", "left"] as Eye[]).filter(doneEye).map((e) => (
        <p key={e} className={cx("rounded-xl px-3 py-2 text-sm", normal(e) ? LEVEL_STYLE.good : LEVEL_STYLE.warn)}>
          {e === "right" ? "Right" : "Left"} eye: {normal(e) ? "Normal — no distortion" : "Possible problem in central vision (macula) — see an eye doctor soon."}
        </p>
      ))}
      <Button onClick={save} disabled={saved || !(doneEye("right") || doneEye("left"))} className="w-full">
        {saved ? "Saved ✓" : "Save result"}
      </Button>
    </div>
  );
}

// ---------- Astigmatism dial ----------

export function AstigmatismTest({ onSaved }: { onSaved: () => void }) {
  const [ans, setAns] = useState<Partial<Record<Eye, boolean>>>({});
  const [saved, setSaved] = useState(false);
  const lines = Array.from({ length: 12 }, (_, i) => i * 15);
  async function save() {
    for (const e of ["right", "left"] as Eye[]) {
      if (ans[e] === undefined) continue;
      await api("/api/eyes", {
        body: {
          test: "astigmatism",
          eye: e,
          level: ans[e] ? "good" : "warn",
          result: ans[e] ? "All lines equal — no sign of astigmatism" : "Some lines darker — possible astigmatism; an eye test can confirm",
        },
      });
    }
    setSaved(true);
    onSaved();
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Hold the screen at arm&apos;s length without glasses. Cover one eye and look at the centre.</p>
      <div className="grid place-items-center rounded-2xl bg-white p-4">
        <svg viewBox="-110 -110 220 220" className="size-64">
          {lines.map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              {[-3, 0, 3].map((o) => (
                <line key={o} x1={-100} y1={o} x2={100} y2={o} stroke="black" strokeWidth={1.4} />
              ))}
            </g>
          ))}
          <circle r={14} fill="white" />
        </svg>
      </div>
      <p className="text-sm font-medium">Do all the lines look equally dark and sharp?</p>
      {(["right", "left"] as Eye[]).map((e) => (
        <div key={e} className="flex items-center gap-2 text-sm">
          <span className="flex-1">{e === "right" ? "Right eye (left covered)" : "Left eye (right covered)"}</span>
          <button onClick={() => setAns((s) => ({ ...s, [e]: true }))} className={cx("rounded-lg px-3 py-1", ans[e] === true ? "bg-ok text-white" : "bg-surface-2 text-muted")}>
            All equal
          </button>
          <button onClick={() => setAns((s) => ({ ...s, [e]: false }))} className={cx("rounded-lg px-3 py-1", ans[e] === false ? "bg-notes text-white" : "bg-surface-2 text-muted")}>
            Some darker
          </button>
        </div>
      ))}
      <Button onClick={save} disabled={saved || Object.keys(ans).length === 0} className="w-full">
        {saved ? "Saved ✓" : "Save result"}
      </Button>
    </div>
  );
}

// ---------- Contrast sensitivity ----------

/** sRGB grey for a target Weber contrast against white, computed in linear light. */
function greyFor(contrastPct: number) {
  const L = 1 - contrastPct / 100;
  const s = L <= 0.0031308 ? 12.92 * L : 1.055 * Math.pow(L, 1 / 2.4) - 0.055;
  const v = Math.round(Math.max(0, Math.min(1, s)) * 255);
  return `rgb(${v},${v},${v})`;
}

export function ContrastTest({ pxPerMm, onSaved }: { pxPerMm: number; onSaved: () => void }) {
  const [phase, setPhase] = useState<"intro" | "test" | "done">("intro");
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<Dir>("right");
  const [s, setS] = useState({ right: 0, wrong: 0 });
  const [lowest, setLowest] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const size = Math.min(letterMm(0.78, 0.5) * pxPerMm, 200); // ~30 arc-min letters at 50 cm

  const answer = useCallback(
    (d: Dir | null) => {
      if (phase !== "test") return;
      const ok = d === dir;
      const n = { right: s.right + (ok ? 1 : 0), wrong: s.wrong + (ok ? 0 : 1) };
      if (n.right >= 2) {
        setLowest(CONTRAST_STEPS[step]);
        if (step + 1 >= CONTRAST_STEPS.length) setPhase("done");
        else {
          setStep(step + 1);
          setS({ right: 0, wrong: 0 });
        }
      } else if (n.wrong >= 2) setPhase("done");
      else setS(n);
      setDir((p) => randDir(p));
    },
    [phase, dir, s, step],
  );
  const ans = useAnswers(phase === "test", answer);
  const lab = contrastLabel(lowest);

  async function save() {
    await api("/api/eyes", {
      body: { test: "contrast", eye: "both", level: lab.level, result: `Saw ${lowest ?? "none"}% contrast · ${lab.text}`, details: { lowestPct: lowest } },
    });
    setSaved(true);
    onSaved();
  }

  if (phase === "intro")
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Both eyes open, screen at <b>50 cm</b>, brightness up. The E gets fainter and fainter — say which way it points until you can&apos;t see it. Contrast loss
          is an early sign of cataract and glaucoma.
        </p>
        <Button
          className="w-full"
          size="lg"
          onClick={() => {
            setStep(0);
            setS({ right: 0, wrong: 0 });
            setLowest(null);
            setDir(randDir());
            setPhase("test");
          }}
        >
          Start
        </Button>
      </div>
    );
  if (phase === "test")
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="text-xs text-muted">Contrast {CONTRAST_STEPS[step]}%</div>
        <div className="grid h-64 w-full place-items-center rounded-2xl bg-white">
          <TumblingE dir={dir} sizePx={size} color={greyFor(CONTRAST_STEPS[step])} />
        </div>
        <AnswerPad onAnswer={answer} voice={ans.voice} onVoiceToggle={ans.toggleVoice} listening={ans.listening} />
      </div>
    );
  return (
    <div className="space-y-4 text-center">
      <div className="text-sm text-muted">Faintest E you saw</div>
      <div className="text-5xl font-semibold">{lowest ?? "—"}%</div>
      <span className={cx("inline-block rounded-full px-3 py-1 text-sm", LEVEL_STYLE[lab.level])}>{lab.text}</span>
      <div className="flex gap-2">
        <Button onClick={save} disabled={saved} className="flex-1">
          {saved ? "Saved ✓" : "Save result"}
        </Button>
        <Button variant="soft" onClick={() => setPhase("intro")}>
          Again
        </Button>
      </div>
    </div>
  );
}

// ---------- Camera eye photo + sign checklist ----------

export function EyePhotoCheck({ onSaved }: { onSaved: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [camOn, setCamOn] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [eye, setEye] = useState<"right" | "left" | "both">("both");
  const [signs, setSigns] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCamOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  async function start(f = facing) {
    setError(null);
    stop();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: f, width: { ideal: 1280 } }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play();
      }
      setCamOn(true);
    } catch (err) {
      setError((err as Error).name === "NotAllowedError" ? "Camera permission was blocked. Allow the camera for this site." : "Could not open the camera.");
    }
  }

  function capture() {
    const v = video.current;
    if (!v) return;
    // Crop the centre (where the guide is) and shrink to keep the file small.
    const side = Math.min(v.videoWidth, v.videoHeight) * 0.7;
    const sx = (v.videoWidth - side) / 2;
    const sy = (v.videoHeight - side) / 2;
    const c = document.createElement("canvas");
    c.width = c.height = 560;
    const ctx = c.getContext("2d")!;
    if (facing === "user") {
      ctx.translate(560, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, sx, sy, side, side, 0, 0, 560, 560);
    setPhoto(c.toDataURL("image/jpeg", 0.75));
    stop();
  }

  const order: Urgency[] = ["emergency", "soon", "routine", "selfcare"];
  const chosen = EYE_SIGNS.filter((s) => signs.includes(s.id));
  const top = order.find((u) => chosen.some((c) => c.urgency === u)) ?? null;
  const levelFor: Record<Urgency, Level> = { emergency: "bad", soon: "warn", routine: "ok", selfcare: "good" };

  async function save() {
    await api("/api/eyes", {
      body: {
        test: photo ? "photo" : "symptoms",
        eye,
        level: top ? levelFor[top] : "good",
        result: top ? URGENCY_INFO[top].title : "No warning signs ticked",
        details: { signs },
        photo,
      },
    });
    setSaved(true);
    onSaved();
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Take a clear close-up photo of your eye in good daylight, then compare what you see with the checklist. The photo is saved so you can show it to your
        doctor. <b>The app does not diagnose from the photo</b> — you tick what you notice.
      </p>

      {!photo && (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} playsInline muted className={cx("aspect-square w-full object-cover", facing === "user" && "-scale-x-100", !camOn && "opacity-0")} />
          {camOn && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="h-[38%] w-[70%] rounded-[50%] border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              <p className="absolute bottom-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white">Fit one eye inside the oval · look straight ahead</p>
            </div>
          )}
          {!camOn && (
            <div className="absolute inset-0 grid place-items-center">
              <Button onClick={() => start()}>📷 Open camera</Button>
            </div>
          )}
        </div>
      )}
      {camOn && (
        <div className="flex gap-2">
          <Button className="flex-1" size="lg" onClick={capture}>
            Take photo
          </Button>
          <Button
            variant="soft"
            onClick={() => {
              const f = facing === "user" ? "environment" : "user";
              setFacing(f);
              start(f);
            }}
          >
            ⟲ Switch camera
          </Button>
        </div>
      )}
      {photo && (
        <div className="space-y-2">
          <img src={photo} alt="Your eye" className="w-full rounded-2xl" />
          <div className="flex gap-2">
            {(["right", "left", "both"] as const).map((e) => (
              <button key={e} onClick={() => setEye(e)} className={cx("flex-1 rounded-lg py-1.5 text-sm", eye === e ? "bg-brand text-brand-ink" : "bg-surface-2 text-muted")}>
                {e === "both" ? "Both" : e === "right" ? "Right eye" : "Left eye"}
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setPhoto(null)}>
            Retake photo
          </Button>
        </div>
      )}
      <ErrorText error={error} />

      {(["look", "feel"] as const).map((g) => (
        <div key={g}>
          <div className="mb-1 text-sm font-semibold">{g === "look" ? "What I can see (photo / mirror)" : "What I feel or notice"}</div>
          <div className="space-y-1">
            {EYE_SIGNS.filter((s) => s.group === g).map((s) => (
              <label key={s.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--brand)]"
                  checked={signs.includes(s.id)}
                  onChange={(e) => setSigns((x) => (e.target.checked ? [...x, s.id] : x.filter((v) => v !== s.id)))}
                />
                <span>{s.text}</span>
              </label>
            ))}
          </div>
        </div>
      ))}

      <div className={cx("rounded-2xl p-4", top ? LEVEL_STYLE[levelFor[top]] : LEVEL_STYLE.good)}>
        <div className="font-semibold">{top ? URGENCY_INFO[top].title : "No warning signs ticked"}</div>
        <p className="mt-1 text-sm opacity-90">{top ? URGENCY_INFO[top].text : "Keep up regular eye checks — every 1–2 years, yearly with diabetes or after 60."}</p>
        {chosen.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {chosen.map((c) => (
              <li key={c.id}>
                • <b>{c.text}:</b> {c.maybe}
              </li>
            ))}
          </ul>
        )}
        {chosen.length > 0 && <p className="mt-2 text-xs opacity-80">These are possibilities a doctor may check — not a diagnosis.</p>}
      </div>

      <Button onClick={save} disabled={saved} className="w-full">
        {saved ? "Saved ✓" : "Save check"}
      </Button>
    </div>
  );
}
