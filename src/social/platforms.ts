import { createHmac, randomBytes } from "node:crypto";
import { call, json, site, SocialError, withLink, type Creds, type Mention, type Platform } from "./types.ts";

const strip = (h: string) => h.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim();
const newest = (ids: string[], old: string | null) => ids.reduce((a, b) => (!a || b.length > a.length || (b.length === a.length && b > a) ? b : a), old ?? "") || null;

/* ---------- Bluesky ---------- */
const bskySessions = new Map<string, { jwt: string; did: string; until: number }>();
async function bsky(c: Creds) {
  const pds = site(c.service || "https://bsky.social"), k = `${pds}|${c.handle}|${c.password}`;
  let s = bskySessions.get(k);
  if (!s || s.until < Date.now()) {
    const { data } = await call("Bluesky", `${pds}/xrpc/com.atproto.server.createSession`, json({ identifier: c.handle, password: c.password }));
    s = { jwt: data.accessJwt, did: data.did, until: Date.now() + 60 * 60_000 }; bskySessions.set(k, s);
  }
  return { pds, did: s.did, auth: { authorization: `Bearer ${s.jwt}` } };
}
export function facets(text: string) {
  const enc = new TextEncoder(), out: any[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s]+[^\s.,;:!?)\]]/g)) {
    const byteStart = enc.encode(text.slice(0, m.index)).length;
    out.push({ index: { byteStart, byteEnd: byteStart + enc.encode(m[0]).length }, features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }] });
  }
  return out;
}
async function bskyRecord(c: Creds, record: any) {
  const s = await bsky(c);
  const { data } = await call("Bluesky", `${s.pds}/xrpc/com.atproto.repo.createRecord`, json({ repo: s.did, collection: "app.bsky.feed.post", record: { $type: "app.bsky.feed.post", createdAt: new Date().toISOString(), facets: facets(record.text), ...record } }, s.auth));
  return { id: data.uri as string, url: `https://bsky.app/profile/${s.did}/post/${data.uri.split("/").pop()}` };
}
const bluesky: Platform = {
  id: "bluesky", name: "Bluesky", limit: 300, about: "Posts, and replies to mentions.", docs: "https://bsky.app/settings/app-passwords", linkSeparate: true,
  fields: [{ key: "handle", label: "Handle", help: "For example openrelease.bsky.social" }, { key: "password", label: "App password", secret: true, help: "Make one under Settings, App passwords. Don't use your main password." }, { key: "service", label: "Server", optional: true, value: "https://bsky.social" }],
  async verify(c) { bskySessions.clear(); await bsky(c); return `@${c.handle!.replace(/^@/, "")}`; },
  post: (c, o) => bskyRecord(c, { text: o.text, ...(o.link ? { embed: { $type: "app.bsky.embed.external", external: { uri: o.link, title: o.title ?? o.link, description: o.description ?? "" } } } : {}) }),
  async mentions(c, cursor) {
    const s = await bsky(c);
    const { data } = await call("Bluesky", `${s.pds}/xrpc/app.bsky.notification.listNotifications?limit=50`, { headers: s.auth });
    const items = (data.notifications as any[]).filter(n => (n.reason === "mention" || n.reason === "reply") && (!cursor || n.indexedAt > cursor)).map((n): Mention => ({
      id: n.uri, author: n.author.handle, authorId: n.author.did, text: n.record?.text ?? "", at: n.indexedAt, url: `https://bsky.app/profile/${n.author.did}/post/${n.uri.split("/").pop()}`,
      meta: { cid: n.cid, root: n.record?.reply?.root ?? { uri: n.uri, cid: n.cid } } }));
    return { items, cursor: data.notifications[0]?.indexedAt ?? cursor };
  },
  reply: (c, m, text) => bskyRecord(c, { text, reply: { root: m.meta!.root, parent: { uri: m.id, cid: m.meta!.cid } } }),
};

