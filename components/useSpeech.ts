"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Minimal typings for the Web Speech API (Chrome, Edge, Safari; not Firefox).
export type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function getCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const SPEECH_LANGS = [
  { code: "en-US", label: "English" },
  { code: "si-LK", label: "සිංහල" },
  { code: "ta-IN", label: "தமிழ்" },
];

/** Listens to the microphone. `onFinal` gets each finished phrase; `interim` shows the phrase in progress. */
export function useSpeech(onFinal: (text: string) => void, opts: { continuous?: boolean } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onFinal);
  useEffect(() => {
    cb.current = onFinal;
  });

  useEffect(() => {
    setSupported(getCtor() !== null);
    return () => rec.current?.abort();
  }, []);

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(
    (lang: string) => {
      const Ctor = getCtor();
      if (!Ctor) {
        setError("Voice input is not supported in this browser. Use Chrome, Edge or Safari.");
        return;
      }
      rec.current?.abort();
      const r = new Ctor();
      r.lang = lang;
      r.continuous = opts.continuous ?? true;
      r.interimResults = true;
      r.onresult = (e) => {
        let live = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) cb.current(res[0].transcript.trim());
          else live += res[0].transcript;
        }
        setInterim(live);
      };
      r.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        setError(
          e.error === "not-allowed"
            ? "Microphone permission was blocked. Allow it in the browser's site settings."
            : `Voice error: ${e.error}`,
        );
      };
      r.onend = () => {
        setListening(false);
        setInterim("");
      };
      setError(null);
      rec.current = r;
      r.start();
      setListening(true);
    },
    [opts.continuous],
  );

  return { listening, interim, error, supported, start, stop };
}
