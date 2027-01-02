import { createHash } from "node:crypto";
import { all, getSecret, insert, log, now, one, run, setSecret, setSetting, setting, type Row } from "./db.ts";
import { open, seal, token } from "./crypto.ts";
import { SocialError, type Mention } from "./social/types.ts";
import { BASE_URL } from "./config.ts";

const env = process.env;
const YT = env.YOUTUBE_API ?? "https://www.googleapis.com/youtube/v3", UP = env.YOUTUBE_UPLOAD ?? "https://www.googleapis.com/upload/youtube/v3";
const AUTH = env.GOOGLE_AUTH ?? "https://accounts.google.com/o/oauth2/v2/auth", TOKEN = env.GOOGLE_TOKEN ?? "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
export const CALLBACK = "/auth/youtube", REDIRECT = BASE_URL + CALLBACK;
/** Google only returns to https addresses, or to this computer. */
export const canSignIn = BASE_URL.startsWith("https://") || /^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(BASE_URL);

/* ---------- The free limit ----------
 * Google gives each Google Cloud project 10,000 units and 100 uploads a day, shared by all its channels, from midnight Pacific time.
 * Every request here is paid for first, in one database step that refuses to pass the limit. A failed request stays paid for, as at Google.
 * https://developers.google.com/youtube/data/determine_quota_cost (checked 2027-01-01) */
export const FREE = { units: 10_000, uploads: 100 } as const;
/** The most the settings can allow. The gap covers a clock that differs from Google's. */
export const MOST = { units: 9_500, uploads: 95 } as const;
export const COST = { read: 1, write: 50 } as const;
type Bucket = keyof typeof FREE;
const num = (key: string, fallback: number, min: number, max: number) => { const v = Number(setting(key, String(fallback))); return Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback; };
export const cap = (b: Bucket) => (b === "units" ? num("yt_units", 9_000, 100, MOST.units) : num("yt_uploads", 20, 0, MOST.uploads));
/** Held back from automatic work, so there is always something left for you. */
export const kept = () => Math.min(cap("units"), num("yt_keep", 3_000, 0, MOST.units));
export const MINUTES = [["15", "15 minutes"], ["30", "30 minutes"], ["60", "hour"], ["360", "6 hours"]] as const;
export const minutes = () => num("yt_minutes", 15, 15, 360);

const PT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
export const quotaDay = (at = Date.now()) => PT.format(at);
/** The next midnight in California, an hour either way of summer time included. */
export function resetsAt(at = Date.now()) { const today = quotaDay(at); let t = Math.ceil(at / 9e5) * 9e5; while (quotaDay(t) === today) t += 9e5; return new Date(t).toISOString(); }