/* ---------- Mastodon ---------- */
const mAuth = (c: Creds) => ({ authorization: `Bearer ${c.token}` });
const mastodon: Platform = {
  id: "mastodon", name: "Mastodon", limit: 500, about: "Posts, and replies to mentions, on any Mastodon server.", docs: "https://docs.joinmastodon.org/client/token/",
  fields: [{ key: "server", label: "Server", help: "For example https://mastodon.social" }, { key: "token", label: "Access token", secret: true, help: "Preferences, Development, New application. Needs read and write:statuses." }],
  async verify(c) { return "@" + (await call("Mastodon", `${site(c.server!)}/api/v1/accounts/verify_credentials`, { headers: mAuth(c) })).data.acct; },
  async post(c, o) { const { data } = await call("Mastodon", `${site(c.server!)}/api/v1/statuses`, json({ status: withLink(o) }, { ...mAuth(c), "idempotency-key": o.key })); return { id: data.id, url: data.url }; },
  async mentions(c, cursor) {
    const { data } = await call("Mastodon", `${site(c.server!)}/api/v1/notifications?types[]=mention&limit=40${cursor ? `&since_id=${cursor}` : ""}`, { headers: mAuth(c) });
    return { cursor: newest(data.map((n: any) => n.id), cursor), items: data.filter((n: any) => n.status && n.status.visibility !== "direct").map((n: any): Mention => ({ id: n.status.id, author: n.account.acct, authorId: n.account.id, text: strip(n.status.content), url: n.status.url, at: n.created_at, meta: { visibility: n.status.visibility } })) };
  },
  async reply(c, m, text, key) { const { data } = await call("Mastodon", `${site(c.server!)}/api/v1/statuses`, json({ status: `@${m.author} ${text}`, in_reply_to_id: m.id, visibility: m.meta?.visibility ?? "public" }, { ...mAuth(c), "idempotency-key": key })); return { id: data.id, url: data.url }; },
};

/* ---------- X ---------- */
const pct = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase());
export function oauth1(c: Creds, method: string, url: string, nonce = randomBytes(16).toString("hex"), ts = Math.floor(Date.now() / 1000)) {
  const u = new URL(url);
  const o: Record<string, string> = { oauth_consumer_key: c.consumer_key!, oauth_nonce: nonce, oauth_signature_method: "HMAC-SHA1", oauth_timestamp: String(ts), oauth_token: c.access_token!, oauth_version: "1.0" };
  const params = [...Object.entries(o), ...u.searchParams.entries()].map(([k, v]) => [pct(k), pct(v)] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).map(p => p.join("=")).join("&");
  o.oauth_signature = createHmac("sha1", `${pct(c.consumer_secret!)}&${pct(c.access_secret!)}`).update(`${method}&${pct(u.origin + u.pathname)}&${pct(params)}`).digest("base64");
  return "OAuth " + Object.entries(o).map(([k, v]) => `${pct(k)}="${pct(v)}"`).join(", ");
}
const X = process.env.X_API ?? "https://api.x.com";
const xGet = (c: Creds, url: string) => call("X", url, { headers: { authorization: oauth1(c, "GET", url) } });
const xPost = async (c: Creds, body: unknown) => { const url = `${X}/2/tweets`; const { data } = await call("X", url, json(body, { authorization: oauth1(c, "POST", url) })); return { id: data.data.id, url: `https://x.com/i/status/${data.data.id}` }; };
const x: Platform = {
  id: "x", name: "X", limit: 280, about: "Posts, and replies to people who mention you. X bills per request, more for posts with a link.", docs: "https://developer.x.com",
  fields: [{ key: "consumer_key", label: "API key" }, { key: "consumer_secret", label: "API key secret", secret: true }, { key: "access_token", label: "Access token" }, { key: "access_secret", label: "Access token secret", secret: true, help: "Create all four in the X developer console with read and write access." }],
  async verify(c) { return "@" + (await xGet(c, `${X}/2/users/me`)).data.data.username; },
  post: (c, o) => xPost(c, { text: withLink(o) }),
  async mentions(c, cursor) {
    const me = (await xGet(c, `${X}/2/users/me`)).data.data.id;
    const { data } = await xGet(c, `${X}/2/users/${me}/mentions?max_results=25&tweet.fields=created_at,author_id&expansions=author_id${cursor ? `&since_id=${cursor}` : ""}`);
    const names = new Map((data.includes?.users ?? []).map((u: any) => [u.id, u.username]));
    return { cursor: data.meta?.newest_id ?? cursor, items: (data.data ?? []).filter((t: any) => t.author_id !== me).map((t: any): Mention => ({ id: t.id, author: String(names.get(t.author_id) ?? t.author_id), authorId: t.author_id, text: t.text, at: t.created_at, url: `https://x.com/i/status/${t.id}` })) };
  },
  reply: (c, m, text) => xPost(c, { text, reply: { in_reply_to_tweet_id: m.id } }),
};

