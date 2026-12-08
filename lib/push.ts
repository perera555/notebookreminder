import "server-only";
import { sendNotification, setVapidDetails } from "web-push"; // v4 is ESM with named exports only
import { sql } from "./db";

let configured: boolean | null = null;

function configure(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    configured = false;
    return false;
  }
  setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", pub, priv);
  configured = true;
  return true;
}

export function pushEnabled() {
  return configure();
}

/** reminderId + category let the service worker add buttons (drink / snooze) to the notification. */
export type PushMessage = { title: string; body: string; url?: string; tag?: string; reminderId?: number; category?: string };

/** Sends a message to every device the user subscribed. Removes subscriptions that no longer exist. */
export async function pushToUser(userId: number, msg: PushMessage): Promise<number> {
  if (!configure()) return 0;
  const subs = await sql<{ id: number; endpoint: string; p256dh: string; auth: string }>(
    "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1",
    [userId],
  );
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(msg),
          { TTL: 60 * 30, urgency: "high" },
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await sql("DELETE FROM push_subscriptions WHERE id = $1", [s.id]);
        } else {
          console.error("push failed", status, err);
        }
      }
    }),
  );
  return sent;
}
