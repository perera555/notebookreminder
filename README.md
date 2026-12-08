# Notebook & Reminder

An installable app (PWA) for Windows, Mac, Android and iPhone:

- **Notebook**: learning, daily, work and personal notes. Type in English, **සිංහල** (Singlish → Sinhala), **தமிழ்** (Tanglish → Tamil) or with an on-screen Sinhala/Tamil keyboard. Includes voice dictation in all three languages and templates (lesson notes, homework, daily plan, meeting).
- **Reminders**: repeat every 30 min, every hour, every 1½ hours or a custom interval within active hours (e.g. 08:00–21:00). Also daily or one-time reminders. They ring in the app, arrive as push notifications when the app is closed, and can be exported to your calendar (alerts show on Apple Watch too).
- **Water**: your doctor's daily goal, hour-by-hour reminders, one-tap logging, progress ring and a 7-day chart.
- **Exercise**: GPS walk/run tracker (distance, time, pace, steps), ground lap counting ("measure a ground", then +1 per round), manual "10 rounds × 400 m" entry, and a workout log with a timer.
- **Voice commands** (mic button): "Remind me to do homework every hour", "I drank 250 ml water", "Note buy milk", "Start walk", "Open notebook".
- **Accounts and admin**: email/password login. The first account becomes admin. The admin dashboard shows usage, can manage users (make admin, disable, delete) and can push announcements.
- **Backend**: Next.js route handlers and **PostgreSQL**. Tables are created automatically on first use.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL etc.
npm run dev
```

Open http://localhost:3000 and create an account. The first account becomes admin.

## Environment variables

| Name | What |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (Neon, Vercel Postgres, Supabase…) |
| `SESSION_SECRET` | long random string for login cookies |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | push keys: `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | `mailto:` address for push services |
| `CRON_SECRET` | protects `/api/cron/reminders` |
| `ADMIN_EMAILS` | optional, comma-separated emails that become admin on sign-up |

## Deploy to Vercel

1. Import the GitHub repo in Vercel.
2. Add a Postgres database: **Storage → Create → Neon (Postgres)**. This sets `DATABASE_URL`. If it only sets `POSTGRES_URL`, copy it into `DATABASE_URL`.
3. Add the other environment variables above, then deploy.
4. **Reminders while the app is closed** need `/api/cron/reminders` to be called every minute:
   - Free: create a job at [cron-job.org](https://cron-job.org) that runs every minute and calls
     `https://YOUR-APP.vercel.app/api/cron/reminders?secret=YOUR_CRON_SECRET`
   - Or, on Vercel Pro, add a `vercel.json` cron with schedule `* * * * *`. Vercel sends `CRON_SECRET` automatically.

   While the app is open, it checks reminders by itself every 30 seconds.

## Install the app

- **Windows / Mac (Chrome, Edge)**: click the install icon in the address bar.
- **Mac Safari**: File → Add to Dock.
- **Android**: Chrome menu → Install app.
- **iPhone**: Safari → Share → Add to Home Screen. Open the app from the home screen, then go to My account → Turn on notifications.
- **Apple Watch / Wear OS**: watches can't install web apps, but they mirror your phone's notifications. "Add to calendar" on a reminder also makes the watch ring.

## Notes

- GPS tracking works while the app is open and the screen is on (the app keeps the screen awake). Phones pause GPS for web apps when locked.
- Voice input uses the browser's speech recognition (Chrome, Edge, Safari; not Firefox).
