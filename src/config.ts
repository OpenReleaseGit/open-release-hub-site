import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const env = process.env;
export const ROOT = resolve(import.meta.dir, "..");
export const DATA_DIR = resolve(env.DATA_DIR ?? join(ROOT, "data"));
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

/** A secret from the environment, or one generated on first run and kept in the data folder. */
function secret(name: string, file: string): string {
  if (env[name]) return env[name]!;
  const path = join(DATA_DIR, file);
  if (existsSync(path)) return readFileSync(path, "utf8").trim();
  const value = randomBytes(32).toString("base64url");
  writeFileSync(path, value, { mode: 0o600 });
  return value;
}

export const PORT = Number(env.PORT ?? 4310);
export const HOST = env.HOST ?? "127.0.0.1";
/** The address people visit. A bare domain means https; anything that isn't a plain address stops the start, with the reason in the log. */
export const BASE_URL = (() => {
  const v = env.BASE_URL?.trim() || `http://127.0.0.1:${PORT}`, u = URL.parse(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`);
  if (!u || !/^https?:$/.test(u.protocol) || u.pathname !== "/" || u.search || u.hash || u.username) throw new Error(`BASE_URL must be just the address people visit, like https://your-domain.com. It is "${v}".`);
  return u.origin;
})();
export const SECURE = BASE_URL.startsWith("https://");
export const DEMO = env.DEMO === "1";
export const GITHUB_OWNER = env.GITHUB_OWNER || "OpenReleaseGit";
export const APP_KEY = secret("APP_KEY", ".app-key");
/** Needed once, to create the first admin account. Printed to the log until that account exists. */
export const SETUP_TOKEN = secret("SETUP_TOKEN", ".setup-token");
/**
 * Where the admin lives. Nothing on the site points to it: the address is made up on first run, kept in the
 * data folder and printed in the log. Set ADMIN_PATH to choose your own. It hides the door; the password locks it.
 */
export const ADMIN = (() => {
  const file = join(DATA_DIR, ".admin-path"), clean = (v = "") => "/" + v.trim().replace(/^\/+|\/+$/g, ""), ok = (v: string) => /^\/[a-z0-9][a-z0-9-]{3,48}$/i.test(v) && !/^\/(projects|releases|news|about|dist|fonts|hooks|auth|feed|healthz)$/i.test(v);
  if (env.ADMIN_PATH) { const v = clean(env.ADMIN_PATH); if (!ok(v)) throw new Error("ADMIN_PATH needs 4 or more letters, numbers or dashes, and can't be the name of a public page."); return v; }
  if (DEMO) return "/admin";
  if (existsSync(file) && ok(clean(readFileSync(file, "utf8")))) return clean(readFileSync(file, "utf8"));
  const made = `/door-${randomBytes(6).toString("hex")}`; writeFileSync(file, made, { mode: 0o600 }); return made;
})();
/** Only set these if OpenAI has issued you a registered website client. */
export const OPENAI_CLIENT_ID = env.OPENAI_CLIENT_ID ?? "";
export const OPENAI_CLIENT_SECRET = env.OPENAI_CLIENT_SECRET ?? "";
/** Trust X-Forwarded-For only when a reverse proxy sits in front. */
export const TRUST_PROXY = env.TRUST_PROXY === "1";
