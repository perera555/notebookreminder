"use client";

import { useCallback, useEffect, useState } from "react";
import { api, fmtDate, fmtTime } from "@/components/api";
import { AcuityTest, AmslerTest, AstigmatismTest, Calibrate, ContrastTest, EyePhotoCheck, LEVEL_STYLE, usePxPerMm, type Level } from "@/components/EyeTests";
import { Icon } from "@/components/Icon";
import { Button, Card, CardTitle, cx, Empty, PageHeader } from "@/components/ui";
import { acuityLabel, EYE_GUIDE } from "@/lib/eyes";

type Check = {
  id: number;
  test: string;
  eye: "left" | "right" | "both";
  score_pct: number | null;
  result: string;
  level: Level;
  photo: string | null;
  created_at: string;
};

const TESTS = [
  { id: "acuity", icon: "👁️", title: "Vision % test", text: "How sharp is each eye? Shows a percentage and 6/6 score.", needsCal: true },
  { id: "photo", icon: "📷", title: "Camera eye check", text: "Photo of your eye + checklist of warning signs.", needsCal: false },
  { id: "amsler", icon: "▦", title: "Amsler grid", text: "Checks central vision (macula) for wavy or missing areas.", needsCal: true },
  { id: "contrast", icon: "◐", title: "Contrast test", text: "How faint a letter you can see — early cataract/glaucoma sign.", needsCal: true },
  { id: "astigmatism", icon: "✳️", title: "Astigmatism test", text: "Do some lines look darker than others?", needsCal: false },
] as const;
type TestId = (typeof TESTS)[number]["id"];

const TEST_NAMES: Record<string, string> = {
  acuity: "Vision %",
  photo: "Camera check",
  symptoms: "Symptom check",
  amsler: "Amsler grid",
  contrast: "Contrast",
  astigmatism: "Astigmatism",
};

