import { marked } from "marked";
import { SYMBOL_ARROW, SYMBOL_RING } from "../../src/glyphs.ts";
import { WORDMARK_BOX, WORDMARK_REST } from "../../src/wordmark.ts";
import { TECH } from "./tech.ts";
import * as art from "./art.ts";
/**
 * A README as a list of blocks. Text you wrote stays exactly as written. Designed blocks leave their settings in a
 * comment GitHub doesn't show, so they open for editing again next time. If someone changed one by hand on GitHub,
 * their text wins and the block turns into plain Markdown.
 */
export type Block = { type: string; [k: string]: any };
export interface Repo { repo: string; branch: string }
export const DIR = ".github/readme/";
export interface Asset { path: string; draw(k: art.Kit): string; mode: art.Mode }
export interface Made { md: string; assets: Asset[] }
export const LOOK: art.Look = { accent: "#D2FF15", font: "inter", ground: "page" };
export const BADGES: Record<string, [name: string, path: (r: string) => string, link: (r: string) => string]> = {
  release: ["Latest release", r => `github/v/release/${r}?label=release`, r => `/${r}/releases/latest`], downloads: ["Downloads", r => `github/downloads/${r}/total?label=downloads`, r => `/${r}/releases`], stars: ["Stars", r => `github/stars/${r}?label=stars`, r => `/${r}/stargazers`],
  license: ["License", r => `github/license/${r}?label=license`, r => `/${r}/blob/HEAD/LICENSE`], issues: ["Open issues", r => `github/issues/${r}?label=issues`, r => `/${r}/issues`], commit: ["Last commit", r => `github/last-commit/${r}?label=updated`, r => `/${r}/commits`], size: ["Repo size", r => `github/repo-size/${r}?label=size`, r => `/${r}`], language: ["Main language", r => `github/languages/top/${r}`, r => `/${r}`],
};
export const CALLOUTS: Record<string, string> = { NOTE: "Note", TIP: "Tip", IMPORTANT: "Important", WARNING: "Warning", CAUTION: "Caution" };
const e = art.esc, head = (t?: string) => (t?.trim() ? `## ${t.trim()}\n\n` : ""), one = (s = "") => s.replace(/\s*\n\s*/g, " ").trim(), url = (s = "") => (/^(https?:\/\/|#|mailto:|\.{0,2}\/|[\w.-]+(\/|$))/i.test(s.trim()) && !/^(javascript|data|vbscript):/i.test(s.trim()) ? e(s.trim().replace(/\s/g, "%20")) : "#");
const fence = (code: string) => "`".repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map(m => m[0].length + 1)));

