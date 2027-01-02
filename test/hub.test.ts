// Runs on SQLite. Set DATABASE_URL to an empty Postgres database to run the same tests there.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeYouTube } from "./fake-youtube.ts";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

/* One fake internet: GitHub, OpenAI and a Mastodon server, all on this machine. */
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const git = { on: false, sha: "s1", calls: [] as any[] }; let issues: any[] = [], wrote: any[] = [], denied = false, repos: any[] = [], answer: any = {}, nonce = "", scope = "openid chatgpt.tokens.use.direct", posts: any[] = [], mentions: any[] = [], failNext: "" | "500" = "", refreshes = 0, lastAsk: any, tokenForm: any, badRefresh = false, feed = "";
const tube = new FakeYouTube();
let talks: any[] | null = [], talkAsks: any[] = [];
const fake: any = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req): Promise<Response> {
  const u = new URL(req.url), p = u.pathname; if (p.startsWith("/yt/")) return tube.answer(req, u);
  if (p === "/users/OpenReleaseGit/repos" || p === "/user/repos") return Response.json(repos);
  if (p.endsWith("/readme") && !git.on) return new Response("# Hi\n[get](https://github.com/OpenReleaseGit/Alpha/raw/main/Alpha.exe)\n<script>alert(1)</script><img src=x onerror=alert(1)>");
  const rp = /^\/repos\/OpenReleaseGit\/(\w+)(\/.*)?$/.exec(p);
  if (rp && git.on) {
    const q = rp[2] ?? "", b = req.method === "GET" || req.method === "DELETE" ? null : await req.json() as any; if (req.method !== "GET") git.calls.push([req.method, q, b]);
    if (q === "/readme") return Response.json({ path: "README.md", sha: git.sha, content: Buffer.from("# Alpha\n").toString("base64") });
    if (q === "/git/ref/heads/main") return Response.json({ object: { sha: "h" } }); if (q === "/git/commits/h") return Response.json({ tree: { sha: "t" } });
    if (/^\/git\/(blobs|trees|commits|refs)$/.test(q)) return Response.json({ sha: `new${q.replaceAll("/", "-")}` }, { status: 201 }); if (q === "/git/refs/heads/main") return Response.json({}); if (q === "/pulls") return Response.json({ html_url: "https://github.com/pr/1" }, { status: 201 });
    if (q === "" && req.method === "PATCH") return Response.json({ ...repos.find(r => r.name === rp[1]), ...b }); if (q === "/topics") return Response.json({ names: b.names });
    if (q.startsWith("/contents/") && b) return b.sha === "stale" ? Response.json({ message: "is at x but expected y" }, { status: 409 }) : Response.json({}); if (q === "/pulls/503/merge") return b.sha === "a".repeat(40) ? Response.json({ merged: true }) : Response.json({ message: "Head branch was modified" }, { status: 409 });
  }
  const im = /^\/repos\/OpenReleaseGit\/(\w+)\/issues(?:\/(\d+))?(\/comments)?$/.exec(p);
  if (im) {
    const mine = issues.filter(i => i.repo === im[1]), hit = mine.find(i => i.number === Number(im[2]));
    if (req.method !== "GET") { if (denied) return Response.json({ message: "Resource not accessible by personal access token" }, { status: 403, headers: { "x-ratelimit-remaining": "4000" } }); const b = await req.json() as any; wrote.push([req.method, p, b, req.headers.get("authorization")]); if (im[3]) return Response.json({ id: 1 }, { status: 201 }); if (hit) { Object.assign(hit, b); return Response.json(hit); } const made = issue(900 + issues.length, im[1]!, b.title); issues.push(made); return Response.json(made, { status: 201 }); }
    if (im[3]) return Response.json([{ user: { login: "bob" }, body: "me too <script>alert(2)</script>", created_at: "2026-01-02T00:00:00Z", author_association: "NONE" }]);
    if (im[2]) return hit ? Response.json(hit) : new Response("gone", { status: 410 }); return Response.json(mine.filter(i => i.state === u.searchParams.get("state")));
  }
  if (p.endsWith("/releases")) return Response.json([{ tag_name: "v1", name: "v1", body: "first", published_at: new Date().toISOString(), html_url: "https://github.com/x", assets: [] }, ...(repos[0]?.extra ? [{ tag_name: "v2", name: "v2", body: "second", published_at: new Date().toISOString(), html_url: "https://github.com/y", assets: [] }] : [])]);
  if (p === "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
  if (p === "/api/accounts/oauth/token") {
    tokenForm = Object.fromEntries(await req.formData());
    if (tokenForm.grant_type === "refresh_token") { refreshes++; if (badRefresh) return Response.json({ error: "invalid_grant" }, { status: 400 }); return Response.json({ access_token: "at2", refresh_token: "rt2", expires_in: 3600 }); }
    const id_token: string = await new SignJWT({ nonce, email: "a@b.co" }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(`http://127.0.0.1:${fake.port}`).setAudience("oaiapp_1").setSubject("user-1").setExpirationTime("1h").sign(privateKey);
    return Response.json({ access_token: "at1", refresh_token: "rt1", id_token, scope, expires_in: 3600 });
  }
  if (p === "/graphql") { const v = (await req.json() as any).variables; talkAsks.push(v); return Response.json(talks ? { data: { repository: { discussions: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: talks } } } } : { data: { repository: { discussions: null } }, errors: [{ type: "FORBIDDEN", message: "Resource not accessible by personal access token" }] }); }
  if (p === "/feed") return new Response(feed);
  if (p === "/v1/models") return Response.json({ models: [{ slug: "hidden", visibility: "hide" }, { slug: "gpt-x", visibility: "list", display_name: "X" }] });
  if (p === "/v1/responses") { lastAsk = { body: await req.json(), auth: req.headers.get("authorization") }; return new Response(`event: a\ndata: ${JSON.stringify({ type: "response.output_text.delta", delta: JSON.stringify(answer) })}\n\nevent: b\ndata: {"type":"response.completed"}\n\n`); }
  if (p === "/api/v1/accounts/verify_credentials") return Response.json({ acct: "openrelease" });
  if (p === "/api/v1/notifications") return Response.json(mentions);
  if (p === "/api/v1/statuses") { if (failNext === "500") { failNext = ""; return new Response("oops", { status: 502 }); } const b = await req.json(); posts.push(b); return Response.json({ id: String(posts.length), url: "https://m.example/1" }); }
  return new Response("no", { status: 404 });
} });
const base = `http://127.0.0.1:${fake.port}`;
Object.assign(process.env, { DATA_DIR: mkdtempSync(join(tmpdir(), "hub-")), GITHUB_API: base, OPENAI_ISSUER: base, OPENAI_API: `${base}/v1`, YOUTUBE_API: `${base}/yt/v3`, YOUTUBE_UPLOAD: `${base}/yt/up`, GOOGLE_TOKEN: `${base}/yt/token`, GOOGLE_AUTH: `${base}/yt/auth`, SETUP_TOKEN: "code", ADMIN_PATH: "/admin", BASE_URL: "http://127.0.0.1:4310", APP_KEY: "k".repeat(40), DEMO: "", OPENAI_CLIENT_ID: "", PORT: "4310" });
const { app } = await import("../src/app.tsx");
const { all, one, run, setSetting, getSecret, setSecret } = await import("../src/db.ts");
const { syncGitHub } = await import("../src/github.ts");
const bot = await import("../src/automation.ts");
const gpt = await import("../src/chatgpt.ts");
const news = await import("../src/news.ts");
const { oauth1, facets } = Object.assign({}, await import("../src/social/platforms.ts"));
afterAll(() => { fake.stop(true); });

