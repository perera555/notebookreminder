"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseWorkoutFile, type ImportedWalk } from "@/lib/gpx";
import { api, relative } from "./api";
import { Icon } from "./Icon";
import { Button, Card, CardTitle, cx, ErrorText } from "./ui";
import { fmtDuration } from "./WalkTracker";

type Status = { configured: boolean; connected: boolean; athlete: string | null; lastSync: string | null };

const STRAVA_MESSAGES: Record<string, string> = {
  connected: "Strava connected ✓ — your watch walks are being imported.",
  cancelled: "Strava connection was cancelled.",
  failed: "Could not connect to Strava. Please try again.",
  "no-permission": "Please allow “View data about your activities” so walks can be imported.",
  "not-configured": "Strava isn't set up on the server yet (admin: add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET).",
};

const WATCHES: { name: string; how: string }[] = [
  { name: "Apple Watch", how: "Install Strava on your iPhone → Settings → Applications, Services and Devices → Health → turn on “Upload workouts”." },
  { name: "Garmin", how: "Garmin Connect app → More → Settings → Connected Apps → Strava." },
  { name: "Samsung Galaxy Watch", how: "Samsung Health → Settings → Connected services → Strava." },
  { name: "Huawei / Honor", how: "Huawei Health → Me → Privacy / Data sharing → Strava." },
  { name: "Amazfit / Zepp", how: "Zepp app → Profile → Add accounts → Strava." },
  { name: "Pixel Watch / Fitbit / Wear OS", how: "Use the Strava app on the watch, or connect your watch's phone app to Strava under Connected apps." },
  { name: "Coros, Polar, Suunto, Wahoo", how: "In the watch's phone app, open Partners / Connected apps → Strava." },
];

