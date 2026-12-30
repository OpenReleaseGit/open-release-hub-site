/**
 * Cube physics. One flat Float32Array, 16 numbers per cube:
 *   0-2 position  3 scale  4-6 velocity  7 tint  8-10 target  11 target scale  12 target tint  13 seed  14 tumble  15 unused
 * and one of 12 settings:
 *   0 dt  1 stiffness  2 damping  3 ease  4 cos(spin)  5 sin(spin)  6-8 swirl axis  9-10 pointer x,y  11 pointer radius squared
 *
 * blood/cubes.blood is the same function in Blood. test/kernel.test.ts holds the two together.
 */
export const STRIDE = 16, PARAMS = 12;
export function step(s: Float32Array, p: Float32Array): void {
  const dt = p[0]!, stiff = p[1]!, damp = p[2]!, ease = p[3]!, c = p[4]!, n = p[5]!, wx = p[6]!, wy = p[7]!, wz = p[8]!, px = p[9]!, py = p[10]!, pr = p[11]!;
  for (let i = 0; i + STRIDE <= s.length; i += STRIDE) {
    const x = s[i]!, y = s[i + 1]!, z = s[i + 2]!;
    const tx = s[i + 8]! * c - s[i + 10]! * n, tz = s[i + 8]! * n + s[i + 10]! * c, ty = s[i + 9]!;
    s[i + 8] = tx; s[i + 10] = tz;
    const seed = s[i + 13]!, k = stiff * (0.55 + seed);
    let ax = (tx - x) * k + (wy * z - wz * y), ay = (ty - y) * k + (wz * x - wx * z), az = (tz - z) * k + (wx * y - wy * x);
    const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy;
    if (d2 < pr) { const f = (1 - d2 / pr) * 46; ax += dx * f; ay += dy * f; az += (seed - 0.5) * f * 5; }
    const vx = (s[i + 4]! + ax * dt) * damp, vy = (s[i + 5]! + ay * dt) * damp, vz = (s[i + 6]! + az * dt) * damp;
    s[i + 4] = vx; s[i + 5] = vy; s[i + 6] = vz;
    s[i] = x + vx * dt; s[i + 1] = y + vy * dt; s[i + 2] = z + vz * dt;
    s[i + 3] = s[i + 3]! + (s[i + 11]! - s[i + 3]!) * ease;
    s[i + 7] = s[i + 7]! + (s[i + 12]! - s[i + 7]!) * ease;
  }
}
export interface Kernel { name: "blood" | "typescript"; state: Float32Array; params: Float32Array; step(): void }
/** Uses the Blood WebAssembly module when the build has one, and this file when it doesn't. */
export async function loadKernel(count: number, url?: string): Promise<Kernel> {
  const floats = count * STRIDE;
  if (url) try {
    const res = await fetch(url);
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
    return bindWasm(instance.exports as any, floats);
  } catch (e) { console.warn("Blood kernel unavailable, using TypeScript.", e); }
  const state = new Float32Array(floats), params = new Float32Array(PARAMS);
  return { name: "typescript", state, params, step: () => step(state, params) };
}
export function bindWasm(e: any, floats: number): Kernel {
  e.__wasm_call_ctors?.();
  const a = e.blood_alloc(floats * 4, 16) >>> 0, b = e.blood_alloc(PARAMS * 4, 16) >>> 0;
  if (!a || !b) throw new Error("out of memory");
  const state = new Float32Array(e.memory.buffer, a, floats), params = new Float32Array(e.memory.buffer, b, PARAMS);
  return { name: "blood", state, params, step: () => { e.b_cubes_step(a, floats, b, PARAMS); } };
}
