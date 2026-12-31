import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join as at } from "node:path";
import * as art from "../client/readme/art.ts";
import { LOOK, MAKE, NAMES, STARTS, cut, fresh, join, split, start, type Block, type Facts } from "../client/readme/model.ts";
const f: Facts = { repo: "OpenReleaseGit/Thing", branch: "main", title: "Thing", tagline: "Does one thing --> well", summary: "It works.", glyph: "code", features: [{ title: "A", text: "B" }], steps: ["Install it"], faq: [{ q: "Why?", a: "Because." }], pics: [".github/readme/shot-a.webp", ".github/readme/shot-b.webp"], license: "MIT", language: "TypeScript" };
const kit = (mode: art.Mode, look = LOOK): art.Kit => ({ look, mode, fonts: {}, measure: (t, s) => t.length * s * .55 });
test("a README comes back exactly as written", () => {
  const dir = at(import.meta.dir, "../demo/readmes"), all = readdirSync(dir).map(n => readFileSync(at(dir, n), "utf8")); expect(all.length).toBeGreaterThan(5);
  for (const t of [...all, "", "text only", "# A\n\n```md\n# not a heading\n```\n## B\n", '<div align="center">\n\n# In a div\n\n</div>\n\n## Next\n', "\tcode\n\n* a\n\n  b\n"]) { const md = t.replace(/\r\n?/g, "\n"), s = split(t, f); expect(cut(md).join("")).toBe(md); if (md.trim()) expect(join(s.blocks, LOOK, f).md).toBe(md); }
  expect(cut('<div align="center">\n\n# In a div\n\n</div>\n\n## Next\n')).toHaveLength(2);
});
test("every designed part opens for editing again, and saving twice changes nothing", () => {
  const blocks: Block[] = Object.keys(NAMES).map(t => fresh(t, f)); blocks[0]!.md = "Intro\n\n"; const look = { accent: "#FF5B3A", font: "serif", ground: "night" }, a = join(blocks, look, f), b = split(a.md, f);
  expect(b.changed).toBe(0); expect(b.look).toEqual(look); expect(b.blocks.map(x => x.type)).toEqual(blocks.map(x => x.type)); expect(join(b.blocks, b.look!, f).md).toBe(a.md); expect(a.md).not.toContain("one thing --> well\"}");
  for (const k of Object.keys(STARTS)) { const s = join(start(k, f), look, f).md; expect(join(split(s, f).blocks, look, f).md).toBe(s); }
});
test("a part someone changed by hand on GitHub keeps their words", () => {
  const md = join([fresh("faq", f), fresh("divider", f)], LOOK, f).md.replace("\n\nBecause.", "\n\nTheir own answer."), s = split(md, f); expect(s.changed).toBe(1); expect(s.blocks[0]!.type).toBe("md"); expect(s.blocks[0]!.md).toContain("Their own answer."); expect(s.blocks[1]!.type).toBe("divider");
});
test("nothing typed into a part can break out of it", () => {
  const evil = `"><script>x</script>&'-->`, h = { ...fresh("hero", f), title: evil, line: evil } as any; for (const style of Object.keys(art.HEROES)) for (const m of ["dark", "light"] as const) { const s = art.hero(kit(m), { ...h, style, cmd: evil }); expect(s).not.toContain("<script"); expect(s).not.toMatch(/NaN|undefined|Infinity/); }
  const md = MAKE.buttons!({ type: "buttons", id: "x", items: [{ text: evil, url: "javascript:alert(1)" }] }, LOOK, f, []).md; expect(md).not.toContain("javascript:"); expect(md).not.toContain("<script");
});
test("words stay readable in every colour", () => { for (const accent of ["#D2FF15", "#FFC21A", "#FF5B3A", "#3E7BFF", "#000000", "#ffffff", "#808080", "#10206a"]) for (const ground of ["page", "night", "color"]) for (const m of ["dark", "light"] as const) { const i = art.ink({ accent, font: "inter", ground }, m); expect(art.contrast(i.text, i.bg)).toBeGreaterThan(4); expect(art.contrast(i.soft, i.bg)).toBeGreaterThan(4); } });
