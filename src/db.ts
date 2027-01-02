import { Database } from "bun:sqlite";
import { SQL } from "bun";
import { join } from "node:path";
import { DATABASE_URL, DATA_DIR, DEMO } from "./config.ts";
import { open, seal } from "./crypto.ts";

/**
 * One small async door to the data. With DATABASE_URL it is your Postgres. Without, it is a SQLite file in the data
 * folder, for the preview and for work on your own computer. Queries use `?` and only SQL that both understand.
 */
export type Row = Record<string, any>;
type P = string | number | null | Uint8Array;
interface Driver { query(sql: string, p: P[]): Promise<Row[]>; change(sql: string, p: P[]): Promise<number>; migrate(): Promise<void> }
export const POSTGRES = !!DATABASE_URL && !DEMO;

/** Written in SQLite's words. `forPostgres` turns them into Postgres's, so both always have the same tables. */
const migrations = [`
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE secrets(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE admins(id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, chatgpt_sub TEXT, created_at TEXT NOT NULL);
CREATE TABLE sessions(hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE, csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE projects(
  id INTEGER PRIMARY KEY, github_id INTEGER UNIQUE, repo TEXT NOT NULL UNIQUE COLLATE NOCASE, slug TEXT NOT NULL UNIQUE,
  visibility TEXT NOT NULL DEFAULT 'private', fork INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, missing INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 0, approved_at TEXT, approved_by TEXT, held INTEGER NOT NULL DEFAULT 0, rank INTEGER NOT NULL DEFAULT 100,
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', language TEXT, topics TEXT NOT NULL DEFAULT '[]', stars INTEGER NOT NULL DEFAULT 0,
  homepage TEXT, license TEXT, branch TEXT NOT NULL DEFAULT 'main', pushed_at TEXT, created_at TEXT, readme TEXT NOT NULL DEFAULT '', readme_etag TEXT,
  content TEXT NOT NULL DEFAULT '{}', draft TEXT, draft_at TEXT, glyph TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '',
  download_url TEXT, updated_at TEXT NOT NULL);
CREATE TABLE releases(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, tag TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  prerelease INTEGER NOT NULL DEFAULT 0, published_at TEXT NOT NULL, url TEXT NOT NULL, assets TEXT NOT NULL DEFAULT '[]', announced INTEGER NOT NULL DEFAULT 0, UNIQUE(project_id, tag));
CREATE TABLE downloads(project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project_id, day));
CREATE TABLE channels(
  id INTEGER PRIMARY KEY, platform TEXT NOT NULL, label TEXT NOT NULL, creds TEXT NOT NULL, reply_mode TEXT NOT NULL DEFAULT 'draft', auto_release INTEGER NOT NULL DEFAULT 0,
  daily_replies INTEGER NOT NULL DEFAULT 30, cursor TEXT, enabled INTEGER NOT NULL DEFAULT 1, x_ai_ok INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT '', polled_at TEXT, created_at TEXT NOT NULL);
CREATE TABLE posts(
  id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  body TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', due_at TEXT, posted_at TEXT, remote_url TEXT, error TEXT, tries INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL);
CREATE INDEX posts_due ON posts(status, due_at);
CREATE TABLE inbox(
  id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, remote_id TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', author_id TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL, url TEXT, meta TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'new', intent TEXT, risk TEXT, confidence REAL, reply TEXT, reason TEXT,
  received_at TEXT NOT NULL, replied_at TEXT, automatic INTEGER NOT NULL DEFAULT 0, UNIQUE(channel_id, remote_id));
CREATE TABLE rules(id INTEGER PRIMARY KEY, channel_id INTEGER REFERENCES channels(id) ON DELETE CASCADE, words TEXT NOT NULL, action TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE activity(id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, text TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'info');
`, `
CREATE TABLE articles(id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, dek TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, why TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT 'Tools',
  sources TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft', automatic INTEGER NOT NULL DEFAULT 0, published_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX articles_live ON articles(status, published_at);
CREATE TABLE feeds(id INTEGER PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL DEFAULT 1, error TEXT NOT NULL DEFAULT '', checked_at TEXT);
CREATE TABLE feed_items(url TEXT PRIMARY KEY, feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE, title TEXT NOT NULL, excerpt TEXT NOT NULL DEFAULT '', published_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0);
`, `
ALTER TABLE projects ADD COLUMN art TEXT NOT NULL DEFAULT '[]';
`, `
CREATE TABLE issues(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, number INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'other', kind_by TEXT NOT NULL DEFAULT 'auto', author TEXT NOT NULL DEFAULT '', assoc TEXT NOT NULL DEFAULT 'NONE', labels TEXT NOT NULL DEFAULT '[]', assignees TEXT NOT NULL DEFAULT '[]',
  comments INTEGER NOT NULL DEFAULT 0, votes INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open', reason TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, closed_at TEXT,
  priority INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', ai TEXT);
CREATE INDEX issues_open ON issues(state, project_id);
`, `
CREATE TABLE readme_drafts(project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, body TEXT NOT NULL, saved_at TEXT NOT NULL);
`, `
CREATE TABLE art_files(name TEXT PRIMARY KEY, data BLOB NOT NULL);
`, `
CREATE TABLE yt_channels(channel_id INTEGER PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE, remote_id TEXT NOT NULL UNIQUE, handle TEXT NOT NULL DEFAULT '', thumb TEXT NOT NULL DEFAULT '', subs INTEGER, views INTEGER NOT NULL DEFAULT 0, videos INTEGER NOT NULL DEFAULT 0,
  uploads TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '{}', playlists TEXT NOT NULL DEFAULT '[]', synced_at TEXT);
CREATE TABLE yt_videos(channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, video_id TEXT NOT NULL, title TEXT NOT NULL, privacy TEXT NOT NULL, publish_at TEXT, published_at TEXT NOT NULL, thumb TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, length TEXT NOT NULL DEFAULT '', PRIMARY KEY(channel_id, video_id));
CREATE TABLE yt_days(day TEXT NOT NULL, bucket TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, bucket));
CREATE TABLE yt_use(day TEXT NOT NULL, channel_id INTEGER NOT NULL, bucket TEXT NOT NULL, auto INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, channel_id, bucket, auto));
`];

