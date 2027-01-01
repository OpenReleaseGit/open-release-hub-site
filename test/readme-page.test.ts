import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR ??= mkdtempSync(join(tmpdir(), "hub-"));
const { renderMarkdown } = await import("../src/markdown.ts");
const { byId, downloadsFor } = await import("../src/projects.ts");
const { insert, run, now, setSetting } = await import("../src/db.ts");
const p = { repo: "OpenReleaseGit/Kite", branch: "main", name: "Kite" } as any, md = (s: string) => renderMarkdown(s, p);

test("a picture inside a link stays, and still links to the file", () => {
  const html = md('<div align="center">\n\n<a href="https://github.com/OpenReleaseGit/Kite/releases/latest/download/Kite.exe"><img src="docs/get.webp" width="445" alt="Download"></a>\n\n</div>');
  expect(html).toContain('<div align="center">'); expect(html).toContain("latest/download/Kite.exe"); expect(html).toContain("raw.githubusercontent.com/OpenReleaseGit/Kite/main/docs/get.webp");
});
test("badges go, along with whatever they leave empty", () => {
  const html = md('<p align="center">\n<a href="x"><img src="https://img.shields.io/badge/a-b.svg"></a> &nbsp;·&nbsp; <a href="y"><img src="https://img.shields.io/badge/c-d.svg"></a>\n</p>\n\nWords');
  expect(html).not.toContain("<img"); expect(html).not.toContain("<a"); expect(html).not.toContain("center"); expect(html).toContain("<p>Words</p>");
});
test("links to headings and to app files go where they say", () => {
  const html = md("[Setup](#set-it-up) [App](https://github.com/OpenReleaseGit/Kite/blob/main/apk/Kite.apk) [Guide](docs/guide.md)\n\n## Set it up");
  expect(html).toContain('href="#doc-set-it-up"'); expect(html).toContain('id="doc-set-it-up"');
  expect(html).toContain("/Kite/raw/main/apk/Kite.apk"); expect(html).toContain("/Kite/blob/main/docs/guide.md");
});
test("only known alignments get through", () => { expect(md('<div align="center;x" style="color:red" onclick="x()">hi</div>')).toContain("<div>hi</div>"); });
test("the Download button never offers a release file that isn't there", async () => {
  const url = "https://github.com/OpenReleaseGit/Kite/releases/latest/download/Kite.exe";
  const id = (await insert("INSERT INTO projects(repo,slug,visibility,name,description,readme,updated_at) VALUES('OpenReleaseGit/Kite','kite-dl','public','Kite','',?,?)", `<a href="${url}">Get</a>`, now()));
  const first = async () => (await downloadsFor((await byId(id))!))[0]!;
  expect((await first()).url).toBe(url);               // releases not read yet: take the README's word
  await setSetting(`releases_seen_${id}`, "1");
  expect((await first()).kind).toBe("source");         // read, and the file isn't among them
  await run("UPDATE projects SET readme=? WHERE id=?", "[apk](https://github.com/OpenReleaseGit/Kite/blob/main/Kite.apk)", id);
  expect((await first()).url).toBe("https://github.com/OpenReleaseGit/Kite/raw/main/Kite.apk");
  await run("DELETE FROM projects WHERE id=?", id);
});
