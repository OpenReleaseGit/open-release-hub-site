import { GLYPHS } from "../../src/glyphs.ts";
import { TECH } from "./tech.ts";
/**
 * Pictures for READMEs. Each is one self-contained SVG with its typeface inside, because GitHub shows README
 * images as plain pictures: no scripts, no outside files. Movement is CSS, and stops for people who ask for less.
 */
export type Mode = "dark" | "light";
export interface Look { accent: string; font: string; ground: string }
export interface Hero { style: string; title: string; line: string; glyph: string; cmd?: string; pics?: string[]; height?: string }
export interface Kit { look: Look; mode: Mode; fonts: Record<string, string>; measure(text: string, size: number, font: string): number; picture?(path: string): { src: string; w: number; h: number } | undefined }
export const FONTS: Record<string, { name: string; file: string; track: number; tall: number }> = {
  inter: { name: "Inter", file: "inter-700Bold.woff2", track: -.05, tall: .73 }, bricolage: { name: "Bricolage Grotesque", file: "bricolage-grotesque.woff2", track: -.035, tall: .7 }, unbounded: { name: "Unbounded", file: "unbounded.woff2", track: -.04, tall: .72 },
  shoulders: { name: "Big Shoulders", file: "big-shoulders-display.woff2", track: -.01, tall: .8 }, serif: { name: "Instrument Serif", file: "instrument-serif.woff2", track: -.025, tall: .7 }, mono: { name: "JetBrains Mono", file: "jetbrains-mono.woff2", track: -.05, tall: .73 },
};
export const HEROES: Record<string, string> = { orbit: "Orbit", poster: "Poster", screens: "Screenshots", terminal: "Terminal", blueprint: "Blueprint", signal: "Signal" };
export const DIVIDERS: Record<string, string> = { beam: "Beam", wave: "Wave", dots: "Dots" };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => +v.toFixed(2);
function hsl(hex: string): [number, number, number] { const v = parseInt(hex.slice(1), 16), r = (v >> 16) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255, a = Math.max(r, g, b), i = Math.min(r, g, b), d = a - i, l = (a + i) / 2; const h = !d ? 0 : a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; }
function hex(h: number, s: number, l: number) { const k = (i: number) => (i + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (i: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(i) - 3, 9 - k(i), 1)))).toString(16).padStart(2, "0"); return `#${f(0)}${f(8)}${f(4)}`; }
const lum = (c: string) => { const v = parseInt(c.slice(1), 16), f = (x: number) => ((x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * f(v >> 16) + .7152 * f((v >> 8) & 255) + .0722 * f(v & 255); };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export interface Ink { bg: string; lift: string; line: string; text: string; soft: string; accent: string; on: string; second: string }
/** One accent colour becomes a full set for dark and light, always readable. */
export function ink(look: Look, mode: Mode): Ink {
  const [h, s, l] = hsl(/^#[0-9a-f]{6}$/i.test(look.accent) ? look.accent : "#D2FF15"), on = contrast(look.accent, "#0b0d0e") > 4.5 ? "#0b0d0e" : "#ffffff", h2 = (h + 48) % 360;
  if (look.ground === "color") { const bg = look.accent, t = on, dark = t === "#ffffff"; return { bg, lift: hex(h, s, dark ? Math.min(.95, l + .09) : Math.max(0, l - .08)), line: hex(h, s * .9, dark ? Math.min(.9, l + .2) : l * .72), text: t, soft: t, accent: t, on: bg, second: dark ? hex(h2, .9, .82) : hex(h, .6, .2) }; }
  if (mode === "dark" || look.ground === "night") return { bg: hex(h, Math.min(s, .32), .05), lift: hex(h, Math.min(s, .26), .1), line: hex(h, Math.min(s, .2), .24), text: "#ffffff", soft: hex(h, Math.min(s, .12), .76), accent: l < .5 ? hex(h, s, .6) : look.accent, on: l < .5 ? "#0b0d0e" : on, second: hex(h2, Math.max(s * .8, .4), .58) };
  let a = l; while (a > .2 && contrast(hex(h, s, a), hex(h, Math.min(s, .5), .955)) < 4.6) a -= .02;
  return { bg: hex(h, Math.min(s, .5), .955), lift: hex(h, Math.min(s, .45), .9), line: hex(h, Math.min(s, .3), .78), text: hex(h, Math.min(s, .4), .09), soft: hex(h, Math.min(s, .2), .33), accent: hex(h, s, a), on: "#ffffff", second: hex(h2, Math.max(s * .7, .4), .55) };
}
function rng(seed: string) { let a = 2166136261; for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const glyph = (id: string, a: string, b: string) => (GLYPHS[id] ?? GLYPHS.code!).svg.replaceAll('"#fff"', `"${b}"`).replaceAll('"#D2FF15"', `"${a}"`);

export function wrap(k: Kit, text: string, size: number, room: number, font: string, most: number): string[] {
  const out: string[] = []; let row = ""; for (const w of text.trim().split(/\s+/)) { const t = row ? `${row} ${w}` : w; if (row && k.measure(t, size, font) > room) { out.push(row); row = w; } else row = t; } if (row) out.push(row);
  if (out.length > most) { out.length = most; out[most - 1] = out[most - 1]!.replace(/[\s.,;]+\S*$/, "") + "…"; } return out;
}
/** The biggest size at which the words fill the room without spilling out of it. */
function fit(k: Kit, text: string, w: number, h: number, rows: number, top: number) { const f = k.look.font; let size = top; for (; size > 26; size -= 2) { const l = wrap(k, text, size, w, f, 99); if (l.length <= rows && l.length * size * .96 <= h && l.every(x => k.measure(x, size, f) <= w)) return { size, lines: l }; } return { size, lines: wrap(k, text, size, w, f, rows) }; }
const type = (k: Kit, lines: string[], x: number, y: number, size: number, fill: string, more = "") => lines.map((t, i) => `<text class="d" x="${n(x)}" y="${n(y + i * size * .96)}" font-size="${n(size)}" letter-spacing="${n(size * FONTS[k.look.font]!.track)}" fill="${fill}" ${more}>${esc(t)}</text>`).join("");
const body = (lines: string[], x: number, y: number, size: number, fill: string, more = "") => lines.map((t, i) => `<text class="b" x="${n(x)}" y="${n(y + i * size * 1.38)}" font-size="${size}" fill="${fill}" ${more}>${esc(t)}</text>`).join("");
function doc(k: Kit, w: number, h: number, label: string, css: string, inner: string, faces: string[], round = 22) {
  const face = [...new Set(faces)].filter(f => k.fonts[f]).map(f => `@font-face{font-family:${f === "text" ? "B" : "D"};src:url(${k.fonts[f]}) format("woff2")}`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><style>${face}.d{font-family:D,Inter,system-ui,sans-serif}.b{font-family:B,Inter,system-ui,sans-serif}.o{transform-box:fill-box;transform-origin:center}${css}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>${round ? `<clipPath id="c"><rect width="${w}" height="${h}" rx="${round}"/></clipPath><g clip-path="url(#c)">${inner}</g>` : inner}</svg>`;
}
/** Title and line, stacked from the bottom of a column. */
function words(k: Kit, i: Ink, o: Hero, x: number, w: number, foot: number, room: number, rows = 3) {
  const lines = o.line ? wrap(k, o.line, 31, w, "text", 3) : [], under = lines.length * 43, t = fit(k, o.title || " ", w, room - under - 24, rows, 190), ty = foot - under - (under ? 28 : 0) - (t.lines.length - 1) * t.size * .96;
  return { svg: type(k, t.lines, x - t.size * .04, ty, t.size, i.text) + body(lines, x, foot - under + 34, 31, i.soft), size: t.size, top: ty - t.size * .8 };
}

const W = 1280;
const DRAW: Record<string, (k: Kit, i: Ink, o: Hero, H: number) => { css: string; svg: string }> = {
  orbit(k, i, o, H) {
    const r = rng(o.title), cx = 930, cy = H * .47, R = H * .36; let stars = "";
    for (let g = 0; g < 4; g++) { let s = ""; for (let j = 0; j < 42; j++) s += `<circle cx="${n(r() * W)}" cy="${n(r() * H)}" r="${n(.6 + r() ** 3 * 2.4)}"/>`; stars += `<g class="tw" style="animation-delay:-${g * 1.3}s" fill="${g % 2 ? i.accent : i.text}">${s}</g>`; }
    // Each ring is a flat circle seen at an angle; what rides on it turns with it.
    let back = "", front = ""; [1, 1.3, 1.66, 2.08, 2.56].forEach((m, j) => {
      const q = R * m, dur = 14 + j * 9; let ride = ""; for (let t = 0; t < 5 + j * 3; t++) { const a = r() * 6.283, z = t ? 1.5 + r() * 3 : 7 + r() * 6; ride += `<circle cx="${n(Math.cos(a) * q)}" cy="${n(Math.sin(a) * q)}" r="${n(z)}" fill="${t % 3 ? i.accent : t ? i.second : i.text}"/>`; }
      const one = `<g transform="translate(${cx} ${n(cy)}) rotate(-16) scale(1 .34)"><circle r="${n(q)}" fill="none" stroke="${i.accent}" stroke-width="${n(2.4 - j * .3)}" stroke-opacity="${n(.75 - j * .13)}"/><g class="turn" style="animation-duration:${dur}s${j % 2 ? ";animation-direction:reverse" : ""}"><circle r="${n(q)}" fill="none"/>${ride}</g></g>`; back += one; front += one;
    });
    const s = R * 1.15 / 100, w = words(k, i, o, 64, 620, H - 62, H - 120);
    return { css: `.turn{animation:turn 20s linear infinite}@keyframes turn{to{transform:rotate(360deg)}}.tw{animation:tw 5.2s ease-in-out infinite}@keyframes tw{50%{opacity:.25}}.fl{animation:fl 7s ease-in-out infinite}@keyframes fl{50%{transform:translateY(-12px)}}`,
      svg: `<defs><radialGradient id="g"><stop stop-color="${i.accent}" stop-opacity=".5"/><stop offset=".45" stop-color="${i.accent}" stop-opacity=".13"/><stop offset="1" stop-color="${i.accent}" stop-opacity="0"/></radialGradient><linearGradient id="f"><stop stop-color="${i.bg}"/><stop offset="1" stop-color="${i.bg}" stop-opacity="0"/></linearGradient><clipPath id="u"><path transform="translate(${cx} ${n(cy)}) rotate(-16)" d="M-900 0H900V500H-900Z"/></clipPath></defs><rect width="${W}" height="${H}" fill="${i.bg}"/>${stars}<circle cx="${cx}" cy="${n(cy)}" r="${n(R * 2.3)}" fill="url(#g)"/>${back}<g class="fl"><g transform="translate(${n(cx - s * 50)} ${n(cy - s * 50)}) scale(${n(s)})">${glyph(o.glyph, i.accent, i.text)}</g></g><g clip-path="url(#u)">${front}</g><rect width="760" height="${H}" fill="url(#f)" opacity=".9"/>${w.svg}` };
  },
  poster(k, i, o, H) {
    const line = o.line ? wrap(k, o.line, 31, 1120, "text", 2) : [], t = fit(k, o.title || " ", 1170, H - 130 - line.length * 43, 2, 420), foot = H - 52 - line.length * 43 - (line.length ? 26 : 0), y = foot - (t.lines.length - 1) * t.size * .96, step = Math.max(16, t.size * .13); let echo = "";
    for (let j = 7; j > 0; j--) echo += `<g class="ec" style="animation-delay:-${n((7 - j) * .32)}s"><g transform="translate(0 ${n(-j * step)})">${type(k, t.lines, 52, y, t.size, "none", `stroke="${j % 2 ? i.accent : i.second}" stroke-width="2" stroke-opacity="${n(1 - j * .115)}"`)}</g></g>`;
    return { css: `.ec{animation:ec 5s ease-in-out infinite}@keyframes ec{50%{transform:translateY(9px)}}.m{animation:mv 13s ease-in-out infinite alternate}@keyframes mv{to{transform:translate(380px,-60px) scale(1.3)}}`,
      svg: `<defs><filter id="bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter></defs><rect width="${W}" height="${H}" fill="${i.bg}"/><g filter="url(#bl)" opacity=".55"><circle class="m o" cx="240" cy="${H}" r="210" fill="${i.accent}"/><circle class="m o" style="animation-delay:-6s;animation-direction:alternate-reverse" cx="860" cy="40" r="190" fill="${i.second}"/></g>${echo}${type(k, t.lines, 52, y, t.size, i.text)}${body(line, 60, H - 48 - (line.length - 1) * 43, 31, i.text)}<g transform="translate(1166 44) scale(.62)">${glyph(o.glyph, i.accent, i.text)}</g>` };
  },
  screens(k, i, o, H) {
    const pics = (o.pics ?? []).map(p => k.picture?.(p)).filter(p => !!p).slice(0, 3), spots = [[600, H * .30, 660, 0], [745, H * .06, 470, -2.2], [500, H * .60, 420, -4]] as const; let shots = "";
    const order = pics.length === 1 ? [0] : [1, 2, 0]; for (const j of order) { const p = pics[j]; if (!p) continue; const [x, y, w, d] = spots[j]!, h = Math.min(w * p.h / p.w, w * .72);
      shots += `<g class="fl" style="animation-delay:${d}s"><g transform="translate(${n(x)} ${n(y)}) skewY(-7)"><rect x="14" y="18" width="${w}" height="${n(h)}" rx="14" fill="#000" opacity=".34"/><clipPath id="p${j}"><rect width="${w}" height="${n(h)}" rx="14"/></clipPath><g clip-path="url(#p${j})"><image href="${p.src}" width="${w}" height="${n(h)}" preserveAspectRatio="xMidYMin slice"/></g><rect width="${w}" height="${n(h)}" rx="14" fill="none" stroke="${j ? i.line : i.accent}" stroke-width="${j ? 2 : 3}"/></g></g>`; }
    if (!shots) shots = `<g transform="translate(640 ${n(H * .3)}) skewY(-7)"><rect width="600" height="${n(H * .62)}" rx="14" fill="${i.lift}" stroke="${i.accent}" stroke-width="3" stroke-dasharray="10 10"/><g transform="translate(245 ${n(H * .31 - 55)}) scale(1.1)">${glyph(o.glyph, i.accent, i.soft)}</g></g>`;
    const w = words(k, i, o, 60, 470, H - 62, H - 210, 4);
    return { css: `.fl{animation:fl 8s ease-in-out infinite}@keyframes fl{50%{transform:translateY(-14px)}}`, svg: `<defs><linearGradient id="f"><stop offset=".62" stop-color="${i.bg}"/><stop offset="1" stop-color="${i.bg}" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="${H}" fill="${i.bg}"/><path d="M${W} 0V${H}H420L${W - 90} 0Z" fill="${i.accent}" opacity=".9"/><path d="M${W} 0V${H}H760Z" fill="${i.second}" opacity=".35"/>${shots}<rect width="620" height="${H}" fill="url(#f)" opacity=".94"/><g transform="translate(60 52) scale(.8)">${glyph(o.glyph, i.accent, i.text)}</g>${w.svg}` };
  },
  terminal(k, i, o, H) {
    const rows = (o.cmd || "$ git clone\n$ ./start\nReady.").split("\n").slice(0, 8), x = 560, w = 660, size = n(Math.max(15, Math.min(25, (w - 56) / (Math.max(12, ...rows.map(r => [...r].length)) * .604)))), lh = 40, h = Math.max(230, 92 + rows.length * lh), y = (H - h) / 2; let at = .6, text = "", keys = "";
    rows.forEach((r, j) => { const cmd = /^[$>#]/.test(r), len = Math.max(1, [...r].length), dur = cmd ? Math.min(1.6, len * .05) : .25, yy = y + 88 + j * lh, a = n(at / 12 * 100), b = n((at + dur) / 12 * 100);
      text += `<clipPath id="r${j}"><rect class="r${j}" x="${x + 32}" y="${n(yy - 28)}" width="${w - 50}" height="38"/></clipPath><text clip-path="url(#r${j})" x="${x + 32}" y="${n(yy)}" font-size="${size}" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" fill="${cmd ? "#ffffff" : i.accent === "#ffffff" ? "#c9d1d9" : "#a9b3bb"}" xml:space="preserve">${cmd ? `<tspan fill="${contrast(i.accent, "#0b0e11") > 4 ? i.accent : i.second}">${esc(r[0]!)}</tspan>${esc(r.slice(1, 66))}` : esc(r.slice(0, 66))}</text>`;
      keys += `.r${j}{animation:r${j} 12s ${cmd ? `steps(${Math.min(len, 66)},end)` : "linear"} infinite;transform-origin:${x + 32}px 0}@keyframes r${j}{0%,${a}%{transform:scaleX(0)}${b}%{transform:scaleX(${cmd ? n(Math.min(1, len * size * .604 / (w - 50))) : 1})}${n(b + .1)}%,97%{transform:scaleX(1)}97.1%,100%{transform:scaleX(0)}}`; at += dur + (cmd ? .45 : .2); });
    const q = words(k, i, o, 60, 440, H - 62, H - 200, 4);
    return { css: `${keys}.cu{animation:cu 1.1s steps(2,jump-none) infinite}@keyframes cu{from{opacity:1}to{opacity:0}}`, svg: `<rect width="${W}" height="${H}" fill="${i.bg}"/><path d="M700 0H${W}V${H}H480Z" fill="${i.accent}"/><g transform="translate(60 52) scale(.8)">${glyph(o.glyph, i.accent, i.text)}</g>${q.svg}<rect x="${x + 14}" y="${n(y + 18)}" width="${w}" height="${h}" rx="14" fill="#000" opacity=".28"/><rect x="${x}" y="${n(y)}" width="${w}" height="${h}" rx="14" fill="#0b0e11"/><path d="M${x} ${n(y + 46)}H${x + w}" stroke="#262c33" stroke-width="2"/>${[0, 1, 2].map(j => `<circle cx="${x + 30 + j * 26}" cy="${n(y + 24)}" r="7" fill="${j ? "#39424c" : contrast(i.accent, "#0b0e11") > 3 ? i.accent : i.second}"/>`).join("")}${text}<rect class="cu" x="${x + 32}" y="${n(y + h - 28)}" width="14" height="4" fill="#ffffff"/>` };
  },
  blueprint(k, i, o, H) {
    let grid = ""; for (let v = 0; v <= W; v += 32) grid += `M${v} 0V${H}`; for (let v = 0; v <= H; v += 32) grid += `M0 ${v}H${W}`; const t = fit(k, o.title || " ", 1000, H * .46, 2, 230), y = H * .56 - (t.lines.length - 1) * t.size * .48, wide = Math.max(...t.lines.map(l => k.measure(l, t.size, k.look.font))), line = o.line ? wrap(k, o.line, 30, 1000, "text", 2) : [], foot = y + (t.lines.length - 1) * t.size * .96, top = y - t.size * FONTS[k.look.font]!.tall;
    const dim = (d: string, s = 0) => `<path class="dr" style="animation-delay:${s}s" pathLength="1" d="${d}" fill="none" stroke="${i.accent}" stroke-width="2"/>`, L = 64, X = L + wide;
    return { css: `.dr{stroke-dasharray:1;animation:dr 9s ease-in-out infinite}@keyframes dr{0%{stroke-dashoffset:1}22%,92%{stroke-dashoffset:0}100%{stroke-dashoffset:-1}}.ou{stroke-dasharray:900;animation:ou 9s ease-in-out infinite}@keyframes ou{0%{stroke-dashoffset:900}30%,100%{stroke-dashoffset:0}}.fi{animation:fi 9s ease-in-out infinite}@keyframes fi{0%,16%{fill-opacity:0}36%,94%{fill-opacity:1}100%{fill-opacity:0}}.sc{animation:sc 9s linear infinite}@keyframes sc{from{transform:translateX(-60px)}to{transform:translateX(${W + 60}px)}}`,
      svg: `<defs><linearGradient id="s"><stop stop-color="${i.accent}" stop-opacity="0"/><stop offset="1" stop-color="${i.accent}" stop-opacity=".22"/></linearGradient></defs><rect width="${W}" height="${H}" fill="${i.bg}"/><path d="${grid}" stroke="${i.line}" stroke-width="1" opacity=".5"/><g transform="translate(1010 ${n(H * .5 - 150)}) scale(3)" opacity=".16">${glyph(o.glyph, i.accent, i.text)}</g><rect class="sc" width="60" height="${H}" fill="url(#s)"/><g class="fi">${type(k, t.lines, L, y, t.size, i.text)}</g>${type(k, t.lines, L, y, t.size, "none", `class="d ou" stroke="${i.accent}" stroke-width="2"`).replaceAll('class="d" ', "")}${dim(`M${L} ${n(top - 34)}V${n(top - 14)}M${L} ${n(top - 24)}H${n(X)}M${n(X)} ${n(top - 34)}V${n(top - 14)}`, .2)}${dim(`M${n(X + 18)} ${n(top)}H${n(X + 38)}M${n(X + 28)} ${n(top)}V${n(foot)}M${n(X + 18)} ${n(foot)}H${n(X + 38)}`, .5)}${dim(`M0 ${n(foot)}H${W}`, .1)}${body(line, L, foot + 62, 30, i.soft)}` };
  },
  signal(k, i, o, H) {
    const r = rng(o.title + "s"), N = 80, gap = W / N; let bars = ""; for (let j = 0; j < N; j++) { const u = j / N, v = .16 + .84 * Math.abs(Math.sin(u * 9.2 + 1) * Math.sin(u * 3.1 + .5)) * (.6 + r() * .4), h = v * H * .62; bars += `<rect class="ba" style="animation-delay:-${n(u * 5 + r() * .7)}s;animation-duration:${n(2.6 + r() * 1.8)}s" x="${n(j * gap + 2.5)}" y="${n(H - h)}" width="${n(gap - 5)}" height="${n(h)}" fill="${j % 9 === 4 ? i.second : i.accent}"/>`; }
    const w = words(k, i, o, 60, 1080, H * .6, H * .6 - 40, 2);
    return { css: `.ba{transform-box:fill-box;transform-origin:50% 100%;animation:ba 3s ease-in-out infinite}@keyframes ba{50%{transform:scaleY(.28)}}`, svg: `<defs><linearGradient id="f" x2="0" y2="1"><stop offset=".5" stop-color="${i.bg}"/><stop offset=".85" stop-color="${i.bg}" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="${H}" fill="${i.bg}"/>${bars}<rect width="${W}" height="${H}" fill="url(#f)"/>${w.svg}<g transform="translate(1140 48) scale(.82)">${glyph(o.glyph, i.accent, i.text)}</g>` };
  },
};
export const heroHeight = (o: Hero) => (o.height === "tall" ? 640 : o.height === "short" ? 360 : 500);
export function hero(k: Kit, o: Hero) { const H = heroHeight(o), a = (DRAW[o.style] ?? DRAW.orbit!)(k, ink(k.look, k.mode), o, H); return doc(k, W, H, [o.title, o.line].filter(Boolean).join(": "), a.css, a.svg, [k.look.font, "text"]); }
export function divider(k: Kit, style: string) {
  const i = ink({ ...k.look, ground: "page" }, k.mode); let css = "", s = "";
  if (style === "wave") { const p = (a: number, o: number) => { let d = `M-320 24`; for (let x = -320; x < W + 320; x += 160) d += `q40 ${-a} 80 0t80 0`; return `<path class="wv" style="animation-duration:${o}s" d="${d}" fill="none" stroke="${o > 6 ? i.second : i.accent}" stroke-width="3"/>`; }; css = ".wv{animation:wv 5s linear infinite}@keyframes wv{to{transform:translateX(160px)}}"; s = p(22, 7) + p(-30, 5); }
  else if (style === "dots") { css = ".dt{animation:dt 2.4s ease-in-out infinite}@keyframes dt{50%{transform:scale(.3)}}"; for (let j = 0; j < 40; j++) s += `<circle class="dt o" style="animation-delay:${n(j * .06 - 2.4)}s" cx="${16 + j * 32}" cy="24" r="6" fill="${j % 5 ? i.accent : i.second}"/>`; }
  else { css = ".bm{animation:bm 4.5s ease-in-out infinite}@keyframes bm{from{transform:translateX(-520px)}to{transform:translateX(1300px)}}"; s = `<defs><linearGradient id="b"><stop stop-color="${i.accent}" stop-opacity="0"/><stop offset=".7" stop-color="${i.accent}"/><stop offset="1" stop-color="${i.second}" stop-opacity="0"/></linearGradient></defs><rect y="22" width="${W}" height="3" fill="${i.line}"/><rect class="bm" y="20" width="500" height="7" rx="3.5" fill="url(#b)"/>`; }
  return doc(k, W, 48, "", css, s, [], 0).replace(' role="img" aria-label=""', "");
}
export function button(k: Kit, text: string, main: boolean) { const i = ink({ ...k.look, ground: "page" }, k.mode), w = Math.ceil(k.measure(text, 26, k.look.font) + 64), f = FONTS[k.look.font]!; return doc(k, w, 64, text, "", `<rect x="1.5" y="1.5" width="${w - 3}" height="61" rx="12" fill="${main ? i.accent : "none"}" stroke="${main ? i.accent : i.line}" stroke-width="3"/><text class="d" x="${w / 2}" y="${n(32 + 26 * f.tall / 2)}" text-anchor="middle" font-size="26" letter-spacing="${n(26 * f.track * .5)}" fill="${main ? i.on : i.text}">${esc(text)}</text>`, [k.look.font], 0); }
export function icon(k: Kit, id: string) { const i = ink({ ...k.look, ground: "page" }, k.mode); return doc(k, 96, 96, "", "", `<g transform="translate(8 8) scale(.8)">${glyph(id, i.accent, i.text)}</g>`, [], 0).replace(' role="img" aria-label=""', ""); }
export function tech(k: Kit, ids: string[]) {
  const i = ink({ ...k.look, ground: "page" }, k.mode), list = ids.filter(t => TECH[t]), cell = 116, per = 11, w = Math.min(per, Math.max(1, list.length)) * cell, h = Math.ceil(list.length / per) * 124 || 124;
  return doc(k, w, h, `Built with ${list.map(t => TECH[t]![0]).join(", ")}`, "", list.map((t, j) => { const x = (j % per) * cell, y = Math.floor(j / per) * 124, name = TECH[t]![0]; return `<rect x="${x + 6}" y="${y + 4}" width="104" height="112" rx="16" fill="${i.lift}"/><g transform="translate(${x + 35} ${y + 20}) scale(1.92)" fill="${i.accent}"><path d="${TECH[t]![1]}"/></g><text class="b" x="${x + 58}" y="${y + 98}" text-anchor="middle" font-size="${name.length > 11 ? 12.5 : 15}" fill="${i.text}">${esc(name)}</text>`; }).join(""), ["text"], 0);
}
