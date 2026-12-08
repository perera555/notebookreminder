"use client";

// Records audio for a note (e.g. at the doctor) and, at the same time, writes the spoken words into the note.
// The audio is saved with the note so it can be played back later; the words are editable text.

import { useEffect, useRef, useState } from "react";
import { fmtTime } from "./api";
import { Icon } from "./Icon";
import { Button, cx } from "./ui";
import { getCtor, SPEECH_LANGS, type Recognition } from "./useSpeech";
import { MAX_RECORDING_BYTES, MAX_RECORDING_SECONDS } from "@/lib/recordings";

type Recording = { id: number; mime: string; duration_s: number; size_bytes: number; transcript: string; lang: string; created_at: string };

const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const MIME_CHOICES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

export function VoiceRecorder({ noteId, onAppend }: { noteId: number; onAppend: (text: string) => void }) {
  const [status, setStatus] = useState<"idle" | "recording" | "saving">("idle");
  const [seconds, setSeconds] = useState(0);
  const [live, setLive] = useState("");
  const [lang, setLang] = useState("en-US");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<Recording[]>([]);

  const appendRef = useRef(onAppend);
  const noteRef = useRef(noteId);
  const recNote = useRef<number | null>(null);
  useEffect(() => {
    appendRef.current = onAppend;
    noteRef.current = noteId;
  });
  // Words only go into the note the recording was started in.
  const write = (text: string) => {
    if (recNote.current === noteRef.current) appendRef.current(text);
  };
  const media = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number; timer: ReturnType<typeof setInterval> } | null>(null);
  const rec = useRef<Recognition | null>(null);
  const listen = useRef(false);
  const words = useRef<string[]>([]);

  useEffect(() => {
    setLang(localStorage.getItem("voice-lang") ?? "en-US");
  }, []);

  useEffect(() => {
    setList([]);
    fetch(`/api/notes/${noteId}/recordings`)
      .then((r) => (r.ok ? r.json() : { recordings: [] }))
      .then((r) => setList(r.recordings))
      .catch(() => {});
  }, [noteId]);

  // Stop (and still save) if the user leaves the note while recording.
  useEffect(() => () => stop(), [noteId]); // eslint-disable-line react-hooks/exhaustive-deps

  function startWords() {
    const Ctor = getCtor();
    if (!Ctor) {
      setInfo("Live writing needs Chrome, Edge or Safari. The audio is still recorded.");
      return;
    }
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let done = "";
      let now = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) done += (done ? " " : "") + res[0].transcript.trim();
        else now += res[0].transcript;
      }
      if (done) {
        words.current.push(done);
        write(done + " ");
      }
      setLive(now);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      listen.current = false;
      setInfo(
        e.error === "network"
          ? "Live writing needs internet. The audio is still recorded."
          : "Live writing is not available on this device while recording. The audio is still recorded — you can type the notes after.",
      );
    };
    // Browsers stop listening after a pause — start again while we are still recording.
    r.onend = () => {
      setLive("");
      if (listen.current) setTimeout(() => listen.current && tryStart(r), 250);
    };
    rec.current = r;
    listen.current = true;
    tryStart(r);
  }

  function tryStart(r: Recognition) {
    try {
      r.start();
    } catch {
      /* already running */
    }
  }

  async function start() {
    setError(null);
    setInfo(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. Use Chrome, Edge or Safari (iPhone: Safari).");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError("Microphone permission is blocked. Allow the microphone in the browser's site settings.");
      return;
    }
    const mimeType = MIME_CHOICES.find((m) => MediaRecorder.isTypeSupported(m));
    const mr = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 24_000 });
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const started = Date.now();
    mr.onstop = () => save(chunks, mr.mimeType || mimeType || "audio/webm", (Date.now() - started) / 1000);
    const timer = setInterval(() => {
      const s = (Date.now() - started) / 1000;
      setSeconds(s);
      if (s >= MAX_RECORDING_SECONDS) stop();
    }, 500);
    media.current = { mr, stream, chunks, started, timer };
    words.current = [];
    mr.start(1000);
    setSeconds(0);
    setStatus("recording");

    const label = SPEECH_LANGS.find((l) => l.code === lang)?.label ?? "";
    recNote.current = noteId;
    write(`\n\n🎙 Recording ${fmtTime(new Date())}${label && lang !== "en-US" ? ` (${label})` : ""}\n`);
    startWords();
  }

  function stop() {
    listen.current = false;
    rec.current?.stop();
    rec.current = null;
    setLive("");
    const m = media.current;
    if (!m) return;
    media.current = null;
    clearInterval(m.timer);
    if (m.mr.state !== "inactive") m.mr.stop(); // → onstop → save()
    m.stream.getTracks().forEach((t) => t.stop());
  }

  async function save(chunks: Blob[], mime: string, duration: number) {
    const blob = new Blob(chunks, { type: mime });
    if (blob.size === 0) {
      setStatus("idle");
      return;
    }
    if (blob.size > MAX_RECORDING_BYTES) {
      setStatus("idle");
      setError("The recording is too long to save (max about 20 minutes).");
      return;
    }
    setStatus("saving");
    const fd = new FormData();
    fd.append("audio", blob, `recording.${mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm"}`);
    fd.append("duration", String(Math.round(duration)));
    fd.append("transcript", words.current.join(" "));
    fd.append("lang", lang);
    try {
      const res = await fetch(`/api/notes/${noteId}/recordings`, { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not save the recording");
      if (noteRef.current === noteId) setList((l) => [...l, json.recording]);
      setInfo("Recording saved with this note ✓");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStatus("idle");
    }
  }

  async function remove(r: Recording) {
    if (!confirm("Delete this recording? (The written words stay in the note.)")) return;
    await fetch(`/api/recordings/${r.id}`, { method: "DELETE" });
    setList((l) => l.filter((x) => x.id !== r.id));
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === "recording" ? (
          <Button onClick={stop} style={{ background: "var(--danger)", color: "white" }}>
            <Icon name="stop" className="size-4" /> Stop · {fmtDur(seconds)}
          </Button>
        ) : (
          <Button onClick={start} disabled={status === "saving"} style={{ background: "var(--notes)", color: "white" }}>
            <Icon name="mic" className="size-4" /> {status === "saving" ? "Saving…" : "Record voice"}
          </Button>
        )}
        <div className="flex gap-1">
          {SPEECH_LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              disabled={status === "recording"}
              onClick={() => {
                setLang(l.code);
                localStorage.setItem("voice-lang", l.code);
              }}
              className={cx(
                "rounded-lg px-2 py-1 text-xs",
                lang === l.code ? "bg-notes/15 font-medium text-ink" : "text-muted hover:bg-surface-2",
                status === "recording" && "opacity-50",
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
        {status === "recording" && (
          <span className="flex items-center gap-1.5 text-sm text-danger">
            <span className="size-2.5 animate-pulse rounded-full bg-danger" /> Recording — words are written into the note
          </span>
        )}
      </div>

      {live && <p className="mt-2 text-sm italic text-muted">“{live}”</p>}
      {info && <p className="mt-2 text-xs text-muted">{info}</p>}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {status === "idle" && list.length === 0 && !info && !error && (
        <p className="mt-2 text-xs text-muted">
          At the doctor: tap Record, put the phone on the table, and the doctor&apos;s words are written into this note. The audio is saved
          too, so you can listen again. Ask before recording someone.
        </p>
      )}

      {list.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-line pt-3">
          {list.map((r) => (
            <li key={r.id} className="rounded-xl bg-surface-2 p-2">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Icon name="mic" className="size-3.5" />
                {new Date(r.created_at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} ·{" "}
                {fmtDur(r.duration_s)}
                <button type="button" onClick={() => remove(r)} className="ml-auto rounded p-1 hover:text-danger" title="Delete recording">
                  <Icon name="trash" className="size-3.5" />
                </button>
              </div>
              <audio controls preload="none" src={`/api/recordings/${r.id}`} className="mt-1 h-9 w-full">
                <track kind="captions" />
              </audio>
              {r.transcript && (
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer text-xs text-muted">Words heard</summary>
                  <p className="mt-1 whitespace-pre-wrap">{r.transcript}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
