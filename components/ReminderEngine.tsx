"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "./api";
import { Icon } from "./Icon";
import { Ring } from "./Ring";
import { Button, cx } from "./ui";

type Fired = { id: number; title: string; body: string; category: string };
type WaterResult = { drank: number; goal: number; left: number; pct: number; log: { amount_ml: number } };

/** Plays a short chime with the Web Audio API (no sound file needed). */
export function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1175, 1568].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = "sine";
      const t = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch {}
}

const CATEGORY_STYLE: Record<string, { color: string; icon: string; emoji: string }> = {
  water: { color: "water", icon: "drop", emoji: "💧" },
  study: { color: "remind", icon: "book", emoji: "📚" },
  work: { color: "remind", icon: "bell", emoji: "💼" },
  health: { color: "health", icon: "heart", emoji: "💊" },
  other: { color: "remind", icon: "bell", emoji: "🔔" },
};

const SNOOZES = [
  { min: 10, label: "10 min" },
  { min: 30, label: "30 min" },
  { min: 60, label: "1 hour" },
];

/**
 * While the app is open, asks the server every 30 s for due reminders. The server sends push
 * notifications at the same time; here we also ring and show a big in-app alert where the user
 * answers (drank X ml / done) or chooses when to be reminded again.
 */
export function ReminderEngine() {
  const [alerts, setAlerts] = useState<Fired[]>([]);
  const busy = useRef(false);

  const tick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { fired } = await api<{ fired: Fired[] }>("/api/reminders/tick", { method: "POST" });
      if (fired.length) {
        setAlerts((a) => [...a, ...fired.filter((f) => !a.some((x) => x.id === f.id))]);
        chime();
        navigator.vibrate?.([200, 100, 200]);
        // If this device has no push subscription, show a local notification instead.
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
          const reg = await navigator.serviceWorker?.getRegistration();
          const sub = await reg?.pushManager?.getSubscription();
          if (!sub) {
            for (const f of fired) {
              reg?.showNotification(f.title, { body: f.body, icon: "/icons/icon-192.png", tag: `reminder-${f.id}` });
            }
          }
        }
        window.dispatchEvent(new CustomEvent("reminders-fired"));
      }
    } catch {
      // offline or logged out — try again next tick
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    tick();
    const id = setInterval(tick, 30_000);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [tick]);

  if (!alerts.length) return null;
  return (
    <ReminderAlert
      key={alerts[0].id}
      alert={alerts[0]}
      more={alerts.length - 1}
      onClose={() => setAlerts((x) => x.slice(1))}
    />
  );
}

