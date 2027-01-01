import { Hono, type Context } from "hono";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { ADMIN } from "./door.ts";
import { BASE_URL, OPENAI_CLIENT_ID, ROOT, SECURE } from "./config.ts";
import { all, errorText, getSecret, log, now, one, run, setSecret, setSetting, setting, type Row } from "./db.ts";
import { bust, lookup, moment, remember, type Cached } from "./cache.ts";
import { hmac, same, token } from "./crypto.ts";
import * as auth from "./auth.ts";
import * as gpt from "./chatgpt.ts";
import * as bot from "./automation.ts";
import { cleanContent, draftPage, writePost } from "./ai.ts";
import { syncGitHub } from "./github.ts";
import { AUDIENCES, approve, byId, downloadsFor, isLive, live, liveBySlug, unpublish, type Project } from "./projects.ts";
import { platform } from "./social/platforms.ts";
import { shareImage } from "./og.ts";
import { GLYPHS } from "./glyphs.ts";
import { AboutPage, ArticlePage, GH, Home, LabPage, NewsPage, NotFound, ProjectPage, ProjectsPage, ReleasesPage, latestReleases } from "./views/public.tsx";
import * as art from "./art.ts";
import { saveSocial } from "./social-links.ts";
import * as news from "./news.ts";
import * as I from "./issues.ts";
import { IssueView, Issues, NewIssue } from "./views/issues.tsx";
import * as R from "./repo.ts";
import { FilesPage, NewRepo, ReadmePage, ReleasesPage as RepoReleases, RepoSettings } from "./views/repos.tsx";
import { AiSettings } from "./views/ai.tsx";
import { saveJobs } from "./jobs.ts";
import * as V from "./views/admin.tsx";
import * as Y from "./youtube.ts";
import * as YV from "./views/youtube.tsx";

type Env = { Variables: { s: auth.Session; form: Record<string, any> } };
export const app = new Hono<Env>();

app.use(async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("x-content-type-options", "nosniff"); h.set("referrer-policy", "strict-origin-when-cross-origin"); h.set("permissions-policy", "camera=(), microphone=(), geolocation=()"); h.set("cross-origin-opener-policy", "same-origin");
  h.set("content-security-policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'inline-speculation-rules'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (SECURE) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
});

