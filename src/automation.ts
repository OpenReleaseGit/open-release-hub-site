import { all, one, run, now, log, setting, setSetting, errorText, type Row } from "./db.ts";
import { open, seal } from "./crypto.ts";
import { platform } from "./social/platforms.ts";
import { SocialError, type Creds, type Mention } from "./social/types.ts";
import { byId, isLive, LIVE, releasesOf } from "./projects.ts";
import { aiReady } from "./chatgpt.ts";
import { clip, considerReply, writePost, type Verdict } from "./ai.ts";
import { BASE_URL, DEMO, GITHUB_OWNER } from "./config.ts";
import { ABOUT, RELEASE_WAIT, aboutOf, auto } from "./jobs.ts";
import { syncGitHub } from "./github.ts";
import { newsTick } from "./news.ts";
import * as yt from "./youtube.ts";

/* ---------- Channels ---------- */
/** YouTube keeps its own sign-ins and only needs to know which channel, and whether a person asked. */
export const channelCreds = (ch: Row, auto = false): Creds => (ch.platform === "youtube" ? { row: String(ch.id), auto: auto ? "1" : "" } : JSON.parse(open(ch.creds, `channel:${ch.platform}`)));
export async function connectChannel(platformId: string, creds: Creds) {
  const p = platform(platformId);
  for (const f of p.fields) { creds[f.key] = (creds[f.key] ?? "").trim() || f.value || ""; if (!f.optional && !creds[f.key]) throw new Error(`Fill in "${f.label}".`); }
  const label = await p.verify(creds);
  const sealed = seal(JSON.stringify(creds), `channel:${platformId}`);
  const old = await one("SELECT id FROM channels WHERE platform=? AND label=?", platformId, label);
  if (old) await run("UPDATE channels SET creds=?, status='', enabled=1 WHERE id=?", sealed, old.id);
  else await run("INSERT INTO channels(platform,label,creds,created_at) VALUES(?,?,?,?)", platformId, label, sealed, now());
  return label;
}

/* ---------- Posts ---------- */
export async function publishPost(id: number) {
  // Claim the row first, so two runs can never send the same post.
  if (!(await run("UPDATE posts SET status='sending', tries=tries+1 WHERE id=? AND status IN ('scheduled','approved')", id))) return;

  const post = (await one("SELECT * FROM posts WHERE id=?", id))!, ch = (await one("SELECT * FROM channels WHERE id=?", post.channel_id))!, p = platform(ch.platform);
  try {
    if (!ch.enabled) throw new SocialError("This channel is paused.");
    if (!p.post) throw new SocialError(`${p.name} can only answer comments.`);
    const project = post.project_id ? (await byId(post.project_id)) : undefined;
    if (project && !isLive(project)) throw new SocialError(`${project.title} isn't on the public site, so its post wasn't sent.`);
    const r = await p.post(channelCreds(ch), { text: post.body, link: post.link || undefined, title: project?.title ?? "OpenRelease", description: project?.tagline, image: `${BASE_URL}/og/${project?.slug ?? "home"}.jpg`, key: `post-${id}` });
    await run("UPDATE posts SET status='posted', posted_at=?, remote_url=?, error=NULL WHERE id=?", now(), r.url ?? null, id);
    await log("Posts", `Posted to ${p.name} (${ch.label})`);
  } catch (e) {
    const s = e instanceof SocialError ? e : new SocialError(errorText(e));
    if (s.retry && post.tries < 4) await run("UPDATE posts SET status='scheduled', due_at=?, error=? WHERE id=?", new Date(Date.now() + 5 * 60_000 * 2 ** post.tries).toISOString(), s.message, id);
    else await run("UPDATE posts SET status=?, error=? WHERE id=?", s.sent === "unknown" ? "check" : "failed", s.sent === "unknown" ? `${s.message} It may have gone out. Check ${p.name} before trying again.` : s.message, id);
    await log("Posts", `${p.name}: ${s.message}`, "error");
  }
}

