import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { DEMO_LIVE, SEED } from "../demo/projects.ts";
test("no project is named anywhere in the site's own code", () => {
  const names = SEED.flatMap(s => [s.name, s.content?.title ?? s.name]).filter(n => DEMO_LIVE.includes(n) || n.length > 6);
  for (const dir of ["src", "src/views", "src/social", "client"]) for (const f of readdirSync(new URL(`../${dir}`, import.meta.url)).filter(f => /\.(tsx?|css)$/.test(f))) {
    const code = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), "utf8"); for (const n of names) expect(code.includes(n) ? `${f} names ${n}` : "").toBe("");
  }
});