/** Gets walks and runs from any smartwatch: automatically through Strava, or by uploading a GPX / TCX file. */
export function WatchSync({ onImported, initialMessage }: { onImported: () => void; initialMessage: string | null }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [msg, setMsg] = useState<string | null>(initialMessage ? STRAVA_MESSAGES[initialMessage] ?? null : null);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<(ImportedWalk & { error?: string })[]>([]);
  const [importing, setImporting] = useState(false);
  const autoSynced = useRef(false);

  const sync = useCallback(
    async (quiet = false) => {
      setSyncing(true);
      if (!quiet) setError(null);
      try {
        const r = await api<{ imported: number }>("/api/strava", { method: "POST" });
        if (!quiet || r.imported) setMsg(r.imported ? `Imported ${r.imported} new walk${r.imported === 1 ? "" : "s"} from your watch ✓` : "Everything is up to date ✓");
        if (r.imported) onImported();
        setStatus(await api<Status>("/api/strava"));
      } catch (err) {
        if (!quiet) setError((err as Error).message);
      } finally {
        setSyncing(false);
      }
    },
    [onImported],
  );

  useEffect(() => {
    api<Status>("/api/strava")
      .then((s) => {
        setStatus(s);
        // Pull new watch walks when the page opens (at most every 15 minutes).
        const stale = !s.lastSync || Date.now() - new Date(s.lastSync).getTime() > 15 * 60_000;
        if (s.connected && stale && !autoSynced.current) {
          autoSynced.current = true;
          sync(true);
        }
      })
      .catch(() => {});
  }, [sync]);

  async function pickFiles(list: FileList | null) {
    setError(null);
    if (!list) return;
    const parsed = await Promise.all(
      Array.from(list).map(async (f) => {
        try {
          return parseWorkoutFile(f.name, await f.text());
        } catch (err) {
          return { name: f.name, mode: "walk" as const, distance_m: 0, duration_s: 0, started_at: null, points: 0, external_id: "", avg_hr: null, max_hr: null, calories: null, error: (err as Error).message };
        }
      }),
    );
    setFiles(parsed);
  }

  async function importFiles() {
    setImporting(true);
    let added = 0;
    let dupes = 0;
    try {
      for (const f of files.filter((x) => !x.error)) {
        const r = await api<{ duplicate: boolean }>("/api/exercise", {
          body: {
            kind: "walk",
            mode: f.mode,
            distance_m: f.distance_m,
            duration_s: f.duration_s,
            started_at: f.started_at,
            ground_name: f.name,
            source: "gpx",
            external_id: f.external_id,
            avg_hr: f.avg_hr,
            max_hr: f.max_hr,
            calories: f.calories,
          },
        });
        if (r.duplicate) dupes++;
        else added++;
      }
      setMsg(`Imported ${added} walk${added === 1 ? "" : "s"}${dupes ? ` (${dupes} already imported)` : ""} ✓`);
      setFiles([]);
      onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardTitle>Auto-import from any watch (Strava)</CardTitle>
        <p className="mb-4 text-sm text-muted">
          Almost every smartwatch can send its walks and runs to Strava (free). Connect once, and every walk you record on your watch appears
          here automatically, with km and time.
        </p>

        {status?.connected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-ok/10 p-3">
              <span className="grid size-10 place-items-center rounded-xl bg-[#fc4c02] text-lg font-bold text-white">S</span>
              <div className="flex-1 text-sm">
                <div className="font-medium">Connected{status.athlete ? ` as ${status.athlete}` : ""}</div>
                <div className="text-muted">Last import: {status.lastSync ? relative(status.lastSync) : "never"}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => sync()} disabled={syncing} style={{ background: "#fc4c02", color: "white" }}>
                <Icon name="download" className={cx("size-4", syncing && "animate-bounce")} /> {syncing ? "Importing…" : "Import now"}
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!confirm("Disconnect Strava? Walks already imported stay saved.")) return;
                  await api("/api/strava", { method: "DELETE" });
                  setStatus(await api<Status>("/api/strava"));
                  setMsg(null);
                }}
              >
                Disconnect
              </Button>
            </div>
          </div>
        ) : status && !status.configured ? (
          <p className="rounded-xl bg-surface-2 p-3 text-sm">
            Strava isn&apos;t switched on for this app yet. The admin needs to add <code>STRAVA_CLIENT_ID</code> and{" "}
            <code>STRAVA_CLIENT_SECRET</code> (see README). Meanwhile, use file upload →
          </p>
        ) : (
          <a
            href="/api/strava/connect"
            className="inline-flex items-center gap-2 rounded-xl bg-[#fc4c02] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:brightness-110"
          >
            <span className="font-bold">S</span> Connect with Strava
          </a>
        )}

        <div className="mt-3 space-y-2">
          {msg && <p className="rounded-lg bg-ok/10 px-3 py-2 text-sm text-ok">{msg}</p>}
          <ErrorText error={error} />
        </div>

        <details className="mt-4 rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">How to link your watch to Strava</summary>
          <ul className="mt-3 space-y-2 text-sm">
            {WATCHES.map((w) => (
              <li key={w.name}>
                <b>⌚ {w.name}:</b> <span className="text-muted">{w.how}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Menu names can differ slightly between app versions.</p>
        </details>
      </Card>

      <Card>
        <CardTitle>Upload a walk file (GPX / TCX)</CardTitle>
        <p className="mb-4 text-sm text-muted">
          Works with every watch and needs no account. In your watch&apos;s phone app, open the walk → <b>Share / Export</b> → GPX or TCX, then
          choose the file here. You can pick several files at once.
        </p>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line p-6 text-center transition hover:border-exercise">
          <Icon name="download" className="size-8 rotate-180 text-exercise" />
          <span className="text-sm font-medium">Choose .gpx or .tcx files</span>
          <input
            type="file"
            accept=".gpx,.tcx,application/gpx+xml,application/vnd.garmin.tcx+xml,application/xml,text/xml"
            multiple
            className="hidden"
            onChange={(e) => {
              pickFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>

        {files.length > 0 && (
          <div className="mt-4 space-y-2">
            <ul className="divide-y divide-line rounded-xl border border-line">
              {files.map((f, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span>{f.error ? "⚠️" : f.mode === "run" ? "🏃" : "🚶"}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{f.name}</div>
                    <div className="text-xs text-muted">
                      {f.error ??
                        `${(f.distance_m / 1000).toFixed(2)} km · ${fmtDuration(f.duration_s)}${f.avg_hr ? ` · ❤️ ${f.avg_hr} bpm avg` : ""}${f.calories ? ` · ${f.calories} kcal` : ""}${f.started_at ? ` · ${new Date(f.started_at).toLocaleString()}` : ""}`}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button onClick={importFiles} disabled={importing || files.every((f) => f.error)} style={{ background: "var(--exercise)", color: "white" }}>
                {importing ? "Importing…" : `Import ${files.filter((f) => !f.error).length} walk(s)`}
              </Button>
              <Button variant="ghost" onClick={() => setFiles([])}>
                Clear
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="lg:col-span-2">
        <CardTitle>Reminders on your watch</CardTitle>
        <p className="text-sm text-muted">
          Water and study reminders already reach every smartwatch: watches show your phone&apos;s notifications. Turn on notifications in{" "}
          <a href="/profile" className="underline">
            My account
          </a>{" "}
          on your phone (iPhone: open the installed app from the home screen first). “Add to calendar” on a reminder makes the watch ring too.
        </p>
      </Card>
    </div>
  );
}
