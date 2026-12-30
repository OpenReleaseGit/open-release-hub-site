import { Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial, MeshPhysicalMaterial, Quaternion, TubeGeometry, CatmullRomCurve3, Vector3 } from "three";
import { ringShape, solid } from "./icon.ts";
/** The same O, over and over, hung above the water with light racing down it. */
export const SLICES = 64, GAP = 1.5;
export function makeTunnel() {
  const group = new Group(), steel = new MeshPhysicalMaterial({ color: 0x14161a, roughness: .2, metalness: .85, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.5 }), rings = new InstancedMesh(solid(ringShape(), .78, .13, 2, 44), steel, SLICES);
  const line = new CatmullRomCurve3(Array.from({ length: 90 }, (_, i) => { const a = 1.86 + (Math.PI * 2 - 2.16) * i / 89; return new Vector3(Math.cos(a) * 2.92, Math.sin(a) * 2.92, 0); })), lights = new InstancedMesh(new TubeGeometry(line, 90, .035, 5), new MeshBasicMaterial({ color: 0xffffff }), SLICES);
  const outer = new CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => { const a = 1.86 + (Math.PI * 2 - 2.16) * i / 59; return new Vector3(Math.cos(a) * 4.7, Math.sin(a) * 4.7, 0); })), rims = new InstancedMesh(new TubeGeometry(outer, 60, .028, 4), new MeshBasicMaterial({ color: 0xffffff }), SLICES);
  for (const m of [rings, lights, rims]) { m.frustumCulled = false; m.layers.enable(2); group.add(m); }
  const m4 = new Matrix4(), q = new Quaternion(), p = new Vector3(), one = new Vector3(1, 1, 1), nil = new Vector3(), z = new Vector3(0, 0, 1), c = new Color();
  return { group, length: SLICES * GAP, step(open: number, time: number, head: number) {
    for (let i = 0; i < SLICES; i++) {
      const j = Math.min(i, open * SLICES); q.setFromAxisAngle(z, (j * .098 + Math.sin(j * .13 + time * .3) * .35) * open + time * .06); p.set(0, 0, -2.2 - j * GAP); m4.compose(p, q, i < j + 1 ? one : nil); rings.setMatrixAt(i, m4); p.z += GAP * .5; m4.compose(p, q, i < j + 1 ? one : nil); lights.setMatrixAt(i, m4); rims.setMatrixAt(i, m4);
      const wave = Math.pow(.5 + .5 * Math.sin(i * .55 - time * 7), 10), near = Math.exp(-Math.pow((i * GAP + 2 - head) * .13, 2)), k = .05 + wave * .9 + near * 1.5, w = i % 9 === 4 ? 1 : 0; c.setRGB(k * (.62 + w * .38), k, k * (.02 + w * .9)); lights.setColorAt(i, c); c.multiplyScalar(.35); rims.setColorAt(i, c);
    }
    for (const m of [rings, lights, rims]) m.instanceMatrix.needsUpdate = true; lights.instanceColor!.needsUpdate = rims.instanceColor!.needsUpdate = true;
  } };
}
