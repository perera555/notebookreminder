# Notebook & Reminder

An installable app (PWA) for Windows, Mac, Android and iPhone:

- **Notebook**: learning, daily, work and personal notes. Type in English, **සිංහල** (Singlish → Sinhala), **தமிழ்** (Tanglish → Tamil) or with an on-screen Sinhala/Tamil keyboard. Includes voice dictation in all three languages and templates (lesson notes, homework, daily plan, doctor visit, meeting). **Record voice** in a note (e.g. at the doctor): the words are written into the note while recording, and the audio is saved with the note to play again.
- **Reminders**: repeat every 30 min, every hour, every 1½ hours or a custom interval within active hours (e.g. 08:00–21:00). Also daily or one-time reminders. Pick the days (every day, Mon–Fri, weekends or any days) and a place (typed, or "Here" from GPS with address and country). A Today/Tomorrow timetable lists every reminder in time order. They ring in the app, arrive as push notifications when the app is closed, and can be exported to your calendar (alerts show on Apple Watch too).
- **Water**: your doctor's daily goal, hour-by-hour reminders, one-tap logging, progress ring and a 7-day chart.
- **Places**: a diary of where you went and when ("05:00 · Home · address · Sri Lanka"), saved automatically while the app is open, or with Check in. Rename places (Home, School), see all places and countries. Addresses come from OpenStreetMap.
- **Exercise**: GPS walk/run tracker (distance, time, pace, steps), ground lap counting ("measure a ground", then +1 per round), manual "10 rounds × 400 m" entry, and a workout log with a timer.
- **Watch sync (any smartwatch)**: walks and runs from Apple Watch, Garmin, Samsung, Huawei, Amazfit, Pixel/Fitbit, Coros, Polar, Suunto and others import automatically through **Strava**, or by uploading a **GPX/TCX** file exported from the watch's phone app. The same walk is never imported twice.
- **Voice commands** (mic button): "Remind me to do homework every hour", "I drank 250 ml water", "Note buy milk", "Start walk", "Open notebook".
- **Accounts and admin**: email/password login. The Admin panel is protected by an **admin PIN** (`ADMIN_PIN`). The first admin is whoever enters the PIN while no admin exists; after that only admins can make other admins. Admins can see usage, open each user's page (activity, stats, password reset), manage users (make admin, disable, delete) and push announcements.
- **Backend**: Next.js route handlers and **PostgreSQL**. Tables are created automatically on first use.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL etc.
npm run dev
```

No database yet? If `DATABASE_URL` is missing (or still the example text), `npm run dev` starts a small built-in PostgreSQL (PGlite) inside the project, kept in `.pgdata` with a backup in `.pgdata-backup` every 2 minutes. It is restored automatically if the data folder is damaged (e.g. the terminal was closed suddenly). It is for trying the app on one computer; for phones, watches and Vercel use a real database such as Neon. `npm run start:local` does the same for a production build.

Open http://localhost:3000 and create an account. To become the first admin, go to My account → Admin login and enter your `ADMIN_PIN`.

## Environment variables

| Name | What |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (Neon, Vercel Postgres, Supabase…) |
| `SESSION_SECRET` | long random string for login cookies |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | push keys: `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | `mailto:` address for push services |
| `CRON_SECRET` | protects `/api/cron/reminders` |
| `ADMIN_PIN` | admin PIN (digits). Needed to open the Admin panel. Keep it secret, never commit it |
| `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` | optional, turns on "Connect with Strava" for watch walks |

### Turning on Strava (watch auto-import)

1. Go to https://www.strava.com/settings/api and create an app (any name, e.g. "Notebook Reminder").
2. Set **Authorization Callback Domain** to your app's domain, e.g. `your-app.vercel.app` (use `localhost` while testing locally).
3. Copy the **Client ID** and **Client Secret** into `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` in Vercel, then redeploy.
4. A new Strava app can only connect a small number of athletes (at first just you). To let everyone connect, use Strava's developer form to request more athlete capacity. Strava reviews it and checks that the app follows their brand guidelines.

GPX/TCX upload works without any of this.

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
