import { ExtrudeGeometry, Shape, Vector2 } from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
// The brand icon, from its own path on a 100 x 100 grid. One unit here is ten there.
export const ARROW = [[55, 2], [98, 2], [98, 45], [81, 45], [81, 31], [47, 65], [35, 53], [69, 19], [55, 19]].map(([x, y]) => new Vector2((x! - 50) / 10, (50 - y!) / 10));
export function ringShape() {
  const s = new Shape(), a = (x: number, y: number) => Math.atan2(y, x);
  s.absarc(0, 0, 4.73, a(-.5, 4.7), a(4.7, -.5) + Math.PI * 2, false);
  s.absarc(0, 0, 2.85, a(2.8, -.5) + Math.PI * 2, a(-.5, 2.8), true);
  s.closePath(); return s;
}
export const solid = (shape: Shape, depth: number, round: number, smooth = 5, curve = 64) => {
  const g = new ExtrudeGeometry(shape, { depth: depth - round * 2, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: smooth, curveSegments: curve });
  g.translate(0, 0, -(depth - round * 2) / 2); return toCreasedNormals(g, .62);
};
