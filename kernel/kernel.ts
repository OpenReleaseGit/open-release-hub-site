/**
 * Physics for the wall: thousands of arrow tiles, each on its own spring. 12 numbers per tile:
 *   0-1 place  2 flip angle  3 flip speed  4-5 heading  6 lift  7 lift speed  8 next angle  9 wait  10 angle until then  11 seed
 * and 8 settings:
 *   0 dt  1 flip stiffness  2 flip damping  3-4 pointer  5 pointer radius squared  6 heading ease  7 lift damping
 *
 * blood/wall.blood is the same function in Blood. test/kernel.test.ts holds the two together.
 */
export const STRIDE = 12, PARAMS = 8;
export function step(s: Float32Array, p: Float32Array): void {
  const dt = p[0]!, k = p[1]!, damp = p[2]!, px = p[3]!, py = p[4]!, r2 = p[5]!, ease = p[6]!, soft = p[7]!;
  for (let i = 0; i + STRIDE <= s.length; i += STRIDE) {
    const wait = s[i + 9]! - dt; s[i + 9] = wait;
    const goal = wait > 0 ? s[i + 10]! : s[i + 8]!;
    const av = (s[i + 3]! + (goal - s[i + 2]!) * k * dt) * damp;
    s[i + 3] = av; s[i + 2] = s[i + 2]! + av * dt;
    const dx = px - s[i]!, dy = py - s[i + 1]!, d2 = dx * dx + dy * dy;
    let up = 0, hx = 0.70710678, hy = 0.70710678, e = ease;
    if (d2 < r2) { const d = Math.sqrt(d2 + 0.0001); up = 1 - d2 / r2; hx = dx / d; hy = dy / d; e = ease * 3; }
    s[i + 4] = s[i + 4]! + (hx - s[i + 4]!) * e; s[i + 5] = s[i + 5]! + (hy - s[i + 5]!) * e;
    const lv = (s[i + 7]! + (up - s[i + 6]!) * 150 * dt) * soft;
    s[i + 7] = lv; s[i + 6] = s[i + 6]! + lv * dt;
  }
}
export interface Kernel { name: "blood" | "typescript"; state: Float32Array; params: Float32Array; step(): void }
/** Uses the Blood WebAssembly module when the build has one, and this file when it doesn't. */
export async function loadKernel(count: number, url?: string): Promise<Kernel> {
  if (url) try {
    const { instance } = await WebAssembly.instantiate(await (await fetch(url)).arrayBuffer(), {});
    return bindWasm(instance.exports as any, count * STRIDE);
  } catch (e) { console.warn("Blood kernel unavailable, using TypeScript.", e); }
  const state = new Float32Array(count * STRIDE), params = new Float32Array(PARAMS);
  return { name: "typescript", state, params, step: () => step(state, params) };
}
export function bindWasm(e: any, floats: number): Kernel {
  e.__wasm_call_ctors?.();
  const a = e.blood_alloc(floats * 4, 16) >>> 0, b = e.blood_alloc(PARAMS * 4, 16) >>> 0;
  if (!a || !b) throw new Error("out of memory");
  const state = new Float32Array(e.memory.buffer, a, floats), params = new Float32Array(e.memory.buffer, b, PARAMS);
  return { name: "blood", state, params, step: () => { e.b_wall_step(a, floats, b, PARAMS); } };
}
