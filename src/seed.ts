import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { one, run, now } from "./db.ts";
import { DEMO, GITHUB_OWNER, ROOT } from "./config.ts";
import { slugify } from "./github.ts";
import { saveArticle } from "./news.ts";

/** Fills the local preview. The real site starts empty and learns its projects from GitHub. */
export async function seedDemo() {
  if (!DEMO || one("SELECT 1 FROM projects")) return;
  const { SEED, DEMO_LIVE } = await import("../demo/projects.ts"), { NEWS } = await import("../demo/news.ts");
  for (const a of [...NEWS].reverse()) saveArticle({ ...a, automatic: true }, "live");
  for (const s of SEED) {
    const file = join(ROOT, "demo/readmes", `${s.name}.md`), live = DEMO_LIVE.includes(s.name);
    run(`INSERT INTO projects(repo,slug,visibility,name,description,rank,pushed_at,readme,content,glyph,audience,updated_at,approved,approved_at) VALUES(?,?,'public',?,?,?,?,?,?,?,?,?,?,?)`,
      `${GITHUB_OWNER}/${s.name}`, slugify(s.content?.title ?? s.name), s.name, s.content?.tagline ?? "", s.rank ?? 100, s.pushed, s.readme && existsSync(file) ? readFileSync(file, "utf8") : "", JSON.stringify(s.content ?? {}), s.glyph ?? "", s.audience ?? "", now(), +live, live ? now() : null);
  }
}
