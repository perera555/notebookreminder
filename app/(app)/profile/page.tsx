"use client";

import { useEffect, useState } from "react";
import { api, fmtDate } from "@/components/api";
import { useMe, type Me } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { useInstall } from "@/components/InstallApp";
import { Button, Card, CardTitle, ErrorText, Field, PageHeader } from "@/components/ui";

function b64ToUint8(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}


export default function ProfilePage() {
  const { me, setMe } = useMe();
  const [name, setName] = useState("");
  const [pw, setPw] = useState({ current: "", next: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState<"unsupported" | "off" | "on" | "denied" | "loading">("loading");
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const { canPrompt, install, standalone, platform } = useInstall();

  useEffect(() => {
    if (me) setName(me.name);
  }, [me]);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
        setPush("unsupported");
        return;
      }
      if (Notification.permission === "denied") return setPush("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setPush(sub ? "on" : "off");
    })();
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const body: Record<string, string> = { name };
      if (pw.next) {
        body.currentPassword = pw.current;
        body.newPassword = pw.next;
      }
      const r = await api<{ user: Me }>("/api/auth/me", { method: "PATCH", body });
      setMe(r.user);
      setPw({ current: "", next: "" });
      setMsg("Saved ✓");
      setTimeout(() => setMsg(null), 2500);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function enablePush() {
    setPushMsg(null);
    try {
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) throw new Error("The server has no VAPID key yet (see README).");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPush(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) });
      await api("/api/push", { body: sub.toJSON() });
      setPush("on");
      setPushMsg("Notifications are on for this device ✓");
    } catch (err) {
      setPushMsg((err as Error).message);
    }
  }

  async function disablePush() {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
    setPush("off");
  }

  async function testPush() {
    setPushMsg(null);
    try {
      const r = await api<{ sent: number }>("/api/push", { method: "PUT" });
      setPushMsg(r.sent ? `Sent to ${r.sent} device(s) — check your notifications.` : "No devices subscribed yet.");
    } catch (err) {
      setPushMsg((err as Error).message);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    location.href = "/login";
  }

  return (
    <div>
      <PageHeader
        title="My account"
        subtitle={me ? `${me.email} · member since ${fmtDate(me.created_at)}` : ""}
        icon="settings"
        color="brand"
        action={
          <Button variant="soft" onClick={logout}>
            <Icon name="logout" className="size-4" /> Log out
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardTitle>Profile</CardTitle>
          <div className="mb-4 flex items-center gap-4">
            <div className="grid size-16 place-items-center rounded-full bg-brand text-2xl font-semibold text-brand-ink">
              {(me?.name || me?.email || "?").slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-lg font-medium">{me?.name || "No name yet"}</div>
              <div className="text-sm text-muted">
                {me?.role === "admin" ? "Administrator" : "User"} · Time zone {me?.timezone}
              </div>
            </div>
          </div>
          <form onSubmit={saveProfile} className="space-y-3">
            <Field label="Name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <details className="rounded-xl border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium">Change password</summary>
              <div className="mt-3 space-y-3">
                <Field label="Current password">
                  <input type="password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
                </Field>
                <Field label="New password">
                  <input type="password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" />
                </Field>
              </div>
            </details>
            <ErrorText error={error} />
            <div className="flex items-center gap-3">
              <Button type="submit">Save</Button>
              {msg && <span className="text-sm text-ok">{msg}</span>}
            </div>
          </form>
          {/* Shown to everyone; the admin panel itself needs the admin PIN. */}
          <a
            href="/admin"
            className="raised-3d mt-4 flex items-center gap-3 rounded-xl p-3"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-brand/15 text-brand">
              <Icon name="shield" />
            </span>
            <span className="flex-1">
              <span className="block font-medium">{me?.role === "admin" ? "Admin panel" : "Admin login"}</span>
              <span className="block text-sm text-muted">
                {me?.role === "admin" ? "Users, user pages, announcements" : "For the app owner — needs the admin PIN"}
              </span>
            </span>
            <span className="text-muted">→</span>
          </a>
        </Card>

        <Card>
          <CardTitle>Notifications on this device</CardTitle>
          <p className="mb-3 text-sm text-muted">
            Turn this on for each phone / computer you use. Reminders then arrive even when the app is closed — and on iPhone they also show
            on your Apple Watch.
          </p>
          {push === "unsupported" && (
            <p className="rounded-xl bg-surface-2 p-3 text-sm">
              {platform === "ios"
                ? "On iPhone, first install the app (Share → Add to Home Screen), open it from the home screen, then come back here."
                : "This browser doesn't support notifications."}
            </p>
          )}
          {push === "denied" && (
            <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">Notifications are blocked. Allow them in the browser / phone settings for this app.</p>
          )}
          {(push === "off" || push === "on") && (
            <div className="flex flex-wrap gap-2">
              {push === "off" ? (
                <Button onClick={enablePush}>
                  <Icon name="bell" className="size-4" /> Turn on notifications
                </Button>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-ok/10 px-3 py-2 text-sm text-ok">
                    <Icon name="check" className="size-4" /> On
                  </span>
                  <Button variant="soft" onClick={testPush}>
                    Send test
                  </Button>
                  <Button variant="ghost" onClick={disablePush}>
                    Turn off
                  </Button>
                </>
              )}
            </div>
          )}
          {pushMsg && <p className="mt-3 text-sm">{pushMsg}</p>}
        </Card>

        <Card className="scroll-mt-20 lg:col-span-2" id="install">
          <CardTitle>Install the app</CardTitle>
          {standalone ? (
            <p className="text-sm text-ok">✓ You are using the installed app.</p>
          ) : (
            <>
              {canPrompt && (
                <Button className="mb-4" onClick={install}>
                  <Icon name="download" className="size-4" /> Install now
                </Button>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <InstallStep title="Windows / Mac (Chrome or Edge)" active={platform === "windows" || platform === "mac"}>
                  Click the install icon <b>⊕</b> at the right of the address bar → <b>Install</b>. It opens like a normal app and can start with your computer.
                </InstallStep>
                <InstallStep title="Mac (Safari)" active={platform === "mac"}>
                  <b>File → Add to Dock</b>.
                </InstallStep>
                <InstallStep title="Android" active={platform === "android"}>
                  Chrome menu <b>⋮</b> → <b>Install app</b> / <b>Add to Home screen</b>.
                </InstallStep>
                <InstallStep title="iPhone / iPad" active={platform === "ios"}>
                  Safari <b>Share ⬆</b> → <b>Add to Home Screen</b>. Open it from the home screen, then turn on notifications above.
                </InstallStep>
              </div>
            </>
          )}
          <div className="mt-4 rounded-xl bg-surface-2 p-3 text-sm text-muted">
            <b className="text-ink">Watches:</b> Apple Watch and Wear OS watches can&apos;t install web apps, but they <b>mirror your phone&apos;s
            notifications</b>. Turn on notifications on your phone, and/or use “Add to calendar” on a reminder — calendar alerts ring on the watch
            too.
          </div>
        </Card>
      </div>
    </div>
  );
}

function InstallStep({ title, active, children }: { title: string; active: boolean; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border p-3 text-sm ${active ? "border-brand bg-brand/5" : "border-line"}`}>
      <div className="mb-1 font-medium">{title}</div>
      <p className="text-muted">{children}</p>
    </div>
  );
}
