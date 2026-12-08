"use client";

// Install the app (PWA). Chrome / Edge / Android fire `beforeinstallprompt` once, early, so it is caught
// here as soon as this module loads (AppShell imports it) and any page can show an "Install" button later.
// iPhone / iPad and Safari have no install button: they get short "Share → Add to Home Screen" steps.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "./Icon";
import { Button } from "./ui";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

let deferred: InstallEvent | null = null;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

export type Platform = "ios" | "android" | "mac" | "windows" | "other";

export function useInstall() {
  const canPrompt = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => deferred !== null,
    () => false,
  );
  const [standalone, setStandalone] = useState(false);
  const [platform, setPlatform] = useState<Platform | "">("");
  useEffect(() => {
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
    const ua = navigator.userAgent;
    setPlatform(
      /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)
        ? "ios"
        : /Android/.test(ua)
          ? "android"
          : /Mac/.test(ua)
            ? "mac"
            : /Windows/.test(ua)
              ? "windows"
              : "other",
    );
  }, []);

  async function install() {
    if (!deferred) return false;
    const e = deferred;
    deferred = null;
    notify();
    await e.prompt();
    const choice = await e.userChoice?.catch(() => null);
    return choice?.outcome !== "dismissed";
  }

  return { canPrompt, install, standalone, platform };
}

const HOW: Record<Platform, React.ReactNode> = {
  ios: (
    <>
      In <b>Safari</b> tap <b>Share ⬆</b> → <b>Add to Home Screen</b>.
    </>
  ),
  android: (
    <>
      In <b>Chrome</b> tap <b>⋮</b> → <b>Install app</b> (or <b>Add to Home screen</b>).
    </>
  ),
  windows: (
    <>
      In <b>Chrome or Edge</b> click the install icon <b>⊕</b> at the right of the address bar → <b>Install</b>.
    </>
  ),
  mac: (
    <>
      Chrome/Edge: click <b>⊕</b> in the address bar → <b>Install</b>. Safari: <b>File → Add to Dock</b>.
    </>
  ),
  other: <>Open this page in Chrome, Edge or Safari, then use the browser menu → Install / Add to Home Screen.</>,
};

export function installSteps(p: Platform) {
  return HOW[p];
}

/** Home-page banner: "Install the app" with a button (when the browser allows) or the steps for this device. */
export function InstallBanner() {
  const { canPrompt, install, standalone, platform } = useInstall();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    setHidden(localStorage.getItem("install-banner") === "closed");
  }, []);
  if (standalone || hidden || !platform) return null;

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-brand/30 bg-brand/5 p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-brand-ink">
        <Icon name="download" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">Install the app</div>
        <p className="mt-0.5 text-sm text-muted">
          {canPrompt ? "Put it on your home screen / desktop. It opens like a normal app and shows reminders." : HOW[platform]}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canPrompt && (
            <Button size="sm" onClick={install}>
              <Icon name="download" className="size-4" /> Install now
            </Button>
          )}
          <Link href="/profile#install" className="text-sm text-brand underline">
            How to install on other devices
          </Link>
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem("install-banner", "closed");
          setHidden(true);
        }}
        className="rounded-lg p-1 text-muted hover:bg-surface-2"
        aria-label="Close"
      >
        <Icon name="x" className="size-4" />
      </button>
    </div>
  );
}