/* ---------- Public pages: rendered once, then served from memory ---------- */
function send(c: Context, p: Cached, age = "public, max-age=0, must-revalidate") {
  const h: Record<string, string> = { "content-type": p.type, etag: p.etag, "cache-control": age, vary: "accept-encoding" };
  if (c.req.header("if-none-match")?.includes(p.etag)) return c.body(null, 304, h);
  if (c.req.header("accept-encoding")?.includes("gzip")) return c.body(p.gz as any, p.status as any, { ...h, "content-encoding": "gzip" });
  return c.body(p.body as any, p.status as any, h);
}
const HTML = "text/html; charset=utf-8";
/** Site and admin are one app: a signed-in admin gets a way back in the menu. Only their own copy has it, and it is never stored. */
const MENU_END = `<a href="${GH}">GitHub</a></nav>`;
const draw = async (node: any) => "<!doctype html>" + await node.toString();
const page = (path: string, make: () => any, from = -1) => async (c: Context) => {
  const at = from < 0 ? moment() : from, p = lookup(path) ?? remember(path, await draw(make()), HTML, 200, at);
  if (!(await auth.session(c))) return send(c, p);
  return c.body(new TextDecoder().decode(p.body).replaceAll(MENU_END, MENU_END.replace("</nav>", `<a href="${ADMIN}">Admin</a></nav>`)), 200, { "content-type": HTML, "cache-control": "private, no-store" });
};
const lost = async (c: Context) => { const at = moment(); return send(c, lookup("404") ?? remember("404", await draw(<NotFound />), HTML, 404, at)); };
app.get("/", page("/", () => <Home />));
app.get("/projects", page("/projects", () => <ProjectsPage />));
app.get("/releases", page("/releases", () => <ReleasesPage />));
app.get("/lab", page("/lab", () => <LabPage />));
app.get("/about", page("/about", () => <AboutPage />));
app.get("/news", page("/news", () => <NewsPage />));
app.get("/news/feed.xml", async c => { const at = moment(), items = await news.liveNews(30); return send(c, lookup("/news/feed.xml") ?? remember("/news/feed.xml", `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>OpenRelease AI news</title><id>${BASE_URL}/news</id><link href="${BASE_URL}/news/feed.xml" rel="self"/><link href="${BASE_URL}/news"/><updated>${items[0]?.published_at ?? now()}</updated><author><name>OpenRelease</name></author>${items.map(a => `<entry><title>${xml(a.title)}</title><id>${BASE_URL}/news/${a.slug}</id><link href="${BASE_URL}/news/${a.slug}"/><updated>${a.published_at}</updated><summary>${xml(a.dek)}</summary></entry>`).join("")}</feed>`, "application/atom+xml", 200, at)); });
app.get("/news/:slug", async c => { const at = moment(), a = await news.newsBySlug(c.req.param("slug")); return a ? page(`/news/${a.slug}`, () => <ArticlePage a={a} />, at)(c) : lost(c); });
app.get("/for/:who", c => { const w = c.req.param("who"); return Object.hasOwn(AUDIENCES, w) ? page(`/for/${w}`, () => <ProjectsPage audience={w} />)(c) : lost(c); });
app.get("/projects/:slug", async c => { const at = moment(), p = await liveBySlug(c.req.param("slug")); return p ? page(`/projects/${p.slug}`, () => <ProjectPage p={p} />, at)(c) : lost(c); });
app.get("/get/:slug/:n", async c => {
  const p = await liveBySlug(c.req.param("slug")), d = p && (await downloadsFor(p))[Number(c.req.param("n"))];
  if (!p || !d) return lost(c);
  if (c.req.method === "GET" && !/prefetch/.test(c.req.header("sec-purpose") ?? "")) await run("INSERT INTO downloads(project_id,day,count) VALUES(?,?,1) ON CONFLICT(project_id,day) DO UPDATE SET count=downloads.count+1", p.id, now().slice(0, 10));
  return c.redirect(d.url, 302);
});
app.get("/og/:file", async c => { const m = /^([a-z0-9-]+)\.jpg$/.exec(c.req.param("file")), img = m && (await shareImage(m[1]!)); return img ? c.body(img as any, 200, { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" }) : lost(c); });
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
app.get("/sitemap.xml", async c => {
  const at = moment(), list = await live(), u = (p: string, d?: string | null) => `<url><loc>${xml(BASE_URL + p)}</loc>${d ? `<lastmod>${d.slice(0, 10)}</lastmod>` : ""}</url>`, latest = list.map(p => p.updated_at).sort().pop();
  return send(c, lookup("/sitemap.xml") ?? remember("/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u("/", latest)}${list.length ? u("/projects", latest) : ""}${(await latestReleases(1)).length ? u("/releases") : ""}${u("/about")}${u("/lab")}${(await news.liveNews(1)).length ? u("/news", (await news.liveNews(1))[0]!.published_at) : ""}${(await news.liveNews(500)).map(a => u(`/news/${a.slug}`, a.updated_at)).join("")}${Object.keys(AUDIENCES).filter(k => list.some(p => p.audience === k)).map(k => u(`/for/${k}`)).join("")}${list.map(p => u(`/projects/${p.slug}`, [p.pushed_at ?? "", p.approved_at ?? ""].sort().pop())).join("")}</urlset>`, "application/xml", 200, at));
});
app.get("/feed.xml", async c => { const at = moment(), items = await latestReleases(40); return send(c, lookup("/feed.xml") ?? remember("/feed.xml", `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>OpenRelease releases</title><id>${BASE_URL}/</id><link href="${BASE_URL}/feed.xml" rel="self"/><link href="${BASE_URL}/releases"/><updated>${items[0]?.r.published_at ?? now()}</updated><author><name>OpenRelease</name></author>${items.map(({ r, p }) => `<entry><title>${xml(`${p.title} ${r.tag}`)}</title><id>${xml(r.url)}</id><link href="${BASE_URL}/projects/${p.slug}"/><updated>${r.published_at}</updated><content type="text">${xml((r.notes || "").slice(0, 4000))}</content></entry>`).join("")}</feed>`, "application/atom+xml", 200, at)); });
app.get("/robots.txt", c => c.text(`User-agent: *\nDisallow: /get/\n\nSitemap: ${BASE_URL}/sitemap.xml\n`));
app.get("/llms.txt", async c => c.text(`# OpenRelease\n\n> Apps for creators, home labs and small businesses, with their source on GitHub.\n\n## Projects\n\n${(await live()).map(p => `- [${p.title}](${BASE_URL}/projects/${p.slug}): ${p.tagline}`).join("\n")}\n\n## News\n\n${(await news.liveNews(20)).map(a => `- [${a.title}](${BASE_URL}/news/${a.slug}): ${a.dek}`).join("\n")}\n`));
app.get("/site.webmanifest", c => c.json({ name: "OpenRelease", short_name: "OpenRelease", start_url: "/", display: "browser", background_color: "#101113", theme_color: "#101113", icons: [192, 512].map(s => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png" })) }));
app.get("/healthz", async c => { await one("SELECT 1"); return c.text("ok"); });
app.get("/:key{[a-f0-9]{32}\\.txt}", c => (c.req.param("key") === `${setting("indexnow")}.txt` ? c.text(setting("indexnow")) : lost(c)));

const TYPES: Record<string, string> = { ".js": "text/javascript", ".wasm": "application/wasm", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain" };
function file(c: Context, base: string, rel: string, forever: boolean) {
  const path = normalize(join(base, rel));
  if (!path.startsWith(base + "/") || !TYPES[extname(path)] || !existsSync(path)) return lost(c);
  const enc = c.req.header("accept-encoding") ?? "", h: Record<string, string> = { "content-type": TYPES[extname(path)]!, "cache-control": forever ? "public, max-age=31536000, immutable" : "public, max-age=86400", vary: "accept-encoding" };
  for (const [e, x] of [["br", ".br"], ["gzip", ".gz"]] as const) if (enc.includes(e) && existsSync(path + x)) return c.body(readFileSync(path + x) as any, 200, { ...h, "content-encoding": e });
  return c.body(readFileSync(path) as any, 200, h);
}
app.get("/dist/:f", c => file(c, join(ROOT, "dist"), c.req.param("f"), true));
app.get("/fonts/:f", c => file(c, join(ROOT, "public"), `fonts/${c.req.param("f")}`, true));
app.get("/:f{icon.*}", c => file(c, join(ROOT, "public"), c.req.param("f"), false));

/* Uploaded artwork. Until its project is live, only a signed-in admin can open the file. */
app.get("/art/:f", async c => {
  const f = c.req.param("f"), hit = await art.find(f), open = hit && isLive(hit); if (!hit || (!open && !(await auth.session(c)))) return lost(c);
  const body = await art.read(f); return body ? c.body(body as any, 200, { "content-type": art.typeOf(f), "cache-control": open ? "public, max-age=86400" : "private, no-store" }) : lost(c);
});

/* ---------- GitHub webhook ---------- */
app.post("/hooks/github", async c => {
  const body = await c.req.text(), sig = c.req.header("x-hub-signature-256") ?? "", key = getSecret("github_hook");
  if (!key || body.length > 5_000_000 || !same(sig, `sha256=${hmac(key, body)}`)) return c.text("Bad signature", 401);
  let news: any; try { news = JSON.parse(body); } catch {}
  if ((await I.fromHook(c.req.header("x-github-event") ?? "", news))) return c.text("ok", 202);
  setTimeout(() => syncGitHub("GitHub webhook").catch(() => {}), 1500);
  return c.text("ok", 202);
});

/* ---------- Admin ---------- */
const html = async (c: Context, node: any, status = 200) => c.html(await draw(node), status as any);
const back = (c: Context, to: string, msg: { ok?: string; err?: string } = {}) => { const q = new URLSearchParams(msg as any).toString(); const [p, h] = to.split("#"); return c.redirect(`${p}${q ? `?${q}` : ""}${h ? `#${h}` : ""}`, 303); };
app.use(`${ADMIN}/*`, async (c, next) => { c.header("cache-control", "no-store"); await next(); });
const sameSite = (c: Context) => { const o = c.req.header("origin"); return !o || o === new URL(BASE_URL).origin; };

app.get(`${ADMIN}/setup`, async c => ((await auth.hasAdmin()) ? c.redirect(`${ADMIN}/login`) : html(c, <V.Setup />)));
app.post(`${ADMIN}/setup`, async c => {
  const f = await c.req.parseBody(), wait = auth.blocked(c);
  if (!sameSite(c)) return c.text("Refused", 403);
  if (wait) return html(c, <V.Setup err={`Too many tries. Wait ${wait} seconds.`} />, 429);
  try { await auth.createFirstAdmin(c, String(f.setup ?? "").trim(), String(f.email ?? "").trim(), String(f.password ?? "")); return c.redirect(ADMIN, 303); } catch (e) { return html(c, <V.Setup err={errorText(e)} />, 400); }
});
const canGpt = async () => (gpt.hasWebsiteClient || gpt.isLoopback) && !!(await one("SELECT 1 FROM admins WHERE chatgpt_sub IS NOT NULL"));
app.get(`${ADMIN}/login`, async c => ((await auth.hasAdmin()) ? html(c, <V.Login chatgpt={await canGpt()} err={c.req.query("err")} />) : c.redirect(`${ADMIN}/setup`)));
app.post(`${ADMIN}/login`, async c => {
  if (!sameSite(c)) return c.text("Refused", 403);
  const f = await c.req.parseBody(), wait = auth.blocked(c);
  if (wait) return html(c, <V.Login chatgpt={await canGpt()} err={`Too many tries. Wait ${wait} seconds.`} />, 429);
  return (await auth.login(c, String(f.email ?? "").trim(), String(f.password ?? ""))) ? c.redirect(ADMIN, 303) : html(c, <V.Login chatgpt={await canGpt()} err="That email and password don’t match." />, 401);
});

/* Sign in with ChatGPT. The attempt lives in memory and is tied to this browser by a cookie. */
const attempts = new Map<string, gpt.Attempt>();
async function begin(c: Context, purpose: "link" | "login", adminId?: number) {
  const website = purpose === "login" && gpt.hasWebsiteClient && !gpt.isLoopback; // a website client can sign people in, but can't use their plan
  const { url, attempt } = gpt.beginAuth({ purpose, adminId, host: (await gpt.hostId()), redirect: gpt.redirectUri(website), website, clientId: website ? OPENAI_CLIENT_ID : setting("chatgpt_client") || undefined });
  for (const [k, a] of attempts) if (Date.now() - a.at > 600_000) attempts.delete(k);
  attempts.set(attempt.state, attempt);
  c.header("set-cookie", `hub_oauth=${attempt.state}; HttpOnly; SameSite=Lax; Path=${gpt.CALLBACK_PATH}; Max-Age=600${SECURE ? "; Secure" : ""}`, { append: true });
  return c.redirect(url);
}
/** Keep a new ChatGPT connection, and remember which admin it belongs to. */
async function keepGpt(s: auth.Session, cred: gpt.Credentials) {
  await gpt.saveConnection(cred); await setSetting("chatgpt_client", cred.client_id);
  await run("UPDATE admins SET chatgpt_sub=? WHERE id=?", cred.sub, s.admin.id);
  await log(s.admin.email, `Connected ChatGPT${cred.email ? ` as ${cred.email}` : ""}`);
  return "ChatGPT is connected.";
}
app.get(`${ADMIN}/chatgpt/login`, async c => ((await canGpt()) ? (await begin(c, "login")) : c.redirect(`${ADMIN}/login`)));
app.get(gpt.CALLBACK_PATH, async c => {
  const q = new URL(c.req.url).searchParams, state = q.get("state") ?? "", a = attempts.get(state);
  const fail = (m: string) => (a?.purpose === "link" ? back(c, `${ADMIN}/settings`, { err: m }) : back(c, `${ADMIN}/login`, { err: m }));
  if (!a || !(c.req.header("cookie") ?? "").includes(`hub_oauth=${state}`)) return fail("That sign-in expired. Start again.");
  attempts.delete(state);
  try {
    const cred = await gpt.finishAuth(a, q, await gpt.hostId());
    if (a.purpose === "login") {
      const admin = await one("SELECT id,email FROM admins WHERE chatgpt_sub=?", cred.sub);
      if (!admin) return fail("That ChatGPT account isn’t linked to an admin here. Sign in with your password first.");
      await auth.start(c, admin.id); return c.redirect(ADMIN, 303);
    }
    const s = await auth.session(c);
    if (!s || s.admin.id !== a.adminId) return fail("Sign in again, then connect ChatGPT.");
    return back(c, `${ADMIN}/settings`, { ok: await keepGpt(s, cred) });
  } catch (e) { return fail(errorText(e)); }
});

// Everything below needs a session, and every change needs this session's token.
app.use(`${ADMIN}/*`, guard); app.use(ADMIN, guard);
async function guard(c: Context<Env>, next: () => Promise<void>) {
  c.header("cache-control", "no-store");
  const s = await auth.session(c);
  if (!s) return c.redirect((await auth.hasAdmin()) ? `${ADMIN}/login` : `${ADMIN}/setup`);
  c.set("s", s);
  if (c.req.method === "POST") {
    const f = await c.req.parseBody({ all: true });
    if (!sameSite(c) || !same(String(f._csrf ?? ""), s.csrf)) return c.text("This form expired. Go back, reload and try again.", 403);
    c.set("form", f);
  }
  await next();
  if (c.req.method === "POST") bust();
}
const x = (c: Context<Env>): V.Ctx => ({ s: c.get("s"), path: new URL(c.req.url).pathname, ok: c.req.query("ok"), err: c.req.query("err") });
const s = (c: Context<Env>, k: string) => { const v = c.get("form")[k]; return String((Array.isArray(v) ? v[0] : v) ?? "").trim(); };
const who = (c: Context<Env>) => c.get("s").admin.email;
/** Run a change, then return to `to` with what happened. */
const act = (to: string | ((c: Context<Env>) => string), fn: (c: Context<Env>) => Promise<string | void> | string | void) => async (c: Context<Env>) => {
  const dest = typeof to === "string" ? to : to(c);
  try { const ok = await fn(c); return back(c, dest, ok ? { ok } : {}); } catch (e) { return back(c, dest, { err: errorText(e) }); }
};
const id = (c: Context<Env>) => Number(c.req.param("id"));
const proj = (c: Context<Env>) => `${ADMIN}/projects/${id(c)}`;

app.get(ADMIN, c => html(c, <V.Overview x={x(c)} />));
app.post(`${ADMIN}/logout`, async c => { await auth.logout(c); return c.redirect(`${ADMIN}/login`, 303); });
app.post(`${ADMIN}/autopilot`, act(ADMIN, async c => { const on = setting("autopilot", "1") === "1"; await setSetting("autopilot", on ? "0" : "1"); await log(who(c), on ? "Paused automation" : "Resumed automation"); return on ? "Automation paused." : "Automation resumed."; }));
app.get(`${ADMIN}/projects`, c => html(c, <V.Projects x={x(c)} show={c.req.query("show")} />));
app.post(`${ADMIN}/sync`, act(`${ADMIN}/projects`, async c => (await syncGitHub(who(c))) + "."));
/* New repo */
app.get(`${ADMIN}/projects/new`, c => html(c, <NewRepo x={x(c)} />));
app.post(`${ADMIN}/projects/new`, async c => {
  const v = { name: s(c, "name"), description: s(c, "description"), see: s(c, "see") };
  try { const n = await R.createRepo({ name: v.name, description: v.description, private: v.see !== "public" }, who(c)); return back(c, `${ADMIN}/projects/${n}/readme`, { ok: "Created on GitHub." }); } catch (e) { return html(c, <NewRepo x={{ ...x(c), err: errorText(e) }} v={v} />, 400); }
});
/* One repo: README, files, releases and settings. A page still opens, with the reason, when GitHub says no. */
type RepoDo = (c: Context<Env>, p: Project) => any;
const repo = (fn: RepoDo) => async (c: Context<Env>) => { let p; try { p = (await R.project(id(c))); } catch (e) { return back(c, `${ADMIN}/projects`, { err: errorText(e) }); } return fn(c, p); };
const tried = async <T,>(f: () => Promise<T>): Promise<[T | null, string | undefined]> => { try { return [await f(), undefined]; } catch (e) { return [null, errorText(e)]; } };
const api = (fn: RepoDo) => async (c: Context<Env>) => { try { return c.json(await fn(c, await R.project(id(c))) ?? {}); } catch (e) { return c.json({ err: errorText(e) }, e instanceof R.Clash ? 409 : 400); } };
const payload = (c: Context<Env>) => JSON.parse(String(c.get("form").payload ?? "{}"));
const RP = `${ADMIN}/projects/:id{[0-9]+}`;
app.get(`${RP}/readme`, repo(async (c, p) => { const [doc, trouble] = await tried(() => R.readme(p)); return html(c, <ReadmePage x={x(c)} p={p} doc={doc} trouble={trouble} draft={(await R.draftOf(p.id))?.body ?? null} />); }));
app.post(`${RP}/readme`, api((c, p) => { const v = payload(c); return R.publish(p, { text: String(v.text ?? ""), path: String(v.path ?? ""), base: String(v.base ?? ""), message: String(v.message ?? ""), pr: v.pr === true, force: v.force === true, files: (Array.isArray(v.files) ? v.files : []).map((f: any) => ({ path: String(f?.path), data: String(f?.data) })) }, who(c)); }));
app.post(`${RP}/readme/draft`, api(async (c, p) => { const v = payload(c); if (!Array.isArray(v.blocks)) throw new Error("That draft is empty."); await R.saveDraft(p.id, JSON.stringify(v)); }));
app.post(`${RP}/readme/ai`, api(async (c, p) => { const v = payload(c); return { text: await R.rewrite(p, String(v.ask ?? ""), String(v.text ?? "")) }; }));
app.get(`${RP}/readme/history`, api((c, p) => R.versions(p, c.req.query("path") || "README.md")));
app.get(`${RP}/readme/version`, api((c, p) => { const ref = c.req.query("ref") ?? ""; if (!/^[a-f0-9]{40}$/.test(ref)) throw new Error("That version doesn’t exist."); return R.readme(p, ref); }));
app.get(`${RP}/raw`, repo(async (c, p) => { const f = await R.image(p, c.req.query("path") ?? "").catch(() => null); return f ? c.body(f.body as any, 200, { "content-type": f.type, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox" }) : lost(c); }));
app.get(`${RP}/files`, repo(async (c, p) => { const path = c.req.query("path") ?? "", [r, trouble] = await tried(() => R.open(p, path)); return html(c, <FilesPage x={x(c)} p={p} path={path} trouble={trouble} {...(r ?? {})} />); }));
app.get(`${RP}/files/new`, repo((c, p) => { const at = c.req.query("in"); return html(c, <FilesPage x={x(c)} p={p} path={at ? `${at}/` : ""} fresh />); }));
app.post(`${RP}/files`, repo(async (c, p) => {
  const v = { path: s(c, "path"), text: String(c.get("form").text ?? "").replace(/\r\n/g, "\n"), sha: s(c, "sha"), message: s(c, "message") };
  try { await R.saveFile(p, v, who(c)); return c.redirect(`${ADMIN}/projects/${p.id}/files?${new URLSearchParams({ path: R.clean(v.path), ok: `Committed to ${p.branch}.` })}`, 303); }
  catch (e) { return html(c, <FilesPage x={{ ...x(c), err: errorText(e) }} p={p} path={v.path} text={v.text} message={v.message} {...(v.sha ? { doc: { path: v.path, sha: v.sha, size: v.text.length, text: v.text } } : { fresh: true })} />, 400); }
}));
const tab = (t: string) => (c: Context<Env>) => `${proj(c)}/${t}`;
app.post(`${RP}/files/delete`, act(tab("files"), async c => { await R.deleteFile(await R.project(id(c)), s(c, "path"), s(c, "sha"), who(c)); return "Deleted. It’s still in the repo’s history."; }));
const relPage = async (c: Context<Env>, p: Project, err?: string, v?: Record<string, string>) => { const [list, trouble] = await tried(() => R.releases(p)); return html(c, <RepoReleases x={{ ...x(c), ...(err ? { err } : {}) }} p={p} list={list ?? []} trouble={trouble} v={v} />, err ? 400 : 200); };
app.get(`${RP}/releases`, repo((c, p) => relPage(c, p)));
app.post(`${RP}/releases`, repo(async (c, p) => { const v = Object.fromEntries(["id", "tag", "title", "notes", "pre", "auto", "do"].map(k => [k, s(c, k)])) as Record<string, string>; try { await R.saveRelease(p, { id: Number(v.id) || 0, tag: v.tag!, title: v.title!, notes: v.notes!, pre: v.pre === "1", auto: v.auto === "1", draft: v.do === "draft", branch: p.branch }, who(c)); return back(c, `${ADMIN}/projects/${p.id}/releases`, { ok: v.do === "draft" ? "Saved as a draft on GitHub." : "Saved on GitHub." }); } catch (e) { return relPage(c, p, errorText(e), v); } }));
app.post(`${RP}/releases/:rel{[0-9]+}/delete`, act(tab("releases"), async c => { await R.deleteRelease(await R.project(id(c)), Number(c.req.param("rel")), who(c)); return "Release deleted."; }));
app.get(`${RP}/settings`, repo(async (c, p) => { const [i, trouble] = await tried(() => R.info(p)); return html(c, <RepoSettings x={x(c)} p={p} i={i} trouble={trouble} />); }));
app.post(`${RP}/settings`, act(tab("settings"), async c => { await R.saveInfo(await R.project(id(c)), { description: s(c, "description"), homepage: s(c, "homepage"), topics: s(c, "topics"), branch: s(c, "branch"), on: [c.get("form").on ?? []].flat().map(String) }, who(c)); return "Saved to GitHub."; }));
app.post(`${RP}/rename`, act(tab("settings"), async c => { await R.rename(await R.project(id(c)), s(c, "to"), s(c, "confirm"), who(c)); return "Renamed."; }));
app.post(`${RP}/visibility`, act(tab("settings"), async c => { const to = s(c, "to"); if (!["public", "private"].includes(to)) throw new Error("Choose public or private."); await R.setVisibility(await R.project(id(c)), to, s(c, "confirm"), who(c)); return `It’s ${to} now.`; }));
app.post(`${RP}/archive`, act(tab("settings"), async c => { const on = s(c, "on") === "1"; await R.setArchived(await R.project(id(c)), on, s(c, "confirm"), who(c)); return on ? "Archived." : "It’s active again."; }));

app.get(`${ADMIN}/projects/:id`, async c => { const p = await byId(id(c)); return p ? html(c, <V.ProjectEdit x={x(c)} p={p} />) : back(c, `${ADMIN}/projects`, { err: "That project no longer exists." }); });
app.get(`${ADMIN}/projects/:id/preview`, async c => { const p = await byId(id(c)); return p ? html(c, <ProjectPage p={p} />) : back(c, `${ADMIN}/projects`); });
app.post(`${ADMIN}/projects/:id/approve`, act(proj, async c => { await approve(id(c), who(c)); return "It’s live."; }));
app.post(`${ADMIN}/projects/:id/unpublish`, act(proj, async c => { await unpublish(id(c), who(c)); return "Taken off the public site."; }));
app.post(`${ADMIN}/projects/:id/draft`, act(proj, async c => { await draftPage(id(c), s(c, "note")); return "The draft is ready to review."; }));
app.post(`${ADMIN}/projects/:id/draft/apply`, act(proj, async c => { const p = await byId(id(c)); if (!p?.draft) throw new Error("There’s no draft to use."); await run("UPDATE projects SET content=?, draft=NULL, updated_at=? WHERE id=?", JSON.stringify({ ...p.content, ...p.draft }), now(), p.id); await log(who(c), `Used an AI draft for ${p.title}`); return "The draft is now the page text."; }));
app.post(`${ADMIN}/projects/:id/draft/discard`, act(proj, async c => { await run("UPDATE projects SET draft=NULL WHERE id=?", id(c)); return "Draft discarded."; }));
app.post(`${ADMIN}/projects/:id/art`, act(proj, async c => {
  const p = await byId(id(c)); if (!p) throw new Error("That project no longer exists.");
  const files = [c.get("form").art ?? []].flat().filter((f: unknown): f is File => f instanceof File && f.size > 0); if (!files.length) throw new Error("Choose at least one image.");
  const n = await art.add(p, files); await log(who(c), `Added ${n} ${n === 1 ? "image" : "images"} to ${p.title}`); return n === 1 ? "Image added." : `${n} images added.`;
}));
app.post(`${ADMIN}/projects/:id/art/:f`, act(proj, async c => { const p = await byId(id(c)); if (!p) throw new Error("That project no longer exists."); const what = s(c, "do"); await art.change(p, c.req.param("f")!, what, s(c, "alt")); return what === "remove" ? "Image removed." : what === "first" ? "That’s the main image now." : "Saved."; }));
app.post(`${ADMIN}/projects/:id`, act(proj, async c => {
  const pairs = (k: string) => s(c, k).split("\n").map(l => { const i = l.indexOf("|"); return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] as const : null; }).filter(p => p !== null);
  const bad = ["features", "faq"].find(k => s(c, k).split("\n").some(l => l.trim() && !l.includes("|")));
  if (bad) throw new Error(`Every line under ${bad === "faq" ? "Questions" : "Features"} needs a | between its two parts. Nothing was saved.`);
  const dl = s(c, "download_url"); if (dl && !/^https:\/\//.test(dl)) throw new Error("The download link must start with https://. Nothing was saved.");
  const content = cleanContent({ title: s(c, "title"), tagline: s(c, "tagline"), summary: s(c, "summary"), seoTitle: s(c, "seoTitle"), seoDescription: s(c, "seoDescription"), platforms: s(c, "platforms"), requirements: s(c, "requirements"), category: s(c, "category"), features: pairs("features").map(([title, text]) => ({ title, text })), faq: pairs("faq").map(([q, a]) => ({ q, a })), steps: s(c, "steps").split("\n").filter(l => l.trim()) });
  for (const k of Object.keys(content) as (keyof typeof content)[]) if (content[k] === "") delete content[k];
  await run("UPDATE projects SET content=?, audience=?, rank=?, glyph=?, download_url=?, updated_at=? WHERE id=?", JSON.stringify(content), Object.hasOwn(AUDIENCES, s(c, "audience")) ? s(c, "audience") : "", Math.max(1, Number(s(c, "rank")) || 100), Object.hasOwn(GLYPHS, s(c, "glyph")) ? s(c, "glyph") : "", dl || null, now(), id(c));
  return "Saved.";
}));

/* Issues from every repo */
app.get(`${ADMIN}/issues`, c => html(c, <Issues x={x(c)} f={I.filterFrom(k => c.req.query(k))} />));
app.post(`${ADMIN}/issues/sync`, act(`${ADMIN}/issues`, async c => (await syncGitHub(who(c))) + "."));
app.post(`${ADMIN}/issues/sort`, act(`${ADMIN}/issues`, async () => { const n = await I.sortNew(); return n ? `Sorted ${n}. Change any you disagree with.` : "Nothing to sort."; }));
app.post(`${ADMIN}/issues/bulk`, async c => {
  const q = new URLSearchParams(s(c, "from")); q.delete("ok"); q.delete("err"); const ids = [c.get("form").id ?? []].flat().map(Number).filter(Number.isInteger);
  try { q.set("ok", await I.bulk(ids, s(c, "what"), who(c))); } catch (e) { q.set("err", errorText(e)); } return c.redirect(`${ADMIN}/issues?${q}`, 303);
});
app.get(`${ADMIN}/issues/new`, c => html(c, <NewIssue x={x(c)} repo={Number(c.req.query("repo")) || 0} />));
app.post(`${ADMIN}/issues/new`, async c => {
  const v = Object.fromEntries(["repo", "title", "body", "labels", "kind", "priority"].map(k => [k, s(c, k)])) as Record<string, string>;
  try { const n = await I.create(Number(v.repo), { title: v.title!, body: v.body!, labels: v.labels!, kind: v.kind!, priority: Number(v.priority) || 0 }, who(c)); return back(c, `${ADMIN}/issues/${n}`, { ok: "Created on GitHub." }); }
  catch (e) { return html(c, <NewIssue x={{ ...x(c), err: errorText(e) }} repo={Number(v.repo) || 0} v={v} />, 400); } // keep what was typed
});
const issuePage = async (c: Context<Env>, over: Partial<V.Ctx> = {}, draft?: string) => {
  const i = await I.issueById(id(c)); if (!i) return back(c, `${ADMIN}/issues`, { err: "That issue is no longer here." }); let talk: I.Comment[] = [], trouble: string | undefined;
  try { talk = await I.thread(i); } catch (e) { trouble = errorText(e); } return html(c, <IssueView x={{ ...x(c), ...over }} i={i} talk={talk} trouble={trouble} draft={draft} pr={await R.pull(i.id).catch(() => null)} />, over.err ? 400 : 200);
};
const issue = (c: Context<Env>) => `${ADMIN}/issues/${id(c)}`;
app.get(`${ADMIN}/issues/:id{[0-9]+}`, c => issuePage(c));
app.post(`${ADMIN}/issues/:id{[0-9]+}/reply`, async c => {
  let sent = false; try { await I.comment(id(c), s(c, "text"), who(c)); sent = true; if (s(c, "do") === "completed") await I.setState(id(c), "completed", who(c)); return back(c, issue(c), { ok: "Reply posted." }); }
  catch (e) { return sent ? back(c, issue(c), { err: `Your reply was posted, but the issue didn’t close. ${errorText(e)}` }) : issuePage(c, { err: errorText(e) }, s(c, "text")); }
});
app.post(`${ADMIN}/issues/:id{[0-9]+}/track`, act(issue, async c => { await I.track(id(c), { kind: s(c, "kind") || undefined, priority: Number(s(c, "priority")), stage: s(c, "stage"), note: s(c, "note") }); return "Saved."; }));
app.post(`${ADMIN}/issues/:id{[0-9]+}/edit`, act(issue, async c => { await I.edit(id(c), { title: s(c, "title"), labels: s(c, "labels"), assignees: s(c, "assignees") }, who(c)); return "Saved to GitHub."; }));
app.post(`${ADMIN}/issues/:id{[0-9]+}/state`, act(issue, async c => { const how = s(c, "how"); await I.setState(id(c), how, who(c)); return how === "open" ? "Reopened on GitHub." : "Closed on GitHub."; }));
app.post(`${ADMIN}/issues/:id{[0-9]+}/merge`, act(issue, async c => { await R.merge(id(c), s(c, "sha"), s(c, "how"), who(c)); return "Merged."; }));
app.post(`${ADMIN}/issues/:id{[0-9]+}/advise`, act(issue, async c => { await I.advise(id(c)); return "ChatGPT has read it. The suggested reply is in the box, not posted."; }));

app.get(`${ADMIN}/posts`, c => html(c, <V.Posts x={x(c)} />));
const due = (v: string) => { if (!v) return null; const d = new Date(v); if (isNaN(+d)) throw new Error("That date isn’t valid."); return d.toISOString(); };
app.post(`${ADMIN}/posts`, act(`${ADMIN}/posts`, async c => {
  const chosen = [c.get("form").channel ?? []].flat().map(Number), p = s(c, "project") ? (await byId(Number(s(c, "project")))) : null, ai = s(c, "how") === "ai", text = s(c, "body"), when = due(s(c, "due"));
  if (!chosen.length) throw new Error("Choose at least one account.");
  if (!ai && !text) throw new Error("Write something first.");
  if (p && !isLive(p)) throw new Error("Approve that project before posting about it.");
  const made: [number, string][] = [];
  for (const ch of (await all("SELECT * FROM channels WHERE enabled=1")).filter(q => chosen.includes(q.id))) { const pl = platform(ch.platform); made.push([ch.id, ai ? await writePost(p ?? null, pl.name, pl.limit, text) : text]); }
  // AI text always lands as a draft, so a person reads it before it's scheduled.
  for (const [ch, body] of made) await run("INSERT INTO posts(project_id,channel_id,body,link,status,due_at,source,created_at) VALUES(?,?,?,?,?,?,?,?)", p?.id ?? null, ch, body, p ? `${BASE_URL}/projects/${p.slug}` : BASE_URL, when && !ai ? "scheduled" : "draft", when, ai ? "ai" : "manual", now());
  return ai ? "Drafts are ready to review." : when ? "Scheduled." : "Saved as a draft.";
}));
app.post(`${ADMIN}/posts/:id`, act(`${ADMIN}/posts`, async c => {
  const p = await one("SELECT p.*, c.platform FROM posts p JOIN channels c ON c.id=p.channel_id WHERE p.id=?", id(c)), what = s(c, "do");
  if (!p || !["draft", "failed", "check", "scheduled"].includes(p.status)) throw new Error("That post has already been sent.");
  if (what === "delete") { await run("DELETE FROM posts WHERE id=?", p.id); return "Deleted."; }
  const body = s(c, "body"), pl = platform(p.platform), room = pl.linkSeparate || !p.link ? pl.limit : pl.limit - p.link.length - 2;
  if (!body) throw new Error("The post is empty."); if (body.length > room) throw new Error(`${pl.name} allows ${room} characters here. This is ${body.length}.`);
  const when = due(s(c, `due${p.id}`));
  if (what === "now") { await run("UPDATE posts SET body=?, status='approved', tries=0, error=NULL WHERE id=?", body, p.id); await bot.publishPost(p.id); const r = (await one("SELECT status,error FROM posts WHERE id=?", p.id))!; if (r.status !== "posted") throw new Error(r.error ?? "It wasn’t sent."); return "Posted."; }
  await run("UPDATE posts SET body=?, due_at=?, status=?, tries=0, error=NULL WHERE id=?", body, when, when ? "scheduled" : "draft", p.id);
  return when ? "Scheduled." : "Saved as a draft.";
}));

app.get(`${ADMIN}/inbox`, c => html(c, <V.Inbox x={x(c)} />));
app.post(`${ADMIN}/inbox/check`, act(`${ADMIN}/inbox`, async () => { for (const ch of (await all("SELECT * FROM channels WHERE enabled=1"))) await bot.pollChannel(ch); const bad = await one("SELECT platform,status FROM channels WHERE status<>'' AND enabled=1"); if (bad) throw new Error(bad.status); return "Checked every account."; }));
app.post(`${ADMIN}/inbox/:id`, act(`${ADMIN}/inbox`, async c => {
  const what = s(c, "do");
  if (what === "ignore") { await run("UPDATE inbox SET status='ignored' WHERE id=? AND status IN ('waiting','new')", id(c)); return "Ignored."; }
  if (what === "suggest") { await bot.triage(id(c), true); return "Here’s a suggestion."; }
  await bot.sendReply(id(c), s(c, "reply")); return "Reply sent.";
}));
app.post(`${ADMIN}/rules`, act(`${ADMIN}/inbox`, async c => { const a = s(c, "action"), t = s(c, "text"); if (!["reply", "guide", "hold", "ignore"].includes(a) || !s(c, "words")) throw new Error("Fill in the words to look for."); if ((a === "reply" || a === "guide") && !t) throw new Error("Write the text for this rule."); await run("INSERT INTO rules(channel_id,words,action,text,created_at) VALUES(?,?,?,?,?)", Number(s(c, "channel")) || null, s(c, "words"), a, t, now()); return "Rule added."; }));
app.post(`${ADMIN}/rules/:id/delete`, act(`${ADMIN}/inbox`, async c => { await run("DELETE FROM rules WHERE id=?", id(c)); return "Rule deleted."; }));

/* YouTube. A page that asks YouTube for the latest still opens, with the reason, when it can't. */
const YR = `${ADMIN}/youtube`, YC = `${YR}/:id{[0-9]+}`, yt = (c: Context<Env>) => `${YR}/${id(c)}`, vid = (c: Context<Env>) => c.req.param("vid")!;
app.get(YR, c => html(c, <YV.YtHome x={x(c)} />));
app.get(`${YR}/setup`, c => html(c, <YV.YtSetup x={x(c)} />));
const saved = async (c: Context<Env>) => { await log(who(c), "Set up the Google app for YouTube"); return "Saved. Now add a channel."; };
app.post(`${YR}/setup/file`, async c => { try { const f = c.get("form").file; if (!(f instanceof File) || f.size > 20_000) throw new Error("Choose the file you downloaded from Google."); await Y.saveClientFile(await f.text()); return back(c, YR, { ok: await saved(c) }); } catch (e) { return back(c, `${YR}/setup`, { err: errorText(e) }); } });
app.post(`${YR}/setup/type`, async c => { try { await Y.saveClient(s(c, "yt_client"), s(c, "yt_secret")); return back(c, YR, { ok: await saved(c) }); } catch (e) { return back(c, `${YR}/setup`, { err: errorText(e) }); } });
app.get(`${YR}/limit`, c => html(c, <YV.YtLimit x={x(c)} />));
app.post(`${YR}/limit`, act(`${YR}/limit`, async c => { await Y.saveLimits({ units: s(c, "units"), keep: s(c, "keep"), uploads: s(c, "uploads"), minutes: s(c, "minutes") }); await log(who(c), "Changed the YouTube limits"); return "Saved."; }));
app.get(`${YR}/connect`, c => {
  if (!Y.clientReady() || !Y.canSignIn) return c.redirect(`${YR}/setup`);
  const { state, url } = Y.begin(c.get("s").admin.id);
  c.header("set-cookie", `hub_yt=${state}; HttpOnly; SameSite=Lax; Path=${Y.CALLBACK}; Max-Age=600${SECURE ? "; Secure" : ""}`, { append: true });
  return c.redirect(url);
});
app.get(Y.CALLBACK, async c => {
  const q = new URL(c.req.url).searchParams, me = await auth.session(c), state = q.get("state");
  if (!me) return lost(c);
  try {
    if (!state || !(c.req.header("cookie") ?? "").split(/;\s*/).includes(`hub_yt=${state}`)) throw new Error("That sign-in expired. Start again.");
    const { id, name } = await Y.finish(q, me.admin.id); await log(me.admin.email, `Connected YouTube (${name})`);
    const [, trouble] = await tried(() => Y.refresh(id, { every: true }));
    return back(c, `${YR}/${id}`, trouble ? { ok: `${name} is connected.`, err: `Its videos didn’t load: ${trouble}` } : { ok: `${name} is connected.` });
  } catch (e) { return back(c, YR, { err: errorText(e) }); }
});
const chan = (fn: (c: Context<Env>, ch: Row) => any) => async (c: Context<Env>) => { let ch; try { ch = await Y.full(id(c)); } catch (e) { return back(c, YR, { err: errorText(e) }); } return fn(c, ch); };
const clip = (c: Context<Env>): Y.Details => ({ title: s(c, "title"), description: s(c, "description"), tags: s(c, "tags"), category: s(c, "category"), privacy: s(c, "privacy"), publishAt: s(c, "publishAt"), kids: s(c, "kids") === "1", synthetic: s(c, "synthetic") === "1" });
const did = async (c: Context<Env>, what: string) => { await log(who(c), `YouTube, ${(await Y.channel(id(c))).label}: ${what}`); return `${what}.`; };
app.get(YC, chan((c, ch) => html(c, <YV.YtVideos x={x(c)} c={ch} />)));
app.post(`${YC}/refresh`, act(yt, async c => { await Y.refresh(id(c), { every: true }); return "Up to date."; }));
app.get(`${YC}/upload`, chan((c, ch) => html(c, <YV.YtUpload x={x(c)} c={ch} />)));
const reply = (fn: (c: Context<Env>) => Promise<any>) => async (c: Context<Env>) => { try { return c.json(await fn(c)); } catch (e) { return c.json({ err: errorText(e), again: (e as any)?.retry === true }, 400); } };
app.post(`${YC}/upload`, reply(async c => { const r = await Y.startUpload(id(c), clip(c), Number(s(c, "size")), s(c, "type")); await did(c, `Started uploading “${s(c, "title")}”`); return r; }));
app.post(`${YC}/upload/piece`, reply(c => { const f = c.get("form").piece; return Y.sendPiece(id(c), s(c, "key"), Number(s(c, "from")), f instanceof File ? f : undefined); }));
app.get(`${YC}/video/:vid`, chan(async (c, ch) => { const [v, trouble] = await tried(() => Y.video(ch.id, vid(c))); return v ? html(c, <YV.YtVideo x={x(c)} c={ch} v={v} />) : back(c, yt(c), { err: trouble! }); }));
const onVideo = (c: Context<Env>) => `${yt(c)}/video/${encodeURIComponent(vid(c))}`;
app.post(`${YC}/video/:vid`, act(onVideo, async c => { await Y.saveVideo(id(c), vid(c), clip(c)); return did(c, `Saved “${s(c, "title")}”`); }));
app.post(`${YC}/video/:vid/thumbnail`, act(onVideo, async c => { const f = c.get("form").file; if (!(f instanceof File) || !f.size) throw new Error("Choose a picture."); await Y.setThumbnail(id(c), vid(c), f); return did(c, "Changed a thumbnail"); }));
app.post(`${YC}/video/:vid/playlist`, act(onVideo, async c => { await Y.addToPlaylist(id(c), s(c, "list"), vid(c)); return "Added to the playlist."; }));
app.post(`${YC}/video/:vid/delete`, async c => { try { await Y.deleteVideo(id(c), vid(c)); return back(c, yt(c), { ok: await did(c, "Deleted a video") }); } catch (e) { return back(c, onVideo(c), { err: errorText(e) }); } });
app.get(`${YC}/playlists`, chan((c, ch) => html(c, <YV.YtPlaylists x={x(c)} c={ch} />)));
const lists = (c: Context<Env>) => `${yt(c)}/playlists`, onList = (c: Context<Env>) => `${lists(c)}/${encodeURIComponent(c.req.param("list")!)}`, listForm = (c: Context<Env>) => ({ title: s(c, "title"), description: s(c, "description"), privacy: s(c, "privacy") });
app.post(`${YC}/playlists`, act(lists, async c => { await Y.savePlaylist(id(c), null, listForm(c)); return did(c, `Created the playlist “${s(c, "title")}”`); }));
app.get(`${YC}/playlists/:list`, chan(async (c, ch) => { const p = Y.playlistsOf(ch).find(l => l.id === c.req.param("list")); if (!p) return back(c, lists(c), { err: "That playlist isn’t there any more." }); const [items, trouble] = await tried(() => Y.playlistItems(ch.id, p.id)); return html(c, <YV.YtPlaylist x={x(c)} c={ch} p={p} items={items ?? []} trouble={trouble} />); }));
app.post(`${YC}/playlists/:list`, async c => { const gone = s(c, "do") === "delete"; try { if (gone) await Y.deletePlaylist(id(c), c.req.param("list")!); else await Y.savePlaylist(id(c), c.req.param("list")!, listForm(c)); return back(c, gone ? lists(c) : onList(c), { ok: await did(c, gone ? "Deleted a playlist" : "Saved a playlist") }); } catch (e) { return back(c, onList(c), { err: errorText(e) }); } });
app.post(`${YC}/playlists/:list/add`, act(onList, async c => { await Y.addToPlaylist(id(c), c.req.param("list")!, s(c, "video")); return "Added."; }));
app.post(`${YC}/playlists/:list/remove`, act(onList, async c => { await Y.removeFromPlaylist(id(c), c.req.param("list")!, s(c, "item")); return "Removed."; }));
app.get(`${YC}/comments`, chan(async (c, ch) => { const held = c.req.query("show") === "held", [list, trouble] = await tried(() => Y.comments(ch.id, held)); return html(c, <YV.YtComments x={x(c)} c={ch} held={held} list={list ?? []} trouble={trouble} />); }));
app.post(`${YC}/comments`, async c => {
  const held = c.req.query("show") === "held", what = s(c, "do"), m = s(c, "id"), to = (msg: { ok?: string; err?: string }) => c.redirect(`${yt(c)}/comments?${new URLSearchParams({ ...(held ? { show: "held" } : {}), ...msg })}`, 303);
  try {
    if (what === "publish" || what === "hide") { await Y.moderate(id(c), m, what === "hide" ? "rejected" : "published"); if (what === "hide") await run("UPDATE inbox SET status='ignored', reason='Hidden on YouTube' WHERE channel_id=? AND remote_id=? AND status IN ('new','waiting')", id(c), m); return to({ ok: what === "hide" ? "Hidden. YouTube can take a moment to show it." : "Approved." }); }
    // The same comment may be waiting in the inbox. Answering it there too would post twice.
    const row = await one("SELECT id,status FROM inbox WHERE channel_id=? AND remote_id=?", id(c), m);
    if (row && row.status !== "replied") await bot.sendReply(row.id, s(c, "text")); else await Y.answer(id(c), m, s(c, "text"));
    return to({ ok: "Reply sent." });
  } catch (e) { return to({ err: errorText(e) }); }
});
app.get(`${YC}/settings`, chan((c, ch) => html(c, <YV.YtChannel x={x(c)} c={ch} />)));
app.post(`${YC}/settings`, act(c => `${yt(c)}/settings`, async c => { const mode = s(c, "reply_mode"); await Y.channel(id(c)); await run("UPDATE channels SET reply_mode=?, daily_replies=?, enabled=? WHERE id=?", ["off", "draft", "auto"].includes(mode) ? mode : "draft", Math.max(0, Math.min(190, Math.floor(Number(s(c, "daily_replies"))) || 0)), +(s(c, "enabled") === "1"), id(c)); return "Saved."; }));
app.post(`${YC}/about`, act(c => `${yt(c)}/settings`, async c => { await Y.saveAbout(id(c), { description: s(c, "description"), keywords: s(c, "keywords"), country: s(c, "country") }); return did(c, "Saved the channel description"); }));
app.post(`${YC}/disconnect`, act(YR, async c => { const { label } = await Y.channel(id(c)); await Y.disconnect(id(c)); await log(who(c), `Disconnected YouTube (${label})`); return `${label} is disconnected.`; }));

app.get(`${ADMIN}/channels`, c => html(c, <V.Channels x={x(c)} />));
app.post(`${ADMIN}/channels/connect/:platform`, act(`${ADMIN}/channels`, async c => { const p = platform(c.req.param("platform")!); const label = await bot.connectChannel(p.id, Object.fromEntries(p.fields.map(f => [f.key, s(c, f.key)]))); await log(who(c), `Connected ${p.name} (${label})`); return `${p.name} is connected as ${label}.`; }));
app.post(`${ADMIN}/channels/:id`, act(`${ADMIN}/channels`, async c => {
  const ch = await one("SELECT * FROM channels WHERE id=?", id(c)); if (!ch) throw new Error("That account was already removed.");
  if (s(c, "do") === "delete") { await run("DELETE FROM channels WHERE id=?", ch.id); await log(who(c), `Removed ${ch.platform} (${ch.label})`); return "Account removed."; }
  const mode = s(c, "reply_mode");
  await run("UPDATE channels SET reply_mode=?, daily_replies=?, auto_release=?, enabled=?, x_ai_ok=? WHERE id=?", ["off", "draft", "auto"].includes(mode) ? mode : ch.reply_mode, Math.max(0, Math.min(500, Number(s(c, "daily_replies") || ch.daily_replies))), +(s(c, "auto_release") === "1"), +(s(c, "enabled") === "1"), +(s(c, "x_ai_ok") === "1"), ch.id);
  return "Saved.";
}));

app.get(`${ADMIN}/seo`, c => html(c, <V.Search x={x(c)} />));
app.post(`${ADMIN}/seo`, act(`${ADMIN}/seo`, async c => { for (const k of ["google_verify", "bing_verify"]) await setSetting(k, (/content="([^"]+)"/.exec(s(c, k))?.[1] ?? s(c, k)).slice(0, 200)); return "Saved."; }));
app.post(`${ADMIN}/seo/ping`, act(`${ADMIN}/seo`, async () => {
  if (!SECURE) throw new Error("This works once the site is live on https.");
  if (!setting("indexnow")) await setSetting("indexnow", crypto.randomUUID().replaceAll("-", ""));
  const res = await fetch("https://api.indexnow.org/indexnow", { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json" }, body: JSON.stringify({ host: new URL(BASE_URL).host, key: setting("indexnow"), urlList: [`${BASE_URL}/`, `${BASE_URL}/projects`, ...(await live()).map(p => `${BASE_URL}/projects/${p.slug}`)] }) });
  if (!res.ok) throw new Error(`IndexNow answered ${res.status}.`);
  return "Sent to Bing and the other IndexNow search engines. Google reads the sitemap instead.";
}));
app.get(`${ADMIN}/news`, async c => { await news.ensureFeeds(); return html(c, <V.News x={x(c)} />); });
app.post(`${ADMIN}/news/find`, act(`${ADMIN}/news`, async () => { const n = await news.readFeeds(), made = await news.writeNews(2); return made ? `Drafted ${made} ${made === 1 ? "story" : "stories"}.` : n ? "New items came in, but nothing worth a story." : "Nothing new since last time."; }));
app.post(`${ADMIN}/news/feeds`, act(`${ADMIN}/news`, async c => { const url = s(c, "url"), name = s(c, "name"); if (!name || !/^https:\/\/[^\s]+$/.test(url)) throw new Error("Give the source a name and an https feed address."); await run("INSERT INTO feeds(name,url) VALUES(?,?) ON CONFLICT DO NOTHING", name, url); return `${name} added.`; }));
app.post(`${ADMIN}/news/feeds/:id`, act(`${ADMIN}/news`, async c => { if (s(c, "do") === "delete") { await run("DELETE FROM feeds WHERE id=?", id(c)); return "Source removed."; } await run("UPDATE feeds SET enabled=1-enabled WHERE id=?", id(c)); return "Saved."; }));
app.post(`${ADMIN}/news/new`, act(`${ADMIN}/news`, async c => { if (!s(c, "title") || !s(c, "body")) throw new Error("A story needs a headline and some text."); await news.saveArticle({ title: s(c, "title"), dek: s(c, "dek"), body: s(c, "body"), why: "", topic: "Tools", sources: [] }, "draft"); return "Saved as a draft."; }));
app.get(`${ADMIN}/news/:id/preview`, async c => { const a = await news.articleById(id(c)); return a ? html(c, <ArticlePage a={a} preview />) : back(c, `${ADMIN}/news`); });
app.post(`${ADMIN}/news/:id`, act(`${ADMIN}/news`, async c => {
  const a = await news.articleById(id(c)), what = s(c, "do"); if (!a) throw new Error("That story was already deleted.");
  if (what === "delete") { await run("DELETE FROM articles WHERE id=?", a.id); return "Deleted."; } if (what === "hide") { await run("UPDATE articles SET status='draft', updated_at=? WHERE id=?", now(), a.id); return "Taken off the site."; }
  if (!s(c, "title") || !s(c, "body")) throw new Error("A story needs a headline and some text."); const topic = news.TOPICS.includes(s(c, "topic")) ? s(c, "topic") : a.topic, live = what === "publish" || a.status === "live";
  await run("UPDATE articles SET title=?, dek=?, body=?, why=?, topic=?, status=?, automatic=0, published_at=coalesce(published_at,?), updated_at=? WHERE id=?", s(c, "title"), s(c, "dek"), s(c, "body").replace(/\r/g, ""), s(c, "why"), topic, live ? "live" : "draft", live ? now() : null, now(), a.id);
  if (what === "publish") await log(who(c), `Published the story: ${s(c, "title")}`); return what === "publish" ? "It’s live." : "Saved.";
}));
app.get(`${ADMIN}/activity`, c => html(c, <V.Activity x={x(c)} />));

app.get(`${ADMIN}/settings`, async c => { if (!getSecret("github_hook")) await setSecret("github_hook", token(24)); return html(c, <V.Settings x={x(c)} />); });
app.get(`${ADMIN}/chatgpt/link`, c => begin(c, "link", c.get("s").admin.id));
app.post(`${ADMIN}/chatgpt/paste`, act(`${ADMIN}/settings`, async c => {
  const q = gpt.pastedReply(s(c, "address")); if (!q) throw new Error("That isn’t the address from the end of the sign-in. It starts with http://127.0.0.1 and has “code=” in it.");
  const state = q.get("state")!, a = attempts.get(state);
  if (!a || a.purpose !== "link" || a.adminId !== c.get("s").admin.id) throw new Error("That sign-in expired. Start again.");
  attempts.delete(state); return keepGpt(c.get("s"), await gpt.finishAuth(a, q, await gpt.hostId()));
}));
app.post(`${ADMIN}/chatgpt/upload`, act(`${ADMIN}/settings`, async c => {
  const f = [c.get("form").file].flat()[0]; if (!(f instanceof File) || !f.size) throw new Error("Choose your chatgpt.json first.");
  if (f.size > 100_000) throw new Error("That isn’t a chatgpt.json made by the connect command.");
  return keepGpt(c.get("s"), await gpt.readFile(await f.text()));
}));
app.post(`${ADMIN}/chatgpt/disconnect`, act(`${ADMIN}/settings`, async c => { await gpt.disconnect(); await log(who(c), "Disconnected ChatGPT"); return "ChatGPT is disconnected."; }));
const keep = async (c: Context<Env>, k: string, looks: RegExp, hint: string) => { const v = s(c, k); if (v && v !== "-" && !looks.test(v)) throw new Error(`${hint} Nothing was saved.`); if (v) await setSecret(k, v === "-" ? "" : v); };
app.post(`${ADMIN}/settings/key`, act(`${ADMIN}/settings`, async c => { await keep(c, "openai_key", /^sk-\S+$/, "An OpenAI API key starts with sk-. Your browser may have filled in something else."); return "Saved."; }));
app.get(`${ADMIN}/ai`, async c => html(c, <AiSettings x={x(c)} models={gpt.aiReady() ? await gpt.listModels().catch(() => []) : []} />));
app.post(`${ADMIN}/ai`, act(`${ADMIN}/ai`, async c => { await saveJobs(c.get("form")); await log(who(c), "Changed the AI settings"); return "Saved."; }));
app.post(`${ADMIN}/settings/github`, act(`${ADMIN}/settings`, async c => { await keep(c, "github_token", /^(gh[a-z]_|github_pat_)\S+$|^[a-f0-9]{40}$/, "A GitHub token starts with github_pat_ or ghp_. Your browser may have filled in something else."); if (["15", "30", "60", "360"].includes(s(c, "sync_minutes"))) await setSetting("sync_minutes", s(c, "sync_minutes")); return "Saved. Use Sync GitHub now on the Projects page to load your repos."; }));
app.post(`${ADMIN}/settings/social`, act(`${ADMIN}/settings#social`, async c => { await saveSocial(k => s(c, k)); await log(who(c), "Changed the social links"); return "Saved. The footer shows them now."; }));
app.post(`${ADMIN}/settings/password`, async c => { try { await auth.changePassword(c.get("s").admin.id, s(c, "current"), s(c, "next")); return back(c, `${ADMIN}/login`, { err: "Password changed. Sign in with the new one." }); } catch (e) { return back(c, `${ADMIN}/settings`, { err: errorText(e) }); } });

app.notFound(lost);
app.onError((e, c) => { console.error(e); return c.text("Something broke on our side. Try again.", 500); });
