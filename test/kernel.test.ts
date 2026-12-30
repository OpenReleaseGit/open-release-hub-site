import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { bindWasm, PARAMS, step, STRIDE } from "../kernel/kernel.ts";
const N = 300;
const params = [1 / 60, 17, .93, .05, Math.cos(.01), Math.sin(.01), 2, 4, -3, .5, .2, 2.6];
function fill(s: Float32Array) { let r = 9; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < s.length; i++) s[i] = i % STRIDE === 13 ? rnd() : (rnd() - .5) * 8; }
test("cubes settle on their targets", () => {
  const s = new Float32Array(N * STRIDE); fill(s);
  const p = new Float32Array([1 / 60, 17, Math.exp(-4.6 / 60), .06, 1, 0, 0, 0, 0, 0, 0, 0]);
  for (let i = 0; i < 1200; i++) step(s, p);
  for (let o = 0; o < s.length; o += STRIDE) for (let k = 0; k < 3; k++) expect(Math.abs(s[o + k]! - s[o + 8 + k]!)).toBeLessThan(.02);
});
const wasm = new URL("../kernel/blood.wasm", import.meta.url).pathname;
test.skipIf(!existsSync(wasm))("the Blood kernel matches the TypeScript one", async () => {
  const { instance } = await WebAssembly.instantiate(readFileSync(wasm), {});
  const b = bindWasm(instance.exports, N * STRIDE), s = new Float32Array(N * STRIDE), p = new Float32Array(PARAMS);
  p.set(params); b.params.set(params); fill(s); fill(b.state);
  for (let i = 0; i < 60; i++) { step(s, p); b.step(); }
  for (let i = 0; i < s.length; i++) expect(Math.abs(s[i]! - b.state[i]!)).toBeLessThan(.01);
});
