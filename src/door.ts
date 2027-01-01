import { randomBytes } from "node:crypto";
import { DEMO } from "./config.ts";
import { settle } from "./db.ts";

const env = process.env, clean = (v: string) => "/" + v.trim().replace(/^\/+|\/+$/g, "");
const ok = (v: string) => /^\/[a-z0-9][a-z0-9-]{3,48}$/i.test(v) && !/^\/(projects|releases|news|about|dist|fonts|hooks|auth|feed|healthz)$/i.test(v);
/** Needed once, to create the first admin account. Printed to the log until that account exists. */
export const SETUP_TOKEN = env.SETUP_TOKEN || await settle("setup_token", () => randomBytes(32).toString("base64url"));
/**
 * Where the admin lives. No page shows visitors a link to it: the address is made up on first run, kept in the
 * database and printed in the log. Set ADMIN_PATH to choose your own. It hides the door; the password locks it.
 */
export const ADMIN = await (async () => {
  if (env.ADMIN_PATH) { const v = clean(env.ADMIN_PATH); if (!ok(v)) throw new Error("ADMIN_PATH needs 4 or more letters, numbers or dashes, and can't be the name of a public page."); return v; }
  return DEMO ? "/admin" : (await settle("admin_path", () => `/door-${randomBytes(6).toString("hex")}`));
})();
