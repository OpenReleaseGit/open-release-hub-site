import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { one, run, now } from "./db.ts";
import { DEMO, GITHUB_OWNER, ROOT } from "./config.ts";
import { store } from "./art.ts";
import { saveIssue, track } from "./issues.ts";
import { slugify } from "./github.ts";
import { saveArticle } from "./news.ts";

/** Fills the local preview. The real site starts empty and learns its projects from GitHub. */
export async function seedDemo() {
  if (!DEMO || (await one("SELECT 1 FROM projects"))) return;
  const { SEED, DEMO_LIVE } = await import("../demo/projects.ts"), { NEWS } = await import("../demo/news.ts");
  for (const a of [...NEWS].reverse()) await saveArticle({ ...a, automatic: true }, "live");
  const { ISSUES } = await import("../demo/issues.ts");
  for (const s of SEED) {
    const file = join(ROOT, "demo/readmes", `${s.name}.md`), live = DEMO_LIVE.includes(s.name);
    const pics = await Promise.all(readdirSync(join(ROOT, "demo/art")).filter(f => new RegExp(`^${slugify(s.content?.title ?? s.name)}-\\d\\.jpg$`).test(f)).sort().map(f => store(new Uint8Array(readFileSync(join(ROOT, "demo/art", f))))));
    await run(`INSERT INTO projects(art,repo,slug,visibility,name,description,rank,pushed_at,readme,content,glyph,audience,updated_at,approved,approved_at) VALUES(?,?,?,'public',?,?,?,?,?,?,?,?,?,?,?)`,
      JSON.stringify(pics), `${GITHUB_OWNER}/${s.name}`, slugify(s.content?.title ?? s.name), s.name, s.content?.tagline ?? "", s.rank ?? 100, s.pushed, s.readme && existsSync(file) ? readFileSync(file, "utf8") : "", JSON.stringify(s.content ?? {}), s.glyph ?? "", s.audience ?? "", now(), +live, live ? now() : null);
  }
  for (const q of ISSUES) { const p = await one("SELECT id FROM projects WHERE name=?", q.repo); if (!p) continue; await saveIssue(p.id, q.raw); await track(q.raw.id, { priority: q.priority, stage: q.stage }); }
}
