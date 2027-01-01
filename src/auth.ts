import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { insert, one, run, now, log } from "./db.ts";
import { same, sha256, token } from "./crypto.ts";
import { SECURE, TRUST_PROXY } from "./config.ts";
import { SETUP_TOKEN } from "./door.ts";

const COOKIE = SECURE ? "__Host-hub" : "hub";
const DAYS = 14;
export interface Session { admin: { id: number; email: string; chatgpt_sub: string | null }; csrf: string }

export const hasAdmin = async () => !!(await one("SELECT 1 FROM admins"));
const fakeHash = await Bun.password.hash("not a real password");

// Slow down guessing: five misses per address, then a growing wait.
const misses = new Map<string, { n: number; until: number }>();
export function ip(c: Context): string {
  const fwd = TRUST_PROXY && c.req.header("x-forwarded-for")?.split(",").pop()?.trim();
  return fwd || (c.env as any)?.server?.requestIP?.(c.req.raw)?.address || "local";
}
export function blocked(c: Context) { const m = misses.get(ip(c)); return m && m.until > Date.now() ? Math.ceil((m.until - Date.now()) / 1000) : 0; }
function miss(c: Context) {
  if (misses.size > 10_000) misses.clear();
  const m = misses.get(ip(c)) ?? { n: 0, until: 0 };
  m.n++; if (m.n >= 5) m.until = Date.now() + Math.min(3600, 30 * 2 ** (m.n - 5)) * 1000;
  misses.set(ip(c), m);
}

export async function createFirstAdmin(c: Context, setup: string, email: string, password: string) {
  if (await hasAdmin()) throw new Error("An admin account already exists. Sign in instead.");
  if (!same(setup, SETUP_TOKEN)) { miss(c); throw new Error("That setup code doesn't match the one in the server log."); }
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a full email address.");
  if (password.length < 12) throw new Error("Use a password of 12 characters or more.");
  const hash = await Bun.password.hash(password);
  if (await hasAdmin()) throw new Error("An admin account already exists. Sign in instead.");
  const id = await insert("INSERT INTO admins(email,password,created_at) VALUES(?,?,?)", email, hash, now());
  await log(email, "Created the first admin account");
  await start(c, id);
}
export async function login(c: Context, email: string, password: string) {
  const a = await one("SELECT * FROM admins WHERE lower(email)=lower(?)", email);
  const ok = await Bun.password.verify(password || " ", a?.password ?? fakeHash);
  if (!a || !ok) { miss(c); return false; }
  misses.delete(ip(c));
  await start(c, a.id);
  return true;
}
export async function start(c: Context, adminId: number) {
  const t = token();
  await run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  await run("INSERT INTO sessions(hash,admin_id,csrf,expires_at) VALUES(?,?,?,?)", sha256(t), adminId, token(24), Date.now() + DAYS * 864e5);
  setCookie(c, COOKIE, t, { httpOnly: true, secure: SECURE, sameSite: "Lax", path: "/", maxAge: DAYS * 86400 });
}
export async function session(c: Context): Promise<Session | undefined> {
  const t = getCookie(c, COOKIE);
  if (!t) return;
  const s = await one("SELECT s.csrf, a.id, a.email, a.chatgpt_sub FROM sessions s JOIN admins a ON a.id=s.admin_id WHERE s.hash=? AND s.expires_at>?", sha256(t), Date.now());
  return s && { admin: { id: s.id, email: s.email, chatgpt_sub: s.chatgpt_sub }, csrf: s.csrf };
}
export async function logout(c: Context) { const t = getCookie(c, COOKIE); if (t) await run("DELETE FROM sessions WHERE hash=?", sha256(t)); deleteCookie(c, COOKIE, { path: "/", secure: SECURE }); }
export async function changePassword(id: number, current: string, next: string) {
  const a = (await one("SELECT password FROM admins WHERE id=?", id))!;
  if (!(await Bun.password.verify(current || " ", a.password))) throw new Error("The current password is wrong.");
  if (next.length < 12) throw new Error("Use a password of 12 characters or more.");
  await run("UPDATE admins SET password=? WHERE id=?", await Bun.password.hash(next), id);
  await run("DELETE FROM sessions WHERE admin_id=?", id);
}
