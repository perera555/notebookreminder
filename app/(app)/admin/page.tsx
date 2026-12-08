"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, fmtDate, fmtTime, relative } from "@/components/api";
import { useMe, type Me } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, cx, ErrorText, Field, PageHeader, Stat } from "@/components/ui";
import { describeSchedule, type Schedule } from "@/lib/schedule";

type Stats = {
  users: number;
  active_week: number;
  notes: number;
  reminders: number;
  water_ml_24h: number;
  walk_m_week: number;
  workouts_week: number;
  devices: number;
};
type U = {
  id: number;
  email: string;
  name: string;
  role: "user" | "admin";
  disabled: boolean;
  created_at: string;
  last_seen_at: string | null;
  timezone: string;
  notes: number;
  reminders: number;
  walks: number;
  devices: number;
};

export default function AdminPage() {
  const { me, setMe } = useMe();
  const [gate, setGate] = useState<"loading" | "pin" | "open">("loading");
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [bc, setBc] = useState({ title: "", message: "" });
  const [bcMsg, setBcMsg] = useState<string | null>(null);
  const [openUser, setOpenUser] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ stats: Stats; users: U[] }>("/api/admin");
      setStats(r.stats);
      setUsers(r.users);
      setGate("open");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 428 || err.status === 403)) setGate("pin");
      else setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function act(body: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setError(null);
    try {
      await api("/api/admin", { body });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function broadcast(e: React.FormEvent) {
    e.preventDefault();
    setBcMsg(null);
    try {
      const r = await api<{ sent: number }>("/api/admin", { body: { action: "broadcast", ...bc } });
      setBcMsg(`Sent to ${r.sent} device(s)`);
      setBc({ title: "", message: "" });
    } catch (err) {
      setBcMsg((err as Error).message);
    }
  }

  async function lockPanel() {
    await api("/api/admin/unlock", { method: "DELETE" });
    setGate("pin");
    setStats(null);
    setUsers([]);
    setOpenUser(null);
  }

  if (gate === "loading") return <p className="py-20 text-center text-muted">Loading…</p>;

  if (gate === "pin") {
    return (
      <PinPad
        onUnlocked={async (becameAdmin) => {
          if (becameAdmin && me) setMe({ ...me, role: "admin" } as Me);
          await load();
        }}
      />
    );
  }

  const shown = users.filter((u) => !q || u.email.includes(q.toLowerCase()) || u.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader
        title="Admin"
        subtitle="Users, usage and announcements"
        icon="shield"
        color="brand"
        action={
          <Button variant="soft" onClick={lockPanel} title="Lock the admin panel on this device">
            🔒 <span className="hidden sm:inline">Lock</span>
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Users" value={stats?.users ?? "–"} color="brand" />
        <Stat label="Active this week" value={stats?.active_week ?? "–"} />
        <Stat label="Notes" value={stats?.notes ?? "–"} color="notes" />
        <Stat label="Active reminders" value={stats?.reminders ?? "–"} color="remind" />
        <Stat label="Water (24 h)" value={stats ? (stats.water_ml_24h / 1000).toFixed(1) : "–"} unit="L" color="water" />
        <Stat label="Walked (week)" value={stats ? (stats.walk_m_week / 1000).toFixed(1) : "–"} unit="km" color="exercise" />
        <Stat label="Workouts (week)" value={stats?.workouts_week ?? "–"} />
        <Stat label="Push devices" value={stats?.devices ?? "–"} />
      </div>

      <ErrorText error={error} />

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="flex items-center gap-3 border-b border-line p-4">
            <h2 className="flex-1 font-semibold">Users</h2>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="input w-48 py-1.5 text-sm" />
          </div>
          <ul className="divide-y divide-line">
            {shown.map((u) => (
              <li key={u.id}>
                <button
                  onClick={() => setOpenUser(u.id)}
                  className={cx("flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2", u.disabled && "opacity-50")}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 font-semibold text-brand">
                    {(u.name || u.email).slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{u.name || u.email}</span>
                      {u.role === "admin" && <span className="rounded-full bg-brand/15 px-2 py-0.5 text-xs text-brand">admin</span>}
                      {u.disabled && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">disabled</span>}
                      {u.id === me?.id && <span className="text-xs text-muted">(you)</span>}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {u.email} · {u.notes} notes · {u.reminders} reminders · {u.walks} walks · seen{" "}
                      {u.last_seen_at ? relative(u.last_seen_at) : "never"}
                    </div>
                  </div>
                  <span className="text-muted">›</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>Send announcement</CardTitle>
          <form onSubmit={broadcast} className="space-y-3">
            <Field label="Title">
              <input className="input" value={bc.title} onChange={(e) => setBc({ ...bc, title: e.target.value })} required />
            </Field>
            <Field label="Message">
              <textarea className="input" rows={3} value={bc.message} onChange={(e) => setBc({ ...bc, message: e.target.value })} required />
            </Field>
            <Button type="submit" className="w-full">
              <Icon name="send" className="size-4" /> Push to all devices
            </Button>
            {bcMsg && <p className="text-sm text-muted">{bcMsg}</p>}
          </form>
        </Card>
      </div>

      {openUser !== null && (
        <UserPanel
          id={openUser}
          isMe={openUser === me?.id}
          onClose={() => setOpenUser(null)}
          onAction={async (body, confirmText) => {
            await act(body, confirmText);
            if (body.action === "delete") setOpenUser(null);
          }}
        />
      )}
    </div>
  );
}

/** Number pad for the admin PIN. */
function PinPad({ onUnlocked }: { onUnlocked: (becameAdmin: boolean) => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);

  async function submit(value: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ becameAdmin: boolean }>("/api/admin/unlock", { body: { pin: value } });
      onUnlocked(r.becameAdmin);
    } catch (err) {
      setError((err as Error).message);
      setPin("");
      setShake(true);
      setTimeout(() => setShake(false), 400);
    } finally {
      setBusy(false);
    }
  }

  function press(d: string) {
    if (busy) return;
    const next = (pin + d).slice(0, 8);
    setPin(next);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter" && pin) submit(pin);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="mx-auto flex max-w-xs flex-col items-center pt-6 text-center">
      <div className="grid size-16 place-items-center rounded-2xl bg-brand text-brand-ink shadow-lg">
        <Icon name="shield" className="size-8" />
      </div>
      <h1 className="mt-4 text-2xl font-semibold">Admin login</h1>
      <p className="mt-1 text-sm text-muted">Type the admin PIN, then tap ✓ to open the admin panel.</p>

      <div className={cx("my-6 flex gap-3", shake && "animate-[ring_0.4s_ease-in-out]")}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <span key={i} className={cx("size-4 rounded-full border-2 border-brand transition", i < pin.length && "bg-brand")} />
        ))}
      </div>

      <div className="grid w-full grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            onClick={() => press(d)}
            className="aspect-square rounded-2xl border border-line bg-surface text-2xl font-medium shadow-sm transition active:scale-95 active:bg-surface-2"
          >
            {d}
          </button>
        ))}
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="aspect-square rounded-2xl text-xl text-muted active:scale-95" aria-label="Delete">
          ⌫
        </button>
        <button
          onClick={() => press("0")}
          className="aspect-square rounded-2xl border border-line bg-surface text-2xl font-medium shadow-sm transition active:scale-95 active:bg-surface-2"
        >
          0
        </button>
        <button
          onClick={() => pin && submit(pin)}
          disabled={!pin || busy}
          className="aspect-square rounded-2xl bg-brand text-brand-ink shadow-sm transition active:scale-95 disabled:opacity-40"
          aria-label="Unlock"
        >
          <Icon name="check" className="mx-auto size-7" />
        </button>
      </div>

      <div className="mt-4 min-h-10 w-full">
        <ErrorText error={error} />
      </div>
    </div>
  );
}

