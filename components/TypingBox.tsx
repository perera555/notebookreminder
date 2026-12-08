"use client";

import { useEffect, useRef, useState } from "react";
import { KEYBOARD, transliterate, type TypingLang } from "@/lib/translit";
import { SPEECH_LANGS, useSpeech } from "./useSpeech";
import { Icon } from "./Icon";
import { cx } from "./ui";

const MODES: { id: TypingLang; label: string; hint: string }[] = [
  { id: "en", label: "English", hint: "Normal typing" },
  { id: "si", label: "සිංහල", hint: "Type Singlish: 'mama gedara yanawaa' → මම ගෙදර යනවා · x = ං · aa = ා" },
  { id: "ta", label: "தமிழ்", hint: "Type Tanglish: 'vanakkam' → வணக்கம்" },
];

/**
 * Notebook text area with: English / Singlish→Sinhala / Tanglish→Tamil typing,
 * an on-screen Sinhala & Tamil keyboard, and voice dictation in all three languages.
 */
export function TypingBox({
  value,
  onChange,
  placeholder,
  rows = 12,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
}) {
  const [mode, setMode] = useState<TypingLang>("en");
  const [showKb, setShowKb] = useState(false);
  const [composer, setComposer] = useState("");
  const [voiceLang, setVoiceLang] = useState("en-US");
  const ta = useRef<HTMLTextAreaElement>(null);
  // In-place phonetic typing: the Latin letters of the word being typed and where it starts.
  const word = useRef<{ raw: string; start: number; outLen: number } | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    const saved = localStorage.getItem("typing-mode") as TypingLang | null;
    if (saved === "si" || saved === "ta" || saved === "en") setMode(saved);
  }, []);
  function pickMode(m: TypingLang) {
    setMode(m);
    word.current = null;
    localStorage.setItem("typing-mode", m);
    if (m === "si") setVoiceLang("si-LK");
    else if (m === "ta") setVoiceLang("ta-IN");
    else setVoiceLang("en-US");
  }

  function insertAtCursor(text: string) {
    const el = ta.current;
    const v = valueRef.current;
    const start = el?.selectionStart ?? v.length;
    const end = el?.selectionEnd ?? v.length;
    const next = v.slice(0, start) + text + v.slice(end);
    onChange(next);
    word.current = null;
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = start + text.length;
    });
  }

  const speech = useSpeech((text) => {
    const v = valueRef.current;
    const sep = v && !/\s$/.test(v) ? " " : "";
    insertAtCursor(sep + text);
  });

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (mode === "en" || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const v = valueRef.current;
    const isLetter = e.key.length === 1 && /[a-zA-Z]/.test(e.key);
    const caret = el.selectionStart;
    const collapsed = el.selectionStart === el.selectionEnd;

    if (isLetter && collapsed) {
      e.preventDefault();
      let w = word.current;
      if (!w || w.start + w.outLen !== caret) w = { raw: "", start: caret, outLen: 0 };
      const raw = w.raw + e.key;
      const out = transliterate(raw, mode);
      const next = v.slice(0, w.start) + out + v.slice(w.start + w.outLen);
      word.current = { raw, start: w.start, outLen: out.length };
      onChange(next);
      const pos = w.start + out.length;
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = pos;
      });
      return;
    }
    if (e.key === "Backspace" && collapsed && word.current && word.current.start + word.current.outLen === caret && word.current.raw) {
      e.preventDefault();
      const w = word.current;
      const raw = w.raw.slice(0, -1);
      const out = transliterate(raw, mode);
      onChange(v.slice(0, w.start) + out + v.slice(w.start + w.outLen));
      word.current = raw ? { raw, start: w.start, outLen: out.length } : null;
      const pos = w.start + out.length;
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = pos;
      });
      return;
    }
    word.current = null;
  }

  const preview = transliterate(composer, mode);

  return (
    <div className={cx("overflow-hidden rounded-2xl border border-line bg-surface", className)}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface-2/60 px-2 py-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pickMode(m.id)}
            className={cx(
              "rounded-lg px-2.5 py-1 text-sm transition",
              mode === m.id ? "bg-brand text-brand-ink" : "text-muted hover:bg-surface hover:text-ink",
            )}
          >
            {m.label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {mode !== "en" && (
          <button
            type="button"
            title="On-screen keyboard"
            onClick={() => setShowKb((s) => !s)}
            className={cx("rounded-lg p-1.5", showKb ? "bg-brand text-brand-ink" : "text-muted hover:bg-surface")}
          >
            <Icon name="keyboard" className="size-4" />
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <select
            value={voiceLang}
            onChange={(e) => setVoiceLang(e.target.value)}
            className="rounded-lg bg-transparent px-1 py-1 text-sm text-muted outline-none"
            aria-label="Voice language"
          >
            {SPEECH_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => (speech.listening ? speech.stop() : speech.start(voiceLang))}
            className={cx(
              "flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm",
              speech.listening ? "bg-danger text-white" : "text-muted hover:bg-surface hover:text-ink",
            )}
            title="Dictate"
          >
            <Icon name="mic" className={cx("size-4", speech.listening && "animate-pulse")} />
            {speech.listening ? "Stop" : "Speak"}
          </button>
        </div>
      </div>

      {mode !== "en" && <p className="px-3 pt-2 text-xs text-muted">{MODES.find((m) => m.id === mode)?.hint}</p>}

      <textarea
        ref={ta}
        value={value}
        onChange={(e) => {
          word.current = null;
          onChange(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onClick={() => (word.current = null)}
        placeholder={placeholder}
        rows={rows}
        className="ruled block w-full resize-y bg-transparent px-4 py-1 text-[17px] outline-none placeholder:text-muted/60"
      />

      {(speech.listening || speech.error) && (
        <div className="border-t border-line px-3 py-2 text-sm">
          {speech.error ? (
            <span className="text-danger">{speech.error}</span>
          ) : (
            <span className="text-muted">🎙️ Listening… {speech.interim}</span>
          )}
        </div>
      )}

      {mode !== "en" && (
        <div className="border-t border-line bg-surface-2/40 p-2">
          {/* Phone keyboards don't send letter-by-letter keys, so this box converts as you type, then inserts. */}
          <div className="flex gap-2">
            <input
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && composer) {
                  e.preventDefault();
                  insertAtCursor(preview + " ");
                  setComposer("");
                }
              }}
              placeholder={mode === "si" ? "Singlish here (phone) → Enter" : "Tanglish here (phone) → Enter"}
              className="input py-1.5 text-sm"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <button
              type="button"
              disabled={!composer}
              onClick={() => {
                insertAtCursor(preview + " ");
                setComposer("");
              }}
              className="rounded-xl bg-brand px-3 text-sm text-brand-ink disabled:opacity-40"
            >
              Insert
            </button>
          </div>
          {composer && <p className="mt-1 px-1 text-lg">{preview}</p>}

          {showKb && (
            <div className="mt-2 space-y-2">
              {KEYBOARD[mode].map((row) => (
                <div key={row.label}>
                  <div className="mb-1 text-[11px] text-muted">{row.label}</div>
                  <div className="flex flex-wrap gap-1">
                    {row.keys.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => insertAtCursor(k)}
                        className="min-w-9 rounded-lg border border-line bg-surface px-2 py-1.5 text-lg hover:border-brand"
                      >
                        {/^[්-ෟංඃா-்]/.test(k) ? `◌${k}` : k}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex gap-1">
                <button type="button" onClick={() => insertAtCursor(" ")} className="flex-1 rounded-lg border border-line bg-surface py-1.5 text-sm">
                  space
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = ta.current;
                    const v = valueRef.current;
                    const pos = el?.selectionStart ?? v.length;
                    if (pos === 0) return;
                    const chars = Array.from(v.slice(0, pos));
                    chars.pop();
                    const before = chars.join("");
                    onChange(before + v.slice(pos));
                    requestAnimationFrame(() => {
                      if (el) el.selectionStart = el.selectionEnd = before.length;
                    });
                  }}
                  className="rounded-lg border border-line bg-surface px-4 py-1.5 text-sm"
                >
                  ⌫
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