type Make = (b: Block, look: art.Look, r: Repo, all: Block[]) => Made;
/** One picture for dark screens and one for light ones. */
function pair(name: string, alt: string, draw: (k: art.Kit) => string, attrs = "", same = false): Made {
  const f = (m: string) => `${DIR}${name}${same ? "" : `-${m}`}.svg`, img = `<img alt="${e(one(alt))}" src="${f("light")}"${attrs}>`;
  return same ? { md: img, assets: [{ path: f("dark"), draw, mode: "dark" }] } : { md: `<picture><source media="(prefers-color-scheme: dark)" srcset="${f("dark")}">${img}</picture>`, assets: [{ path: f("dark"), draw, mode: "dark" }, { path: f("light"), draw, mode: "light" }] };
}
const grid = (cells: string[], cols: number) => { let s = "<table>\n"; for (let i = 0; i < cells.length; i += cols) { s += "<tr>\n"; for (let j = 0; j < cols; j++) s += `<td width="${Math.floor(100 / cols)}%" valign="top">\n\n${cells[i + j] ?? "&nbsp;"}\n\n</td>\n`; s += "</tr>\n"; } return `${s}</table>`; };
export const MAKE: Record<string, Make> = {
  hero: (b, look) => { const p = pair(`hero-${b.id}`, [b.title, b.line].filter(Boolean).join(": "), k => art.hero(k, b as any), ' width="100%"', look.ground !== "page"); return { md: `<p align="center">${p.md}</p>`, assets: p.assets }; },
  badges: (b, look, r) => { const c = look.accent.slice(1), q = `&style=${b.look ?? "flat-square"}&color=${c}&labelColor=101113`; const own = (b.custom ?? []).filter((x: any) => x.label || x.value).map((x: any) => `<img alt="${e(one(`${x.label} ${x.value}`))}" src="https://img.shields.io/static/v1?label=${encodeURIComponent(one(x.label))}&message=${encodeURIComponent(one(x.value))}${q}">`);
    return { md: `<p align="center">${[...(b.items ?? []).filter((k: string) => BADGES[k]).map((k: string) => { const [n, p, l] = BADGES[k]!, u = p(r.repo); return `<a href="https://github.com${l(r.repo)}"><img alt="${n}" src="https://img.shields.io/${u}${u.includes("?") ? q : q.replace("&", "?")}"></a>`; }), ...own].map(s => s.replace(/&(?=\w+=)/g, "&amp;")).join("\n")}</p>`, assets: [] }; },
  buttons: b => { const m = (b.items ?? []).filter((x: any) => x.text).map((x: any, i: number) => { const p = pair(`button-${b.id}-${i + 1}`, x.text, k => art.button(k, one(x.text), !i), ' height="44"'); return { md: `<a href="${url(x.url)}">${p.md}</a>`, assets: p.assets }; }); return { md: `<p align="center">${m.map((x: Made) => x.md).join("\n")}</p>`, assets: m.flatMap((x: Made) => x.assets) }; },
  features: b => { const as: Asset[] = [], cells = (b.items ?? []).map((x: any) => { let pic = ""; if (x.icon) { const p = pair(`icon-${x.icon}`, "", k => art.icon(k, x.icon), ' width="44"'); pic = `${p.md}\n\n`; if (!as.some(a => a.path === p.assets[0]!.path)) as.push(...p.assets); } return `${pic}**${one(x.title)}**\n\n${(x.text ?? "").trim()}`; }); return { md: head(b.heading) + (cells.length ? grid(cells, b.cols ?? 2) : ""), assets: as }; },
  gallery: b => { const l = (b.items ?? []).filter((x: any) => x.src), cell = (x: any) => `<img alt="${e(one(x.text) || "Screenshot")}" src="${url(x.src)}" width="100%">${x.text ? `\n\n${one(x.text)}` : ""}`; return { md: head(b.heading) + (l.length === 1 || b.cols === 1 ? l.map(cell).join("\n\n") : l.length ? grid(l.map(cell), b.cols ?? 2) : ""), assets: [] }; },
  steps: b => ({ md: head(b.heading) + (b.items ?? []).map((x: any, i: number) => { const pad = " ".repeat(`${i + 1}. `.length), f = fence(x.code ?? ""); return `${i + 1}. ${one(x.text) || "Step"}${x.code?.trim() ? `\n\n${`${f}${x.lang || "sh"}\n${x.code.replace(/\s+$/, "")}\n${f}`.split("\n").map(l => (l ? pad + l : l)).join("\n")}` : ""}`; }).join("\n\n"), assets: [] }),
  callout: b => ({ md: `> [!${CALLOUTS[b.kind] ? b.kind : "NOTE"}]\n${(b.text || " ").trim().split("\n").map((l: string) => `> ${l}`.trimEnd()).join("\n")}`, assets: [] }),
  faq: b => ({ md: head(b.heading) + (b.items ?? []).map((x: any) => `<details>\n<summary><b>${e(one(x.q))}</b></summary>\n\n${(x.a ?? "").trim()}\n\n</details>`).join("\n\n"), assets: [] }),
  tech: b => { const l = (b.items ?? []).filter((t: string) => TECH[t]); if (!l.length) return { md: head(b.heading).trim(), assets: [] }; const p = pair(`tech-${b.id}`, `Built with ${l.map((t: string) => TECH[t]![0]).join(", ")}`, k => art.tech(k, l), ` width="${Math.min(100, Math.round(Math.min(11, l.length) * 9))}%"`); return { md: `${head(b.heading)}<p align="center">${p.md}</p>`, assets: p.assets }; },
  divider: b => { const p = pair(`divider-${DIVIDER(b.style)}`, "", k => art.divider(k, b.style), ' width="100%"'); return { md: `<p align="center">${p.md}</p>`, assets: p.assets }; },
  toc: (b, _l, _r, all) => ({ md: head(b.heading) + headings(all).map(h => `- [${h}](#${anchor(h)})`).join("\n"), assets: [] }),
  people: (b, _l, r) => ({ md: head(b.heading) + [b.faces !== false ? `<a href="https://github.com/${r.repo}/graphs/contributors"><img alt="People who have contributed" src="https://contrib.rocks/image?repo=${r.repo}"></a>` : "", b.stars ? `<a href="https://star-history.com/#${r.repo}"><img alt="Stars over time" src="https://api.star-history.com/svg?repos=${r.repo}" width="600"></a>` : ""].filter(Boolean).join("\n\n"), assets: [] }),
  sign: b => { const p = pair("openrelease", "OpenRelease", k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${WORDMARK_BOX}" width="748" height="128" role="img" aria-label="OpenRelease" fill="${k.mode === "dark" ? "#fff" : "#101113"}"><path d="${SYMBOL_RING}"/><path d="${SYMBOL_ARROW}"/><path d="${WORDMARK_REST}"/></svg>`, ' width="190"'); return { md: `<p align="center"><a href="${url(b.url || "https://github.com/OpenReleaseGit")}">${p.md}</a></p>${b.text ? `\n\n<p align="center">${e(one(b.text))}</p>` : ""}`, assets: p.assets }; },
};
const DIVIDER = (s: string) => (art.DIVIDERS[s] ? s : "beam");
export const anchor = (h: string) => h.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
const headings = (all: Block[]) => all.flatMap(b => (b.type === "toc" ? [] : b.type === "md" ? marked.lexer(b.md).filter(t => t.type === "heading" && (t as any).depth === 2).map(t => (t as any).text.replace(/[*_`]|\[([^\]]*)\]\([^)]*\)/g, "$1")) : b.heading?.trim() ? [b.heading.trim()] : []));
export const newId = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");

const pack = (o: object) => JSON.stringify(o).replace(/-(?=-)/g, "\\u002d").replace(/>/g, "\\u003e").replace(/-$/, "\\u002d");
export function render(b: Block, look: art.Look, r: Repo, all: Block[]): Made { return b.type === "md" ? { md: b.md, assets: [] } : (MAKE[b.type] ?? (() => ({ md: "", assets: [] })))(b, look, r, all); }
export function join(blocks: Block[], look: art.Look, r: Repo): Made {
  const styled = blocks.some(b => b.type !== "md"), out: string[] = [], assets = new Map<string, Asset>(); if (styled) out.push(`<!-- hub:look ${pack(look)} -->\n\n`);
  blocks.forEach((b, i) => { const m = render(b, look, r, blocks); for (const a of m.assets) assets.set(a.path, a); if (b.type === "md") out.push(b.md); else { const { type, ...rest } = b, prev = out.at(-1); if (prev && !/\n\n$/.test(prev)) out.push(prev.endsWith("\n") ? "\n" : "\n\n"); out.push(`<!-- hub:${type} ${pack(rest)} -->\n\n${m.md}\n\n<!-- /hub -->\n${i < blocks.length - 1 ? "\n" : ""}`); } });
  return { md: out.join(""), assets: [...assets.values()] };
}
/** True while a <div>, <details> or table opened earlier is still open, so a cut never lands inside one. */
const inside = (s: string) => ["div", "details", "table", "picture"].some(t => (s.match(new RegExp(`<${t}[\\s>]`, "gi"))?.length ?? 0) > (s.match(new RegExp(`</${t}>`, "gi"))?.length ?? 0));
/** Markdown cut at its main headings. Gluing the pieces back together gives the same text, character for character. */
export function cut(md: string): string[] {
  if (!md) return []; const t = marked.lexer(md), out: string[] = []; for (const k of t) { if (!out.length || (k.type === "heading" && (k as any).depth <= 2 && out.at(-1)!.trim() && !inside(out.at(-1)!))) out.push(k.raw); else out[out.length - 1] += k.raw; } return out.join("") === md ? out : [md];
}
export function split(source: string, r: Repo): { blocks: Block[]; look: art.Look | null; changed: number } {
  let md = source.replace(/\r\n?/g, "\n"), look: art.Look | null = null, changed = 0; const lk = /^\s*<!-- hub:look (\{.*\}) -->\n*/.exec(md); if (lk) { try { const l = JSON.parse(lk[1]!); if (/^#[0-9a-f]{6}$/i.test(l.accent)) { look = { ...LOOK, ...l, font: art.FONTS[l.font] ? l.font : "inter" }; md = md.slice(lk[0].length); } } catch {} }
  const blocks: Block[] = [], plain = (s: string) => { if (s.trim()) for (const c of cut(s)) blocks.push({ type: "md", md: c }); }; let at = 0; const found: [Block, string][] = [];
  for (const m of md.matchAll(/<!-- hub:([a-z]+) (\{.*\}) -->\n\n([\s\S]*?)\n\n<!-- \/hub -->\n*/g)) { plain(md.slice(at, m.index)); at = m.index + m[0].length; let b: Block | null = null; try { if (Object.hasOwn(MAKE, m[1]!)) b = { ...JSON.parse(m[2]!), type: m[1]! }; } catch {} if (b) { blocks.push(b); found.push([b, m[3]!]); } else plain(`${m[3]}\n\n`); }
  plain(md.slice(at));
  for (const [b, was] of found) if (b.type !== "toc") { let same = false; try { same = render(b, look ?? LOOK, r, blocks).md === was; } catch {} if (!same) { blocks.splice(blocks.indexOf(b), 1, { type: "md", md: `${was}\n\n` }); changed++; } }
  return { blocks, look, changed };
}

/* ---------- Starting points, filled from what the hub already knows about the project ---------- */
export interface Facts extends Repo { title: string; tagline: string; summary: string; glyph: string; features: { title: string; text: string }[]; steps: string[]; faq: { q: string; a: string }[]; pics: string[]; license: string | null; language: string | null }
export const NAMES: Record<string, string> = { md: "Text", hero: "Header", badges: "Badges", buttons: "Buttons", features: "Feature grid", gallery: "Screenshots", steps: "Setup steps", callout: "Callout", faq: "Questions", tech: "Built with", divider: "Divider", toc: "Contents", people: "People and stars", sign: "OpenRelease signature" };
const LANG: Record<string, string> = { TypeScript: "typescript", JavaScript: "javascript", Python: "python", HTML: "html5", CSS: "css3", "C++": "cplusplus", "C#": "dotnet", Kotlin: "kotlin", Swift: "swift", Go: "go", Rust: "rust", PHP: "php", Dart: "flutter" };
export function fresh(type: string, f: Facts): Block {
  const id = newId(), gh = `https://github.com/${f.repo}`;
  switch (type) {
    case "hero": return { type, id, style: f.pics.length ? "screens" : "orbit", title: f.title, line: f.tagline, glyph: f.glyph, pics: f.pics.slice(0, 3), height: "normal", cmd: `$ git clone ${gh.slice(8)}\n$ cd ${f.repo.split("/")[1]}\nReady.` };
    case "badges": return { type, items: ["release", "downloads", "stars", ...(f.license ? ["license"] : []), "commit"], look: "flat-square", custom: [] };
    case "buttons": return { type, id, items: [{ text: "Download", url: `${gh}/releases/latest` }, { text: "Report a problem", url: `${gh}/issues` }] };
    case "features": return { type, heading: "What it does", cols: 2, items: f.features.length ? f.features.map((x, i) => ({ icon: ["code", "shield", "home", "bolt", "chat", "ledger"][i % 6], ...x })) : [{ icon: f.glyph, title: "First thing it does", text: "Say what someone can do with it." }, { icon: "code", title: "Second thing it does", text: "Say what someone can do with it." }] };
    case "gallery": return { type, heading: "Screenshots", cols: 2, items: f.pics.map(src => ({ src, text: "" })) };
    case "steps": return { type, heading: "Get started", items: f.steps.length ? f.steps.map(text => ({ text, code: "", lang: "sh" })) : [{ text: "Get the code", code: `git clone ${gh}.git\ncd ${f.repo.split("/")[1]}`, lang: "sh" }] };
    case "callout": return { type, kind: "NOTE", text: "Something people should know before they start." };
    case "faq": return { type, heading: "Questions", items: f.faq.length ? f.faq : [{ q: "Which systems does it run on?", a: "Write the answer here." }] };
    case "tech": return { type, id, heading: "Built with", items: f.language && LANG[f.language] ? [LANG[f.language]] : ["typescript"] };
    case "divider": return { type, style: "beam" }; case "toc": return { type, heading: "Contents" }; case "people": return { type, heading: "Contributors", faces: true, stars: false }; case "sign": return { type, url: "https://github.com/OpenReleaseGit", text: "" };
    default: return { type: "md", md: "## New section\n\nWrite here.\n\n" };
  }
}
export const STARTS: Record<string, [name: string, about: string, blocks: string[], style: string]> = {
  app: ["App", "Header with screenshots, features, setup and questions", ["hero", "badges", "buttons", "about", "divider", "features", "gallery", "steps", "faq", "license", "sign"], "screens"],
  home: ["Home lab tool", "Terminal header, setup first, then the details", ["hero", "badges", "about", "steps", "divider", "features", "tech", "faq", "license", "sign"], "terminal"],
  library: ["Library", "Blueprint header, contents, usage and contributors", ["hero", "badges", "about", "toc", "steps", "features", "tech", "people", "license"], "blueprint"],
  poster: ["Poster", "One loud header and very little else", ["hero", "about", "buttons", "sign"], "poster"],
};
export function start(kind: string, f: Facts): Block[] {
  const s = STARTS[kind]!; return s[2].flatMap((t): Block[] => { if (t === "about") return f.summary || f.tagline ? [{ type: "md", md: `${f.summary || f.tagline}\n\n` }] : []; if (t === "license") return f.license ? [{ type: "md", md: `## License\n\n${f.license}\n\n` }] : []; if (t === "gallery" && f.pics.length < 2) return []; if (t === "faq" && !f.faq.length) return []; const b = fresh(t, f); if (t === "hero") b.style = s[3] === "screens" && !f.pics.length ? "orbit" : s[3]; return [b]; });
}
/** Colour and typeface picked from the repo's name, so two projects don't come out looking the same. */
export function lookFor(name: string): art.Look { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; const a = ["#D2FF15", "#FF5B3A", "#3E7BFF", "#FFC21A", "#12C98B", "#FF4F9A", "#8B5CFF", "#19C6E6"], f = ["bricolage", "unbounded", "shoulders", "inter", "serif", "mono"]; return { accent: a[h % a.length]!, font: f[(h >>> 5) % f.length]!, ground: "page" }; }
