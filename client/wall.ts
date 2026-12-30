import { BufferAttribute, Color, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, MeshBasicMaterial, Shape, Vector2 } from "three";
import { loadKernel, STRIDE } from "../kernel/kernel.ts";
import { ARROW } from "./icon.ts";

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
const TILE = `
attribute vec4 aA; attribute vec4 aB; attribute float aSeed; attribute float aTint;
uniform float uCell; uniform float uGo; uniform float uTime;
mat3 pose(out vec3 at){
  // Turn over along the arrow's own length, then swing to its heading.
  float a = aA.z + aB.z*1.15, c = cos(a), s = sin(a); vec2 h = normalize(aB.xy+1e-5);
  float go = clamp(uGo*2.1-aSeed*.75-length(aA.xy)*.018,0.,1.); go *= go;
  float spin = go*(4.+aSeed*9.); float c2=cos(spin), s2=sin(spin);
  mat3 roll = mat3(1.,0.,0., 0.,c,s, 0.,-s,c), swing = mat3(h.x,h.y,0., -h.y,h.x,0., 0.,0.,1.), tumble = mat3(c2,0.,-s2, 0.,1.,0., s2,0.,c2);
  at = vec3(aA.xy, abs(s)*uCell*.42 + aB.z*uCell*2.2);
  at += vec3(1.,1.,.55+aSeed*1.1)*go*(16.+aSeed*10.);
  return swing*roll*tumble;
}`;
export async function makeWall(cols: number, rows: number, cell: number, kernelUrl?: string) {
  const count = cols * rows, kernel = await loadKernel(count, kernelUrl), { state, params } = kernel, group = new Group();
  // One arrow, laid along x so it can roll on its own axis.
  const pts = ARROW.map(p => p.clone().rotateAround(new Vector2(), -Math.PI / 4)), mid = (Math.max(...pts.map(p => p.x)) + Math.min(...pts.map(p => p.x))) / 2, len = Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
  const base = new ExtrudeGeometry(new Shape(pts.map(p => new Vector2((p.x - mid) / len, p.y / len))), { depth: .13, bevelEnabled: false }); base.translate(0, 0, -.065);
  const geo = new InstancedBufferGeometry(); geo.setAttribute("position", base.attributes.position as BufferAttribute); geo.setAttribute("normal", base.attributes.normal as BufferAttribute); geo.instanceCount = count;
  const buf = new InstancedInterleavedBuffer(state, STRIDE, 1); buf.setUsage(DynamicDrawUsage);
  geo.setAttribute("aA", new InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute("aB", new InterleavedBufferAttribute(buf, 4, 4)); geo.setAttribute("aSeed", new InterleavedBufferAttribute(buf, 1, 11));
  const tint = new InstancedBufferAttribute(new Float32Array(count), 1); geo.setAttribute("aTint", tint);
  const uniforms = { uCell: { value: cell }, uGo: { value: 0 }, uTime: { value: 0 } };
  const tiles = new Mesh(geo, new ShaderMaterial({ uniforms, vertexShader: `${TILE}
varying vec3 vN; varying vec3 vO; varying vec3 vV; varying float vTint; varying float vLift;
void main(){ vec3 at; mat3 m = pose(at); vec4 w = modelMatrix*vec4(m*(position*uCell*1.22)+at,1.); vN = normalize(mat3(modelMatrix)*(m*normal)); vO = normal; vV = cameraPosition-w.xyz; vTint = aTint; vLift = aB.z; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vO; varying vec3 vV; varying float vTint; varying float vLift;
void main(){
  vec3 n = normalize(vN), v = normalize(vV), l = normalize(vec3(-.45,.7,.75)); float d = max(dot(n,l),0.), s = pow(max(dot(n,normalize(l+v)),0.),60.);
  vec3 lime = vec3(.8235,1.,.0824), ink = vec3(.0627,.0667,.0745);
  vec3 c = vO.z>.5 ? vec3(.995,.995,.98) : vO.z<-.5 ? mix(ink,lime,vTint) : lime;
  float shade = vO.z<-.5 && vTint<.5 ? .75+.5*d : .62+.47*d;
  c = c*shade + s*(vO.z<-.5 ? .30 : .08);
  gl_FragColor = vec4(pow(clamp(c,0.,1.),vec3(2.2))*1.5,1.);
}` })); tiles.frustumCulled = false;
  const shadow = new Mesh(geo, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: `${TILE}
varying float vA; void main(){ vec3 at; mat3 m = pose(at); vec3 q = m*(position*uCell*1.22)+at; float up = q.z; q.xy += vec2(.42,-.62)*(up+uCell*.16); q.z = .002; vA = .20*(1.-smoothstep(0.,uCell*16.,at.z)); gl_Position = projectionMatrix*modelViewMatrix*vec4(q,1.); }`,
    fragmentShader: `precision mediump float; varying float vA; void main(){ gl_FragColor = vec4(.06,.07,.05,vA); }` })); shadow.frustumCulled = false; shadow.renderOrder = 1; tiles.renderOrder = 2;
  const ground = new Mesh(new PlaneGeometry(900, 900), new MeshBasicMaterial({ color: new Color().setHex(0xeeefe9).multiplyScalar(1.35) })); ground.position.z = -.02;
  group.add(ground, shadow, tiles);
  for (let i = 0; i < count; i++) state.set([(i % cols - (cols - 1) / 2) * cell, ((rows - 1) / 2 - Math.floor(i / cols)) * cell, 0, 0, .70710678, .70710678, 0, 0, 0, 0, 0, Math.random()], i * STRIDE);

  let last: Draw | null | undefined;
  /** Show a picture by turning tiles over, spreading out from `x, y`. Lime marks stay lime, the rest turns graphite. */
  function show(draw: Draw | null, x = 0, y = 0, speed = .055) {
    if (draw === last) return; last = draw;
    const c = document.createElement("canvas"), k = 4; c.width = cols * k; c.height = rows * k;
    const g = c.getContext("2d", { willReadFrequently: true })!; draw?.(g, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < count; i++) {
      const cx = i % cols, cy = Math.floor(i / cols); let a = 0, blue = 0;
      for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) { const o = ((cy * k + yy) * c.width + cx * k + xx) * 4; a += d[o + 3]!; if (d[o + 3]! > 100 && d[o]! > 150 && d[o + 2]! < 90) blue++; }
      const o = i * STRIDE, on = a / (k * k) > 118;
      state[o + 10] = state[o + 9]! > 0 ? state[o + 10]! : state[o + 8]!; state[o + 8] = on ? Math.PI : 0;
      state[o + 9] = Math.hypot(state[o]! - x, state[o + 1]! - y) * speed + state[o + 11]! * .16;
      if (on) tint.array[i] = blue > 6 ? 1 : 0;
    }
    tint.needsUpdate = true;
  }
  function step(dt: number, px: number, py: number, radius: number) {
    params.set([dt, 74, Math.exp(-dt * 8.5), px, py, radius * radius, 1 - Math.exp(-dt * 4), Math.exp(-dt * 11)]); kernel.step(); buf.needsUpdate = true; uniforms.uTime.value += dt;
  }
  return { group, tiles: [tiles, shadow], ground: ground.material as MeshBasicMaterial, show, step, go: uniforms.uGo, name: kernel.name, width: cols * cell, height: rows * cell };
}
/** Words, set as large as the wall allows. */
export const words = (lines: string[], width: number, height: number): Draw => (g, w, h) => {
  const bw = w * width, bh = h * height; let size = 400; g.font = `700 ${size}px Inter`; g.letterSpacing = "-0.03em";
  size = Math.min(size * bw / Math.max(...lines.map(l => g.measureText(l).width)), bh / (lines.length * .92));
  g.font = `700 ${size}px Inter`; g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * .9 + size * .34));
};
export async function glyph(svg: string, part: number, dy = 0): Promise<Draw> {
  const img = new Image(); img.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 100 100">${svg}</svg>`); await img.decode();
  return (g, w, h) => { const s = Math.min(w, h) * part; g.drawImage(img, (w - s) / 2, (h - s) / 2 + h * dy, s, s); };
}