/* ---------- Meta: Threads, Facebook Pages, Instagram ---------- */
const form = (o: Record<string, string>): RequestInit => ({ method: "POST", body: new URLSearchParams(o) });
const TH = process.env.THREADS_API ?? "https://graph.threads.com/v1.0";
const FB = process.env.GRAPH_API ?? "https://graph.facebook.com/v27.0";
const bearer = (c: Creds) => ({ authorization: `Bearer ${c.token}` });
async function threadsPublish(c: Creds, body: Record<string, string>) {
  const me = (await call("Threads", `${TH}/me?fields=id`, { headers: bearer(c) })).data.id;
  const box = (await call("Threads", `${TH}/${me}/threads`, { ...form({ media_type: "TEXT", ...body }), headers: bearer(c) })).data.id;
  const { data } = await call("Threads", `${TH}/${me}/threads_publish`, { ...form({ creation_id: box }), headers: bearer(c) });
  const link = await call("Threads", `${TH}/${data.id}?fields=permalink`, { headers: bearer(c) }).catch(() => null);
  return { id: data.id, url: link?.data.permalink };
}
const threads: Platform = {
  id: "threads", name: "Threads", limit: 500, about: "Posts, and answers to replies on your posts.", docs: "https://developers.facebook.com/docs/threads", linkSeparate: true,
  fields: [{ key: "token", label: "Long-lived access token", secret: true, help: "Needs threads_basic, threads_content_publish, threads_read_replies and threads_manage_replies. Lasts 60 days." }],
  async verify(c) { return "@" + (await call("Threads", `${TH}/me?fields=id,username`, { headers: bearer(c) })).data.username; },
  post: (c, o) => threadsPublish(c, { text: o.text, ...(o.link ? { link_attachment: o.link } : {}) }),
  async mentions(c, cursor) {
    const me = (await call("Threads", `${TH}/me?fields=username`, { headers: bearer(c) })).data.username;
    const posts = (await call("Threads", `${TH}/me/threads?fields=id&limit=10`, { headers: bearer(c) })).data.data as any[];
    const items: Mention[] = [];
    for (const p of posts) for (const r of (await call("Threads", `${TH}/${p.id}/replies?fields=id,text,username,timestamp,permalink`, { headers: bearer(c) })).data.data ?? [])
      if (r.username !== me && (!cursor || new Date(r.timestamp).toISOString() > cursor)) items.push({ id: r.id, author: r.username, authorId: r.username, text: r.text ?? "", at: new Date(r.timestamp).toISOString(), url: r.permalink });
    return { items, cursor: items.map(i => i.at!).sort().pop() ?? cursor };
  },
  reply: (c, m, text) => threadsPublish(c, { text, reply_to_id: m.id }),
};
const facebook: Platform = {
  id: "facebook", name: "Facebook Page", limit: 5000, about: "Page posts, and replies to comments on them.", docs: "https://developers.facebook.com/docs/pages-api", linkSeparate: true,
  fields: [{ key: "page", label: "Page ID" }, { key: "token", label: "Page access token", secret: true, help: "Needs pages_manage_posts, pages_read_user_content and pages_manage_engagement." }],
  async verify(c) { return (await call("Facebook", `${FB}/${c.page}?fields=name`, { headers: bearer(c) })).data.name; },
  async post(c, o) { const { data } = await call("Facebook", `${FB}/${c.page}/feed`, { ...form({ message: o.text, ...(o.link ? { link: o.link } : {}) }), headers: bearer(c) }); return { id: data.id, url: `https://www.facebook.com/${data.id}` }; },
  async mentions(c, cursor) {
    const { data } = await call("Facebook", `${FB}/${c.page}/posts?limit=10&fields=comments.limit(25).order(reverse_chronological){id,message,from,created_time,permalink_url}`, { headers: bearer(c) });
    const items = (data.data as any[]).flatMap(p => p.comments?.data ?? []).map((m: any): Mention => ({ id: m.id, author: m.from?.name ?? "Someone", authorId: m.from?.id ?? "", text: m.message ?? "", at: new Date(m.created_time).toISOString(), url: m.permalink_url })).filter(m => m.authorId !== c.page && (!cursor || m.at! > cursor));
    return { items, cursor: items.map(i => i.at!).sort().pop() ?? cursor };
  },
  async reply(c, m, text) { const { data } = await call("Facebook", `${FB}/${m.id}/comments`, { ...form({ message: text }), headers: bearer(c) }); return { id: data.id }; },
};
const instagram: Platform = {
  id: "instagram", name: "Instagram", limit: 2200, about: "Image posts using the project's share image, and replies to comments.", docs: "https://developers.facebook.com/docs/instagram-platform", needsImage: true,
  fields: [{ key: "user", label: "Instagram professional account ID" }, { key: "token", label: "Access token", secret: true, help: "Needs instagram_basic, instagram_content_publish and instagram_manage_comments. The site must be on a public address so Instagram can fetch the image." }],
  async verify(c) { return "@" + (await call("Instagram", `${FB}/${c.user}?fields=username`, { headers: bearer(c) })).data.username; },
  async post(c, o) {
    if (!o.image?.startsWith("https://")) throw new SocialError("Instagram needs a public https image. Set BASE_URL to the live site.");
    const box = (await call("Instagram", `${FB}/${c.user}/media`, { ...form({ image_url: o.image, caption: withLink(o) }), headers: bearer(c) })).data.id;
    for (let i = 0; i < 10; i++) {
      const s = (await call("Instagram", `${FB}/${box}?fields=status_code`, { headers: bearer(c) })).data.status_code;
      if (s === "FINISHED") break;
      if (s === "ERROR" || s === "EXPIRED" || i === 9) throw new SocialError("Instagram couldn't process the image.");
      await Bun.sleep(2000);
    }
    const { data } = await call("Instagram", `${FB}/${c.user}/media_publish`, { ...form({ creation_id: box }), headers: bearer(c) });
    return { id: data.id };
  },
  async mentions(c, cursor) {
    const me = (await call("Instagram", `${FB}/${c.user}?fields=username`, { headers: bearer(c) })).data.username;
    const { data } = await call("Instagram", `${FB}/${c.user}/media?limit=10&fields=permalink,comments{id,text,username,timestamp}`, { headers: bearer(c) });
    const items = (data.data as any[]).flatMap(p => (p.comments?.data ?? []).map((m: any): Mention => ({ id: m.id, author: m.username, authorId: m.username, text: m.text, at: new Date(m.timestamp).toISOString(), url: p.permalink }))).filter(m => m.author !== me && (!cursor || m.at! > cursor));
    return { items, cursor: items.map(i => i.at!).sort().pop() ?? cursor };
  },
  async reply(c, m, text) { const { data } = await call("Instagram", `${FB}/${m.id}/replies`, { ...form({ message: text }), headers: bearer(c) }); return { id: data.id }; },
};