/** New versions of live projects become posts: drafts by default, sent only where a channel allows it. */
export async function announceReleases() {
  const rows = await all(`SELECT r.id rid, r.project_id FROM releases r JOIN projects p ON p.id=r.project_id WHERE r.announced=0 AND r.prerelease=0 AND ${LIVE} ORDER BY r.published_at`);
  for (const { rid, project_id } of rows) {
    if (!(await run("UPDATE releases SET announced=1 WHERE id=? AND announced=0", rid))) continue;
    const p = (await byId(project_id))!, rel = (await releasesOf(p.id)).find(r => r.id === rid);
    if (!rel || Date.now() - Date.parse(rel.published_at) > 14 * 864e5 || !auto("releases_write")) continue;
    for (const ch of (await all("SELECT * FROM channels WHERE enabled=1"))) {
      const pl = platform(ch.platform); if (!pl.post) continue;
      let body = clip(`${p.title} ${rel.tag} is out. ${p.tagline}`, pl.limit - 80), send = !!ch.auto_release && auto("releases_send");
      if (aiReady()) try { body = await writePost(p, pl.name, pl.limit, "", rel); } catch (e) { send = false; await log("Posts", `AI draft failed, used a plain one: ${errorText(e)}`, "warn"); }
      await run("INSERT INTO posts(project_id,channel_id,body,link,status,due_at,source,created_at) VALUES(?,?,?,?,?,?,?,?)", p.id, ch.id, body, `${BASE_URL}/projects/${p.slug}`, send ? "scheduled" : "draft", send ? new Date(Date.now() + RELEASE_WAIT).toISOString() : null, "release", now());
      await log("Posts", `${send ? "Queued" : "Drafted"} a ${pl.name} post for ${p.title} ${rel.tag}`);
    }
  }
}

/* ---------- Inbox and automatic replies ---------- */
const URLS = /(?:https?:\/\/|www\.)[^\s)]+|\b[a-z0-9-]+\.(?:com|net|org|io|dev|app|co|ly|me|xyz|gg)\b[^\s)]*/gi;
export function linksAllowed(text: string) {
  return (text.match(URLS) ?? []).every(u => {
    try { const x = new URL(/^https?:/i.test(u) ? u : `https://${u}`); return x.origin === new URL(BASE_URL).origin || (x.origin === "https://github.com" && x.pathname.toLowerCase().replace(/\/?$/, "/").startsWith(`/${GITHUB_OWNER.toLowerCase()}/`)); } catch { return false; }
  });
}
const SENSITIVE = /\b(lawyer|lawsuit|sue|legal|copyright|dmca|gdpr|refund|scam|hacked|breach|vulnerab\w*|exploit|cve|password|suicid\w*|kill|journalist|reporter|press inquiry)\b/i;

