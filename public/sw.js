// Service worker: shows push notifications (also when the app is closed), with quick-answer buttons,
// and opens the app on tap.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const ICON = "/icons/icon-192.png";
const BADGE = "/icons/badge-96.png";

function show(title, opts) {
  return self.registration.showNotification(title, {
    icon: ICON,
    badge: BADGE,
    vibrate: [200, 100, 200, 100, 200],
    ...opts,
  });
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Reminder", body: event.data ? event.data.text() : "" };
  }
  const isWater = data.category === "water";
  // Buttons work on Android, Windows, Mac and ChromeOS (iPhone shows the message only).
  const actions = data.reminderId
    ? isWater
      ? [
          { action: "drink", title: "💧 I drank a glass" },
          { action: "snooze30", title: "⏰ In 30 min" },
        ]
      : [
          { action: "done", title: "✓ Done" },
          { action: "snooze60", title: "⏰ In 1 hour" },
        ]
    : [];
  event.waitUntil(
    show(data.title || "Notebook & Reminder", {
      body: data.body || "",
      tag: data.tag,
      renotify: Boolean(data.tag),
      requireInteraction: true,
      actions,
      data: { url: data.url || "/", reminderId: data.reminderId, category: data.category },
    }),
  );
});

async function post(url, body) {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function openApp(url) {
  const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of list) {
    if ("focus" in client) {
      await client.navigate(url).catch(() => {});
      return client.focus();
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const d = n.data || {};
  n.close();

  if (event.action === "drink") {
    event.waitUntil(
      post("/api/water", {})
        .then((r) =>
          show(r.left > 0 ? `💧 ${r.drank} / ${r.goal} ml today` : "🎉 Water goal reached!", {
            body: r.left > 0 ? `Logged ${r.log.amount_ml} ml. ${r.left} ml left to drink today (${r.pct}%).` : `You drank ${r.drank} ml today. Well done!`,
            tag: "water-progress",
            data: { url: "/water" },
          }),
        )
        .catch(() => openApp("/water")),
    );
    return;
  }

  if (event.action === "snooze30" || event.action === "snooze60") {
    const minutes = event.action === "snooze30" ? 30 : 60;
    event.waitUntil(
      post(`/api/reminders/${d.reminderId}/snooze`, { minutes })
        .then(() => show("⏰ Snoozed", { body: `I'll remind you again in ${minutes === 60 ? "1 hour" : "30 minutes"}.`, tag: "snoozed", data: { url: "/reminders" } }))
        .catch(() => openApp("/reminders")),
    );
    return;
  }

  if (event.action === "done") return;

  event.waitUntil(openApp(d.url || "/"));
});
