"use client";

import { useCallback, useEffect, useState } from "react";
import { api, fmtDate, relative } from "@/components/api";
import { useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, cx, ErrorText, Field, PageHeader, Stat } from "@/components/ui";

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
  const { me } = useMe();
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [bc, setBc] = useState({ title: "", message: "" });
  const [bcMsg, setBcMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ stats: Stats; users: U[] }>("/api/admin");
      setStats(r.stats);
      setUsers(r.users);
    } catch (err) {
      setError((err as Error).message);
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

  const shown = users.filter((u) => !q || u.email.includes(q.toLowerCase()) || u.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Admin" subtitle="Users, usage and announcements" icon="shield" color="brand" />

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
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2">User</th>
                  <th className="px-2 py-2">Role</th>
                  <th className="px-2 py-2 text-right">Notes</th>
                  <th className="px-2 py-2 text-right">Rem.</th>
                  <th className="px-2 py-2 text-right">Walks</th>
                  <th className="px-2 py-2">Last seen</th>
                  <th className="px-4 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((u) => (
                  <tr key={u.id} className={cx(u.disabled && "opacity-50")}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{u.name || "—"}</div>
                      <div className="text-xs text-muted">
                        {u.email} · joined {fmtDate(u.created_at)}
                      </div>
                    </td>
                    <td className="px-2">
                      <span className={cx("rounded-full px-2 py-0.5 text-xs", u.role === "admin" ? "bg-brand/15 text-brand" : "bg-surface-2 text-muted")}>
                        {u.role}
                      </span>
                      {u.disabled && <span className="ml-1 rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">disabled</span>}
                    </td>
                    <td className="px-2 text-right tabular-nums">{u.notes}</td>
                    <td className="px-2 text-right tabular-nums">{u.reminders}</td>
                    <td className="px-2 text-right tabular-nums">{u.walks}</td>
                    <td className="px-2 text-xs text-muted">{u.last_seen_at ? relative(u.last_seen_at) : "never"}</td>
                    <td className="whitespace-nowrap px-4 text-right">
                      {u.id !== me?.id && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => act({ action: "update", userId: u.id, role: u.role === "admin" ? "user" : "admin" })}
                          >
                            {u.role === "admin" ? "Make user" : "Make admin"}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => act({ action: "update", userId: u.id, disabled: !u.disabled })}>
                            {u.disabled ? "Enable" : "Disable"}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => act({ action: "delete", userId: u.id }, `Delete ${u.email} and all their data?`)}
                          >
                            <Icon name="trash" className="size-4" />
                          </Button>
                        </>
                      )}
                      {u.id === me?.id && <span className="text-xs text-muted">you</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
    </div>
  );
}