export class LimitError extends SocialError {}
const used = async (b: Bucket, day = quotaDay()) => (await one<{ used: number }>("SELECT used FROM yt_days WHERE day=? AND bucket=?", day, b))?.used ?? 0;
/** Postgres gives a sum back as text, hence Number. */
const autoUsed = async (day: string, channel?: number) => Number((await one(`SELECT coalesce(sum(used),0) n FROM yt_use WHERE day=? AND bucket='units' AND auto=1${channel === undefined ? "" : " AND channel_id=?"}`, day, ...(channel === undefined ? [] : [channel])))!.n);
/** Automatic work is shared out evenly, so one busy channel can't starve the rest. */
export const share = async () => Math.floor((cap("units") - kept()) / Math.max(1, (await one<{ n: number }>("SELECT count(*) n FROM channels WHERE platform='youtube' AND enabled=1"))!.n));
export async function spend(channel: number, auto: boolean, cost: number, b: Bucket = "units") {
  const day = quotaDay();
  if (auto && ((await autoUsed(day, channel)) + cost > (await share()) || (await used(b, day)) + cost > cap(b) - kept())) throw new LimitError("Automatic YouTube work has used its share of today’s free limit. It carries on after midnight Pacific time.");
  await run("INSERT INTO yt_days(day,bucket,used) VALUES(?,?,0) ON CONFLICT DO NOTHING", day, b);
  if (!(await run("UPDATE yt_days SET used=used+? WHERE day=? AND bucket=? AND used<=?", cost, day, b, cap(b) - cost)))
    throw new LimitError(b === "uploads" ? "That’s all the uploads you allow in a day. It resets at midnight Pacific time." : "Stopped here to stay inside YouTube’s free limit. It resets at midnight Pacific time.");
  await run("INSERT INTO yt_use(day,channel_id,bucket,auto,used) VALUES(?,?,?,?,?) ON CONFLICT(day,channel_id,bucket,auto) DO UPDATE SET used=yt_use.used+excluded.used", day, channel, b, +auto, cost);
}
/** Google says the day is used up, perhaps by another app on the same project. Nothing more is sent until it resets. */
const usedUp = async (b: Bucket) => { await run("INSERT INTO yt_days(day,bucket,used) VALUES(?,?,?) ON CONFLICT(day,bucket) DO UPDATE SET used=excluded.used", quotaDay(), b, FREE[b]); };
export async function usage() {
  const day = quotaDay(), rows = await all<{ channel_id: number; bucket: Bucket; auto: number; used: number }>("SELECT channel_id,bucket,auto,used FROM yt_use WHERE day=?", day);
  return { units: await used("units", day), uploads: await used("uploads", day), auto: await autoUsed(day), rows, resets: resetsAt() };
}
export async function saveLimits(f: { units: string; keep: string; uploads: string; minutes: string }) {
  const whole = (v: string, name: string, max: number) => { const n = Number(v); if (v === "" || !Number.isInteger(n) || n < 0 || n > max) throw new Error(`${name} must be a whole number from 0 to ${max.toLocaleString("en-US")}.`); return n; };
  const u = whole(f.units, "The daily limit", MOST.units), k = whole(f.keep, "The part kept for you", MOST.units), v = whole(f.uploads, "Uploads", MOST.uploads);
  if (u < 100) throw new Error("The daily limit must be at least 100.");
  if (k > u) throw new Error("The part kept for you can’t be more than the daily limit.");
  await setSetting("yt_units", String(u)); await setSetting("yt_keep", String(k)); await setSetting("yt_uploads", String(v));
  if (MINUTES.some(m => m[0] === f.minutes)) await setSetting("yt_minutes", f.minutes);
}

/* ---------- The Google app: set up once, used by every channel ---------- */
export const clientId = () => setting("yt_client_id"), clientReady = () => !!clientId() && !!getSecret("yt_client_secret");
export async function saveClient(id: string, secret: string) {
  if (id.includes("@")) throw new Error("That’s an email address. The client ID is made by Google and ends in .apps.googleusercontent.com.");
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error("The client ID should end in .apps.googleusercontent.com.");
  if (!/^[\w-]{16,100}$/.test(secret)) throw new Error("That isn’t a Google client secret. It usually starts with GOCSPX-. It isn’t your Google password.");
  await setSecret("yt_client_secret", secret); await setSetting("yt_client_id", id); tokens.clear();
}
export async function saveClientFile(text: string) {
  let j: any; try { j = JSON.parse(text); } catch { throw new Error("That isn’t the file from Google. It’s called client_secret_….json."); }
  if (j?.installed) throw new Error("That client is a desktop app. Create one with the type “Web application”.");
  if (!j?.web?.client_id || !j.web.client_secret) throw new Error("That file has no client ID and secret in it. Download it from the client’s page on Google.");
  if (!(j.web.redirect_uris ?? []).includes(REDIRECT)) throw new Error(`The client is missing this site’s return address. On Google, add ${REDIRECT} under “Authorized redirect URIs”, then download the file again.`);
  await saveClient(String(j.web.client_id), String(j.web.client_secret));
}