/** Why a reply must wait for a person, or null when it may go out by itself. */
export async function holdReason(ch: Row, item: { body: string; author_id: string }, v: Verdict): Promise<string | null> {
  if (ch.reply_mode !== "auto") return "This channel asks before replying";
  if (setting("autopilot", "1") !== "1") return "Automation is paused";
  if (!auto("replies_send")) return "Sending replies by itself is switched off";
  if (v.intent !== "rule" && !auto(`reply_${aboutOf(v.intent)}`)) return `You answer these yourself: ${ABOUT[aboutOf(v.intent)].toLowerCase()}`;
  if (ch.platform === "x" && !ch.x_ai_ok) return "X requires its written approval for AI replies";
  if (!v.reply) return "No reply was suggested";
  if (v.risk !== "none") return `Flagged as ${v.risk}`;
  if (SENSITIVE.test(item.body)) return "Mentions a sensitive topic";
  if (v.confidence < Number(setting("min_confidence", "0.8"))) return `Only ${Math.round(v.confidence * 100)}% sure`;
  if (!linksAllowed(v.reply)) return "Contains a link to another site";
  const day = new Date(Date.now() - 864e5).toISOString();
  if ((await one("SELECT count(*) n FROM inbox WHERE channel_id=? AND automatic=1 AND replied_at>?", ch.id, day))!.n >= ch.daily_replies) return "Reached today's reply limit";
  if ((await one("SELECT count(*) n FROM inbox WHERE channel_id=? AND author_id=? AND automatic=1 AND replied_at>?", ch.id, item.author_id, day))!.n >= 2) return "Already answered this person twice today";
  return null;
}
export async function pollChannel(ch: Row, auto = false) {
  const p = platform(ch.platform); if (!p.mentions || ch.reply_mode === "off") return;
  try {
    const { items, cursor } = await p.mentions(channelCreds(ch, auto), ch.cursor);
    for (const m of items) {
      // Messages from before the channel was connected are kept for reference, not answered.
      const old = !ch.polled_at && (!m.at || m.at < ch.created_at);
      await run("INSERT INTO inbox(channel_id,remote_id,author,author_id,body,url,meta,status,received_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING", ch.id, m.id, m.author, m.authorId, m.text.slice(0, 5000), m.url ?? null, JSON.stringify(m.meta ?? {}), old ? "ignored" : "new", m.at ?? now());
    }
    await run("UPDATE channels SET cursor=?, polled_at=?, status='' WHERE id=?", cursor, now(), ch.id);
  } catch (e) { await run("UPDATE channels SET status=?, polled_at=coalesce(polled_at,?) WHERE id=?", errorText(e), null, ch.id); }
}
export async function matchRule(channelId: number, body: string) {
  const low = body.toLowerCase();
  return (await all("SELECT * FROM rules WHERE channel_id IS NULL OR channel_id=? ORDER BY channel_id IS NULL, id", channelId)).find(r => (r.words as string).split(",").map(w => w.trim().toLowerCase()).filter(Boolean).some(w => w === "*" || low.includes(w)));
}
export async function triage(id: number, force = false) {
  if (!(await run(`UPDATE inbox SET status='thinking' WHERE id=? AND status ${force ? "IN ('new','waiting','ignored')" : "='new'"}`, id))) return;

  const item = (await one("SELECT * FROM inbox WHERE id=?", id))!, ch = (await one("SELECT * FROM channels WHERE id=?", item.channel_id))!, p = platform(ch.platform);
  const wait = async (reason: string, v?: Partial<Verdict>) => await run("UPDATE inbox SET status='waiting', reason=?, intent=?, risk=?, confidence=?, reply=coalesce(?,reply) WHERE id=?", reason, v?.intent ?? null, v?.risk ?? null, v?.confidence ?? null, v?.reply || null, id);
  try {
    const rule = await matchRule(ch.id, item.body);
    if (rule?.action === "ignore" && !force) return void await run("UPDATE inbox SET status='ignored', reason='Matched an ignore rule' WHERE id=?", id);
    if (rule?.action === "hold" && !force) return void await wait("Matched a rule that holds it for you");
    let v: Verdict;
    if (rule?.action === "reply" && !force) v = { intent: "rule", risk: "none", confidence: 1, reply: clip(rule.text.replaceAll("{name}", item.author), p.limit - 40) };
    else {
      if (!force && !auto("replies_write")) return void await wait("Suggesting replies is switched off");
      if (!aiReady()) return void await wait("Connect ChatGPT to get suggested replies");
      v = await considerReply(p.name, p.limit, item.author, item.body, rule?.action === "guide" ? rule.text : "");
    }
    // A fixed reply is the owner's own text, so X's rule about AI replies and the link check don't apply to it.
    const why = force ? "Suggested at your request" : (await holdReason(v.intent === "rule" ? { ...ch, x_ai_ok: 1 } : ch, item as any, v.intent === "rule" ? { ...v, reply: "ok" } : v));
    if (why) return void await wait(why, v);
    await run("UPDATE inbox SET reply=?, intent=?, risk=?, confidence=?, reason=NULL WHERE id=?", v.reply, v.intent, v.risk, v.confidence, id);
    await deliver(id, true);
  } catch (e) { await wait(errorText(e)); }
}
export async function sendReply(id: number, text: string) {
  if (!text.trim()) throw new Error("Write a reply first.");
  if (!(await run("UPDATE inbox SET status='thinking', reply=? WHERE id=? AND status IN ('waiting','new','ignored')", text.trim(), id))) throw new Error("That message was already handled.");
  await deliver(id, false);
}
async function deliver(id: number, automatic: boolean) {
  const item = (await one("SELECT * FROM inbox WHERE id=?", id))!, ch = (await one("SELECT * FROM channels WHERE id=?", item.channel_id))!, p = platform(ch.platform);
  await run("UPDATE inbox SET status='sending' WHERE id=?", id);
  try {
    if (!p.reply) throw new SocialError(`${p.name} doesn't support replies.`);
    const m: Mention = { id: item.remote_id, author: item.author, authorId: item.author_id, text: item.body, meta: JSON.parse(item.meta) };
    const r = await p.reply(channelCreds(ch, automatic), m, item.reply, `reply-${id}`);
    await run("UPDATE inbox SET status='replied', replied_at=?, automatic=?, reason=NULL, url=coalesce(?,url) WHERE id=?", now(), +automatic, r.url ?? null, id);
    await log(automatic ? "Autoreply" : "Inbox", `Replied to ${item.author} on ${p.name}`);
  } catch (e) {
    const unsure = e instanceof SocialError && e.sent === "unknown";
    await run("UPDATE inbox SET status='waiting', reason=? WHERE id=?", unsure ? `${errorText(e)} The reply may have gone out. Check ${p.name} first.` : errorText(e), id);
    await log("Inbox", errorText(e), "error");
    if (!automatic) throw e;
  }
}