function ReminderAlert({ alert, more, onClose }: { alert: Fired; more: number; onClose: () => void }) {
  const isWater = alert.category === "water";
  const style = CATEGORY_STYLE[alert.category] ?? CATEGORY_STYLE.other;
  const [glass, setGlass] = useState(250);
  const [custom, setCustom] = useState("");
  const [customSnooze, setCustomSnooze] = useState("");
  const [water, setWater] = useState<WaterResult | null>(null);
  const [snoozed, setSnoozed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isWater) api<{ settings: { glass_ml: number } }>("/api/water").then((s) => setGlass(s.settings.glass_ml)).catch(() => {});
  }, [isWater]);

  async function drink(ml: number) {
    if (!(ml > 0)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<WaterResult>("/api/water", { body: { amount_ml: ml } });
      setWater(r);
      navigator.vibrate?.(40);
      window.dispatchEvent(new CustomEvent("water-changed"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function snooze(min: number) {
    if (!(min > 0)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/reminders/${alert.id}/snooze`, { body: { minutes: min } });
      setSnoozed(min >= 60 ? `${min / 60 === 1 ? "1 hour" : `${+(min / 60).toFixed(1)} hours`}` : `${min} minutes`);
      window.dispatchEvent(new CustomEvent("reminders-fired"));
      setTimeout(onClose, 1400);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const amounts = [100, glass, 500].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl bg-surface p-6 text-center shadow-2xl">
        {/* After drinking: today's water level */}
        {water ? (
          <>
            <div className="flex justify-center">
              <Ring pct={water.pct} size={150} />
            </div>
            <h2 className="mt-3 text-xl font-semibold">
              {water.left > 0 ? `+${water.log.amount_ml} ml saved 💧` : "🎉 Daily goal reached!"}
            </h2>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {water.drank} <span className="text-base font-normal text-muted">/ {water.goal} ml today</span>
            </p>
            {water.left > 0 ? (
              <p className="mt-2 rounded-xl bg-water/10 px-3 py-2 text-sm text-water">
                You still need to drink <b>{water.left} ml</b> today (about {Math.ceil(water.left / glass)} glass{Math.ceil(water.left / glass) === 1 ? "" : "es"}).
              </p>
            ) : (
              <p className="mt-2 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">Well done! Keep sipping steadily through the day.</p>
            )}
            <Button size="lg" className="mt-5 w-full" onClick={onClose}>
              <Icon name="check" /> OK
            </Button>
          </>
        ) : snoozed ? (
          <div className="py-6">
            <div className="text-5xl">⏰</div>
            <h2 className="mt-3 text-xl font-semibold">OK — I&apos;ll remind you again in {snoozed}</h2>
          </div>
        ) : (
          <>
            <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full text-white" style={{ background: `var(--${style.color})` }}>
              <Icon name={style.icon} className="size-8 animate-ring" />
            </div>
            <h2 className="text-xl font-semibold">{isWater ? "Please drink water 💧" : alert.title}</h2>
            <p className="mt-2 text-muted">{alert.body}</p>
            {more > 0 && <p className="mt-1 text-xs text-muted">+{more} more reminder{more === 1 ? "" : "s"}</p>}

            {isWater ? (
              <div className="mt-5">
                <p className="mb-2 text-sm font-medium">How much did you drink?</p>
                <div className="grid grid-cols-3 gap-2">
                  {amounts.map((ml) => (
                    <button
                      key={ml}
                      disabled={busy}
                      onClick={() => drink(ml)}
                      className="flex flex-col items-center gap-0.5 rounded-2xl bg-water/10 py-3 font-semibold text-water transition hover:bg-water/20 active:scale-95"
                    >
                      <Icon name="drop" className="size-5" />
                      {ml} ml
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    className="input"
                    placeholder="Other amount (ml)"
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                  />
                  <Button disabled={busy || !custom} onClick={() => drink(Number(custom))} style={{ background: "var(--water)", color: "white" }}>
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="lg" className="mt-5 w-full" onClick={onClose} style={{ background: `var(--${style.color})`, color: "white" }}>
                <Icon name="check" /> Done
              </Button>
            )}

            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-sm text-muted">{isWater ? "Not now? " : ""}Remind me again in:</p>
              <div className="grid grid-cols-3 gap-2">
                {SNOOZES.map((s) => (
                  <button
                    key={s.min}
                    disabled={busy}
                    onClick={() => snooze(s.min)}
                    className="rounded-xl bg-surface-2 py-2 text-sm font-medium transition hover:brightness-95 active:scale-95"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  className="input py-1.5 text-sm"
                  placeholder="Other (minutes)"
                  value={customSnooze}
                  onChange={(e) => setCustomSnooze(e.target.value)}
                />
                <Button variant="soft" size="sm" disabled={busy || !customSnooze} onClick={() => snooze(Number(customSnooze))}>
                  Set
                </Button>
              </div>
            </div>

            {error && <p className="mt-3 text-sm text-danger">{error}</p>}
            <div className={cx("mt-4 flex justify-center gap-4 text-sm")}>
              <button onClick={onClose} className="text-muted underline">
                Dismiss
              </button>
              <Link href={isWater ? "/water" : "/reminders"} onClick={onClose} className="text-muted underline">
                Open {isWater ? "water" : "reminders"}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