function sqlite(): Driver {
  const db = new Database(join(DATA_DIR, "hub.db"), { create: true, strict: true });
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;");
  return {
    query: async (sql, p) => db.query(sql).all(...p) as Row[],
    change: async (sql, p) => db.query(sql).run(...p).changes,
    migrate: async () => {
      const { user_version: at } = db.query("PRAGMA user_version").get() as { user_version: number };
      for (let i = at; i < migrations.length; i++) db.transaction(() => { db.exec(migrations[i]!); db.exec(`PRAGMA user_version=${i + 1}`); })();
    },
  };
}

const forPostgres = (ddl: string) => ddl
  .replace(/\bid INTEGER PRIMARY KEY\b/g, "id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY").replace(/\bINTEGER\b/g, "BIGINT").replace(/\bREAL\b/g, "DOUBLE PRECISION").replace(/\bBLOB\b/g, "BYTEA")
  .replace(/(\w+) TEXT NOT NULL UNIQUE COLLATE NOCASE/g, "$1 TEXT NOT NULL") // the two such columns get an index on lower() instead
  + (/CREATE TABLE admins\(/.test(ddl) ? "CREATE UNIQUE INDEX admins_email ON admins(lower(email)); CREATE UNIQUE INDEX projects_repo ON projects(lower(repo));" : "");

function postgres(): Driver {
  const sql = new SQL(DATABASE_URL, { max: 10, connectionTimeout: 10, bigint: true });
  const numbered = new Map<string, string>();
  const text = (q: string) => { let t = numbered.get(q); if (!t) { let n = 0; if (numbered.size > 500) numbered.clear(); numbered.set(q, (t = q.replace(/\?/g, () => `$${++n}`))); } return t; };
  const clean = (p: P[]) => p.map(v => (typeof v === "string" ? v.replaceAll("\0", "") : v)); // Postgres text can't hold a NUL
  const plain = (r: Row): Row => { for (const k in r) if (typeof r[k] === "bigint") r[k] = Number(r[k]); return r; };
  return {
    query: async (q, p) => [...await sql.unsafe(text(q), clean(p))].map(plain),
    change: async (q, p) => (await sql.unsafe(text(q), clean(p))).count ?? 0,
    migrate: async () => {
      await reach(() => sql.unsafe("SELECT 1"));
      await sql.begin(async tx => {
        await tx.unsafe("SELECT pg_advisory_xact_lock(4310)"); // two servers starting together take turns
        await tx.unsafe("CREATE TABLE IF NOT EXISTS hub_schema(version INTEGER NOT NULL)");
        const at = Number((await tx.unsafe("SELECT max(version) v FROM hub_schema"))[0]?.v ?? 0);
        for (let i = at; i < migrations.length; i++) { await tx.unsafe(forPostgres(migrations[i]!)).simple(); await tx.unsafe("INSERT INTO hub_schema VALUES($1)", [i + 1]); }
      });
    },
  };
}
/** A database often starts a little after the site, so give it a minute. Then stop with something a person can act on. */
async function reach(ping: () => Promise<unknown>) {
  const where = (() => { const u = URL.parse(DATABASE_URL); return u ? `${u.hostname}:${u.port || 5432}${u.pathname}` : "that address"; })(), until = Date.now() + Number(process.env.DATABASE_WAIT ?? 60) * 1000;
  for (let told = false; ; ) {
    try { await ping(); return; } catch (e) {
      const why = errorText(e), final = /password|authentication|does not exist|no pg_hba/i.test(why);
      if (final || Date.now() > until) throw new Error(`Can't use the Postgres database at ${where}: ${why}. Check DATABASE_URL. In Dokploy, copy the Internal Connection URL from the database's page.`);
      if (!told) { console.log(`Waiting for Postgres at ${where} (${why})`); told = true; }
      await Bun.sleep(1000);
    }
  }
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 400);
export const now = () => new Date().toISOString();
const db = POSTGRES ? postgres() : sqlite();
await db.migrate();

export const all = async <T = Row>(sql: string, ...p: P[]) => (await db.query(sql, p)) as T[];
export const one = async <T = Row>(sql: string, ...p: P[]) => (await db.query(sql, p))[0] as T | undefined;
/** Makes a change and says how many rows it touched. */
export const run = (sql: string, ...p: P[]) => db.change(sql, p);
/** Adds a row and gives back its id. */
export const insert = async (sql: string, ...p: P[]) => Number((await db.query(`${sql} RETURNING id`, p))[0]!.id);

/* Settings and secrets are read on nearly every page, so they are kept in memory and written through. One server runs at a time. */
const settings = new Map((await all("SELECT key,value FROM settings")).map(r => [r.key as string, r.value as string]));
const secrets = new Map((await all("SELECT key,value FROM secrets")).map(r => [r.key as string, r.value as string]));
export const setting = (key: string, fallback = "") => settings.get(key) ?? fallback;
export async function setSetting(key: string, value: string) { settings.set(key, value); await run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, value); }
/** A setting made up once. If two servers start together, both end up with the same one. */
export async function settle(key: string, make: () => string) {
  await run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING", key, make());
  const v = (await one("SELECT value FROM settings WHERE key=?", key))!.value as string; settings.set(key, v); return v;
}
export function getSecret(key: string): string { const v = secrets.get(key); if (!v) return ""; try { return open(v, `secret:${key}`); } catch { return ""; } }
export async function setSecret(key: string, value: string) {
  if (!value) { secrets.delete(key); await run("DELETE FROM secrets WHERE key=?", key); return; }
  const v = seal(value, `secret:${key}`); secrets.set(key, v);
  await run("INSERT INTO secrets(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, v);
}
export async function log(actor: string, text: string, level: "info" | "warn" | "error" = "info") {
  await run("INSERT INTO activity(at,actor,text,level) VALUES(?,?,?,?)", now(), actor, text.slice(0, 600), level);
  await run("DELETE FROM activity WHERE id < (SELECT max(id) FROM activity) - 5000");
}
// Saved with a different APP_KEY, such as when the service was made again with a new volume. They read as missing, so Settings asks for them; the old key brings them back.
const locked = [...secrets.keys()].filter(k => !getSecret(k));
if (locked.length) { const t = `Can't open what was saved with a different APP_KEY: ${locked.join(", ").replaceAll("_", " ")}. Put the old APP_KEY back, or add them again in the admin.`; console.warn(t); await log("Server", t, "warn"); }
