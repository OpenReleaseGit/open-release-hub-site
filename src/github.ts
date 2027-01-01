import { all, insert, one, run, now, log, getSecret, setting, setSetting, errorText } from "./db.ts";
import { GITHUB_OWNER } from "./config.ts";
import { syncDiscussions, syncIssues } from "./issues.ts";
import { bust } from "./cache.ts";

const API = process.env.GITHUB_API ?? "https://api.github.com";
export async function gh(path: string, headers: Record<string, string> = {}, init: { method?: string; body?: string } = {}) {
  const token = getSecret("github_token");
  return fetch(API + path, { ...init, signal: AbortSignal.timeout(20_000), headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "OpenReleaseHub",
    ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
}
export async function must(res: Response, what: string) {
  if (res.ok) return res;
  if (res.status === 401) throw new Error("GitHub rejected the token. Save a new one in Settings.");
  if (res.status === 403 && Number(res.headers.get("x-ratelimit-remaining") ?? 0) > 0 && !res.headers.get("retry-after")) throw new Error(`The GitHub token isn’t allowed to read ${what}. Check its permissions in Settings.`);
  if (res.status === 403 || res.status === 429) throw new Error("GitHub's rate limit was reached. Add a token in Settings, or wait an hour.");
  throw new Error(`GitHub answered ${res.status} while loading ${what}.`);
}
export async function pages(path: string, what: string): Promise<any[]>;
export async function pages(path: string, what: string, mayBeOff: true): Promise<any[] | null>;
export async function pages(path: string, what: string, mayBeOff = false) {
  const out: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const res = await gh(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`); if (mayBeOff && (res.status === 404 || res.status === 410)) return null;
    const batch = await (await must(res, what)).json() as any[];
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
async function freeSlug(name: string, repo: string) {
  const base = slugify(name);
  for (let i = 0; ; i++) {
    const s = i ? `${base}-${i + 1}` : base;
    const hit = await one("SELECT repo FROM projects WHERE slug=?", s);
    if (!hit || hit.repo.toLowerCase() === repo.toLowerCase()) return s;
  }
}

/** Store one repo. Going private withdraws approval, so going public again needs a fresh yes. */
export async function upsertRepo(r: any) {
  const vis = r.private || (r.visibility && r.visibility !== "public") ? "private" : "public";
  const old = await one("SELECT * FROM projects WHERE github_id=? OR lower(repo)=lower(?) ORDER BY github_id IS NULL LIMIT 1", r.id ?? null, r.full_name);
  const vals = [r.id ?? null, r.full_name, vis, +!!r.fork, +!!r.archived, r.name, r.description ?? "", r.language ?? null, JSON.stringify(r.topics ?? []), r.stargazers_count ?? 0,
    r.homepage || null, r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : null, r.default_branch ?? "main", r.pushed_at ?? null, r.created_at ?? null, now()] as const;
  if (old) {
    await run(`UPDATE projects SET github_id=?, repo=?, visibility=?, fork=?, archived=?, name=?, description=?, language=?, topics=?, stars=?, homepage=?, license=?, branch=?, pushed_at=?, created_at=?, updated_at=?, missing=0 WHERE id=?`, ...vals, old.id);
    if (old.approved && (vis !== "public" || r.fork)) {
      await run("UPDATE projects SET approved=0 WHERE id=?", old.id);
      await log("GitHub sync", `${r.name} is no longer public, so it was taken off the site`, "warn");
    }
    return { id: old.id as number, changed: old.pushed_at !== r.pushed_at || !old.readme, isNew: false };
  }
  const id = await insert(`INSERT INTO projects(github_id,repo,visibility,fork,archived,name,description,language,topics,stars,homepage,license,branch,pushed_at,created_at,updated_at,slug) VALUES(${"?,".repeat(16)}?)`, ...vals, await freeSlug(r.name, r.full_name));
  return { id, changed: true, isNew: true };
}

async function syncReadme(id: number, repo: string) {
  const etag = (await one("SELECT readme_etag FROM projects WHERE id=?", id))?.readme_etag;
  const res = await gh(`/repos/${repo}/readme`, { accept: "application/vnd.github.raw+json", ...(etag ? { "if-none-match": etag } : {}) });
  if (res.status === 304 || res.status === 404) return;
  await must(res, `the ${repo} README`);
  await run("UPDATE projects SET readme=?, readme_etag=? WHERE id=?", (await res.text()).slice(0, 400_000), res.headers.get("etag"), id);
}
async function syncReleases(id: number, repo: string) {
  const list = await (await must(await gh(`/repos/${repo}/releases?per_page=20`), `${repo} releases`)).json() as any[];
  const first = !setting(`releases_seen_${id}`); // older versions found on the first look are not news
  let fresh = 0;
  for (const r of list) {
    if (r.draft) continue;
    const assets = JSON.stringify((r.assets ?? []).map((a: any) => ({ name: a.name, url: a.browser_download_url, size: a.size, downloads: a.download_count })));
    const res = await run(`INSERT INTO releases(project_id,tag,title,notes,prerelease,published_at,url,assets,announced) VALUES(?,?,?,?,?,?,?,?,?)
      ON CONFLICT(project_id,tag) DO UPDATE SET title=excluded.title, notes=excluded.notes, prerelease=excluded.prerelease, assets=excluded.assets`,
      id, r.tag_name, r.name || r.tag_name, (r.body ?? "").slice(0, 60_000), +!!r.prerelease, r.published_at ?? r.created_at, r.html_url, assets, first ? 1 : 0);
    fresh += res;
  }
  const tags = list.filter(r => !r.draft).map(r => r.tag_name);
  for (const old of (await all("SELECT id,tag FROM releases WHERE project_id=?", id))) if (list.length < 20 && !tags.includes(old.tag)) await run("DELETE FROM releases WHERE id=?", old.id);
  await setSetting(`releases_seen_${id}`, "1");
  return fresh;
}

let running: Promise<string> | null = null;
export function syncGitHub(actor = "GitHub sync"): Promise<string> {
  return (running ??= doSync(actor).finally(() => { running = null; }));
}
async function doSync(actor: string) {
  try {
    const token = getSecret("github_token");
    let repos: any[];
    if (token) {
      // The token sees private repos; keep only the ones this owner has.
      const mine = await pages("/user/repos?affiliation=owner,organization_member,collaborator&sort=pushed", "your repos");
      repos = mine.filter(r => r.owner?.login?.toLowerCase() === GITHUB_OWNER.toLowerCase());
      if (!repos.length) repos = await pages(`/users/${GITHUB_OWNER}/repos?sort=pushed`, "public repos");
    } else repos = await pages(`/users/${GITHUB_OWNER}/repos?sort=pushed`, "public repos");
    if (!repos.length) throw new Error(`GitHub returned no repos for ${GITHUB_OWNER}. Nothing was changed.`);

    const seen = new Set<number>();
    let added = 0, problems = 0, talks = "";
    for (const r of repos) {
      const { id, changed, isNew } = await upsertRepo(r);
      seen.add(id);
      if (isNew) added++;
      if (r.fork) continue;
      try {
        if (changed) await syncReadme(id, r.full_name);
        if (changed || (await one("SELECT approved FROM projects WHERE id=?", id))?.approved) await syncReleases(id, r.full_name);
        await syncIssues(id, r.full_name, r.open_issues_count);
        await syncDiscussions(id, r.full_name, !!r.has_discussions).catch(e => { talks ||= `${r.name}: ${errorText(e)}`; });
      } catch (e) { problems++; if (/rate limit|rejected the token/.test(errorText(e))) throw e; }
    }
    // Without a token a repo that vanished may simply be private now. Either way it must not be shown.
    for (const p of (await all("SELECT id,name,approved FROM projects WHERE missing=0"))) if (!seen.has(p.id)) {
      await run("UPDATE projects SET missing=1, approved=0 WHERE id=?", p.id);
      if (p.approved) await log(actor, `${p.name} is gone from GitHub or private, so it was taken off the site`, "warn");
    }
    const msg = `Synced ${repos.length} repos${added ? `, ${added} new` : ""}${problems ? `, ${problems} partly failed` : ""}`;
    await setSetting("discussions_error", talks); await setSetting("last_sync", now()); await setSetting("last_sync_error", "");
    if (added || problems || actor !== "GitHub sync") await log(actor, msg);
    return msg;
  } catch (e) {
    await setSetting("last_sync_error", errorText(e));
    await log(actor, `Sync failed: ${errorText(e)}`, "error");
    throw e;
  } finally { bust(); }
}