type Detail = {
  user: { id: number; email: string; name: string; role: string; disabled: boolean; timezone: string; created_at: string; last_seen_at: string | null };
  totals: { notes: number; reminders: number; walk_m_total: number; walk_m_week: number; workouts: number; water_today: number; water_goal: number; vitals: number; eye_checks: number; recordings: number; visits: number };
  notes: { id: number; title: string; category: string; pinned: boolean; updated_at: string }[];
  reminders: (Schedule & { id: number; title: string; category: string; enabled: boolean; next_at: string | null })[];
  walks: { id: number; mode: string; distance_m: number; duration_s: number; source: string; started_at: string }[];
  workouts: { id: number; type: string; minutes: number; performed_at: string }[];
  water: { day: string; total: number }[];
  devices: number;
  strava: { athlete_name: string; last_sync_at: string | null } | null;
};

/** One user's page for admins: profile, activity, and account actions. */
function UserPanel({
  id,
  isMe,
  onClose,
  onAction,
}: {
  id: number;
  isMe: boolean;
  onClose: () => void;
  onAction: (body: Record<string, unknown>, confirmText?: string) => Promise<void>;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Detail>(`/api/admin/users/${id}`)
      .then(setD)
      .catch((e) => setError((e as Error).message));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  async function doAction(body: Record<string, unknown>, confirmText?: string) {
    await onAction({ ...body, userId: id }, confirmText);
    load();
  }

  async function resetPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    try {
      await api("/api/admin", { body: { action: "reset-password", userId: id, newPassword: pw } });
      setPw("");
      setPwMsg("Password changed ✓ — tell the user their new password.");
    } catch (err) {
      setPwMsg((err as Error).message);
    }
  }

  const u = d?.user;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-paper shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface/95 px-5 py-3 backdrop-blur">
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2" aria-label="Close">
            <Icon name="x" />
          </button>
          <h2 className="flex-1 font-semibold">User page</h2>
        </div>

        <div className="space-y-4 p-5">
          <ErrorText error={error} />
          {!d && !error && <p className="py-10 text-center text-muted">Loading…</p>}
          {u && d && (
            <>
              <div className="flex items-center gap-4">
                <div className="grid size-16 shrink-0 place-items-center rounded-full bg-brand text-2xl font-semibold text-brand-ink">
                  {(u.name || u.email).slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xl font-semibold">{u.name || "No name"}</div>
                  <div className="truncate text-sm text-muted">{u.email}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    <span className={cx("rounded-full px-2 py-0.5", u.role === "admin" ? "bg-brand/15 text-brand" : "bg-surface-2 text-muted")}>{u.role}</span>
                    {u.disabled && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-danger">disabled</span>}
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">{u.timezone}</span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted">
                Joined {fmtDate(u.created_at)} · last seen {u.last_seen_at ? relative(u.last_seen_at) : "never"} · {d.devices} notification device(s)
                {d.strava && ` · Strava: ${d.strava.athlete_name || "connected"}`}
              </p>

              <div className="grid grid-cols-3 gap-2">
                <Stat label="Notes" value={d.totals.notes} color="notes" />
                <Stat label="Reminders on" value={d.totals.reminders} color="remind" />
                <Stat label="Water today" value={`${Math.round((d.totals.water_today / d.totals.water_goal) * 100)}%`} color="water" />
                <Stat label="Walked (week)" value={(d.totals.walk_m_week / 1000).toFixed(1)} unit="km" color="exercise" />
                <Stat label="Walked (total)" value={(d.totals.walk_m_total / 1000).toFixed(1)} unit="km" />
                <Stat label="Workouts" value={d.totals.workouts} />
                <Stat label="Health readings" value={d.totals.vitals} color="health" />
                <Stat label="Eye checks" value={d.totals.eye_checks} />
                <Stat label="Voice recordings" value={d.totals.recordings} color="notes" />
                <Stat label="Place check-ins" value={d.totals.visits} />
              </div>

              {!isMe && (
                <Card>
                  <CardTitle>Account actions</CardTitle>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() =>
                        doAction(
                          { action: "update", role: u.role === "admin" ? "user" : "admin" },
                          u.role === "admin" ? `Remove admin from ${u.email}?` : `Make ${u.email} an admin? They will be able to manage all users.`,
                        )
                      }
                    >
                      <Icon name="shield" className="size-4" /> {u.role === "admin" ? "Remove admin" : "Make admin"}
                    </Button>
                    <Button variant="soft" size="sm" onClick={() => doAction({ action: "update", disabled: !u.disabled })}>
                      {u.disabled ? "Enable account" : "Disable account"}
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => doAction({ action: "delete" }, `Delete ${u.email} and ALL their notes, reminders and activity? This cannot be undone.`)}
                    >
                      <Icon name="trash" className="size-4" /> Delete user
                    </Button>
                  </div>
                  <form onSubmit={resetPassword} className="mt-4 flex gap-2">
                    <input
                      className="input py-1.5 text-sm"
                      type="text"
                      placeholder="New password for this user"
                      value={pw}
                      onChange={(e) => setPw(e.target.value)}
                      minLength={6}
                      required
                    />
                    <Button size="sm" type="submit">
                      Reset
                    </Button>
                  </form>
                  {pwMsg && <p className="mt-2 text-sm text-muted">{pwMsg}</p>}
                </Card>
              )}

              <Card>
                <CardTitle>Reminders</CardTitle>
                {d.reminders.length === 0 && <p className="text-sm text-muted">None</p>}
                <ul className="divide-y divide-line text-sm">
                  {d.reminders.map((r) => (
                    <li key={r.id} className={cx("flex items-center gap-2 py-2", !r.enabled && "opacity-50")}>
                      <span>{r.category === "water" ? "💧" : "🔔"}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{r.title}</div>
                        <div className="text-xs text-muted">{describeSchedule(r)}</div>
                      </div>
                      <span className="text-xs tabular-nums text-muted">{r.enabled && r.next_at ? fmtTime(r.next_at) : "off"}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card>
                <CardTitle>Recent walks & workouts</CardTitle>
                {d.walks.length + d.workouts.length === 0 && <p className="text-sm text-muted">None yet</p>}
                <ul className="divide-y divide-line text-sm">
                  {d.walks.map((w) => (
                    <li key={`w${w.id}`} className="flex gap-2 py-2">
                      <span>{w.mode === "run" ? "🏃" : "🚶"}</span>
                      <span className="flex-1 tabular-nums">
                        {(w.distance_m / 1000).toFixed(2)} km · {Math.round(w.duration_s / 60)} min
                        {w.source !== "gps" && <span className="text-muted"> · {w.source}</span>}
                      </span>
                      <span className="text-xs text-muted">{fmtDate(w.started_at)}</span>
                    </li>
                  ))}
                  {d.workouts.map((w) => (
                    <li key={`k${w.id}`} className="flex gap-2 py-2">
                      <span>🏋️</span>
                      <span className="flex-1">
                        {w.type} · {w.minutes} min
                      </span>
                      <span className="text-xs text-muted">{fmtDate(w.performed_at)}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card>
                <CardTitle>Water — last 7 days</CardTitle>
                {d.water.length === 0 ? (
                  <p className="text-sm text-muted">No water logged</p>
                ) : (
                  <div className="flex h-24 items-end gap-2">
                    {d.water.slice(-7).map((w) => (
                      <div key={w.day} className="flex flex-1 flex-col items-center gap-1">
                        <div
                          className="w-full rounded-t-md bg-water"
                          style={{ height: `${Math.max(4, Math.min(1, w.total / d.totals.water_goal) * 80)}px` }}
                          title={`${w.total} ml`}
                        />
                        <span className="text-[10px] text-muted">{w.day.slice(8)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <CardTitle>Notes (titles only — content stays private)</CardTitle>
                {d.notes.length === 0 && <p className="text-sm text-muted">None</p>}
                <ul className="divide-y divide-line text-sm">
                  {d.notes.map((n) => (
                    <li key={n.id} className="flex gap-2 py-2">
                      <span className="flex-1 truncate">
                        {n.pinned && "📌 "}
                        {n.title || "Untitled"}
                      </span>
                      <span className="text-xs text-muted">
                        {n.category} · {fmtDate(n.updated_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
