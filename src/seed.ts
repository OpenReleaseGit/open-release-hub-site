import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { one, run, now } from "./db.ts";
import { DEMO, GITHUB_OWNER, ROOT } from "./config.ts";
import { SEED, DEMO_LIVE } from "../seed/projects.ts";
import { slugify } from "./github.ts";

export function seed() {
  if (one("SELECT 1 FROM projects") || GITHUB_OWNER !== "OpenReleaseGit") return;
  for (const s of SEED) {
    const file = join(ROOT, "seed/readmes", `${s.name}.md`);
    run(`INSERT INTO projects(repo,slug,visibility,name,description,rank,pushed_at,readme,content,glyph,audience,updated_at) VALUES(?,?,'public',?,?,?,?,?,?,?,?,?)`,
      `${GITHUB_OWNER}/${s.name}`, slugify(s.content?.title ?? s.name), s.name, s.content?.tagline ?? "", s.rank ?? 100, s.pushed, s.readme && existsSync(file) ? readFileSync(file, "utf8") : "", JSON.stringify(s.content ?? {}), s.glyph ?? "", s.audience ?? "", now());
  }
  // Only the local preview approves anything by itself.
  if (DEMO) for (const name of DEMO_LIVE) run("UPDATE projects SET approved=1, approved_at=?, approved_by='demo' WHERE name=?", now(), name);
}