export default function EyesPage() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [active, setActive] = useState<TestId | null>(null);
  const [pxPerMm, savePx] = usePxPerMm();
  const [calibrating, setCalibrating] = useState(false);
  const [breakMsg, setBreakMsg] = useState<string | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);

  const load = useCallback(() => api<{ checks: Check[] }>("/api/eyes").then((r) => setChecks(r.checks)), []);
  useEffect(() => {
    load();
  }, [load]);

  const latest = (eye: "right" | "left") => checks?.find((c) => c.test === "acuity" && c.eye === eye);
  const testDef = TESTS.find((t) => t.id === active);
  const needCal = testDef?.needsCal && (!pxPerMm || calibrating);

  async function addEyeBreak() {
    try {
      await api("/api/reminders", {
        body: {
          title: "Eye break 👀 20-20-20",
          details: "Look at something 20 feet (6 m) away for 20 seconds and blink.",
          category: "health",
          kind: "interval",
          interval_min: 20,
          window_start: "08:00",
          window_end: "22:00",
        },
      });
      setBreakMsg("Added ✓ — you'll be reminded every 20 minutes from 08:00 to 22:00.");
    } catch (err) {
      setBreakMsg((err as Error).message);
    }
  }

  async function del(id: number) {
    if (!confirm("Delete this result?")) return;
    await api(`/api/eyes?id=${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div>
      <PageHeader title="Eye check" subtitle="Home vision tests and eye health guide" icon="eye" color="water" />

      {/* Vision % summary */}
      <div className="mb-5 grid grid-cols-2 gap-3">
        {(["right", "left"] as const).map((e) => {
          const c = latest(e);
          const lab = c?.score_pct != null ? acuityLabel(c.score_pct) : null;
          return (
            <div key={e} className="rounded-2xl border border-line bg-surface p-4">
              <div className="text-sm text-muted">{e === "right" ? "Right eye" : "Left eye"} — vision</div>
              {c?.score_pct != null ? (
                <>
                  <div className="text-4xl font-semibold tabular-nums">{c.score_pct}%</div>
                  <div className="text-xs text-muted">{c.result.split(" · ")[1]}</div>
                  {lab && <span className={cx("mt-2 inline-block rounded-full px-2 py-0.5 text-xs", LEVEL_STYLE[lab.level])}>{lab.text}</span>}
                  <div className="mt-1 text-xs text-muted">{fmtDate(c.created_at)}</div>
                </>
              ) : (
                <>
                  <div className="text-4xl font-semibold text-muted">—%</div>
                  <button onClick={() => setActive("acuity")} className="mt-1 text-sm text-brand underline">
                    Take the vision test
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      {active ? (
        <Card className="mb-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="text-2xl">{testDef?.icon}</span>
            <h2 className="flex-1 text-lg font-semibold">{testDef?.title}</h2>
            {testDef?.needsCal && pxPerMm && !calibrating && (
              <button onClick={() => setCalibrating(true)} className="text-xs text-muted underline">
                Re-calibrate screen
              </button>
            )}
            <button
              onClick={() => {
                setActive(null);
                setCalibrating(false);
              }}
              className="rounded-lg p-1 text-muted hover:bg-surface-2"
              aria-label="Close"
            >
              <Icon name="x" />
            </button>
          </div>
          {needCal ? (
            <Calibrate
              onDone={(v) => {
                savePx(v);
                setCalibrating(false);
              }}
            />
          ) : active === "acuity" ? (
            <AcuityTest pxPerMm={pxPerMm!} onSaved={load} />
          ) : active === "amsler" ? (
            <AmslerTest pxPerMm={pxPerMm!} onSaved={load} />
          ) : active === "contrast" ? (
            <ContrastTest pxPerMm={pxPerMm!} onSaved={load} />
          ) : active === "astigmatism" ? (
            <AstigmatismTest onSaved={load} />
          ) : (
            <EyePhotoCheck onSaved={load} />
          )}
        </Card>
      ) : (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TESTS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActive(t.id)}
              className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-water hover:shadow-md"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-water/15 text-xl">{t.icon}</span>
              <div>
                <div className="font-medium">{t.title}</div>
                <div className="mt-0.5 text-sm text-muted">{t.text}</div>
              </div>
            </button>
          ))}
          <div className="flex flex-col justify-between gap-2 rounded-2xl border border-dashed border-line p-4">
            <div>
              <div className="font-medium">👀 20-20-20 eye-rest reminder</div>
              <div className="text-sm text-muted">Every 20 min of screen time, look 6 m away for 20 seconds.</div>
            </div>
            <Button size="sm" variant="soft" onClick={addEyeBreak}>
              <Icon name="bell" className="size-4" /> Remind me
            </Button>
            {breakMsg && <p className="text-xs text-ok">{breakMsg}</p>}
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle>My results</CardTitle>
          {checks?.length === 0 && <Empty icon="eye" title="No checks yet" text="Start with the Vision % test." />}
          <ul className="divide-y divide-line">
            {checks?.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
                {c.photo ? (
                  <button onClick={() => setOpenPhoto(c.photo)} className="shrink-0">
                    <img src={c.photo} alt="" className="size-10 rounded-lg object-cover" />
                  </button>
                ) : (
                  <span className={cx("grid size-10 shrink-0 place-items-center rounded-lg text-xs font-semibold", LEVEL_STYLE[c.level])}>
                    {c.score_pct != null ? `${c.score_pct}%` : "●"}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {TEST_NAMES[c.test] ?? c.test}
                    {c.eye !== "both" && <span className="font-normal text-muted"> · {c.eye} eye</span>}
                  </div>
                  <div className="text-xs text-muted">{c.result}</div>
                  <div className="text-xs text-muted">
                    {fmtDate(c.created_at)} {fmtTime(c.created_at)}
                  </div>
                </div>
                <button onClick={() => del(c.id)} className="p-1 text-muted hover:text-danger" aria-label="Delete">
                  <Icon name="trash" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>Eye diseases — quick guide</CardTitle>
          <div className="space-y-2">
            {EYE_GUIDE.map((g) => (
              <details key={g.name} className="rounded-xl border border-line px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">{g.name}</summary>
                <div className="mt-2 space-y-1 text-sm">
                  <p>{g.what}</p>
                  <p>
                    <b>Signs:</b> <span className="text-muted">{g.signs}</span>
                  </p>
                  <p>
                    <b>What to do:</b> <span className="text-muted">{g.action}</span>
                  </p>
                </div>
              </details>
            ))}
          </div>
        </Card>
      </div>

      <p className="mt-5 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
        ⚕️ These home checks help you notice changes — they are <b>not a diagnosis</b> and can&apos;t replace an eye exam. Glaucoma, diabetic eye disease and many
        others have no early symptoms: see an eye doctor every 1–2 years, yearly with diabetes or after 60, and <b>immediately</b> for sudden vision loss, a curtain
        over vision, flashes, or a painful red eye.
      </p>

      {openPhoto && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" onClick={() => setOpenPhoto(null)}>
          <img src={openPhoto} alt="Eye photo" className="max-h-full max-w-full rounded-2xl" />
        </div>
      )}
    </div>
  );
}
