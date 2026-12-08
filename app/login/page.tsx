"use client";

import { useEffect, useState } from "react";
import { api } from "@/components/api";
import { Button, ErrorText, Field } from "@/components/ui";
import { Icon } from "@/components/Icon";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);

  // Pre-fill the email saved by "Remember me".
  useEffect(() => {
    const saved = localStorage.getItem("remember-email");
    if (saved) setEmail(saved);
    if (localStorage.getItem("remember-me") === "0") setRemember(false);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await api(`/api/auth/${mode}`, { body: { email, password, name, timezone, remember } });
      localStorage.setItem("remember-me", remember ? "1" : "0");
      if (remember) localStorage.setItem("remember-email", email.trim().toLowerCase());
      else localStorage.removeItem("remember-email");
      location.href = "/";
    } catch (err) {
      const m = (err as Error).message;
      setError(/ENOTFOUND|ECONNREFUSED|getaddrinfo/.test(m) ? "Can't reach the database. Check DATABASE_URL in .env.local (see README)." : m);
      setBusy(false);
    }
  }

  const features = [
    { icon: "notes", color: "notes", text: "Notebook in English, සිංහල, தமிழ் & Singlish" },
    { icon: "bell", color: "remind", text: "Reminders every 30 min, hour, 1½ hours…" },
    { icon: "drop", color: "water", text: "Water goal from your doctor, hour by hour" },
    { icon: "run", color: "exercise", text: "Walk / run distance, ground laps & workouts" },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-white/10" />
        <div className="absolute -bottom-32 -left-16 size-96 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-3">
          <img src="/icons/icon.svg" alt="" className="size-11 rounded-2xl ring-2 ring-white/30" />
          <span className="text-xl font-semibold">Notebook & Reminder</span>
        </div>
        <div className="relative">
          <h1 className="text-4xl font-semibold leading-tight">
            Learn, work and stay healthy — <br />
            one gentle reminder at a time.
          </h1>
          <ul className="mt-8 space-y-3">
            {features.map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-white/90">
                <span className="grid size-9 place-items-center rounded-xl bg-white/15">
                  <Icon name={f.icon} className="size-5" />
                </span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/70">Install it on Windows, Mac, Android and iPhone.</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/icons/icon.svg" alt="" className="size-11 rounded-2xl" />
            <span className="text-xl font-semibold">Notebook & Reminder</span>
          </div>
          <div>
            <h2 className="text-2xl font-semibold">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
            <p className="mt-1 text-sm text-muted">
              {mode === "login" ? "Log in to see your notes and reminders." : "Your data is saved securely in the cloud."}
            </p>
          </div>
          {mode === "register" && (
            <Field label="Name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Password" hint={mode === "register" ? "At least 6 characters" : undefined}>
            <div className="relative">
              <input
                className="input pr-12"
                type={showPw ? "text" : "password"}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
                aria-label={showPw ? "Hide password" : "Show password"}
                title={showPw ? "Hide password" : "Show password"}
              >
                <Icon name={showPw ? "eyeOff" : "eye"} />
              </button>
            </div>
          </Field>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 accent-[var(--brand)]" />
            Remember me <span className="text-muted">(stay logged in for 30 days)</span>
          </label>
          {error && /already registered/i.test(error) ? (
            <div className="rounded-xl bg-notes/10 px-3 py-3 text-sm">
              <p className="font-medium">👋 You&apos;re already registered with {email}.</p>
              <button
                type="button"
                className="mt-2 font-medium text-brand underline"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
              >
                Log in instead
              </button>
            </div>
          ) : (
            <ErrorText error={error} />
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </Button>
          <p className="text-center text-sm text-muted">
            {mode === "login" ? "New here? " : "Already have an account? "}
            <button
              type="button"
              className="font-medium text-brand underline-offset-4 hover:underline"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError(null);
              }}
            >
              {mode === "login" ? "Create an account" : "Log in"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
