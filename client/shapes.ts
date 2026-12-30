/** Turns a project's flat glyph into cubes. Each cube is x, y, z, scale, tint (0 graphite, 1 lime glass), tumble. */
export const SPAN = 10;
export type Shape = Float32Array; // 6 numbers per cube
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

async function raster(svg: string, px: number): Promise<Uint8ClampedArray> {
  const img = new Image();
  img.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 100 100">${svg}</svg>`);
  await img.decode();
  const c = document.createElement("canvas"); c.width = c.height = px;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0, px, px);
  return g.getImageData(0, 0, px, px).data;
}
/** Loose cubes trailing off the lower left, the way the icon's arrow leaves its base. */
function trail(out: Shape, from: number, n: number, spread = 1) {
  for (let i = from; i < n; i++) {
    const t = Math.pow(rnd(), 1.5), a = rnd() * 6.283, d = (0.5 + 3.4 * t) * spread * Math.sqrt(rnd());
    const along = -2.1 - 5.6 * t;
    out.set([along * .78 + Math.cos(a) * d, along * .47 + Math.sin(a) * d * .8, (rnd() - .5) * 7, .05 + .24 * Math.pow(rnd(), 3), rnd() < .3 ? 1 : 0, 1], i * 6);
  }
}
export async function fromGlyph(svg: string, n: number): Promise<Shape> {
  const px = 240, data = await raster(svg, px), out = new Float32Array(n * 6), depth = 1.35;
  for (let g = 46; g >= 14; g--) {
    const cell = SPAN / g, layers = Math.max(2, Math.round(depth / cell));
    const on = new Uint8Array(g * g);
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) {
      const o = (Math.floor((y + .5) / g * px) * px + Math.floor((x + .5) / g * px)) * 4;
      if (data[o + 3]! > 120) on[y * g + x] = data[o + 2]! < 120 ? 2 : 1;
    }
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= g || y >= g ? 0 : on[y * g + x]!);
    const cubes: number[] = [];
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) {
      const v = at(x, y); if (!v) continue;
      const rim = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
      for (let l = 0; l < layers; l++) if (rim || l === 0 || l === layers - 1)
        cubes.push((x + .5) * cell - SPAN / 2, SPAN / 2 - (y + .5) * cell, (l - (layers - 1) / 2) * cell + (v === 2 ? cell : 0), cell * .93, v === 2 ? 1 : 0, 0);
    }
    if (cubes.length / 6 > n * .9) continue;
    out.set(cubes); trail(out, cubes.length / 6, n); return out;
  }
  trail(out, 0, n); return out;
}
/** ByteHole gets real depth: a dark ball inside a spinning disc. */
export function blackHole(n: number): Shape {
  const out = new Float32Array(n * 6), ball = Math.floor(n * .3);
  for (let i = 0; i < n; i++) {
    if (i < ball) { const y = 1 - 2 * (i + .5) / ball, r = Math.sqrt(1 - y * y), a = i * 2.39996; out.set([Math.cos(a) * r * 2.15, y * 2.15, Math.sin(a) * r * 2.15, .17, 0, 0], i * 6); }
    else { const t = Math.pow(rnd(), 1.7), r = 2.75 + 4.1 * t, a = rnd() * 6.283; out.set([Math.cos(a) * r, (rnd() - .5) * (.12 + .32 * t), Math.sin(a) * r, .07 + .15 * rnd(), rnd() < .85 - t * 1.1 ? 1 : 0, .4], i * 6); }
  }
  return out;
}
/** The moment of release: everything streaming up and to the right. */
export function burst(n: number): Shape {
  const out = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const t = (rnd() - .5) * 34, lane = (rnd() + rnd() + rnd() - 1.5) * 13;
    out.set([t * .8 - lane * .6, t * .6 + lane * .8, -9 + rnd() * 10, .05 + .5 * Math.pow(rnd(), 5), rnd() < .22 ? 1 : 0, 1], i * 6);
  }
  return out;
}
