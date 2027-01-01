/** Enough of Google to test against: sign-in, the quota costs, two channels, resumable uploads. It counts units the way Google does. */
export class FakeYouTube {
  signIn = 1; units = 0; uploads = 0; calls = 0; full = false; dead = false; expire = false; drop = false; got = 0; size = 0;
  writes: { method: string; path: string; body: any; token: string; query: URLSearchParams }[] = [];
  gone = new Set<string>(); title = (n: number, i: number) => `Video ${i} of channel ${n}`; channelName = (n: number) => `Channel ${n}`; picture = (_: string) => "https://i.example/x.jpg";
  async answer(req: Request, u: URL): Promise<Response> {
    const p = u.pathname.slice(3), q = u.searchParams;
    if (p === "/token") { const f = Object.fromEntries(await req.formData()) as any; if (this.dead) return Response.json({ error: "invalid_grant" }, { status: 400 }); const n = f.grant_type === "refresh_token" ? f.refresh_token.slice(7) : this.signIn; return Response.json({ access_token: `access${n}`, refresh_token: `refresh${n}`, expires_in: 3600, scope: "https://www.googleapis.com/auth/youtube.force-ssl" }); }
    if (p === "/session") {
      const r = /bytes (?:(\d+)-(\d+)|\*)\/(\d+)/.exec(req.headers.get("content-range")!)!; if (this.drop) { this.drop = false; return new Response("", { status: 503 }); }
      if (r[1]) { if (Number(r[1]) !== this.got) return new Response("", { status: 400 }); this.got += (await req.arrayBuffer()).byteLength; }
      return this.got === this.size ? Response.json(this.video(1, 99)) : new Response(null, { status: 308, headers: this.got ? { range: `bytes=0-${this.got - 1}` } : {} });
    }
    const token = (req.headers.get("authorization") ?? "").slice(7), n = Number(token.slice(6)), path = p.replace(/^\/(v3|up)/, ""), write = req.method !== "GET"; this.calls++;
    if (this.expire) return Response.json({ error: { message: "Invalid Credentials" } }, { status: 401 });
    if (this.full) return Response.json({ error: { message: "quota", errors: [{ reason: "quotaExceeded" }] } }, { status: 403 });
    if (p === "/up/videos") { this.uploads++; this.got = 0; this.size = Number(req.headers.get("x-upload-content-length")); await req.text(); return new Response("", { headers: { location: `${u.origin}/yt/session` } }); }
    this.units += write ? 50 : 1;
    const body = write && req.headers.get("content-type")?.includes("json") ? await req.json() as any : null; if (write) this.writes.push({ method: req.method, path, body, token, query: q });
    if (req.method === "DELETE" || path === "/comments/setModerationStatus") { if (path === "/videos") this.gone.add(q.get("id")!); return new Response(null, { status: 204 }); }
    const page = <T,>(all: T[]) => { const s = Number(q.get("pageToken") ?? 0), e = s + 50; return { items: all.slice(s, e), ...(e < all.length ? { nextPageToken: String(e) } : {}) }; }, ids = Array.from({ length: n === 1 ? 60 : 8 }, (_, i) => i + 1);
    if (path === "/channels") return Response.json(write ? body : { items: [{ id: `UC${n}`, snippet: { title: this.channelName(n), customUrl: `@channel${n}`, description: "About us", thumbnails: { medium: { url: this.picture(`c${n}`) } } }, statistics: { subscriberCount: String(n * 12840), viewCount: String(n * 1204331), videoCount: String(ids.length) }, contentDetails: { relatedPlaylists: { uploads: `UU${n}` } }, brandingSettings: { channel: { title: this.channelName(n), description: "About us", country: "US" } } }] });
    if (path === "/videos") return Response.json(write ? { ...this.video(n, 1), id: body.id, ...body } : { items: q.get("id")!.split(",").map(v => this.video(Number(v.split("_")[1]), Number(v.split("_")[2]))) });
    if (path === "/playlistItems") return Response.json(write ? { id: "item" } : q.get("playlistId")!.startsWith("UU") ? page(ids.map(i => this.video(n, i)).filter(v => !this.gone.has(v.id)).map(v => ({ contentDetails: { videoId: v.id } }))) : { items: ids.slice(0, 4).map(i => ({ id: `i${i}`, snippet: { title: this.title(n, i), resourceId: { videoId: `video_${n}_${i}` }, thumbnails: { medium: { url: this.picture(`v${i}`) } } } })) });
    if (path === "/playlists") return Response.json(write ? { ...body, id: body.id ?? "PLnew_list" } : { items: [{ id: "PLone_list", snippet: { title: "Getting started", description: "" }, status: { privacyStatus: "public" }, contentDetails: { itemCount: 4 } }] });
    if (path === "/commentThreads") return Response.json({ items: [["c1", "@ann", "UCann", "Does this run on a Raspberry Pi?"], ["c2", "@ben", "UCben", "Great app, thanks for making it."], ["c3", "@us", `UC${n}`, "Thanks for watching"]].map(([id, a, who, text], i) => ({ id, snippet: { videoId: `video_${n}_${i + 1}`, totalReplyCount: i, topLevelComment: { id, snippet: { authorDisplayName: a, authorChannelId: { value: who }, textDisplay: text, publishedAt: new Date(Date.now() - i * 7e6).toISOString() } } } })) });
    if (path === "/comments" || path === "/thumbnails/set") return Response.json({ id: "reply", items: [] });
    return new Response("no", { status: 404 });
  }
  video(n: number, i: number) { return { id: `video_${n}_${i}`, snippet: { channelId: `UC${n}`, title: this.title(n, i), description: "What it does and how to set it up.", tags: ["open source"], categoryId: "28", publishedAt: new Date(Date.now() - i * 4 * 864e5).toISOString(), thumbnails: { medium: { url: this.picture(`v${i}`) } } }, status: { privacyStatus: i === 2 ? "unlisted" : "public", license: "creativeCommon", embeddable: true }, statistics: { viewCount: String(40000 - i * 611), likeCount: String(2000 - i * 31), commentCount: String(70 - i) }, contentDetails: { duration: `PT${i % 14}M${(i * 7) % 60}S` } }; }
}
