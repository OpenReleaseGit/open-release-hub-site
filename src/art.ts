import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { DATA_DIR } from "./config.ts";
import { all, now, run } from "./db.ts";
import { byId, hydrate, type Art, type Project } from "./projects.ts";

/** Artwork you upload for a project. Files are named after their contents, so nothing a visitor sends ever becomes a path. */
const DIR = join(DATA_DIR, "art"), NAME = /^[a-f0-9]{24}\.(png|jpg|webp)$/, MAX = 10_000_000, MOST = 12;
export const typeOf = (f: string) => (f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : "image/jpeg");
export const read = (f: string) => (NAME.test(f) && existsSync(join(DIR, f)) ? readFileSync(join(DIR, f)) : null);

/** Works out what a file really is from its first bytes, never from its name. */
export function inspect(b: Uint8Array): { ext: string; w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (i: number, n = 4) => String.fromCharCode(...b.subarray(i, i + n)); if (b.length < 32) return null;
  if (v.getUint32(0) === 0x89504e47 && tag(12) === "IHDR") return { ext: "png", w: v.getUint32(16), h: v.getUint32(20) };
  if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    const k = tag(12), u24 = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
    if (k === "VP8X") return { ext: "webp", w: u24(24) + 1, h: u24(27) + 1 };
    if (k === "VP8 ") return { ext: "webp", w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
    if (k === "VP8L") { const n = v.getUint32(21, true); return { ext: "webp", w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
  }
  if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 9 < b.length; ) { if (b[i] !== 0xff) return null; const m = b[i + 1]!; if (m === 0xff) { i++; continue; } if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: "jpg", w: v.getUint16(i + 7), h: v.getUint16(i + 5) }; i += 2 + v.getUint16(i + 2); }
  return null;
}
export function store(bytes: Uint8Array, alt = ""): Art {
  if (bytes.length > MAX) throw new Error("Each image can be up to 10 MB."); const k = inspect(bytes); if (!k) throw new Error("Use PNG, JPG or WebP images.");
  if (k.w < 320 || k.h < 180) throw new Error("That image is too small. Use one at least 320 pixels wide."); if (k.w > 8000 || k.h > 8000) throw new Error("That image is too large. Keep each side under 8,000 pixels.");
  mkdirSync(DIR, { recursive: true, mode: 0o700 }); const f = `${createHash("sha256").update(bytes).digest("hex").slice(0, 24)}.${k.ext}`; if (!existsSync(join(DIR, f))) writeFileSync(join(DIR, f), bytes, { mode: 0o600 }); return { f, w: k.w, h: k.h, alt };
}
const save = (id: number, list: Art[]) => run("UPDATE projects SET art=?, updated_at=? WHERE id=?", JSON.stringify(list), now(), id);
export async function add(p: Project, files: File[]) {
  if (p.art.length + files.length > MOST) throw new Error(`A project can have up to ${MOST} images.`);
  const made: Art[] = []; for (const f of files) made.push(store(new Uint8Array(await f.arrayBuffer()))); const fresh = made.filter((a, i) => ![...p.art, ...made.slice(0, i)].some(b => b.f === a.f));
  if (!fresh.length) throw new Error("Those images are already here."); save(p.id, [...(byId(p.id)?.art ?? []), ...fresh]); return fresh.length;
}
export function change(p: Project, f: string, what: string, alt: string) {
  const a = p.art.find(x => x.f === f); if (!a) throw new Error("That image was already removed."); const rest = p.art.filter(x => x !== a);
  if (what === "first") return void save(p.id, [a, ...rest]);
  if (what !== "remove") return void save(p.id, p.art.map(x => (x === a ? { ...x, alt: alt.slice(0, 160) } : x)));
  save(p.id, rest); if (!users(f).length) rmSync(join(DIR, f), { force: true });
}
const users = (f: string) => (NAME.test(f) ? all("SELECT * FROM projects WHERE instr(art, ?) > 0 ORDER BY (visibility='public' AND fork=0 AND missing=0 AND approved=1) DESC", f).map(hydrate) : []);
/** The project a file belongs to, a live one first. */
export const find = (f: string) => users(f)[0];
export const alt = (p: Project, a: Art) => a.alt || `${p.title} on screen`;
