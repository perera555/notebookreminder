"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseVoice, type VoiceCmd } from "@/lib/voice";
import { describeSchedule } from "@/lib/schedule";
import { api } from "./api";
import { Icon } from "./Icon";
import { SPEECH_LANGS, useSpeech } from "./useSpeech";
import { Button, cx } from "./ui";

const EXAMPLES = [
  "Remind me to do homework every hour",
  "Remind me to read every half an hour",
  "Remind me to call teacher in 20 minutes",
  "I drank 250 ml water",
  "Note buy milk and eggs",
  "Start walk",
  "Open notebook",
];

/** Floating mic: say a command, or speak Sinhala / Tamil and save it as a note. */
export function VoiceCommand() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState("en-US");
  const [heard, setHeard] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState<VoiceCmd | null>(null);

  const speech = useSpeech(
    (text) => {
      setHeard(text);
      if (lang !== "en-US") {
        setPending({ type: "note", text });
        setResult(null);
      } else {
        const cmd = parseVoice(text);
        setPending(cmd);
        if (cmd.type !== "unknown") run(cmd);
      }
    },
    { continuous: false },
  );

  async function run(cmd: VoiceCmd) {
    try {
      switch (cmd.type) {
        case "note": {
          const title = cmd.text.split(/\s+/).slice(0, 6).join(" ");
          await api("/api/notes", { body: { title, body: cmd.text, category: "daily" } });
          setResult(`📝 Note saved: “${title}”`);
          window.dispatchEvent(new CustomEvent("notes-changed"));
          break;
        }
        case "reminder": {
          const r = await api<{ reminder: { title: string } }>("/api/reminders", {
            body: { ...cmd, category: "other", window_start: cmd.kind === "interval" ? "07:00" : null, window_end: cmd.kind === "interval" ? "22:00" : null },
          });
          setResult(`⏰ Reminder set: “${r.reminder.title}” — ${describeSchedule({ ...cmd, window_start: "07:00", window_end: "22:00" })}`);
          window.dispatchEvent(new CustomEvent("reminders-fired"));
          break;
        }
        case "water": {
          let ml = cmd.ml;
          if (!ml) {
            const s = await api<{ settings: { glass_ml: number } }>("/api/water");
            ml = s.settings.glass_ml * cmd.glasses;
          }
          await api("/api/water", { body: { amount_ml: ml } });
          setResult(`💧 Logged ${ml} ml of water`);
          window.dispatchEvent(new CustomEvent("water-changed"));
          break;
        }
        case "open":
          router.push(cmd.path);
          setOpen(false);
          break;
        case "exercise":
          sessionStorage.setItem("autostart", cmd.mode);
          router.push("/exercise");
          window.dispatchEvent(new CustomEvent("exercise-autostart"));
          setOpen(false);
          break;
        default:
          break;
      }
      setPending(null);
    } catch (e) {
      setResult(`⚠️ ${(e as Error).message}`);
    }
  }

  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
          setResult(null);
          setHeard("");
          setPending(null);
        }}
        className="fixed bottom-24 right-4 z-30 grid size-14 place-items-center rounded-full bg-brand text-brand-ink shadow-lg shadow-brand/30 transition hover:scale-105 md:bottom-6 md:right-6"
        aria-label="Voice command"
      >
        <Icon name="mic" className="size-6" />
      </button>

      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 backdrop-blur-[2px] sm:items-center" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Voice command</h2>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-muted hover:bg-surface-2">
                <Icon name="x" />
              </button>
            </div>

            <div className="mb-4 flex gap-1.5">
              {SPEECH_LANGS.map((l) => (
                <button
                  key={l.code}
                  onClick={() => setLang(l.code)}
                  className={cx("rounded-full px-3 py-1 text-sm", lang === l.code ? "bg-brand text-brand-ink" : "bg-surface-2 text-muted")}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center gap-3 py-2">
              <button
                onClick={() => (speech.listening ? speech.stop() : speech.start(lang))}
                className={cx(
                  "grid size-20 place-items-center rounded-full text-white shadow-lg transition",
                  speech.listening ? "animate-pulse bg-danger" : "bg-brand",
                )}
              >
                <Icon name={speech.listening ? "stop" : "mic"} className="size-9" />
              </button>
              <p className="min-h-6 text-center text-sm text-muted">
                {speech.listening ? speech.interim || "Listening…" : heard ? `“${heard}”` : "Tap and speak"}
              </p>
              {speech.error && <p className="text-center text-sm text-danger">{speech.error}</p>}
              {result && <p className="rounded-xl bg-ok/10 px-3 py-2 text-center text-sm text-ok">{result}</p>}
              {pending?.type === "note" && lang !== "en-US" && (
                <Button onClick={() => run(pending)}>Save as note</Button>
              )}
              {pending?.type === "unknown" && (
                <div className="text-center text-sm">
                  <p className="mb-2 text-muted">I didn&apos;t catch a command.</p>
                  <Button variant="soft" onClick={() => run({ type: "note", text: pending.text })}>
                    Save “{pending.text.slice(0, 30)}” as a note
                  </Button>
                </div>
              )}
            </div>

            {lang === "en-US" ? (
              <div className="mt-4 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
                <p className="mb-1 font-medium text-ink">Try saying:</p>
                <ul className="space-y-0.5">
                  {EXAMPLES.map((e) => (
                    <li key={e}>• {e}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-4 rounded-2xl bg-surface-2 p-3 text-xs text-muted">
                Speak in {lang === "si-LK" ? "Sinhala" : "Tamil"} — what you say is saved as a note.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
