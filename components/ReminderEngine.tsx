"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "./api";
import { Icon } from "./Icon";
import { Button } from "./ui";

type Fired = { id: number; title: string; body: string; category: string };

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

/**
 * While the app is open, asks the server every 30 s for due reminders. The server sends push
 * notifications at the same time; here we also ring and show a big in-app alert.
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
        setAlerts((a) => [...a, ...fired]);
        chime();
        navigator.vibrate?.([200, 100, 200]);
        // If this device has no push subscription, show a local notification instead.
        if (typeof Notification !== "undefined" && Notification.permission === "granted" &&document.visibilityState !== "visible") {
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
  const a = alerts[0];
  const isWater = a.category === "water";

  async function drink() {
    try {
      const s = await api<{ settings: { glass_ml: number } }>("/api/water");
      await api("/api/water", { body: { amount_ml: s.settings.glass_ml } });
      window.dispatchEvent(new CustomEvent("water-changed"));
    } catch {}
    setAlerts((x) => x.slice(1));
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl bg-surface p-6 text-center shadow-2xl">
        <div
          className="mx-auto mb-4 grid size-16 place-items-center rounded-full text-white"
          style={{ background: `var(--${isWater ? "water" : "remind"})` }}
        >
          <Icon name={isWater ? "drop" : "bell"} className="size-8 animate-ring" />
        </div>
        <h2 className="text-xl font-semibold">{a.title}</h2>
        <p className="mt-2 text-muted">{a.body}</p>
        {alerts.length > 1 && <p className="mt-2 text-xs text-muted">+{alerts.length - 1} more</p>}
        <div className="mt-6 flex flex-col gap-2">
          {isWater && (
            <Button size="lg" onClick={drink} style={{ background: "var(--water)", color: "white" }}>
              <Icon name="drop" /> I drank a glass
            </Button>
          )}
          <Button size="lg" variant={isWater ? "soft" : "primary"} onClick={() => setAlerts((x) => x.slice(1))}>
            <Icon name="check" /> Done
          </Button>
          {!isWater && (
            <Link href="/reminders" onClick={() => setAlerts((x) => x.slice(1))} className="text-sm text-muted underline">
              Open reminders
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