/* ---------- LinkedIn ---------- */
const LI = process.env.LINKEDIN_API ?? "https://api.linkedin.com";
const liHead = (c: Creds) => ({ ...bearer(c), "linkedin-version": c.version || "202610", "x-restli-protocol-version": "2.0.0" });
export const liEscape = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, m => "\\" + m);
const linkedin: Platform = {
  id: "linkedin", name: "LinkedIn", limit: 3000, about: "Posts only. LinkedIn limits its comment API to approved partners.", docs: "https://learn.microsoft.com/linkedin/marketing/", linkSeparate: true,
  fields: [{ key: "author", label: "Author URN", help: "urn:li:person:… or urn:li:organization:…" }, { key: "token", label: "Access token", secret: true, help: "Needs w_member_social, or w_organization_social for a company page. Lasts 60 days." }, { key: "version", label: "API version", optional: true, value: "202610", help: "LinkedIn retires each version after about a year." }],
  async verify(c) {
    if (!/^urn:li:(person|organization):[\w-]+$/.test(c.author ?? "")) throw new SocialError("The author should look like urn:li:organization:12345.");
    if (c.author!.includes(":person:")) return (await call("LinkedIn", `${LI}/v2/userinfo`, { headers: bearer(c) })).data.name;
    return (await call("LinkedIn", `${LI}/rest/organizations/${c.author!.split(":").pop()}`, { headers: liHead(c) })).data.localizedName;
  },
  async post(c, o) {
    const { headers } = await call("LinkedIn", `${LI}/rest/posts`, json({ author: c.author, commentary: liEscape(o.text), visibility: "PUBLIC", distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
      ...(o.link ? { content: { article: { source: o.link, title: o.title ?? o.link, description: o.description ?? "" } } } : {}) }, liHead(c)));
    const id = headers.get("x-restli-id") ?? "";
    return { id, url: id ? `https://www.linkedin.com/feed/update/${id}` : undefined };
  },
};

