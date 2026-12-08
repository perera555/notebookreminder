"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import { cx } from "./ui";
import { ReminderEngine } from "./ReminderEngine";
import { VoiceCommand } from "./VoiceCommand";
import { PlaceTracker } from "./PlaceTracker";
import "./InstallApp"; // starts listening for the browser's install prompt as early as possible

export type Me = { id: number; email: string; name: string; role: "user" | "admin"; timezone: string; created_at: string };

const MeContext = createContext<{ me: Me | null; setMe: (m: Me) => void }>({ me: null, setMe: () => {} });
export const useMe = () => useContext(MeContext);

const NAV = [
  { href: "/", label: "Home", icon: "home", color: "brand" },
  { href: "/notes", label: "Notebook", icon: "notes", color: "notes" },
  { href: "/reminders", label: "Reminders", icon: "bell", color: "remind" },
  { href: "/water", label: "Water", icon: "drop", color: "water" },
  { href: "/exercise", label: "Exercise", icon: "run", color: "exercise" },
  { href: "/places", label: "Places", icon: "pin", color: "brand" },
  { href: "/health", label: "Health", icon: "heart", color: "health" },
  { href: "/eyes", label: "Eye check", icon: "eye", color: "water", desktopOnly: true },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<{ user: Me }>("/api/auth/me")
      .then((r) => {
        setMe(r.user);
        // Keep the server's time zone in step with this device, so reminders fire at local times.
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz && tz !== r.user.timezone) {
          api<{ user: Me }>("/api/auth/me", { method: "PATCH", body: { timezone: tz } }).then((u) => setMe(u.user)).catch(() => {});
        }
      })
      .catch(() => {});
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href) || (href === "/health" && pathname.startsWith("/eyes")));
  const extra = [
    { href: "/profile", label: "My account", icon: "settings" },
    ...(me?.role === "admin" ? [{ href: "/admin", label: "Admin", icon: "shield" }] : []),
  ];

  return (
    <MeContext.Provider value={{ me, setMe }}>
      <div className="flex min-h-dvh">
        {/* Sidebar (tablet / desktop) */}
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 shadow-[4px_0_24px_-12px_var(--shadow-3)] md:flex">
          <Link href="/" className="mb-6 flex items-center gap-2.5 px-2">
            <img src="/icons/icon.svg" alt="" className="size-10 rounded-xl shadow-[0_6px_14px_-6px_rgba(0,0,0,0.5)]" />
            <div className="leading-tight">
              <div className="font-semibold">Notebook</div>
              <div className="text-xs text-muted">& Reminder</div>
            </div>
          </Link>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx(
                  "flex items-center gap-3 rounded-xl px-2.5 py-2 text-[15px] transition",
                  isActive(n.href) ? "raised-3d font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <span
                  className={cx("grid size-8 place-items-center rounded-lg transition", isActive(n.href) && "tile-3d text-white")}
                  style={isActive(n.href) ? { background: `var(--${n.color})` } : { color: `var(--${n.color})` }}
                >
                  <Icon name={n.icon} className="size-[18px]" />
                </span>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
            {extra.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cx(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
                  isActive(n.href) ? "raised-3d font-medium text-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon name={n.icon} className="size-4" />
                {n.label}
              </Link>
            ))}
            {me && <div className="truncate px-3 pt-2 text-xs text-muted">{me.email}</div>}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar (phone) */}
          <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface/85 px-4 py-2.5 backdrop-blur md:hidden">
            <Link href="/" className="flex items-center gap-2">
              <img src="/icons/icon.svg" alt="" className="size-8 rounded-lg" />
              <span className="font-semibold">Notebook & Reminder</span>
            </Link>
            <div className="flex items-center gap-1">
              {extra.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-lg p-2 text-muted hover:bg-surface-2" aria-label={n.label}>
                  <Icon name={n.icon} />
                </Link>
              ))}
            </div>
          </header>

          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-10 md:pt-8">{children}</main>
        </div>

        {/* Bottom tabs (phone) */}
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-line bg-surface/95 shadow-[0_-8px_24px_-12px_var(--shadow-3)] backdrop-blur md:hidden">
          {NAV.filter((n) => !("desktopOnly" in n)).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cx("flex flex-col items-center gap-0.5 pt-2 text-[10px]", isActive(n.href) ? "text-ink" : "text-muted")}
            >
              <span
                className={cx("grid h-8 w-11 place-items-center rounded-xl transition", isActive(n.href) && "tile-3d -translate-y-0.5 text-white")}
                style={isActive(n.href) ? { background: `var(--${n.color})` } : undefined}
              >
                <Icon name={n.icon} className="size-[22px]" />
              </span>
              {n.label}
            </Link>
          ))}
        </nav>

        <ReminderEngine />
        <VoiceCommand />
        <PlaceTracker />
      </div>
    </MeContext.Provider>
  );
}