const repo = (id: number, name: string, o = {}) => ({ id, name, full_name: `OpenReleaseGit/${name}`, private: false, visibility: "public", fork: false, default_branch: "main", pushed_at: "2026-01-01T00:00:00Z", owner: { login: "OpenReleaseGit" }, ...o });
const issue = (id: number, repo: string, title: string, o = {}) => ({ id, repo, number: id, title, body: "Hi <img src=x onerror=alert(1)>", labels: [], comments: 0, reactions: { "+1": 2 }, user: { login: "ann" }, author_association: "NONE", state: "open", state_reason: null, html_url: "https://github.com/x", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", closed_at: null, ...o });
let cookie = "", csrf = "";
const get = (p: string, h = {}) => app.request(p, { headers: { cookie, ...h } });
const post = (p: string, f: Record<string, string>, h: Record<string, string> = {}) => app.request(p, { method: "POST", headers: { cookie, "content-type": "application/x-www-form-urlencoded", ...h }, body: new URLSearchParams({ _csrf: csrf, ...f }) });

beforeAll(async () => {
  expect((await post("/admin/setup", { setup: "wrong", email: "a@b.co", password: "long enough password" })).status).toBe(400);
  const r = await post("/admin/setup", { setup: "code", email: "a@b.co", password: "long enough password" });
  expect(r.status).toBe(303); cookie = r.headers.get("set-cookie")!.split(";")[0]!;
  csrf = (await one("SELECT csrf FROM sessions"))!.csrf;
  repos = [repo(1, "Alpha"), repo(2, "Secret", { private: true, visibility: "private" }), repo(3, "Forked", { fork: true })];
  await syncGitHub();
});

test("nothing reaches the site without approval", async () => {
  expect((await all("SELECT * FROM projects")).length).toBe(3);
  for (const p of ["/projects/alpha", "/projects/secret", "/get/alpha/0", "/og/alpha.jpg"]) expect((await get(p)).status).toBe(404);
  for (const p of ["/", "/projects", "/news", "/about", "/lab", "/sitemap.xml", "/feed.xml", "/llms.txt"]) expect(await (await get(p)).text()).not.toMatch(/alpha|secret/i);
});
test("private repos and forks can't be approved", async () => {
  for (const n of ["Secret", "Forked"]) { const id = (await one("SELECT id FROM projects WHERE name=?", n))!.id; const r = await post(`/admin/projects/${id}/approve`, {}); expect(r.headers.get("location")).toContain("err="); expect((await one("SELECT approved FROM projects WHERE id=?", id))!.approved).toBe(0); }
});
test("approved projects go live, with the README made safe", async () => {
  const r = await post("/admin/projects/1/approve", {}); expect(r.headers.get("location")).toContain("ok=");
  const page = await (await get("/projects/alpha")).text();
  expect(page).not.toContain("alert(1)"); expect(page).toContain("application/ld+json");
  expect((await get("/get/alpha/0")).headers.get("location")).toContain("Alpha.exe");
  expect((await one("SELECT count FROM downloads"))!.count).toBe(1);
  expect((await get("/og/alpha.jpg")).headers.get("content-type")).toBe("image/jpeg");
});
test("going private takes a project down, and public again needs a new approval", async () => {
  repos[0] = repo(1, "Alpha", { private: true, visibility: "private" }); await syncGitHub(); expect((await get("/projects/alpha")).status).toBe(404);
  repos[0] = repo(1, "Alpha"); await syncGitHub(); expect((await get("/projects/alpha")).status).toBe(404);
  await post("/admin/projects/1/approve", {}); expect((await get("/projects/alpha")).status).toBe(200);
  const saved = repos; repos = [repo(2, "Secret", { private: true })]; await syncGitHub(); expect((await get("/projects/alpha")).status).toBe(404);
  repos = saved; await syncGitHub(); await post("/admin/projects/1/approve", {});
});
test("admin needs a session, the form token and this origin", async () => {
  expect((await app.request("/admin")).status).toBe(302);
  expect((await app.request("/admin/projects/1/unpublish", { method: "POST" })).status).toBe(302);
  expect((await post("/admin/projects/1/unpublish", { _csrf: "nope" })).status).toBe(403);
  expect((await post("/admin/projects/1/unpublish", {}, { origin: "https://evil.example" })).status).toBe(403);
  expect((await get("/projects/alpha")).status).toBe(200);
});
test("ChatGPT sign-in connects, checks the token and signs in later", async () => {
  const r = await get("/admin/chatgpt/link"), u = new URL(r.headers.get("location")!), q = u.searchParams;
  expect(q.get("client_id")).toBe("dynamic_agent_client"); expect(q.get("redirect_uri")).toBe("http://127.0.0.1:4310/auth/callback"); expect(q.get("scope")).toContain("chatgpt.tokens.use.direct"); expect(q.get("code_challenge_method")).toBe("S256");
  nonce = q.get("nonce")!;
  const oc = r.headers.get("set-cookie")!.split(";")[0]!, state = q.get("state")!;
  expect((await app.request(`/auth/callback?code=c&state=${state}&client_id=oaiapp_1`)).headers.get("location")).toContain("err="); // another browser
  const ok = await get(`/auth/callback?code=c&state=${state}&client_id=oaiapp_1`, { cookie: `${cookie}; ${oc}` });
  expect(ok.headers.get("location")).toContain("ok="); expect(tokenForm.client_id).toBe("oaiapp_1"); expect(tokenForm.code_verifier).toBeTruthy();
  expect((await one("SELECT value FROM secrets WHERE key='chatgpt'"))!.value).not.toContain("rt1"); // encrypted at rest
  const l = await app.request("/admin/chatgpt/login"), lq = new URL(l.headers.get("location")!).searchParams; nonce = lq.get("nonce")!;
  expect(lq.get("client_id")).toBe("oaiapp_1");
  const back = await app.request(`/auth/callback?code=c&state=${lq.get("state")}`, { headers: { cookie: l.headers.get("set-cookie")!.split(";")[0]! } });
  expect(back.headers.get("location")).toBe("/admin"); expect(back.headers.get("set-cookie")).toContain("hub=");
});
test("on a server, ChatGPT connects from a pasted address or an uploaded file", async () => {
  const go = async () => { const q = new URL((await get("/admin/chatgpt/link")).headers.get("location")!).searchParams; nonce = q.get("nonce")!; return q.get("state")!; };
  const said = async (r: Response | Promise<Response>) => decodeURIComponent((await r).headers.get("location")!.replaceAll("+", " ")), paste = (address: string) => said(post("/admin/chatgpt/paste", { address }));
  await setSecret("chatgpt", ""); const state = await go(), end = `http://127.0.0.1:4310/auth/callback?code=c&state=${state}&client_id=oaiapp_1`;
  expect(await paste(`https://auth.openai.com/authorize?state=${state}`)).toContain("err=That isn’t the address"); // a wrong paste doesn't use up the sign-in
  expect(await paste(end.replace(state, "other"))).toContain("expired"); expect(gpt.connection()).toBeUndefined();
  expect(await paste(` ${end}\n`)).toContain("ok="); expect(gpt.connection()!.access_token).toBe("at1"); expect(tokenForm.redirect_uri).toBe("http://127.0.0.1:4310/auth/callback");
  expect(await paste(end)).toContain("expired"); // works once
  expect(await paste(`http://127.0.0.1:4310/auth/callback?error=access_denied&state=${await go()}`)).toContain("cancelled");
  const good = gpt.connection()!; await setSecret("chatgpt", "");
  const upload = (text: string) => { const f = new FormData(); f.set("_csrf", csrf); f.set("file", new File([text], "chatgpt.json")); return said(app.request("/admin/chatgpt/upload", { method: "POST", headers: { cookie }, body: f })); };
  for (const bad of ["nope", "null", "{}", JSON.stringify({ ...good, scopes: "x" })]) expect(await upload(bad)).toContain("isn't a chatgpt.json");
  expect(await upload(JSON.stringify({ ...good, host_id: "x" }))).toContain("different server"); expect(await upload(JSON.stringify({ ...good, scopes: [] }))).toContain("wasn't approved"); expect(gpt.connection()).toBeUndefined();
  expect(await upload(JSON.stringify(good))).toContain("ok="); expect(gpt.connection()!.refresh_token).toBe("rt1");
});
test("the host ID goes to OpenAI as a URN, and a bare one from an early install is carried over", async () => {
  const sent = async () => new URL((await get("/admin/chatgpt/link")).headers.get("location")!).searchParams.get("ext_agent_host_id"), was = await sent(), bare = "1e886880-dc48-429d-bd41-6e4031fb77f2";
  expect(was).toMatch(/^urn:uuid:[0-9a-f-]{36}$/); expect(await sent()).toBe(was);
  await setSetting("chatgpt_host", bare); expect(await sent()).toBe(`urn:uuid:${bare}`); expect(await (await get("/admin/settings")).text()).not.toContain(` ${bare}`);
  await setSetting("chatgpt_host", was!);
});
test("a password or email filled in by the browser isn't kept as a key, token or model", async () => {
  const model = (await one("SELECT value FROM settings WHERE key='model'"))?.value, token = getSecret("github_token");
  for (const [to, f] of [["key", { openai_key: "my password" }], ["github", { github_token: "my password" }]] as const) expect((await post(`/admin/settings/${to}`, f)).headers.get("location")).toContain("err=");
  await post("/admin/settings/key", {}); expect((await one("SELECT value FROM settings WHERE key='model'"))?.value).toBe(model); expect(getSecret("github_token")).toBe(token);
  const c = getSecret("chatgpt")!; await setSecret("chatgpt", ""); await setSecret("openai_key", "my password"); expect(gpt.aiReady()).toBe(false); await expect(gpt.ask("x", "y")).rejects.toThrow("Connect ChatGPT"); await setSecret("openai_key", ""); await setSecret("chatgpt", c);
});
test("tokens refresh once, even when many requests need them", async () => {
  const c = gpt.connection()!; await setSecret("chatgpt", JSON.stringify({ ...c, expires_at: 0 })); refreshes = 0; answer = { a: 1 };
  await Promise.all([1, 2, 3].map(() => gpt.askJson("x", "y"))); expect(refreshes).toBe(1);
  expect(lastAsk.auth).toBe("Bearer at2"); expect(lastAsk.body).toMatchObject({ store: false, stream: true, model: "gpt-x" }); expect(gpt.connection()!.refresh_token).toBe("rt2");
});
test("AI page drafts wait for a person", async () => {
  answer = { tagline: "Does a thing", summary: "It does a thing well.", features: [{ title: "One", text: "Yes" }] };
  await post("/admin/projects/1/draft", {}); expect(await (await get("/projects/alpha")).text()).not.toContain("Does a thing");
  await post("/admin/projects/1/draft/apply", {}); expect(await (await get("/projects/alpha")).text()).toContain("Does a thing");
});
const mention = (id: string, text: string, who = id) => ({ id, created_at: new Date(Date.now() + 1000).toISOString(), account: { id: who, acct: who }, status: { id: `s${id}`, content: `<p>${text}</p>`, url: "https://m.example/x", visibility: "public" } });
test("automatic replies go out only when safe and sure", async () => {
  await post("/admin/channels/connect/mastodon", { server: base, token: "t" });
  const ch = async () => (await one("SELECT * FROM channels"))!; expect((await ch()).label).toBe("@openrelease"); expect((await ch()).creds).not.toContain('"t"');
  const go = async (m: any, a: any) => { answer = a; mentions = [m]; await bot.pollChannel((await ch())); const i = (await one("SELECT * FROM inbox WHERE remote_id=?", m.status.id))!; await bot.triage(i.id); return (await one("SELECT * FROM inbox WHERE id=?", i.id))!; };
  const good = { intent: "question", risk: "none", confidence: .95, reply: "Yes, on Windows." };
  expect((await go(mention("1", "Does it run on Windows?"), good)).status).toBe("waiting"); // drafts by default
  await run("UPDATE channels SET reply_mode='auto'");
  expect((await go(mention("2", "Does Alpha run on Windows?"), good)).status).toBe("replied"); expect(posts.at(-1)).toMatchObject({ status: "@2 Yes, on Windows.", in_reply_to_id: "s2" });
  const sent = posts.length;
  for (const [id, text, a, why] of [["3", "hi", { ...good, confidence: .4 }, "sure"], ["4", "hi", { ...good, risk: "complaint" }, "complaint"], ["5", "I will sue you", good, "sensitive"], ["6", "hi", { ...good, reply: "See evil.com/x" }, "link"], ["7", "hi", { ...good, reply: "See https://github.com/OpenReleaseGitEvil/x" }, "link"]] as const) {
    const r = await go(mention(id, text), a); expect(r.status).toBe("waiting"); expect(r.reason.toLowerCase()).toContain(why);
  }
  expect(posts.length).toBe(sent);
  expect(bot.linksAllowed("https://github.com/OpenReleaseGit/Alpha and http://127.0.0.1:4310/projects/alpha")).toBe(true);
  expect(await bot.holdReason({ ...(await ch()), platform: "x" }, { body: "hi", author_id: "z" }, good)).toContain("X requires");
  await run("UPDATE channels SET daily_replies=1"); expect((await go(mention("8", "hello"), good)).reason).toContain("limit"); await run("UPDATE channels SET daily_replies=30");
  await setSetting("autopilot", "0"); expect((await go(mention("9", "hello"), good)).reason).toContain("paused"); await setSetting("autopilot", "1");
  await post("/admin/rules", { words: "price", action: "reply", text: "Hi {name}, it's free." }); expect((await go(mention("10", "What's the price?"), {})).reply).toBe("Hi 10, it's free.");
  expect(JSON.stringify(lastAsk.body)).not.toMatch(/Secret/);
});
test("each thing the AI does has its own switches, voice and model", async () => {
  const on = { replies_write: "1", replies_send: "1", releases_write: "1", releases_send: "1", news_write: "1", news_daily: "3", reply_question: "1", reply_praise: "1", reply_bug: "1", reply_feature: "1", reply_other: "1", min_confidence: "0.8" }, without = (...k: string[]) => Object.fromEntries(Object.entries(on).filter(([n]) => !k.includes(n)));
  const ch = (await one("SELECT * FROM channels"))!; let n = 20; // still set to reply automatically
  const go = async (a: any, text = "hello") => { const id = String(n++); answer = a; mentions = [mention(id, text)]; lastAsk = null; await bot.pollChannel(ch); const i = (await one("SELECT id FROM inbox WHERE remote_id=?", `s${id}`))!; await bot.triage(i.id); return (await one("SELECT * FROM inbox WHERE id=?", i.id))!; };
  const a = (intent: string) => ({ intent, risk: "none", confidence: .95, reply: "Thanks." });
  await post("/admin/ai", { ...without("reply_bug"), voice: "General voice", voice_replies: "Reply voice", model: "gpt-x", model_replies: "gpt-small" });
  expect((await go(a("Bug report"))).reason).toContain("bug reports"); expect((await go(a("question"))).status).toBe("replied");
  expect(lastAsk.body.model).toBe("gpt-small"); expect(lastAsk.body.instructions).toContain("Reply voice"); expect(lastAsk.body.instructions).not.toContain("General voice");
  await post("/admin/projects/1/draft", {}); expect(lastAsk.body.model).toBe("gpt-x"); expect(lastAsk.body.instructions).toContain("General voice");
  await post("/admin/ai", without("replies_send")); const held = await go(a("question")); expect(held.reason).toContain("switched off"); expect(held.reply).toBe("Thanks."); expect((await go({}, "the price?")).status).toBe("waiting");
  await post("/admin/ai", without("replies_write")); expect((await go(a("question"))).reply).toBeNull(); expect(lastAsk).toBeNull(); expect((await go({}, "the price?")).status).toBe("replied"); // a fixed reply needs no AI
  expect((await one("SELECT value FROM settings WHERE key='model'"))!.value).toBe("gpt-x"); // no model list was sent, so it stays
  await post("/admin/ai", { ...without("news_write"), model: "a@b.co" }); expect((await one("SELECT value FROM settings WHERE key='news_mode'"))!.value).toBe("off"); await gpt.ask("x", "y"); expect(lastAsk.body.model).toBe("gpt-x"); // an autofilled email is no model
  await post("/admin/ai", on);
});
test("a post is never sent twice", async () => {
  await post("/admin/posts", { body: "Hello", channel: String((await one("SELECT id FROM channels"))!.id), project: "1", due: new Date(Date.now() - 1000).toISOString(), how: "manual" });
  const id = (await one("SELECT id FROM posts"))!.id, n = posts.length;
  await Promise.all([bot.publishPost(id), bot.publishPost(id), bot.publishPost(id)]); expect(posts.length).toBe(n + 1); expect(posts.at(-1).status).toContain("/projects/alpha");
  await run("UPDATE posts SET status='scheduled' WHERE id=?", id); failNext = "500"; await bot.publishPost(id);
  expect((await one("SELECT status FROM posts WHERE id=?", id))!.status).toBe("check"); await bot.publishPost(id); expect(posts.length).toBe(n + 1);
});
test("new versions become drafts, old ones don't", async () => {
  await bot.announceReleases(); expect((await all("SELECT 1 FROM posts WHERE source='release'")).length).toBe(0);
  repos[0] = { ...repo(1, "Alpha"), pushed_at: "2026-02-02T00:00:00Z", extra: true }; await syncGitHub(); await bot.announceReleases(); await bot.announceReleases();
  const r = (await all("SELECT status FROM posts WHERE source='release'")); expect(r.length).toBe(1); expect(r[0]!.status).toBe("draft");
  const again = async () => { await run("DELETE FROM posts WHERE source='release'"); await run("UPDATE releases SET announced=0 WHERE tag='v2'"); await bot.announceReleases(); return (await all("SELECT status FROM posts WHERE source='release'")).map(p => p.status); };
  await run("UPDATE channels SET auto_release=1"); expect(await again()).toEqual(["scheduled"]);
  await post("/admin/ai", { releases_write: "1" }); expect((await all("SELECT status FROM posts WHERE source='release'"))[0]!.status).toBe("draft"); expect(await again()).toEqual(["draft"]); // switching it off also catches one already queued
  await post("/admin/ai", { releases_send: "1" }); expect(await again()).toEqual([]); await run("UPDATE channels SET auto_release=0");
});
test("an expired ChatGPT connection is cleared and explained", async () => {
  await setSecret("chatgpt", JSON.stringify({ ...gpt.connection()!, expires_at: 0 })); badRefresh = true;
  await expect(gpt.ask("x", "y")).rejects.toThrow("expired"); expect(getSecret("chatgpt")).toBe("");
});
test("signatures match known values", () => {
  // Reference value from Python oauthlib with the same inputs.
  const h = oauth1({ consumer_key: "xvz1evFS4wEEPTGEFPHBog", consumer_secret: "kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw", access_token: "370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb", access_secret: "LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE" }, "POST", "https://api.twitter.com/1.1/statuses/update.json?include_entities=true&status=Hello%20Ladies%20%2B%20Gentlemen%2C%20a%20signed%20OAuth%20request%21", "kYjzVBB8Y0ZFabxSWbVovY3uYSQ2pTgZeNu2VS4cg", 1318622958);
  expect(h).toContain('oauth_signature="tGUynwg0%2FSxRG7G7xoI%2FrIx8V5E%3D"');
  expect(facets("é https://a.co/x.")[0].index).toEqual({ byteStart: 3, byteEnd: 17 });
});
test("news is drafted from sources, stays private until published, and says how it was made", async () => {
  const xml = `<rss><channel><item><title><![CDATA[Model <b>X</b> &amp; friends]]></title><link>https://a.example/x</link><pubDate>${new Date().toUTCString()}</pubDate><description>&lt;p&gt;Big &lt;script&gt;alert(1)&lt;/script&gt;news&lt;/p&gt;</description></item><item><title>No link</title></item></channel></rss>`;
  expect(news.parseFeed(xml)).toMatchObject([{ title: "Model X & friends", url: "https://a.example/x", excerpt: "Big news" }]);
  expect(news.parseFeed(`<feed><entry><title>T</title><link rel="self" href="https://a.example/self"/><link rel="alternate" href="https://a.example/t"/><updated>2026-01-01T00:00:00Z</updated></entry></feed>`)[0]!.url).toBe("https://a.example/t");
  feed = xml; await run("DELETE FROM feeds"); await setSetting("feeds_ready", "1"); await run("INSERT INTO feeds(name,url) VALUES('Test',?)", `${base}/feed`); expect(await news.readFeeds()).toBe(1); expect(await news.readFeeds()).toBe(0);
  await setSecret("openai_key", "sk"); const id = 1, body = "A long enough paragraph about the model. ".repeat(5);
  answer = { stories: [{ items: [999], title: "Invented", body }, { items: [id], title: "Model X is <i>out</i>", dek: "It is.", body, why: "Try it.", topic: "Open models" }] };
  expect(await news.writeNews(2)).toBe(1); expect((await one("SELECT count(*) n FROM articles"))!.n).toBe(1); // no source, no story
  for (const p of ["/news", "/sitemap.xml", "/news/feed.xml", "/llms.txt"]) expect(await (await get(p)).text()).not.toContain("Model X");
  const a = (await news.allNews())[0]!; expect((await get(`/news/${a.slug}`)).status).toBe(404); expect((await get(`/admin/news/${a.id}/preview`)).status).toBe(200);
  await post(`/admin/news/${a.id}`, { do: "publish", title: a.title, dek: a.dek, body: a.body, why: a.why, topic: a.topic }); const page = await (await get(`/news/${a.slug}`)).text();
  expect(page).toContain("approved by a person"); expect(page).toContain("https://a.example/x"); expect(page).not.toContain("<i>out</i>"); expect((await get(`/og/news-${a.slug}.jpg`)).headers.get("content-type")).toBe("image/jpeg");
  await post(`/admin/news/${a.id}`, { do: "hide" }); expect((await get(`/news/${a.slug}`)).status).toBe(404); await setSecret("openai_key", "");
});
test("artwork stays private until its project is live, and only real images get in", async () => {
  const png = new Uint8Array(await Bun.file(new URL("../public/icon-512.png", import.meta.url)).arrayBuffer()), to = (await one("SELECT id FROM projects WHERE name='Secret'"))!.id;
  const send = (id: number, body: BlobPart, name: string, h = {}) => { const f = new FormData(); f.set("_csrf", csrf); f.set("art", new File([body], name)); return app.request(`/admin/projects/${id}/art`, { method: "POST", headers: { cookie, ...h }, body: f }); };
  expect((await send(to, "<svg onload=alert(1)>".padEnd(200), "a.png")).headers.get("location")).toContain("err="); expect((await send(to, png, "../../x.svg")).headers.get("location")).toContain("ok=");
  expect((await app.request(`/admin/projects/${to}/art`, { method: "POST", body: new FormData() })).status).toBe(302);
  const { f, w } = JSON.parse((await one("SELECT art FROM projects WHERE id=?", to))!.art)[0]; expect(f).toMatch(/^[a-f0-9]{24}\.png$/); expect(w).toBe(512);
  expect((await app.request(`/art/${f}`)).status).toBe(404); expect((await get(`/art/${f}`)).headers.get("cache-control")).toContain("no-store");
  await post("/admin/projects/1/approve", {}); await send(1, png, "same.png"); expect((await app.request(`/art/${f}`)).headers.get("content-type")).toBe("image/png"); expect(await (await get("/projects")).text()).toContain(`/art/${f}`);
  await post(`/admin/projects/1/art/${f}`, { do: "remove" }); expect((await app.request(`/art/${f}`)).status).toBe(404); expect((await get(`/art/${f}`)).status).toBe(200); // the other project still has it
  await post(`/admin/projects/${to}/art/${f}`, { do: "remove" }); expect((await get(`/art/${f}`)).status).toBe(404); expect((await get("/art/..%2F.app-key")).status).toBe(404);
});
test("social links reach the footer and must be real addresses", async () => {
  expect((await post("/admin/settings/social", { x: "javascript:alert(1)" })).headers.get("location")).toContain("err="); await post("/admin/settings/social", { github: "https://github.com/OpenReleaseGit", x: "x.com/someone" });
  const p = await (await get("/projects")).text(); expect(p).toContain('href="https://x.com/someone"'); expect(p).not.toContain("Instagram");
});
test("the admin address is made up on first run and nothing public gives it away", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hub-")), code = `const { app } = await import("./src/app.tsx"); const { ADMIN } = await import("./src/door.ts"); const t = async p => { const r = await app.request(p); return [r.status, (await r.text()).includes(ADMIN)]; }; console.log(JSON.stringify([ADMIN, await t("/admin"), await t("/admin/login"), await t(ADMIN + "/setup"), await t("/"), await t("/robots.txt"), await t("/projects"), await t("/sitemap.xml")]));`;
  const run = () => JSON.parse(Bun.spawnSync(["bun", "-e", code], { cwd: join(import.meta.dir, ".."), env: { ...process.env, DATA_DIR: dir, ADMIN_PATH: "", DEMO: "" } }).stdout.toString()), [a, ...r] = run();
  expect(a).toMatch(/^\/door-[a-f0-9]{12}$/); expect(r[0][0]).toBe(404); expect(r[1][0]).toBe(404); expect(r[2][0]).toBe(process.env.DATABASE_URL ? 302 : 200); for (const q of r.slice(3)) expect(q).toEqual([200, false]); expect(run()[0]).toBe(a);
});
test("discussions join the list, and go again when they're gone", async () => {
  const had = issues, flag = (on: boolean) => { repos = repos.map(r => (r.name === "Alpha" ? { ...r, has_discussions: on } : r)); }, talk = (n: number, title: string, o = {}) => ({ databaseId: n, number: n, title, body: "", url: `https://github.com/d/${n}`, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", closed: false, closedAt: null, isAnswered: null, upvoteCount: 1, authorAssociation: "NONE", author: null, category: { name: "Ideas" }, labels: { nodes: [] }, comments: { totalCount: 0 }, ...o });
  await setSecret("github_token", "tok"); flag(true); talks = [talk(41, "Show your setup"), talk(42, "Solved one", { isAnswered: true, comments: { totalCount: 2 } }), talk(43, "Done", { closed: true })]; talkAsks = []; await syncGitHub(); expect(talkAsks).toEqual([{ owner: "OpenReleaseGit", name: "Alpha", after: null }]);
  const page = await (await get("/admin/issues?view=discussion")).text(); expect(page).toContain('href="https://github.com/d/41"'); expect(page).toContain("Answered"); expect(page).toContain('aria-label="Discussions, Alpha: 2"'); expect((await one("SELECT votes,author,state FROM issues WHERE id=-41"))).toMatchObject({ votes: 0, author: "ghost", state: "open" });
  expect(decodeURIComponent((await post("/admin/issues/bulk", { id: "-41", what: "close:completed", from: "" })).headers.get("location")!)).toContain("only+be+closed+on+GitHub"); await post("/admin/issues/bulk", { id: "-41", what: "stage:planned", from: "" }); expect((await one("SELECT stage FROM issues WHERE id=-41"))!.stage).toBe("planned");
  talks = null; await syncGitHub(); expect(await (await get("/admin/issues")).text()).toContain("Discussions permission"); expect(await one("SELECT id FROM issues WHERE id=-41")).toBeDefined(); // a refusal is not an empty list
  talks = [talk(42, "Solved one")]; await syncGitHub(); expect(await one("SELECT id FROM issues WHERE id=-41")).toBeUndefined(); expect(await (await get("/admin/issues")).text()).not.toContain("Discussions permission");
  flag(false); await syncGitHub(); expect(await all("SELECT id FROM issues WHERE kind='discussion'")).toHaveLength(0); talks = []; issues = had;
});
test("issues from every repo land in one private list and change on GitHub only when asked", async () => {
  const at = async (id: number) => (await one("SELECT * FROM issues WHERE id=?", id))!;
  issues = [issue(501, "Alpha", "Crash on start"), issue(502, "Secret", "Please add dark mode", { labels: [{ name: "enhancement" }] }), issue(503, "Alpha", "Fix typo", { pull_request: {} }), issue(504, "Alpha", "Old one", { state: "closed" })];
  await setSecret("github_token", "tok"); for (const p of await all("SELECT id FROM projects")) await setSetting(`issues_seen_${p.id}`, ""); await syncGitHub(); expect(await Promise.all([501, 502, 503].map(async i => (await at(i)).kind))).toEqual(["bug", "feature", "pr"]); expect((await at(504)).state).toBe("closed");
  const list = await (await get("/admin/issues")).text(); expect(list).toContain("Crash on start"); expect(list).toContain("Please add dark mode"); expect(await (await get("/admin/issues?view=feature")).text()).not.toContain("Crash on start"); expect(await (await get("/admin/issues?q=dark&sort=nope&repo=x")).text()).toContain("dark mode");
  // The overview counts each kind per repo, and its numbers open just those rows. What needs you comes first in the list.
  const rows = (html: string) => [...html.slice(html.indexOf('class="issues"')).matchAll(/<td class="what"><a [^>]*>([^<]*)/g)].map(m => m[1]), titles = async (q: string) => rows(await (await get(`/admin/issues?${q}`)).text());
  expect(rows(list).sort()).toEqual(["Crash on start", "Fix typo", "Please add dark mode"]); expect(list).toContain("<b>3 of 3</b>"); expect(list).toContain('aria-label="Problems, Alpha: 1"'); expect(list).toContain('aria-label="Pull requests, all repos: 1"');
  expect(await titles("view=pr")).toEqual(["Fix typo"]); expect(await titles("view=closed")).toEqual(["Old one"]); expect(await titles("view=bug")).toEqual(["Crash on start"]); expect(await titles("view=cold")).toHaveLength(3);
  await run("UPDATE issues SET comments=1, stage='doing' WHERE id=501"); expect((await titles("")).at(-1)).toBe("Crash on start"); expect(await titles("view=you")).not.toContain("Crash on start"); await run("UPDATE issues SET comments=0, stage='' WHERE id=501");
  expect((await app.request("/admin/issues")).status).toBe(302); for (const p of ["/", "/projects", "/sitemap.xml", "/llms.txt"]) expect(await (await app.request(p)).text()).not.toContain("dark mode");
  await post("/admin/issues/501/track", { kind: "question", priority: "1", stage: "doing", note: "mine" }); expect(wrote).toHaveLength(0); issues[0].title = "Crash on start 2"; await syncGitHub(); expect((await at(501))).toMatchObject({ title: "Crash on start 2", kind: "question", priority: 1, stage: "doing", note: "mine" });
  issues[0].comments = 1; await syncGitHub(); const page = await (await get("/admin/issues/501")).text(); expect(page).toContain("me too"); expect(page).not.toContain("<script>alert(2)"); expect(page).not.toContain("onerror");
  await post("/admin/issues/501/reply", { text: "Thanks", do: "completed" }); expect(wrote.map(w => w.slice(0, 3))).toEqual([["POST", "/repos/OpenReleaseGit/Alpha/issues/501/comments", { body: "Thanks" }], ["PATCH", "/repos/OpenReleaseGit/Alpha/issues/501", { state: "closed", state_reason: "completed" }]]); expect((await at(501)).state).toBe("closed"); expect(wrote[0][3]).toBe("Bearer tok");
  denied = true; const no = await post("/admin/issues/502/reply", { text: "keep these words" }); expect(no.status).toBe(400); const body = await no.text(); expect(body).toContain("Read and write"); expect(body).toContain("keep these words"); expect((await at(502)).state).toBe("open"); denied = false;
  expect((await post("/admin/issues/bulk", { id: "502", what: "priority:2", from: "view=feature" })).headers.get("location")).toContain("view=feature"); expect((await at(502)).priority).toBe(2); expect((await post("/admin/issues/502/state", { how: "completed", _csrf: "nope" })).status).toBe(403);
  const made = await post("/admin/issues/new", { repo: "1", title: "New thing", kind: "task", priority: "3", body: "", labels: "a, b" }); expect(made.headers.get("location")).toContain("ok="); expect(wrote.at(-1)[2]).toEqual({ title: "New thing", body: "", labels: ["a", "b"] });
  issues = issues.filter(i => i.id !== 502); await syncGitHub(); expect((await one("SELECT id FROM issues WHERE id=502"))).toBeUndefined(); // deleted on GitHub
  await setSecret("github_hook", "hk"); const hook = JSON.stringify({ action: "opened", issue: issue(505, "Alpha", "From the hook"), repository: { full_name: "OpenReleaseGit/Alpha" } }), sig = "sha256=" + new Bun.CryptoHasher("sha256", "hk").update(hook).digest("hex");
  expect((await app.request("/hooks/github", { method: "POST", body: hook, headers: { "x-hub-signature-256": sig, "x-github-event": "issues" } })).status).toBe(202); expect((await at(505)).title).toBe("From the hook");
  await setSecret("openai_key", "sk"); answer = { issues: [{ id: 505, kind: "bug", priority: 1 }, { id: 999, kind: "bug", priority: 1 }] }; await post("/admin/issues/sort", {}); expect((await at(505))).toMatchObject({ priority: 1, kind: "bug" });
  const n = wrote.length; answer = { summary: "They want X.", reply: "Which version?", kind: "bug", priority: 2, twins: [503, 4040] }; await post("/admin/issues/505/advise", {}); expect(JSON.parse((await at(505)).ai).twins).toEqual([503]); expect((await at(505)).priority).toBe(1); expect(wrote).toHaveLength(n); await setSecret("openai_key", "");
});
test("a repo changes on GitHub only as asked, and big changes need its name typed", async () => {
  await setSecret("github_token", "tok"); git.on = true; git.calls = []; const api = (path: string, v: object) => post(`/admin/projects/1${path}`, { payload: JSON.stringify(v) }), svg = Buffer.from("<svg/>").toString("base64"), good = { text: "# New\n", path: "README.md", base: "s1", message: "Fresh", files: [{ path: ".github/readme/hero-a-dark.svg", data: svg }] };
  expect((await api("/readme", { ...good, base: "old" })).status).toBe(409); expect((await api("/readme", { ...good, files: [{ path: ".github/workflows/x.yml", data: svg }] })).status).toBe(400); expect((await api("/readme", { ...good, path: "src/app.ts" })).status).toBe(400); expect((await api("/readme", { ...good, files: [{ path: ".github/readme/a.svg", data: Buffer.from("<svg><script>1</script></svg>").toString("base64") }] })).status).toBe(400); expect(git.calls).toHaveLength(0);
  expect((await api("/readme/draft", { blocks: [{ type: "md", md: "draft words </script>" }] })).status).toBe(200); const pg = await (await get("/admin/projects/1/readme")).text(); expect(pg).toContain("draft words"); expect(pg).not.toContain("draft words </script>");
  expect((await api("/readme", good)).status).toBe(200); expect(git.calls.map(c => `${c[0]} ${c[1]}`)).toEqual(["POST /git/blobs", "POST /git/trees", "POST /git/commits", "PATCH /git/refs/heads/main"]); expect(git.calls[3][2].force).toBe(false); expect(git.calls[1][2].tree[0]).toMatchObject({ path: "README.md", content: "# New\n" }); expect((await one("SELECT 1 FROM readme_drafts"))).toBeUndefined(); expect((await one("SELECT readme FROM projects WHERE id=1"))!.readme).toBe("# New\n");
  git.calls = []; expect((await (await api("/readme", { ...good, pr: true })).json() as any).url).toContain("/pr/"); expect(git.calls.some(c => c[1] === "/git/refs/heads/main")).toBe(false);
  git.calls = []; expect((await post("/admin/projects/1/visibility", { to: "private", confirm: "alpha" })).headers.get("location")).toContain("err="); expect(git.calls).toHaveLength(0); await post("/admin/projects/1/approve", {}); await post("/admin/projects/1/visibility", { to: "private", confirm: "Alpha" }); expect(git.calls[0][2]).toEqual({ private: true }); expect((await one("SELECT visibility,approved FROM projects WHERE id=1"))).toMatchObject({ visibility: "private", approved: 0 }); await post("/admin/projects/1/visibility", { to: "public", confirm: "Alpha" }); expect((await one("SELECT approved FROM projects WHERE id=1"))!.approved).toBe(0);
  git.calls = []; expect((await post("/admin/projects/1/files", { path: "../x", text: "a" })).status).toBe(400); expect((await post("/admin/projects/1/files", { path: "a/.git/config", text: "a" })).status).toBe(400); expect(git.calls).toHaveLength(0); const st = await post("/admin/projects/1/files", { path: "a.txt", text: "my edit", sha: "stale" }); expect(st.status).toBe(400); expect(await st.text()).toContain("my edit"); expect((await post("/admin/projects/1/files", { path: "a.txt", text: "x" })).status).toBe(303);
  expect((await post("/admin/issues/503/merge", { sha: "b".repeat(40), how: "squash" })).headers.get("location")).toContain("err="); await post("/admin/projects/1/settings", { description: "D", topics: "One two", on: "squash" }); expect(git.calls.at(-1)[2]).toEqual({ names: ["one", "two"] });
  expect((await app.request("/admin/projects/1/readme")).status).toBe(302); expect((await app.request("/admin/projects/1/readme", { method: "POST", headers: { cookie }, body: new FormData() })).status).toBe(403); git.on = false;
});
test("site and admin are one app: only a signed-in admin sees the way back", async () => {
  const visit = async (h = {}) => { const r = await app.request("/about", { headers: h }); return [(await r.text()).split('href="/admin"').length - 1, r.headers.get("cache-control"), !!r.headers.get("etag")]; };
  const before = await visit(); expect(before).toEqual([0, "public, max-age=0, must-revalidate", true]);
  expect(await visit({ cookie })).toEqual([2, "private, no-store", false]); // the bar and the phone menu
  expect(await visit()).toEqual(before); expect(await visit({ cookie: "hub=made-up" })).toEqual(before);
});
test("a page made while something changed is shown once, not kept", async () => {
  const { bust, lookup, moment, remember } = await import("../src/cache.ts"), at = moment(); bust(); remember("/late", "old", "text/html", 200, at); expect(lookup("/late")).toBeUndefined();
  remember("/late", "new", "text/html"); expect(lookup("/late")).toBeDefined(); bust();
});
test("a secret saved with another key reads as missing and breaks nothing", async () => {
  await setSecret("openai_key", "sk"); await run("UPDATE secrets SET value='AAAA' WHERE key='openai_key'");
  const code = `const { getSecret } = await import("./src/db.ts"); const { seal } = await import("./src/crypto.ts"); console.log(JSON.stringify(getSecret("openai_key")))`;
  const r = Bun.spawnSync(["bun", "-e", code], { cwd: join(import.meta.dir, ".."), env: process.env }); expect(r.stderr.toString()).toContain("different APP_KEY: openai key"); expect(r.stdout.toString().trim()).toBe('""'); await setSecret("openai_key", "");
});
test("the site address is tidied, or refused with a reason", () => {
  const start = (BASE_URL: string) => { const r = Bun.spawnSync(["bun", "-e", `console.log((await import("./src/config.ts")).BASE_URL)`], { cwd: join(import.meta.dir, ".."), env: { ...process.env, BASE_URL } }); return r.exitCode ? r.stderr.toString() : r.stdout.toString().trim(); };
  expect(start("hub.example.com")).toBe("https://hub.example.com"); expect(start("https://Hub.example.com/")).toBe("https://hub.example.com"); expect(start("")).toBe("http://127.0.0.1:4310");
  for (const bad of ["https://example.com/site", "ftp://example.com", "https://"]) expect(start(bad)).toContain("BASE_URL must be just the address");
});
/* ---------- YouTube ---------- */
const Y = await import("../src/youtube.ts"), CID = "123-abc.apps.googleusercontent.com", SECRET = "GOCSPX-abcdefghijklmnop";
async function addTube(n: number) {
  tube.signIn = n; const r = await get("/admin/youtube/connect"), u = new URL(r.headers.get("location")!), state = u.searchParams.get("state")!, oc = r.headers.get("set-cookie")!.split(";")[0]!;
  const b = await get(`/auth/youtube?code=c&state=${state}`, { cookie: `${cookie}; ${oc}` }); return { u, oc, state, to: b.headers.get("location")! };
}
const wipe = async () => { await run("DELETE FROM yt_days"); await run("DELETE FROM yt_use"); };
const spent = async (b = "units") => Number((await one("SELECT coalesce(sum(used),0) n FROM yt_days WHERE bucket=?", b))!.n);
test("YouTube setup says what each thing is, and refuses an email or a password", async () => {
  expect(await (await get("/admin/youtube")).text()).toContain("http://127.0.0.1:4310/auth/youtube");
  const bad = async (f: Record<string, string>) => decodeURIComponent((await post("/admin/youtube/setup/type", f)).headers.get("location")!);
  expect(await bad({ yt_client: "me@gmail.com", yt_secret: SECRET })).toContain("email"); expect(await bad({ yt_client: CID, yt_secret: "my password!" })).toContain("password"); expect(Y.clientReady()).toBe(false);
  const send = (j: unknown) => { const f = new FormData(); f.set("_csrf", csrf); f.set("file", new File([JSON.stringify(j)], "client_secret.json")); return app.request("/admin/youtube/setup/file", { method: "POST", headers: { cookie }, body: f }); };
  expect((await send({ installed: {} })).headers.get("location")).toContain("desktop"); expect((await send({ web: { client_id: CID, client_secret: SECRET, redirect_uris: [] } })).headers.get("location")).toContain("return+address");
  expect((await send({ web: { client_id: CID, client_secret: SECRET, redirect_uris: ["http://127.0.0.1:4310/auth/youtube"] } })).headers.get("location")).toContain("ok="); expect(Y.clientReady()).toBe(true);
});
test("several YouTube channels sign in with Google, each once", async () => {
  const a = await addTube(1); expect(a.to).toContain("ok="); expect(a.to).not.toContain("err="); expect(a.u.searchParams.get("access_type")).toBe("offline"); expect(a.u.searchParams.get("code_challenge_method")).toBe("S256");
  expect((await get(`/auth/youtube?code=c&state=${a.state}`, { cookie: `${cookie}; ${a.oc}` })).headers.get("location")).toContain("err="); // used once
  expect((await app.request(`/auth/youtube?code=c&state=${a.state}`)).status).toBe(404); // needs an admin
  await addTube(2); await addTube(1);
  const list = await Y.channels(); expect(list.map(c => c.label)).toEqual(["Channel 1", "Channel 2"]); expect(list[0]!.creds).not.toContain("refresh1");
  expect((await Y.videos(list[0]!.id)).length).toBe(60); expect(tube.units).toBe(await spent()); // counted exactly as Google would
});
test("every YouTube page opens, and each change reaches the right channel", async () => {
  await wipe(); tube.units = 0; const [a, b] = await Y.channels() as any[], at = `/admin/youtube/${a.id}`, v = (await Y.videos(a.id))[0]!.video_id;
  for (const p of ["/admin/youtube", "/admin/youtube/limit", "/admin/youtube/setup", at, `${at}/upload`, `${at}/video/${v}`, `${at}/playlists`, `${at}/playlists/PLone_list`, `${at}/comments`, `${at}/comments?show=held`, `${at}/settings`, "/admin/channels"]) expect([p, (await get(p)).status]).toEqual([p, 200]);
  const d = { title: "New", description: "d", tags: "a, b", category: "28", privacy: "unlisted", kids: "0" };
  expect((await post(`${at}/video/${v}`, d)).headers.get("location")).toContain("ok="); let w = tube.writes.at(-1)!; expect(w.token).toBe("access1"); expect(w.body.status.license).toBe("creativeCommon"); expect(w.body.snippet.tags).toEqual(["a", "b"]); // what the page doesn't show is kept
  expect((await post(`${at}/video/${v}`, { ...d, publishAt: new Date(Date.now() + 864e5).toISOString() })).headers.get("location")).toContain("ok="); w = tube.writes.at(-1)!; expect(w.body.status.privacyStatus).toBe("private"); expect(w.body.status.publishAt).toBeTruthy();
  const other = (await Y.videos(b.id))[0]!.video_id, n = tube.writes.length; expect((await post(`${at}/video/${other}`, d)).headers.get("location")).toContain("another+channel"); expect(tube.writes.length).toBe(n);
  await post(`${at}/playlists`, { title: "Mine", privacy: "public" }); expect(Y.playlistsOf(await Y.full(a.id))[0]!.title).toBe("Mine");
  for (const [p, f] of [["playlists/PLone_list/add", { video: v }], ["playlists/PLone_list/remove", { item: "i1" }], ["comments", { do: "hide", id: "c1" }], ["comments", { do: "reply", id: "c1", text: "Thanks" }], ["about", { description: "About", keywords: "x", country: "us" }], ["playlists/PLone_list", { do: "delete" }], [`video/${v}/delete`, {}]] as [string, any][]) expect([p, (await post(`${at}/${p}`, f)).headers.get("location")!.includes("ok=")]).toEqual([p, true]);
  expect(tube.writes.find(x => x.path === "/channels")!.body.brandingSettings.channel.title).toBe("Channel 1"); expect((await Y.videos(a.id)).some(x => x.video_id === v)).toBe(false);
  expect(tube.units).toBe(await spent());
});
test("a video goes up in pieces and carries on after a drop", async () => {
  const [a] = await Y.channels() as any[], size = Y.PIECE + 1000, file = new Uint8Array(size).fill(7), d = { title: "Up", description: "", tags: "", category: "28", privacy: "private", publishAt: "", kids: false, synthetic: false };
  const { key } = await Y.startUpload(a.id, d, size, "video/mp4"), send = (from: number) => Y.sendPiece(a.id, key, from, new Blob([file.slice(from, from + Y.PIECE)]));
  expect(await send(0)).toEqual({ next: Y.PIECE }); tube.drop = true; await expect(send(Y.PIECE)).rejects.toThrow(); expect(await Y.sendPiece(a.id, key, 0)).toEqual({ next: Y.PIECE });
  const r = await send(Y.PIECE) as any; expect(r.video).toBeTruthy(); expect(tube.got).toBe(size); expect(await send(Y.PIECE)).toEqual(r); expect(await spent("uploads")).toBe(1);
  await setSetting("yt_uploads", "1"); await expect(Y.startUpload(a.id, d, 5, "video/mp4")).rejects.toThrow("uploads"); expect(tube.uploads).toBe(1); await setSetting("yt_uploads", "20");
});
test("YouTube never goes over the limit, even with everything at once", async () => {
  await wipe(); tube.units = 0; await setSetting("yt_units", "100"); await setSetting("yt_keep", "40"); const [a, b] = await Y.channels() as any[];
  const all40 = await Promise.allSettled(Array.from({ length: 300 }, (_, i) => (i % 3 ? Y.comments(a.id) : Y.answer(b.id, "c1", "hi")))); expect(all40.some(r => r.status === "rejected")).toBe(true);
  expect(tube.units).toBeLessThanOrEqual(100); expect(tube.units).toBe(await spent());
  await wipe(); tube.units = 0; for (let i = 0; i < 80; i++) { await Y.comments(a.id, false, true).catch(() => {}); await Y.comments(b.id, false, true).catch(() => {}); } expect(tube.units).toBe(60); // 30 each, and 40 kept for a person
  await Y.comments(a.id); expect(tube.units).toBe(61);
  expect((await post("/admin/youtube/limit", { units: "10000", keep: "0", uploads: "20", minutes: "15" })).headers.get("location")).toContain("err="); await run("UPDATE settings SET value='999999' WHERE key='yt_units'"); await setSetting("yt_units", "999999"); expect(Y.cap("units")).toBe(9500);
  await setSetting("yt_units", "9000"); await setSetting("yt_keep", "3000"); await wipe(); tube.full = true; await expect(Y.comments(a.id)).rejects.toThrow("Google says"); const n = tube.calls; await expect(Y.comments(a.id)).rejects.toThrow("free limit"); expect(tube.calls).toBe(n); tube.full = false; await wipe();
});
test("the YouTube day follows midnight in California", () => {
  expect(Y.quotaDay(Date.parse("2027-01-01T07:59:00Z"))).toBe("2026-12-31"); expect(Y.quotaDay(Date.parse("2027-01-01T08:01:00Z"))).toBe("2027-01-01");
  expect(Y.resetsAt(Date.parse("2027-01-01T17:00:00Z"))).toBe("2027-01-02T08:00:00.000Z"); expect(Y.resetsAt(Date.parse("2027-07-01T17:00:00Z"))).toBe("2027-07-02T07:00:00.000Z"); expect(Y.resetsAt(Date.parse("2027-03-14T09:00:00Z"))).toBe("2027-03-15T07:00:00.000Z");
});
test("YouTube comments reach the inbox once and are answered from it", async () => {
  const [a] = await Y.channels() as any[]; await bot.pollChannel(a); await bot.pollChannel(a);
  const rows = await all("SELECT * FROM inbox WHERE channel_id=?", a.id); expect(rows.length).toBe(2); // not the channel's own
  const n = tube.writes.length; await post(`/admin/youtube/${a.id}/comments`, { do: "reply", id: rows[0]!.remote_id, text: "Hello" }); expect(tube.writes.length).toBe(n + 1); expect((await one("SELECT status FROM inbox WHERE id=?", rows[0]!.id))!.status).toBe("replied");
});
test("a channel Google signed out says so, and disconnecting removes what was kept", async () => {
  const [a] = await Y.channels() as any[]; tube.dead = true; tube.expire = true; await expect(Y.comments(a.id)).rejects.toThrow(); await expect(Y.comments(a.id)).rejects.toThrow("signed this channel out"); tube.dead = tube.expire = false;
  expect(await (await get("/admin/youtube")).text()).toContain("Reconnect it"); await post(`/admin/youtube/${a.id}/disconnect`, {}); expect((await one("SELECT count(*) n FROM yt_videos WHERE channel_id=?", a.id))!.n).toBe(0); expect((await get(`/admin/youtube/${a.id}`)).status).toBe(303);
});
test("webhook needs a valid signature", async () => { expect((await app.request("/hooks/github", { method: "POST", body: "{}", headers: { "x-hub-signature-256": "sha256=0" } })).status).toBe(401); });
test("every admin page renders", async () => { for (const p of ["", "/projects", "/projects/1", "/projects/1/preview", "/projects/2/preview", "/projects/new", "/projects/1/readme", "/projects/1/files", "/projects/1/files/new", "/projects/1/releases", "/projects/1/settings", "/projects?show=live", "/issues", "/issues/new", "/issues/503", "/posts", "/inbox", "/channels", "/seo", "/activity", "/settings", "/ai", "/news"]) expect((await get(`/admin${p}`)).status).toBe(200); });
