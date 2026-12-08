"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, fmtTime } from "@/components/api";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, Chip, cx, Empty, ErrorText, PageHeader, Stat, Toggle } from "@/components/ui";
import { autoPlacesOn, checkInNow, PLACE_UPDATED, setAutoPlaces } from "@/components/PlaceTracker";

type Visit = {
  id: number;
  lat: number;
  lng: number;
  name: string;
  address: string;
  country: string;
  arrived_at: string;
  last_seen_at: string;
};

const RANGES = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 365, label: "1 year" },
];

const mapUrl = (v: { lat: number; lng: number }) => `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`;
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA"); // YYYY-MM-DD, local
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });

function fmtStay(fromIso: string, toIso: string) {
  const min = Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000);
  if (min < 1) return "just arrived";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ""}`.trim();
}

export default function PlacesPage() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<{ visits: Visit[]; loadedAt: number } | null>(null);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api<{ visits: Visit[] }>(`/api/places?days=${days}`)
        .then((r) => setData({ visits: r.visits, loadedAt: Date.now() }))
        .catch((e) => setError((e as Error).message)),
    [days],
  );

  useEffect(() => {
    load();
    setAuto(autoPlacesOn());
    const on = () => load();
    window.addEventListener(PLACE_UPDATED, on);
    return () => window.removeEventListener(PLACE_UPDATED, on);
  }, [load]);

  function toggleAuto() {
    const next = !auto;
    setAuto(next);
    setAutoPlaces(next);
    setMsg(next ? "Auto-record is on. Your place is saved when you open the app and while it stays open." : "Auto-record is off.");
    if (next) checkIn(true);
  }

  async function checkIn(quiet = false) {
    setBusy(true);
    setError(null);
    try {
      const r = await checkInNow();
      if (!quiet) setMsg(r.isNew ? "Saved a new place ✓" : "You're still at the same place — time updated ✓");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rename(v: Visit) {
    const name = prompt("Name this place (e.g. Home, School, Office):", v.name);
    if (!name?.trim()) return;
    await api(`/api/places/${v.id}`, { method: "PATCH", body: { name } });
    load();
  }
  async function remove(v: Visit) {
    if (!confirm(`Delete this visit to “${v.name}”?`)) return;
    await api(`/api/places/${v.id}`, { method: "DELETE" });
    load();
  }
  async function clearAll() {
    if (!confirm("Delete your whole place history? This cannot be undone.")) return;
    await api("/api/places", { method: "DELETE" });
    load();
  }

  const visits = useMemo(() => {
    if (!data) return [];
    if (days !== 1) return data.visits;
    const today = new Date(data.loadedAt).toLocaleDateString("en-CA");
    return data.visits.filter((v) => dayKey(v.last_seen_at) === today);
  }, [data, days]);

  const byDay = useMemo(() => {
    const groups: { key: string; label: string; visits: Visit[]; countries: string[] }[] = [];
    for (const v of visits) {
      const key = dayKey(v.arrived_at);
      let g = groups.find((x) => x.key === key);
      if (!g) groups.push((g = { key, label: dayLabel(v.arrived_at), visits: [], countries: [] }));
      g.visits.push(v);
      if (v.country && !g.countries.includes(v.country)) g.countries.push(v.country);
    }
    // Inside a day show the morning first: 05:00 Home → 07:30 School → …
    for (const g of groups) g.visits.reverse();
    return groups;
  }, [visits]);

  const places = useMemo(() => {
    const map = new Map<string, { name: string; address: string; country: string; lat: number; lng: number; count: number; minutes: number; last: string }>();
    for (const v of visits) {
      const key = `${v.name}|${v.country}`;
      const p = map.get(key) ?? { name: v.name, address: v.address, country: v.country, lat: v.lat, lng: v.lng, count: 0, minutes: 0, last: v.last_seen_at };
      p.count++;
      p.minutes += Math.max(0, (new Date(v.last_seen_at).getTime() - new Date(v.arrived_at).getTime()) / 60000);
      if (v.last_seen_at > p.last) p.last = v.last_seen_at;
      map.set(key, p);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
  }, [visits]);

  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of visits) if (v.country) m.set(v.country, (m.get(v.country) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [visits]);

  const current = data?.visits[0];

  return (
    <div>
      <PageHeader title="Places" subtitle="Where you go and when — saved automatically" icon="pin" color="brand" />

      <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
        <div className="space-y-5">
          <Card>
            <CardTitle>Now</CardTitle>
            {current ? (
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
                  <Icon name="pin" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-lg font-semibold">{current.name}</div>
                  <div className="text-sm text-muted">{current.address}</div>
                  {current.country && <div className="mt-1 text-sm">🌍 {current.country}</div>}
                  <div className="mt-1 text-sm text-muted">
                    Since <b className="text-ink tabular-nums">{fmtTime(current.arrived_at)}</b> · last seen {fmtTime(current.last_seen_at)}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">No place saved yet. Tap “Check in now” or turn on auto-record.</p>
            )}
            <Button className="mt-4 w-full" onClick={() => checkIn()} disabled={busy} style={{ background: "var(--brand)", color: "white" }}>
              <Icon name="pin" className="size-4" /> {busy ? "Finding you…" : "Check in now"}
            </Button>
          </Card>

          <Card>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <div className="font-medium">Record my places automatically</div>
                <div className="text-sm text-muted">Saves the place and time whenever you stop somewhere</div>
              </div>
              <Toggle on={auto} onClick={toggleAuto} />
            </div>
            {msg && <p className="mt-3 rounded-lg bg-surface-2 p-2 text-sm">{msg}</p>}
            <ErrorText error={error} />
            <p className="mt-3 text-xs text-muted">
              Phones only let web apps use GPS while the app is open, so places are saved when you open the app and while it stays on screen. Your
              places are private to you. Addresses come from OpenStreetMap.
            </p>
          </Card>

          {countries.length > 0 && (
            <Card>
              <CardTitle>Countries</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                {countries.map(([c, n]) => (
                  <span key={c} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
                    🌍 {c} <span className="text-muted">· {n}</span>
                  </span>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGES.map((r) => (
              <Chip key={r.days} active={days === r.days} onClick={() => setDays(r.days)} color="brand">
                {r.label}
              </Chip>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Stat label="Visits" value={visits.length} />
            <Stat label="Places" value={places.length} />
            <Stat label="Countries" value={countries.length} />
          </div>

          {data && visits.length === 0 && (
            <Card>
              <Empty icon="pin" title="No places yet" text="Check in, or turn on auto-record, and your day appears here: 05:00 Home → 07:30 School…" />
            </Card>
          )}

          {byDay.map((g) => (
            <Card key={g.key}>
              <CardTitle right={g.countries.length > 0 && <span className="text-xs text-muted">🌍 {g.countries.join(", ")}</span>}>{g.label}</CardTitle>
              <ol className="relative space-y-1 border-l-2 border-line pl-4">
                {g.visits.map((v) => (
                  <li key={v.id} className="group relative rounded-lg px-2 py-2 hover:bg-surface-2">
                    <span className="absolute -left-[23px] top-3.5 size-3 rounded-full border-2 border-surface bg-brand" />
                    <div className="flex items-start gap-3">
                      <div className="w-16 shrink-0 tabular-nums">
                        <div className="font-semibold">{fmtTime(v.arrived_at)}</div>
                        <div className="text-xs text-muted">{fmtStay(v.arrived_at, v.last_seen_at)}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{v.name}</div>
                        <div className="text-sm text-muted">{v.address}</div>
                        {v.country && <div className="text-xs text-muted">🌍 {v.country}</div>}
                      </div>
                      <div className="flex shrink-0 gap-0.5">
                        <a href={mapUrl(v)} target="_blank" rel="noreferrer" className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink" title="Show on map">
                          <Icon name="search" className="size-4" />
                        </a>
                        <button type="button" onClick={() => rename(v)} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink" title="Rename (e.g. Home)">
                          <Icon name="notes" className="size-4" />
                        </button>
                        <button type="button" onClick={() => remove(v)} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-danger" title="Delete">
                          <Icon name="trash" className="size-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          ))}

          {places.length > 0 && (
            <Card>
              <CardTitle>All my places</CardTitle>
              <div className="divide-y divide-line">
                {places.map((p) => (
                  <a
                    key={`${p.name}|${p.country}`}
                    href={mapUrl(p)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 py-2.5 hover:bg-surface-2"
                  >
                    <Icon name="pin" className="size-5 shrink-0 text-brand" />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{p.name}</div>
                      <div className="truncate text-xs text-muted">
                        {p.address}
                        {p.country && !p.address.endsWith(p.country) ? ` · ${p.country}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted">
                      <div>
                        {p.count} visit{p.count === 1 ? "" : "s"}
                      </div>
                      <div>{p.minutes >= 60 ? `${Math.round(p.minutes / 60)} h` : `${Math.round(p.minutes)} min`}</div>
                    </div>
                  </a>
                ))}
              </div>
            </Card>
          )}

          {data && data.visits.length > 0 && (
            <button type="button" onClick={clearAll} className={cx("text-sm text-danger underline")}>
              Delete my place history
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
