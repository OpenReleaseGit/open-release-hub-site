import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { bindWasm, PARAMS, step, STRIDE } from "../kernel/kernel.ts";
const N = 400, params = (px: number, py: number) => [1 / 60, 60, .9, px, py, 4, .08, .85];
function fill(s: Float32Array) { let r = 9; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < s.length; i += STRIDE) s.set([rnd() * 10 - 5, rnd() * 10 - 5, 0, 0, .7, .7, 0, 0, Math.PI, rnd(), 0, rnd()], i); }
test("every tile finishes its flip and points back home", () => {
  const s = new Float32Array(N * STRIDE), p = new Float32Array(params(99, 99)); fill(s);
  for (let i = 0; i < 600; i++) step(s, p);
  for (let o = 0; o < s.length; o += STRIDE) { expect(s[o + 2]!).toBeCloseTo(Math.PI, 2); expect(s[o + 4]!).toBeCloseTo(.7071, 2); expect(s[o + 6]!).toBeCloseTo(0, 2); }
});
test("tiles near the pointer rise and turn towards it", () => {
  const s = new Float32Array(STRIDE), p = new Float32Array(params(1, 0)); s.set([0, 0, 0, 0, .7, .7]);
  for (let i = 0; i < 300; i++) step(s, p);
  expect(s[4]!).toBeCloseTo(1, 1); expect(s[5]!).toBeCloseTo(0, 1); expect(s[6]!).toBeGreaterThan(.5);
});
const wasm = new URL("../kernel/blood.wasm", import.meta.url).pathname;
test.skipIf(!existsSync(wasm))("the Blood kernel matches the TypeScript one", async () => {
  const { instance } = await WebAssembly.instantiate(readFileSync(wasm), {});
  const b = bindWasm(instance.exports, N * STRIDE), s = new Float32Array(N * STRIDE), p = new Float32Array(PARAMS);
  p.set(params(1, 1)); b.params.set(params(1, 1)); fill(s); fill(b.state);
  for (let i = 0; i < 90; i++) { step(s, p); b.step(); }
  for (let i = 0; i < s.length; i++) expect(Math.abs(s[i]! - b.state[i]!)).toBeLessThan(.01);
});