/* ---------- YouTube comments ---------- */
const YT = process.env.YOUTUBE_API ?? "https://www.googleapis.com/youtube/v3";
async function google(c: Creds) { return { authorization: `Bearer ${(await call("Google", process.env.GOOGLE_TOKEN ?? "https://oauth2.googleapis.com/token", form({ grant_type: "refresh_token", refresh_token: c.refresh_token!, client_id: c.client_id!, client_secret: c.client_secret! }))).data.access_token}` }; }
const youtube: Platform = {
  id: "youtube", name: "YouTube comments", limit: 1000, about: "Answers comments on your videos. It doesn't upload videos.", docs: "https://developers.google.com/youtube/v3/docs/commentThreads",
  fields: [{ key: "client_id", label: "Google client ID" }, { key: "client_secret", label: "Google client secret", secret: true }, { key: "refresh_token", label: "Refresh token", secret: true, help: "Needs the youtube.force-ssl scope." }],
  async verify(c) { const ch = (await call("YouTube", `${YT}/channels?part=snippet&mine=true`, { headers: await google(c) })).data.items?.[0]; if (!ch) throw new SocialError("That Google account has no YouTube channel."); return ch.snippet.title; },
  async mentions(c, cursor) {
    const h = await google(c), me = (await call("YouTube", `${YT}/channels?part=id&mine=true`, { headers: h })).data.items[0].id;
    const { data } = await call("YouTube", `${YT}/commentThreads?part=snippet&order=time&textFormat=plainText&maxResults=50&allThreadsRelatedToChannelId=${me}`, { headers: h });
    const items = (data.items as any[]).map((t): Mention => { const s = t.snippet.topLevelComment.snippet; return { id: t.snippet.topLevelComment.id, author: s.authorDisplayName, authorId: s.authorChannelId?.value ?? s.authorDisplayName, text: s.textDisplay, at: new Date(s.publishedAt).toISOString(), url: `https://www.youtube.com/watch?v=${t.snippet.videoId}&lc=${t.id}` }; }).filter(m => m.authorId !== me && (!cursor || m.at! > cursor));
    return { items, cursor: items.map(i => i.at!).sort().pop() ?? cursor };
  },
  async reply(c, m, text) { const { data } = await call("YouTube", `${YT}/comments?part=snippet`, json({ snippet: { parentId: m.id, textOriginal: text } }, await google(c))); return { id: data.id }; },
};

