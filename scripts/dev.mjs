// `npm run dev`: starts Next.js. If .env.local has no real DATABASE_URL yet, it first starts a small
// PostgreSQL database inside the project (PGlite, data kept in ./.pgdata), so you can register and use
// the app on this computer straight away. Put a real database (e.g. Neon) in .env.local to use that instead.
//
// PGlite is not crash-safe: if the process is killed suddenly (terminal closed, PC turned off) the data
// folder can be left unreadable. So a backup is written to ./.pgdata-backup every 2 minutes (only when
// something changed) and on a clean stop, and a broken folder is restored from the latest backup.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const PORT = Number(process.env.LOCAL_DB_PORT ?? 54320);
const DATA = join(root, ".pgdata");
const BACKUPS = join(root, ".pgdata-backup");
const LATEST = join(BACKUPS, "latest.tar.gz");
const PREVIOUS = join(BACKUPS, "previous.tar.gz");
const BACKUP_EVERY_MS = 2 * 60_000;

function configuredUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const f of [".env.development.local", ".env.local", ".env.development", ".env"]) {
    const p = join(root, f);
    if (!existsSync(p)) continue;
    const m = /^\s*DATABASE_URL\s*=\s*(.*)$/m.exec(readFileSync(p, "utf8"));
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

// Which folder holds the live data. Normally .pgdata; after a restore, a new .pgdata-<time> folder
// (the damaged one is left untouched — Windows keeps it locked until this process ends anyway).
const POINTER = join(root, ".pgdata-current");
const dataDir = () => (existsSync(POINTER) ? join(root, readFileSync(POINTER, "utf8").trim()) : DATA);

async function openDatabase(PGlite) {
  const dir = dataDir();
  try {
    return await PGlite.create(dir);
  } catch (err) {
    if (!existsSync(dir)) throw err;
    const name = `.pgdata-${stamp()}`;
    const fresh = join(root, name);
    console.warn(`\n  ! The local database could not open (it was probably closed suddenly).`);
    console.warn(`    The damaged copy is kept in ${dir}`);
    let db = null;
    for (const file of [LATEST, PREVIOUS]) {
      if (!existsSync(file)) continue;
      try {
        db = await PGlite.create(fresh, { loadDataDir: new Blob([readFileSync(file)]) });
        console.warn(`  ✓ Restored your data from the backup ${file}\n`);
        break;
      } catch {
        console.warn(`    Backup ${file} could not be used, trying an older one…`);
      }
    }
    if (!db) {
      console.warn("    No backup found — starting with an empty database.\n");
      db = await PGlite.create(fresh);
    }
    writeFileSync(POINTER, name);
    return db;
  }
}
async function makeBackupWriter(db) {
  let lastLsn = "";
  let running = false;
  return async function backup(force = false) {
    if (running) return;
    running = true;
    try {
      const lsn = (await db.query("SELECT pg_current_wal_insert_lsn()::text AS l")).rows[0]?.l ?? "";
      if (!force && lsn === lastLsn) return;
      const file = await db.dumpDataDir("gzip");
      mkdirSync(BACKUPS, { recursive: true });
      const tmp = `${LATEST}.tmp`;
      writeFileSync(tmp, Buffer.from(await file.arrayBuffer()));
      if (existsSync(LATEST)) renameSync(LATEST, PREVIOUS);
      renameSync(tmp, LATEST);
      lastLsn = (await db.query("SELECT pg_current_wal_insert_lsn()::text AS l")).rows[0]?.l ?? lsn;
    } catch (e) {
      console.warn("  ! Local database backup failed:", e.message);
    } finally {
      running = false;
    }
  };
}

const url = configuredUrl();
const needLocal = !url || /@HOST\b|USER:PASSWORD/.test(url);
const env = { ...process.env };
let stopDb = async () => {};

if (needLocal) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { PGLiteSocketServer } = await import("@electric-sql/pglite-socket");
  const db = await openDatabase(PGlite);
  const backup = await makeBackupWriter(db);
  await backup(true);
  const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1", maxConnections: 20 });
  try {
    await server.start();
  } catch (e) {
    console.error(`\nCould not start the local database on port ${PORT} (${e.message}).`);
    console.error("Close the other app using it, or set LOCAL_DB_PORT to another number.\n");
    process.exit(1);
  }
  const timer = setInterval(() => backup(), BACKUP_EVERY_MS);
  env.DATABASE_URL = `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`;
  env.PG_POOL_MAX = "1"; // PGlite runs one query at a time
  stopDb = async () => {
    clearInterval(timer);
    await server.stop().catch(() => {});
    await backup();
    await db.close().catch(() => {});
  };
  console.log("\n  ✓ Using the built-in local database (saved in .pgdata on this computer, backup every 2 min).");
  console.log("    For the real/online app (phone, watch, Vercel), put your Neon DATABASE_URL in .env.local.\n");
}

// `--start` runs the production build (`npm run start:local`) instead of the dev server.
const args = process.argv.slice(2);
const mode = args.includes("--start") ? "start" : "dev";
const next = spawn(process.execPath, [require.resolve("next/dist/bin/next"), mode, ...args.filter((a) => a !== "--start")], {
  cwd: root,
  env,
  stdio: "inherit",
});

let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  if (next.exitCode === null) next.kill();
  await stopDb();
  process.exit(code);
}
next.on("exit", (code) => shutdown(code ?? 0));
// Ctrl+C, kill, and (Windows) closing the terminal window / Ctrl+Break.
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(sig, () => shutdown(0));
