import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import { SYMBOL_ARROW, SYMBOL_RING } from "../src/glyphs.ts";

const root = join(import.meta.dir, ".."), dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true }); mkdirSync(dist);
const manifest: Record<string, string> = {};
for (const [name, entry] of [["main.js", "client/main.ts"], ["scene.js", "client/scene.ts"], ["admin.js", "client/admin.ts"]] as const) {
  const out = await Bun.build({ entrypoints: [join(root, entry)], minify: true, target: "browser", format: "esm" });
  if (!out.success) { console.error(out.logs); process.exit(1); }
  const code = Buffer.from(await out.outputs[0]!.arrayBuffer());
  const file = name.replace(".js", `.${createHash("sha256").update(code).digest("hex").slice(0, 10)}.js`);
  writeFileSync(join(dist, file), code); writeFileSync(join(dist, file + ".br"), brotliCompressSync(code)); writeFileSync(join(dist, file + ".gz"), gzipSync(code));
  manifest[name] = file;
  console.log(`${name.padEnd(9)} ${(code.length / 1024).toFixed(0)} KB, ${(brotliCompressSync(code).length / 1024).toFixed(0)} KB compressed`);
}
const wasm = join(root, "kernel/blood.wasm");
if (existsSync(wasm)) { const f = `blood.${createHash("sha256").update(readFileSync(wasm)).digest("hex").slice(0, 10)}.wasm`; copyFileSync(wasm, join(dist, f)); manifest["blood.wasm"] = f; console.log("kernel    Blood WebAssembly"); }
else console.log("kernel    TypeScript (install Blood and run `bun run build:blood` to use the WebAssembly one)");
writeFileSync(join(dist, "manifest.json"), JSON.stringify(manifest));

const icon = (bg: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bg ? "-26 -26 152 152" : "0 0 100 100"}">${bg ? '<rect x="-26" y="-26" width="152" height="152" fill="#101113"/>' : ""}<g fill="#D2FF15"><path d="${SYMBOL_RING}"/><path d="${SYMBOL_ARROW}"/></g></svg>`;
writeFileSync(join(root, "public/icon.svg"), icon(true));
for (const s of [180, 192, 512]) writeFileSync(join(root, `public/icon-${s}.png`), new Resvg(icon(true), { fitTo: { mode: "width", value: s } }).render().asPng());