/* ---------- The clock ---------- */
const every = async (key: string, minutes: number) => { const k = `ran_${key}`; if (Date.now() - Number(setting(k, "0")) < minutes * 60_000) return false; await setSetting(k, String(Date.now())); return true; };
let ticking = false;
export async function tick() {
  if (ticking) return; ticking = true;
  try {
    for (const { id } of (await all("SELECT id FROM posts WHERE status='scheduled' AND due_at<=? ORDER BY due_at LIMIT 10", now()))) await publishPost(id);
    if ((await every("github", Number(setting("sync_minutes", "30"))))) await syncGitHub().catch(() => {});
    if (setting("autopilot", "1") === "1") {
      await announceReleases();
      if ((await every("news", 120))) await newsTick().catch(async e => await log("News", errorText(e), "error"));
      if ((await every("inbox", 5))) for (const ch of (await all("SELECT * FROM channels WHERE enabled=1"))) if (ch.platform !== "youtube" || Date.now() - (Date.parse(ch.polled_at ?? "") || 0) > yt.minutes() * 60_000 - 30_000) await pollChannel(ch, true);
      await yt.keepFresh();
      for (const { id } of (await all("SELECT i.id FROM inbox i JOIN channels c ON c.id=i.channel_id WHERE i.status='new' AND c.enabled=1 AND c.reply_mode<>'off' ORDER BY i.received_at LIMIT 10"))) await triage(id);
    }
  } catch (e) { await log("Automation", errorText(e), "error"); } finally { ticking = false; }
}
export async function startClock() {
  // Anything mid-send when the server stopped may or may not have gone out. A person decides.
  await run("UPDATE posts SET status='check', error='The server restarted while this was sending. Check the platform before trying again.' WHERE status='sending'");
  await run("UPDATE inbox SET status='waiting', reason='The server restarted while replying. Check the platform first.' WHERE status='sending'");
  await run("UPDATE inbox SET status='new' WHERE status='thinking'");
  if (DEMO) return;
  setTimeout(tick, 3000); setInterval(tick, 30_000);
}
