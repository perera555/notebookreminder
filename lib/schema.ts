export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  timezone      TEXT NOT NULL DEFAULT 'Asia/Colombo',
  disabled      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ
);

-- Admin PIN brute-force protection.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS notes (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL DEFAULT '',
  category   TEXT NOT NULL DEFAULT 'daily',
  pinned     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notes_user_idx ON notes(user_id, updated_at DESC);

-- Voice recordings attached to a note (e.g. what the doctor said). Audio is kept in the database (max ~4 MB),
-- with the words that were recognised while recording.
CREATE TABLE IF NOT EXISTS note_recordings (
  id         SERIAL PRIMARY KEY,
  note_id    INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL,
  duration_s INTEGER NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL,
  audio      BYTEA NOT NULL,
  transcript TEXT NOT NULL DEFAULT '',
  lang       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS note_recordings_note_idx ON note_recordings(note_id, created_at);
CREATE TABLE IF NOT EXISTS reminders (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  details       TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'other',
  kind          TEXT NOT NULL DEFAULT 'interval' CHECK (kind IN ('interval','daily','once')),
  interval_min  INTEGER,
  time_of_day   TEXT,
  once_at       TIMESTAMPTZ,
  window_start  TEXT,
  window_end    TEXT,
  next_at       TIMESTAMPTZ,
  last_fired_at TIMESTAMPTZ,
  enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reminders_due_idx ON reminders(next_at) WHERE enabled;
-- Weekdays the reminder runs on (0 = Sunday). NULL = every day.
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS days SMALLINT[];
-- Where you will be (e.g. 05:00 - Home). Address and country come from the map lookup or are typed.
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS place_name TEXT;
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS place_address TEXT;
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS place_country TEXT;
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS place_lat DOUBLE PRECISION;
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS place_lng DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS water_settings (
  user_id  INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  goal_ml  INTEGER NOT NULL DEFAULT 2500,
  glass_ml INTEGER NOT NULL DEFAULT 250
);

CREATE TABLE IF NOT EXISTS water_logs (
  id        SERIAL PRIMARY KEY,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_ml INTEGER NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS water_logs_user_idx ON water_logs(user_id, logged_at DESC);

CREATE TABLE IF NOT EXISTS grounds (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  lap_m      REAL NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS walks (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode        TEXT NOT NULL DEFAULT 'walk' CHECK (mode IN ('walk','run')),
  distance_m  REAL NOT NULL DEFAULT 0,
  duration_s  INTEGER NOT NULL DEFAULT 0,
  steps       INTEGER NOT NULL DEFAULT 0,
  laps        INTEGER NOT NULL DEFAULT 0,
  lap_m       REAL,
  ground_name TEXT,
  source      TEXT NOT NULL DEFAULT 'gps',
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS walks_user_idx ON walks(user_id, started_at DESC);
-- Walks imported from a watch (Strava / GPX file) carry an id so the same walk is never imported twice.
ALTER TABLE walks ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS walks_external_idx ON walks(user_id, external_id);
-- Heart rate and calories from the watch, when it records them.
ALTER TABLE walks ADD COLUMN IF NOT EXISTS avg_hr INTEGER;
ALTER TABLE walks ADD COLUMN IF NOT EXISTS max_hr INTEGER;
ALTER TABLE walks ADD COLUMN IF NOT EXISTS calories INTEGER;

-- Health readings: pulse, blood pressure (value1/value2 = systolic/diastolic), SpO2, weight,
-- blood sugar, cholesterol (total / LDL / HDL / triglycerides), temperature. Kinds are checked in lib/vitals.ts.
CREATE TABLE IF NOT EXISTS vitals (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  value1      REAL NOT NULL,
  value2      REAL,
  note        TEXT NOT NULL DEFAULT '',
  measured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vitals_user_idx ON vitals(user_id, kind, measured_at DESC);

-- Eye self-checks: acuity (score_pct), amsler, astigmatism, contrast, photo check (photo = small JPEG data URL).
CREATE TABLE IF NOT EXISTS eye_checks (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  test       TEXT NOT NULL,
  eye        TEXT NOT NULL DEFAULT 'both',
  score_pct  INTEGER,
  result     TEXT NOT NULL DEFAULT '',
  level      TEXT NOT NULL DEFAULT 'ok',
  details    JSONB NOT NULL DEFAULT '{}'::jsonb,
  photo      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eye_checks_user_idx ON eye_checks(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS strava_accounts (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  athlete_id    BIGINT NOT NULL,
  athlete_name  TEXT NOT NULL DEFAULT '',
  access_token  TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at    BIGINT NOT NULL,
  last_sync_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workouts (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,
  minutes      INTEGER NOT NULL DEFAULT 0,
  sets         INTEGER NOT NULL DEFAULT 0,
  reps         INTEGER NOT NULL DEFAULT 0,
  notes        TEXT NOT NULL DEFAULT '',
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workouts_user_idx ON workouts(user_id, performed_at DESC);

-- Place diary: where you were and when (recorded automatically while the app is open, or with "Check in").
-- One row per stay: arrived_at when you got there, last_seen_at the last time you were seen there.
CREATE TABLE IF NOT EXISTS visits (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat          DOUBLE PRECISION NOT NULL,
  lng          DOUBLE PRECISION NOT NULL,
  name         TEXT NOT NULL DEFAULT '',
  address      TEXT NOT NULL DEFAULT '',
  country      TEXT NOT NULL DEFAULT '',
  arrived_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visits_user_idx ON visits(user_id, arrived_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
