import { all, one, run, now, log, setting, type Row } from "./db.ts";
import { GITHUB_OWNER } from "./config.ts";
import { fileLink } from "./markdown.ts";

/**
 * The publishing gate. A project is served to visitors only when GitHub says the repo is public
 * AND a person approved it here. Every public page, feed, sitemap, share image, download and AI
 * reply reads through LIVE, so there is no second place to keep in step.
 */
export const ELIGIBLE = "visibility='public' AND fork=0 AND missing=0";
export const LIVE = `${ELIGIBLE} AND approved=1`;

export interface Content {
  title?: string; tagline?: string; summary?: string; seoTitle?: string; seoDescription?: string;
  features?: { title: string; text: string }[]; steps?: string[]; faq?: { q: string; a: string }[];
  requirements?: string; platforms?: string; category?: string;
}
export interface Asset { name: string; url: string; size: number; downloads: number }
export interface Release { id: number; tag: string; title: string; notes: string; prerelease: number; published_at: string; url: string; assets: Asset[] }
/** One uploaded image: its file name, size in pixels, and what it shows. */
export interface Art { f: string; w: number; h: number; alt: string }
export interface Project {
  art: Art[];
  id: number; repo: string; slug: string; visibility: string; fork: number; archived: number; missing: number; approved: number; approved_at: string | null; held: number; rank: number;
  name: string; description: string; language: string | null; topics: string[]; stars: number; homepage: string | null; license: string | null; branch: string;
  pushed_at: string | null; created_at: string | null; readme: string; content: Content; draft: Content | null; draft_at: string | null; glyph: string; audience: string; download_url: string | null; updated_at: string;
  title: string; tagline: string;
}
const parse = <T,>(s: string | null, d: T): T => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export function hydrate(r: Row): Project {
  const content = parse<Content>(r.content, {});
  return { ...(r as any), topics: parse(r.topics, []), art: parse<Art[]>(r.art, []), content, draft: r.draft ? parse<Content | null>(r.draft, null) : null,
    title: content.title || r.name.replace(/[-_]+/g, " "), tagline: content.tagline || r.description || "" };
}
export const live = async () => (await all(`SELECT * FROM projects WHERE ${LIVE} ORDER BY rank, pushed_at DESC NULLS LAST`)).map(hydrate);
export const liveBySlug = async (slug: string) => { const r = await one(`SELECT * FROM projects WHERE ${LIVE} AND slug=?`, slug); return r && hydrate(r); };
export const byId = async (id: number) => { const r = await one("SELECT * FROM projects WHERE id=?", id); return r && hydrate(r); };
export const releasesOf = async (id: number, limit = 20): Promise<Release[]> =>
  (await all("SELECT * FROM releases WHERE project_id=? ORDER BY published_at DESC LIMIT ?", id, limit)).map(r => ({ ...(r as any), assets: parse(r.assets, []) }));
export const isEligible = (p: Pick<Project, "visibility" | "fork" | "missing">) => p.visibility === "public" && !p.fork && !p.missing;
export const isLive = (p: Project) => isEligible(p) && !!p.approved;

export async function approve(id: number, by: string) {
  const p = await byId(id);
  if (!p) throw new Error("That project no longer exists.");
  if (!isEligible(p)) throw new Error(p.fork ? "Forks can't be published." : "Make the repo public on GitHub first, then approve it here.");
  await run("UPDATE projects SET approved=1, held=0, approved_at=?, approved_by=?, updated_at=? WHERE id=?", now(), by, now(), id);
  await log(by, `Approved ${p.title} for the public site`);
}
export async function unpublish(id: number, by: string) {
  await run("UPDATE projects SET approved=0, held=1, updated_at=? WHERE id=?", now(), id);
  await log(by, `Took ${(await byId(id))?.title} off the public site`);
}

const FILE = /https?:\/\/(?:github\.com|raw\.githubusercontent\.com)\/[^\s"')<>]+?\.(?:exe|msi|msix|apk|dmg|pkg|deb|rpm|AppImage|zip)(?=["')\s<>]|$)/gi;
export interface Download { label: string; url: string; kind: "app" | "source"; platform: string; size?: number }
export const platformOf = (file: string) =>
  /\.(exe|msi|msix)$/i.test(file) ? "Windows" : /\.apk$/i.test(file) ? "Android" : /\.(dmg|pkg)$/i.test(file) ? "macOS" : /\.(deb|rpm|AppImage)$/i.test(file) ? "Linux" : "";

/** Best download first: a release file, then a link the README offers, then the source code. */
export async function downloadsFor(p: Project): Promise<Download[]> {
  const out: Download[] = [];
  const add = (url: string, size?: number) => {
    const file = decodeURIComponent(url.split("/").pop()!.split("?")[0]!);
    if (!out.some(d => d.url === url)) out.push({ label: file, url, kind: "app", platform: platformOf(file), size });
  };
  if (p.download_url) add(p.download_url);
  const latest = (await releasesOf(p.id, 5)).find(r => !r.prerelease && r.assets.length);
  for (const a of latest?.assets ?? []) if (platformOf(a.name) || /\.zip$/i.test(a.name)) add(a.url, a.size);
  if (!out.length) {
    // A README can promise a release file that was renamed or never uploaded. Once the releases are known, believe them.
    const known = setting(`releases_seen_${p.id}`) ? (await releasesOf(p.id, 20)) : null;
    const gone = (u: string) => !!known && /\/releases\/(?:latest\/)?download\//i.test(u) && !known.some(r => r.assets.some(a => a.url.toLowerCase() === u.toLowerCase()));
    const own = new RegExp(`/(?:${GITHUB_OWNER}|zodyking)/${p.name}/`, "i");
    for (const m of p.readme.match(FILE) ?? []) if (own.test(m) && platformOf(m) && !gone(m)) add(fileLink(m));
  }
  const rank = (d: Download) => (d.platform ? 0 : 1);
  out.sort((a, b) => rank(a) - rank(b));
  out.splice(6);
  out.push({ label: "Source code (.zip)", url: `https://github.com/${p.repo}/archive/refs/heads/${encodeURIComponent(p.branch)}.zip`, kind: "source", platform: "" });
  return out;
}
export const AUDIENCES: Record<string, { name: string; h1: string; description: string; intro: string }> = {
  creators: { name: "Creators", h1: "Open-source tools for people who make things", description: "Open-source desktop apps for making manga, anime and demo films. Download them, run them on your own PC and read every line of the code.", intro: "Studio software usually arrives with a subscription and a login. These run on your own machine, and the source is there if you want to change how they work." },
  "home-labs": { name: "Home labs", h1: "Open-source apps for your home lab", description: "Self-hosted apps and Home Assistant add-ons for cameras, printers, power, weather and deliveries. Source code and setup guides included.", intro: "For the server in the closet and the dashboard on the wall. Most of these run in Docker or install as a Home Assistant add-on, and your data stays on your network." },
  "small-business": { name: "Small business", h1: "Open-source software for small businesses", description: "Self-hosted software for repair shops, fleets and yards. Keep customers, vehicles, invoices and containers on a server you control.", intro: "Built around real shops and yards instead of a sales deck. Host it yourself, keep the records, and change it when the way you work changes." },
};