/* ---------- Signing a channel in ---------- */
const attempts = new Map<string, { verifier: string; admin: number; at: number }>();
export function begin(admin: number) {
  if (!clientReady()) throw new Error("Set up the Google app first.");
  for (const [k, a] of attempts) if (Date.now() - a.at > 600_000) attempts.delete(k);
  const state = token(), verifier = token(48); attempts.set(state, { verifier, admin, at: Date.now() });
  const q = new URLSearchParams({ client_id: clientId(), redirect_uri: REDIRECT, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent select_account", state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
  return { state, url: `${AUTH}?${q}` };
}
async function google(body: Record<string, string>) {
  let res: Response; try { res = await fetch(TOKEN, { method: "POST", body: new URLSearchParams(body), signal: AbortSignal.timeout(20_000), redirect: "manual" }); } catch { throw new SocialError("Google didn’t answer in time."); }
  return { ok: res.ok, data: await res.json().catch(() => ({})) as any };
}
/** Finishes a sign-in and returns the id of the channel it added or reconnected. */
export async function finish(q: URLSearchParams, admin: number): Promise<{ id: number; name: string }> {
  const a = attempts.get(q.get("state") ?? ""); attempts.delete(q.get("state") ?? "");
  if (!a || a.admin !== admin || Date.now() - a.at > 600_000) throw new Error("That sign-in expired. Start again.");
  if (q.get("error")) throw new Error(q.get("error") === "access_denied" ? "Google sign-in was cancelled, or this Google account isn’t allowed to use your app yet." : `Google said: ${q.get("error")!.slice(0, 80)}`);
  const { ok, data } = await google({ grant_type: "authorization_code", code: q.get("code") ?? "", redirect_uri: REDIRECT, client_id: clientId(), client_secret: getSecret("yt_client_secret"), code_verifier: a.verifier });
  if (!ok) throw new Error(data.error === "invalid_client" ? "Google doesn’t accept the client secret. Save the client again under Setup." : `Google refused the sign-in: ${String(data.error_description ?? data.error ?? "no reason given").slice(0, 160)}`);
  if (!String(data.scope ?? "").split(" ").includes(SCOPE)) throw new Error("Tick the box that lets this site manage your YouTube channel, on Google’s page. Try again.");
  if (!data.refresh_token) throw new Error("Google didn’t give lasting access. Try again.");
  const r = await ask(0, false, COST.read, `/channels?${CHANNEL}`, {}, data.access_token), c = r.items?.[0];
  if (!c) throw new Error("That Google account has no YouTube channel. Pick the channel itself on Google’s second screen.");
  const creds = seal(JSON.stringify({ refresh_token: data.refresh_token, client_id: clientId() }), "channel:youtube"), name = String(c.snippet.title);
  // A channel connected before this page existed has no YouTube id yet, so it's found by name.
  const old = (await one("SELECT channel_id id FROM yt_channels WHERE remote_id=?", c.id)) ?? (await one("SELECT id FROM channels WHERE platform='youtube' AND label=? AND id NOT IN (SELECT channel_id FROM yt_channels)", name));
  if (old) await run("UPDATE channels SET creds=?, label=?, status='', enabled=1 WHERE id=?", creds, name, old.id);
  const id = old?.id ?? (await insert("INSERT INTO channels(platform,label,creds,created_at) VALUES('youtube',?,?,?)", name, creds, now()));
  tokens.set(id, { t: data.access_token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 120_000 });
  await keepChannel(id, c);
  return { id, name };
}
const tokens = new Map<number, { t: string; until: number }>();
async function access(id: number): Promise<string> {
  const had = tokens.get(id); if (had && had.until > Date.now()) return had.t;
  const ch = await channel(id), c = JSON.parse(open(ch.creds, "channel:youtube"));
  const { ok, data } = await google({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.client_id ?? clientId(), client_secret: c.client_secret ?? getSecret("yt_client_secret") });
  if (!ok) {
    if (!/^(invalid_grant|unauthorized_client|invalid_client)$/.test(data.error)) throw new SocialError("Google sign-in isn’t working right now. Try again soon.");
    const why = "Google signed this channel out. Reconnect it."; await run("UPDATE channels SET status=? WHERE id=?", why, id); throw new SocialError(why);
  }
  tokens.set(id, { t: data.access_token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 120_000 });
  return data.access_token;
}

/* ---------- Every request to YouTube goes through here ---------- */
const plainText = (s: unknown) => String(s ?? "").replace(/<[^>]+>/g, "").slice(0, 220);
async function refused(res: Response, b: Bucket, writes: boolean): Promise<never> {
  const e = (await res.json().catch(() => null) as any)?.error, why = String(e?.errors?.[0]?.reason ?? "");
  if (/^(quotaExceeded|dailyLimitExceeded)$/.test(why)) { await usedUp(b); throw new LimitError("Google says today’s free limit is used up, perhaps by something else on the same Google project. Nothing more is sent until midnight Pacific time."); }
  if (why === "uploadLimitExceeded") throw new SocialError("YouTube won’t take more uploads for this channel today. This is the channel’s own limit.");
  if (why === "accessNotConfigured") throw new SocialError("YouTube Data API v3 isn’t switched on in your Google project. That’s step 1 under Setup.");
  throw new SocialError(`YouTube answered ${res.status}${e?.message ? `: ${plainText(e.message)}` : ""}`, writes && res.status >= 500 ? "unknown" : "no");
}
async function ask(channel: number, auto: boolean, cost: number, path: string, init: RequestInit = {}, bearer?: string): Promise<any> {
  const t = bearer ?? (await access(channel)), writes = !!init.method && init.method !== "GET";
  await spend(channel, auto, cost);
  let res: Response; try { res = await fetch(path.startsWith("http") ? path : YT + path, { ...init, headers: { ...init.headers as any, authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(writes ? 60_000 : 25_000), redirect: "manual" }); }
  catch { throw new SocialError("YouTube didn’t answer in time.", writes ? "unknown" : "no"); }
  if (res.status === 401) tokens.delete(channel);
  if (!res.ok) return refused(res, "units", writes);
  return res.status === 204 ? {} : res.json().catch(() => ({}));
}
const body = (method: string, b: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const q = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();

/* ---------- What is kept here, so looking around costs nothing ---------- */
const CHANNEL = q({ part: "snippet,statistics,contentDetails,brandingSettings", mine: "true" }), VIDEO = "snippet,status,statistics,contentDetails";
export async function channel(id: number): Promise<Row> { const r = await one("SELECT * FROM channels WHERE id=? AND platform='youtube'", id); if (!r) throw new Error("That channel isn’t connected any more."); return r; }
const FULL = "SELECT c.*, y.remote_id, y.handle, y.thumb, y.subs, y.views, y.videos, y.uploads, y.about, y.playlists, y.synced_at FROM channels c LEFT JOIN yt_channels y ON y.channel_id=c.id WHERE c.platform='youtube'";
export const channels = () => all(`${FULL} ORDER BY c.id`);
export async function full(id: number) { await channel(id); return (await one(`${FULL} AND c.id=?`, id))!; }
const thumb = (t: any) => String(t?.medium?.url ?? t?.high?.url ?? t?.default?.url ?? "");
async function keepChannel(id: number, c: any) {
  const b = c.brandingSettings?.channel ?? {};
  await run(`INSERT INTO yt_channels(channel_id,remote_id,handle,thumb,subs,views,videos,uploads,about) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_id) DO UPDATE SET remote_id=excluded.remote_id, handle=excluded.handle, thumb=excluded.thumb, subs=excluded.subs, views=excluded.views, videos=excluded.videos, uploads=excluded.uploads, about=excluded.about`,
    id, c.id, c.snippet.customUrl ?? "", thumb(c.snippet.thumbnails), c.statistics?.hiddenSubscriberCount ? null : Number(c.statistics?.subscriberCount ?? 0), Number(c.statistics?.viewCount ?? 0), Number(c.statistics?.videoCount ?? 0), c.contentDetails?.relatedPlaylists?.uploads ?? "", JSON.stringify({ description: b.description ?? c.snippet.description ?? "", keywords: b.keywords ?? "", country: b.country ?? "" }));
  await run("UPDATE channels SET label=? WHERE id=?", c.snippet.title, id);
}
async function keepVideo(id: number, v: any) {
  const s = v.snippet ?? {}, st = v.status ?? {}, n = v.statistics ?? {};
  await run(`INSERT INTO yt_videos(channel_id,video_id,title,privacy,publish_at,published_at,thumb,views,likes,comments,length) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(channel_id,video_id) DO UPDATE SET title=excluded.title, privacy=excluded.privacy, publish_at=excluded.publish_at, published_at=excluded.published_at, thumb=excluded.thumb, views=excluded.views, likes=excluded.likes, comments=excluded.comments, length=excluded.length`,
    id, v.id, s.title ?? "", st.privacyStatus ?? "private", st.publishAt ?? null, s.publishedAt ?? now(), thumb(s.thumbnails), Number(n.viewCount ?? 0), Number(n.likeCount ?? 0), Number(n.commentCount ?? 0), v.contentDetails?.duration ?? "");
}
export const videos = (id: number) => all("SELECT * FROM yt_videos WHERE channel_id=? ORDER BY published_at DESC LIMIT 2000", id);
/** Reads the channel, its playlists and its newest 50 videos (4 units), or every video (2 more units for each 50). */
export async function refresh(id: number, o: { auto?: boolean; every?: boolean } = {}) {
  const auto = !!o.auto, c = (await ask(id, auto, COST.read, `/channels?${CHANNEL}`)).items?.[0]; if (!c) throw new Error("YouTube didn’t return this channel.");
  await keepChannel(id, c); await readPlaylists(id, auto);
  const list = c.contentDetails?.relatedPlaylists?.uploads, seen = new Set<string>(); let page: string | undefined, whole = false;
  if (list) for (let i = 0; i < (o.every ? 40 : 1); i++) {
    const r = await ask(id, auto, COST.read, `/playlistItems?${q({ part: "contentDetails", playlistId: list, maxResults: 50, pageToken: page })}`).catch(e => { if (/ 404/.test(e.message)) return { items: [] }; throw e; }); // a channel with no videos yet
    const ids = (r.items as any[]).map(v => String(v.contentDetails.videoId));
    if (ids.length) for (const v of (await ask(id, auto, COST.read, `/videos?${q({ part: VIDEO, id: ids.join(","), maxResults: 50 })}`)).items) { seen.add(v.id); await keepVideo(id, v); }
    page = r.nextPageToken; if (!page) { whole = true; break; }
  }
  // Only a complete read can tell that a video is gone.
  if (whole) for (const v of await all("SELECT video_id FROM yt_videos WHERE channel_id=?", id)) if (!seen.has(v.video_id)) await run("DELETE FROM yt_videos WHERE channel_id=? AND video_id=?", id, v.video_id);
  await run("UPDATE yt_channels SET synced_at=? WHERE channel_id=?", now(), id); await run("UPDATE channels SET status='' WHERE id=?", id);
  return seen.size;
}

/* ---------- Videos ---------- */
export const CATEGORIES: Record<string, string> = { "1": "Film and animation", "2": "Cars and vehicles", "10": "Music", "15": "Pets and animals", "17": "Sports", "19": "Travel and events", "20": "Gaming", "22": "People and blogs", "23": "Comedy", "24": "Entertainment", "25": "News and politics", "26": "How-to and style", "27": "Education", "28": "Science and technology", "29": "Nonprofits and activism" };
export const PRIVACY = { private: "Private", unlisted: "Unlisted", public: "Public" } as const;
const PRIV = (v: string) => { if (!Object.hasOwn(PRIVACY, v)) throw new Error("Choose who can see it."); return v; };
const VID = (v: string) => { if (!/^[\w-]{6,20}$/.test(v)) throw new Error("That video doesn’t exist."); return v; };
const LIST = (v: string) => { if (!/^[\w-]{6,80}$/.test(v)) throw new Error("That playlist doesn’t exist."); return v; };
export interface Details { title: string; description: string; tags: string; category: string; privacy: string; publishAt: string; kids: boolean; synthetic: boolean }
function details(d: Details) {
  const title = d.title.trim(), description = d.description.replace(/\r\n/g, "\n"), tags = d.tags.split(",").map(t => t.trim()).filter(Boolean);
  if (!title || [...title].length > 100) throw new Error("The title needs 1 to 100 characters.");
  if (Buffer.byteLength(description) > 5000) throw new Error("The description is too long. YouTube allows 5,000 bytes.");
  if (/[<>]/.test(title + description)) throw new Error("YouTube doesn’t allow < or > in titles and descriptions.");
  if (tags.reduce((n, t) => n + t.length + (t.includes(" ") ? 3 : 1), 0) > 500) throw new Error("The tags are too long together. YouTube allows 500 characters.");
  if (!Object.hasOwn(CATEGORIES, d.category)) throw new Error("Choose a category.");
  const at = d.publishAt ? new Date(d.publishAt) : null; if (at && (isNaN(+at) || +at < Date.now())) throw new Error("The publish time must be in the future.");
  return { snippet: { title, description, tags, categoryId: d.category }, status: { privacyStatus: at ? "private" : PRIV(d.privacy), ...(at ? { publishAt: at.toISOString() } : {}), selfDeclaredMadeForKids: d.kids, containsSyntheticMedia: d.synthetic } };
}
export async function video(id: number, vid: string) {
  const v = (await ask(id, false, COST.read, `/videos?${q({ part: VIDEO, id: VID(vid) })}`)).items?.[0]; if (!v) throw new Error("That video isn’t on YouTube any more.");
  if (v.snippet.channelId !== (await full(id)).remote_id) throw new Error("That video belongs to another channel.");
  return v;
}
const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
/** An update replaces everything it names, so what this page doesn't show is read first and sent back as it was. */
export async function saveVideo(id: number, vid: string, d: Details) {
  const want = details(d), v = await video(id, vid);
  const snippet = { ...pick(v.snippet, ["defaultLanguage", "defaultAudioLanguage"]), ...want.snippet }, status = { ...pick(v.status, ["license", "embeddable", "publicStatsViewable"]), ...want.status };
  const r = await ask(id, false, COST.write, "/videos?part=snippet,status", body("PUT", { id: vid, snippet, status }));
  await keepVideo(id, { ...v, snippet: { ...v.snippet, ...snippet, ...r.snippet }, status: r.status ?? status });
}
export async function deleteVideo(id: number, vid: string) { await ask(id, false, COST.write, `/videos?id=${VID(vid)}`, { method: "DELETE" }); await run("DELETE FROM yt_videos WHERE channel_id=? AND video_id=?", id, vid); }
export async function setThumbnail(id: number, vid: string, f: File) {
  const b = new Uint8Array(await f.arrayBuffer()), type = b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b[0] === 0x89 && b[1] === 0x50 ? "image/png" : "";
  if (!type) throw new Error("Use a JPG or PNG."); if (b.length > 30_000_000) throw new Error("That picture is over 30 MB.");
  const r = await ask(id, false, COST.write, `${UP}/thumbnails/set?videoId=${VID(vid)}&uploadType=media`, { method: "POST", headers: { "content-type": type }, body: b });
  const t = thumb(r.items?.[0]); if (t) await run("UPDATE yt_videos SET thumb=? WHERE channel_id=? AND video_id=?", t, id, vid);
}

/* Uploads: the browser sends pieces here and each goes straight on to Google, so nothing big is kept and a dropped connection carries on. */
export const PIECE = 8 * 1024 * 1024;
interface Upload { url: string; channel: number; size: number; at: number; done?: string }
const uploads = new Map<string, Upload>();
export async function startUpload(id: number, d: Details, size: number, type: string) {
  const want = details(d); if (!Number.isSafeInteger(size) || size < 1 || size > 256 * 1024 ** 3) throw new Error("Choose a video file, up to 256 GB.");
  if (!/^video\/[\w.+-]+$/.test(type)) type = "application/octet-stream";
  const t = await access(id); await spend(id, false, 1, "uploads");
  let res: Response; try { res = await fetch(`${UP}/videos?uploadType=resumable&part=snippet,status`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(size), "x-upload-content-type": type }, body: JSON.stringify(want), signal: AbortSignal.timeout(30_000), redirect: "manual" }); } catch { throw new SocialError("YouTube didn’t answer in time."); }
  if (!res.ok) return refused(res, "uploads", false);
  const url = res.headers.get("location"); if (!url || new URL(url).host !== new URL(UP).host) throw new Error("YouTube didn’t open the upload.");
  for (const [k, u] of uploads) if (Date.now() - u.at > 864e5) uploads.delete(k);
  const key = token(); uploads.set(key, { url, channel: id, size, at: Date.now() });
  return { key, piece: PIECE };
}
/** Sends one piece, or with none asks how far it got. Returns where to go on from, or the finished video. */
export async function sendPiece(id: number, key: string, from: number, piece?: Blob): Promise<{ next: number } | { video: string }> {
  const u = uploads.get(key); if (!u || u.channel !== id) throw new Error("This upload was lost when the server restarted. Check YouTube, then start it again.");
  if (u.done) return { video: u.done }; // the browser missed the first answer
  if (piece && (!Number.isSafeInteger(from) || from < 0 || !piece.size || piece.size > PIECE || from + piece.size > u.size)) throw new Error("That piece of the video doesn’t fit.");
  let res: Response; try { res = await fetch(u.url, { method: "PUT", headers: { "content-range": piece ? `bytes ${from}-${from + piece.size - 1}/${u.size}` : `bytes */${u.size}` }, body: piece ?? "", signal: AbortSignal.timeout(180_000), redirect: "manual" }); } catch { throw new SocialError("The connection to YouTube dropped.", "no", true); }
  u.at = Date.now();
  if (res.status === 308) { const m = /-(\d+)$/.exec(res.headers.get("range") ?? ""); return { next: m ? Number(m[1]) + 1 : 0 }; }
  if (res.status >= 500) throw new SocialError("YouTube had a problem with that piece.", "no", true);
  if (!res.ok) { uploads.delete(key); return refused(res, "uploads", false); }
  const v = await res.json() as any; u.done = v.id; await keepVideo(id, v); return { video: v.id };
}

/* ---------- Playlists ---------- */
export interface Playlist { id: string; title: string; description: string; privacy: string; count: number }
export const playlistsOf = (ch: Row): Playlist[] => { try { return JSON.parse(ch.playlists || "[]"); } catch { return []; } };
async function readPlaylists(id: number, auto = false) {
  const out: Playlist[] = []; let page: string | undefined;
  for (let i = 0; i < 10; i++) { const r = await ask(id, auto, COST.read, `/playlists?${q({ part: "snippet,status,contentDetails", mine: "true", maxResults: 50, pageToken: page })}`); for (const p of r.items ?? []) out.push({ id: p.id, title: p.snippet.title, description: p.snippet.description ?? "", privacy: p.status?.privacyStatus ?? "private", count: p.contentDetails?.itemCount ?? 0 }); page = r.nextPageToken; if (!page) break; }
  await keepLists(id, out);
}
const keepLists = (id: number, l: Playlist[]) => run("UPDATE yt_channels SET playlists=? WHERE channel_id=?", JSON.stringify(l), id);
const changeLists = async (id: number, fn: (l: Playlist[]) => Playlist[]) => keepLists(id, fn(playlistsOf(await full(id))));
export async function savePlaylist(id: number, list: string | null, v: { title: string; description: string; privacy: string }) {
  const title = v.title.trim(); if (!title || [...title].length > 150) throw new Error("The name needs 1 to 150 characters.");
  const b = { ...(list ? { id: LIST(list) } : {}), snippet: { title, description: v.description.slice(0, 5000) }, status: { privacyStatus: PRIV(v.privacy) } };
  const r = await ask(id, false, COST.write, "/playlists?part=snippet,status", body(list ? "PUT" : "POST", b)), made = { title, description: b.snippet.description, privacy: v.privacy };
  await changeLists(id, l => (list ? l.map(p => (p.id === list ? { ...p, ...made } : p)) : [{ id: r.id, count: 0, ...made }, ...l]));
  return list ?? String(r.id);
}
export async function deletePlaylist(id: number, list: string) { await ask(id, false, COST.write, `/playlists?id=${LIST(list)}`, { method: "DELETE" }); await changeLists(id, l => l.filter(p => p.id !== list)); }
export async function playlistItems(id: number, list: string) {
  const out: { id: string; video: string; title: string; thumb: string }[] = []; let page: string | undefined;
  for (let i = 0; i < 4; i++) { const r = await ask(id, false, COST.read, `/playlistItems?${q({ part: "snippet", playlistId: LIST(list), maxResults: 50, pageToken: page })}`); for (const p of r.items ?? []) out.push({ id: p.id, video: p.snippet.resourceId.videoId, title: p.snippet.title, thumb: thumb(p.snippet.thumbnails) }); page = r.nextPageToken; if (!page) break; }
  return out;
}
export async function addToPlaylist(id: number, list: string, vid: string) { await ask(id, false, COST.write, "/playlistItems?part=snippet", body("POST", { snippet: { playlistId: LIST(list), resourceId: { kind: "youtube#video", videoId: VID(vid) } } })); await changeLists(id, l => l.map(p => (p.id === list ? { ...p, count: p.count + 1 } : p))); }
export async function removeFromPlaylist(id: number, list: string, item: string) { await ask(id, false, COST.write, `/playlistItems?${q({ id: item.slice(0, 200) })}`, { method: "DELETE" }); await changeLists(id, l => l.map(p => (p.id === list ? { ...p, count: Math.max(0, p.count - 1) } : p))); }

/* ---------- Comments ---------- */
const remote = async (id: number, auto = false): Promise<string> => { const r = (await full(id)).remote_id; if (r) return r; const c = (await ask(id, auto, COST.read, `/channels?${CHANNEL}`)).items?.[0]; if (!c) throw new SocialError("That Google account has no YouTube channel."); await keepChannel(id, c); return c.id; };
export interface Comment { id: string; author: string; authorId: string; text: string; at: string; video: string; replies: number }
export async function comments(id: number, held = false, auto = false): Promise<Comment[]> {
  const me = await remote(id, auto), r = await ask(id, auto, COST.read, `/commentThreads?${q({ part: "snippet", order: "time", textFormat: "plainText", maxResults: 50, allThreadsRelatedToChannelId: me, moderationStatus: held ? "heldForReview" : undefined })}`);
  return (r.items ?? []).map((t: any) => { const c = t.snippet.topLevelComment, s = c.snippet; return { id: c.id, author: s.authorDisplayName, authorId: s.authorChannelId?.value ?? s.authorDisplayName, text: s.textDisplay, at: new Date(s.publishedAt).toISOString(), video: t.snippet.videoId ?? "", replies: t.snippet.totalReplyCount ?? 0 }; });
}
export async function newComments(id: number, cursor: string | null, auto: boolean): Promise<{ items: Mention[]; cursor: string | null }> {
  const me = await remote(id, auto), items = (await comments(id, false, auto)).filter(c => c.authorId !== me && (!cursor || c.at > cursor)).map((c): Mention => ({ id: c.id, author: c.author, authorId: c.authorId, text: c.text, at: c.at, url: `https://www.youtube.com/watch?v=${c.video}&lc=${c.id}` }));
  return { items, cursor: items.map(i => i.at!).sort().pop() ?? cursor };
}
export async function answer(id: number, comment: string, text: string, auto = false) { if (!text.trim()) throw new Error("Write a reply first."); const r = await ask(id, auto, COST.write, "/comments?part=snippet", body("POST", { snippet: { parentId: comment, textOriginal: text.trim().slice(0, 10_000) } })); return { id: String(r.id) }; }
export const moderate = (id: number, comment: string, to: "published" | "rejected") => ask(id, false, COST.write, `/comments/setModerationStatus?${q({ id: comment, moderationStatus: to })}`, { method: "POST" });

/* ---------- The channel itself ---------- */
export async function saveAbout(id: number, v: { description: string; keywords: string; country: string }) {
  const description = v.description.replace(/\r\n/g, "\n"), country = v.country.trim().toUpperCase();
  if (description.length > 1000) throw new Error("The description can have up to 1,000 characters."); if (v.keywords.length > 500) throw new Error("Keywords can have up to 500 characters."); if (country && !/^[A-Z]{2}$/.test(country)) throw new Error("Write the country as two letters, such as US.");
  const c = (await ask(id, false, COST.read, `/channels?${CHANNEL}`)).items?.[0]; if (!c) throw new Error("YouTube didn’t return this channel.");
  const ch = { ...c.brandingSettings?.channel, description, keywords: v.keywords.trim(), country: country || undefined };
  await ask(id, false, COST.write, "/channels?part=brandingSettings", body("PUT", { id: c.id, brandingSettings: { channel: ch } }));
  await keepChannel(id, { ...c, brandingSettings: { channel: ch } });
}
export async function disconnect(id: number) { await channel(id); tokens.delete(id); await run("DELETE FROM channels WHERE id=?", id); }

/** Keeps numbers fresh every six hours. A channel that fails waits its turn like the rest. */
const tried = new Map<number, number>();
export async function keepFresh() {
  for (const c of await channels()) {
    if (!c.enabled || Date.now() - Math.max(Date.parse(c.synced_at ?? "") || 0, tried.get(c.id) ?? 0) < 6 * 36e5) continue;
    tried.set(c.id, Date.now()); await refresh(c.id, { auto: true }).catch(async e => { if (!(e instanceof LimitError)) await log("YouTube", `${c.label}: ${e.message}`, "warn"); });
  }
}
