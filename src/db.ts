import { Database } from "bun:sqlite";
import { join } from "node:path";
import { DATA_DIR } from "./config.ts";
import { open, seal } from "./crypto.ts";

export const db = new Database(join(DATA_DIR, "hub.db"), { create: true, strict: true });
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;");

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
`];
const at = (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
for (let i = at; i < migrations.length; i++) db.transaction(() => { db.exec(migrations[i]!); db.exec(`PRAGMA user_version=${i + 1}`); })();

export type Row = Record<string, any>;
type P = string | number | null | bigint;
export const all = <T = Row>(sql: string, ...p: P[]) => db.query(sql).all(...p) as T[];
export const one = <T = Row>(sql: string, ...p: P[]) => (db.query(sql).get(...p) ?? undefined) as T | undefined;
export const run = (sql: string, ...p: P[]) => db.query(sql).run(...p);
export const now = () => new Date().toISOString();

export const setting = (key: string, fallback = "") => one<{ value: string }>("SELECT value FROM settings WHERE key=?", key)?.value ?? fallback;
export const setSetting = (key: string, value: string) => run("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, value);
export function getSecret(key: string): string {
  const v = one<{ value: string }>("SELECT value FROM secrets WHERE key=?", key)?.value;
  return v ? open(v, `secret:${key}`) : "";
}
export function setSecret(key: string, value: string) {
  if (!value) return void run("DELETE FROM secrets WHERE key=?", key);
  run("INSERT INTO secrets VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, seal(value, `secret:${key}`));
}
export function log(actor: string, text: string, level: "info" | "warn" | "error" = "info") {
  run("INSERT INTO activity(at,actor,text,level) VALUES(?,?,?,?)", now(), actor, text.slice(0, 600), level);
  run("DELETE FROM activity WHERE id < (SELECT max(id) FROM activity) - 5000");
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 400);