/* ---------- Discord, Telegram ---------- */
const discord: Platform = {
  id: "discord", name: "Discord", limit: 2000, about: "Announcements in one Discord channel.", docs: "https://support.discord.com/hc/articles/228383668",
  fields: [{ key: "webhook", label: "Webhook URL", secret: true, help: "Channel settings, Integrations, Webhooks." }],
  async verify(c) { if (!/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(c.webhook ?? "")) throw new SocialError("That isn't a Discord webhook URL."); return (await call("Discord", c.webhook!)).data.name; },
  async post(c, o) { const { data } = await call("Discord", `${c.webhook}?wait=true`, json({ content: withLink(o), allowed_mentions: { parse: [] } })); return { id: data.id }; },
};
const TG = process.env.TELEGRAM_API ?? "https://api.telegram.org";
const tg = async (c: Creds, method: string, body: unknown) => (await call("Telegram", `${TG}/bot${c.token}/${method}`, json(body))).data.result;
const telegram: Platform = {
  id: "telegram", name: "Telegram", limit: 4096, about: "Channel posts, and answers to messages in your group or to your bot.", docs: "https://core.telegram.org/bots",
  fields: [{ key: "token", label: "Bot token", secret: true, help: "From @BotFather. Add the bot to your channel as an admin." }, { key: "chat", label: "Channel or chat", help: "For example @openrelease" }],
  async verify(c) { const me = await tg(c, "getMe", {}); await tg(c, "getChat", { chat_id: c.chat }); return "@" + me.username; },
  async post(c, o) { const m = await tg(c, "sendMessage", { chat_id: c.chat, text: withLink(o) }); return { id: String(m.message_id), url: m.chat.username ? `https://t.me/${m.chat.username}/${m.message_id}` : undefined }; },
  async mentions(c, cursor) {
    const ups = await tg(c, "getUpdates", { offset: cursor ? Number(cursor) + 1 : undefined, timeout: 0, allowed_updates: ["message"] }) as any[];
    return { cursor: ups.length ? String(ups.at(-1).update_id) : cursor, items: ups.filter(u => u.message?.text && !u.message.from?.is_bot).map((u): Mention => ({ id: `${u.message.chat.id}:${u.message.message_id}`, author: u.message.from.username ?? u.message.from.first_name, authorId: String(u.message.from.id), text: u.message.text, at: new Date(u.message.date * 1000).toISOString() })) };
  },
  async reply(c, m, text) { const [chat, id] = m.id.split(":"); const r = await tg(c, "sendMessage", { chat_id: Number(chat), text, reply_parameters: { message_id: Number(id) } }); return { id: String(r.message_id) }; },
};

/* ---------- Everything else ---------- */
const postiz: Platform = {
  id: "postiz", name: "Postiz bridge", limit: 280, about: "Reaches the networks Postiz supports and this hub doesn't, such as Reddit, TikTok and Pinterest. Posting only.", docs: "https://docs.postiz.com/public-api",
  fields: [{ key: "base", label: "API address", value: "https://api.postiz.com/public/v1", help: "Change it if you host Postiz yourself." }, { key: "key", label: "API key", secret: true }, { key: "integration", label: "Account ID", help: "The ID of one account connected in Postiz." }, { key: "settings", label: "Extra settings (JSON)", optional: true, help: "Some networks need these, such as a subreddit. See the Postiz docs." }],
  async verify(c) {
    if (c.settings) try { JSON.parse(c.settings); } catch { throw new SocialError("Extra settings must be valid JSON."); }
    const list = (await call("Postiz", `${site(c.base!)}/integrations`, { headers: { authorization: c.key! } })).data as any[];
    const hit = list.find(i => i.id === c.integration);
    if (!hit) throw new SocialError(`No Postiz account has that ID. Yours: ${list.map(i => `${i.name} (${i.identifier}) ${i.id}`).join(", ") || "none"}`);
    c.identifier = hit.identifier; return `${hit.name} on ${hit.identifier}`;
  },
  async post(c, o) { const { data } = await call("Postiz", `${site(c.base!)}/posts`, json({ type: "now", date: new Date().toISOString(), shortLink: false, tags: [], posts: [{ integration: { id: c.integration }, value: [{ content: withLink(o), image: [] }], settings: { __type: c.identifier, ...(c.settings ? JSON.parse(c.settings) : {}) } }] }, { authorization: c.key! })); return { id: data?.[0]?.postId ?? "" }; },
};
const webhook: Platform = {
  id: "webhook", name: "Webhook", limit: 5000, about: "Sends each post as signed JSON to your own automation, such as n8n or Zapier.", docs: "https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/",
  fields: [{ key: "url", label: "Address" }, { key: "secret", label: "Signing secret", secret: true, optional: true, help: "Sent as an HMAC-SHA256 in X-Hub-Signature." }],
  async verify(c) { return new URL(c.url!).host; },
  async post(c, o) { const body = JSON.stringify(o); await call("The webhook", c.url!, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": o.key, ...(c.secret ? { "x-hub-signature": createHmac("sha256", c.secret).update(body).digest("hex") } : {}) }, body }); return { id: o.key }; },
};

export const PLATFORMS: Platform[] = [bluesky, mastodon, x, threads, facebook, instagram, linkedin, youtube, discord, telegram, postiz, webhook];
export const platform = (id: string) => { const p = PLATFORMS.find(q => q.id === id); if (!p) throw new Error("That platform isn't supported."); return p; };
