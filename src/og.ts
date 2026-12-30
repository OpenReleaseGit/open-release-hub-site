import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import { join } from "node:path";
import { ROOT } from "./config.ts";
import { GLYPHS, SYMBOL_ARROW, SYMBOL_RING, guessGlyph } from "./glyphs.ts";
import { liveBySlug } from "./projects.ts";
import { newsBySlug } from "./news.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function wrap(s: string, per: number, lines: number) {
  const out = [""];
  for (const w of s.split(" ")) { if ((out.at(-1) + " " + w).trim().length > per && out.at(-1)) out.push(w); else out[out.length - 1] = (out.at(-1) + " " + w).trim(); }
  if (out.length > lines) { out.length = lines; out[lines - 1] += "…"; }
  return out;
}
const cache = new Map<string, Uint8Array>();
/** Share images, drawn from the icon and the project's glyph. */
export function shareImage(slug: string): Uint8Array | null {
  if (slug.startsWith("news-")) { const a = newsBySlug(slug.slice(5)); return a ? newsImage(a.title, a.topic) : null; }
  const p = slug === "home" ? null : liveBySlug(slug);
  if (slug !== "home" && !p) return null;
  const name = p?.title ?? "OpenRelease", text = p?.tagline ?? "Apps for creators, home labs and small businesses.";
  const art = p ? GLYPHS[p.glyph || guessGlyph(`${p.name} ${p.tagline}`)]?.svg ?? "" : "";
  const key = `${name}|${text}|${art}`;
  if (cache.has(key)) return cache.get(key)!;
  const size = Math.min(104, 1180 / name.length);
  const mark = `<path d="${SYMBOL_RING}" fill="#D2FF15"/><path d="${SYMBOL_ARROW}" fill="#D2FF15"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#101113"/>
<g transform="translate(72 68) scale(.62)">${p ? mark : ""}</g><g transform="translate(${p ? "760 135) scale(3.6" : "660 75) scale(4.8"})" >${p ? art.replaceAll("#fff", "#FAFAF7") : mark}</g>
<text x="70" y="${p ? 330 : 300}" font-family="Inter" font-weight="700" font-size="${size * (p ? .92 : .9)}" letter-spacing="${-size * .045}" fill="#FAFAF7">${esc(name)}</text>
${wrap(text, 32, 3).map((l, i) => `<text x="72" y="${(p ? 402 : 372) + i * 50}" font-family="Inter" font-size="37" letter-spacing="-.6" fill="#FAFAF7" fill-opacity=".78">${esc(l)}</text>`).join("")}</svg>`;
  return paint(key, svg);
}
function newsImage(title: string, topic: string) {
  const key = `news|${title}|${topic}`; if (cache.has(key)) return cache.get(key)!;
  const big = title.length < 46 ? 84 : 66, rows = wrap(title, Math.floor(1980 / big), 4);
  return paint(key, `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#101113"/><g transform="translate(72 64) scale(.62)" fill="#D2FF15"><path d="${SYMBOL_RING}"/><path d="${SYMBOL_ARROW}"/></g><text x="1128" y="110" text-anchor="end" font-family="Inter" font-size="30" fill="#D2FF15">${esc(topic)}</text>${rows.map((l, i) => `<text x="70" y="${590 - (rows.length - 1 - i) * big * 1.02}" font-family="Inter" font-weight="700" font-size="${big}" letter-spacing="${-big * .045}" fill="#FAFAF7">${esc(l)}</text>`).join("")}</svg>`);
}
function paint(key: string, svg: string) {
  const img = new Resvg(svg, { font: { fontFiles: [join(ROOT, "src/fonts/Inter_700Bold.ttf"), join(ROOT, "src/fonts/Inter_400Regular.ttf")], loadSystemFonts: false, defaultFontFamily: "Inter" } }).render();
  const out = new Uint8Array(jpeg.encode({ data: Buffer.from(img.pixels), width: img.width, height: img.height }, 88).data);
  if (cache.size > 200) cache.clear();
  cache.set(key, out); return out;
}
