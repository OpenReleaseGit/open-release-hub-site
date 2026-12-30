import { AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Path, ShaderMaterial, Shape, TubeGeometry, Vector2, Vector3 } from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { ARROW, ringShape, solid } from "./icon.ts";
import { STUDIO, rng } from "./stage.ts";

export interface Piece { shape: Shape; light: Vector2[][]; lime: boolean }
const arc = (r: number, a: number, b: number, n = 60) => Array.from({ length: n + 1 }, (_, i) => new Vector2(Math.cos(a + (b - a) * i / n) * r, Math.sin(a + (b - a) * i / n) * r));
/** The icon, with one filament down the middle of each part. */
export const ICON: Piece[] = [
  { shape: ringShape(), lime: true, light: [arc(3.79, 1.80, Math.PI * 2 - .24)] },
  { shape: new Shape(ARROW), lime: true, light: [[new Vector2(-.75, -.75), new Vector2(3.6, 3.6)], [new Vector2(1.25, 3.94), new Vector2(3.95, 3.94), new Vector2(3.95, 1.25)]] },
];
/** Any flat drawing becomes glass: fills are used as they are, strokes are given width. */
export function fromSvg(svg: string): Piece[] {
  const out: Piece[] = [], flip = (v: Vector2) => new Vector2((v.x - 50) / 10, (50 - v.y) / 10);
  for (const path of new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`).paths) {
    const st = (path as any).userData.style, lime = /d2ff15/i.test(`${st.fill} ${st.stroke}`);
    if (st.stroke && st.stroke !== "none") for (const sub of path.subPaths) {
      const pts = sub.getPoints(40).map(flip).filter((v, i, a) => !i || v.distanceTo(a[i - 1]!) > .01), w = st.strokeWidth / 20, closed = pts[0]!.distanceTo(pts.at(-1)!) < .06; if (closed) pts.pop();
      const side = (k: number) => pts.map((v, i) => { const a = pts[closed ? (i - 1 + pts.length) % pts.length : Math.max(0, i - 1)]!, b = pts[closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)]!, d = b.clone().sub(a).normalize(); return new Vector2(v.x - d.y * w * k, v.y + d.x * w * k); });
      const A = side(1), B = side(-1); let s: Shape;
      if (closed) { const area = (q: Vector2[]) => Math.abs(q.reduce((t, v, i) => t + v.x * q[(i + 1) % q.length]!.y - q[(i + 1) % q.length]!.x * v.y, 0)); const [o, i] = area(A) > area(B) ? [A, B] : [B, A]; s = new Shape(o); s.holes.push(new Path(i)); } else s = new Shape([...A, ...B.reverse()]);
      out.push({ shape: s, lime, light: [closed ? [...pts, pts[0]!] : pts] });
    }
    if (st.fill && st.fill !== "none") for (const s of path.toShapes()) {
      const conv = (q: Vector2[]) => { const p = q.map(flip).filter((v, i, a) => !i || v.distanceTo(a[i - 1]!) > .01); if (p[0]!.distanceTo(p.at(-1)!) < .01) p.pop(); return p; }, e = s.extractPoints(24), shape = new Shape(conv(e.shape)); shape.holes.push(...e.holes.map(h => new Path(conv(h))));
      const inset = (q: Vector2[]) => { const c = q.reduce((a, v) => a.add(v), new Vector2()).divideScalar(q.length), l = q.map(v => v.clone().sub(c)).map(v => c.clone().add(v.setLength(Math.max(.05, v.length() - .34)))); return [...l, l[0]!]; };
      out.push({ shape, lime, light: [inset(shape.getPoints())] });
    }
  }
  return out;
}

const INSIDE = (pieces: Piece[]) => { const polys = pieces.map(p => ({ out: p.shape.getPoints(24), holes: p.shape.holes.map(h => h.getPoints(24)) })); const hit = (q: Vector2[], x: number, y: number) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i]!.y > y !== q[j]!.y > y && x < (q[j]!.x - q[i]!.x) * (y - q[i]!.y) / (q[j]!.y - q[i]!.y) + q[i]!.x) c = !c; return c; }; return (x: number, y: number) => polys.some(p => hit(p.out, x, y) && !p.holes.some(h => hit(h, x, y))); };

/** Cast glass around a glowing filament. `power` is how hot the filament runs; `boom` breaks it. */
export function makeGlass(pieces: Piece[], o: { depth?: number; shards?: number; seed?: string } = {}) {
  const depth = o.depth ?? 1.9, group = new Group(), body = new Group(), parts: Group[] = [], hot = new MeshBasicMaterial({ color: new Color(1, 1, 1) }), white = new MeshBasicMaterial({ color: new Color(1, 1, 1) });
  const cast = new MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, thickness: 2.1, roughness: .035, ior: 1.46, dispersion: 6, attenuationColor: new Color("#bdf000"), attenuationDistance: 2.6, envMapIntensity: 1.25, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: .02 });
  const clear = cast.clone(); clear.attenuationColor = new Color("#dfe9e6"); clear.attenuationDistance = 7;
  const ghost = new ShaderMaterial({ side: DoubleSide, uniforms: { uPower: { value: 1 } }, vertexShader: "varying vec3 vN; varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vP; uniform float uPower; ${STUDIO} void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); if(dot(n,v)<0.)n=-n; float f=pow(1.-dot(n,v),2.); gl_FragColor=vec4(LIME*(.05+.10*uPower+f*.5)+studio(reflect(-v,n))*(.06+.4*f),1.); }` });
  for (const p of pieces) {
    const g = new Group(), geo = solid(p.shape, depth, Math.min(.3, depth * .2), 5, 72), glass = new Mesh(geo, p.lime ? cast : clear), mirror = new Mesh(geo, ghost); glass.layers.set(1); mirror.layers.set(2); g.add(glass, mirror);
    for (const line of p.light) { const c = new CatmullRomCurve3(line.map(v => new Vector3(v.x, v.y, 0)), false, "catmullrom", line.length < 12 ? .01 : .5), t = new Mesh(new TubeGeometry(c, Math.max(24, Math.min(160, line.length * 4)), .062, 8), p.lime ? hot : white); t.layers.enable(2); g.add(t); }
    parts.push(g); body.add(g);
  }
  group.add(body);

  /* Shards: seeded through the volume of the shape, so frozen in time they still look like it */
  const n = o.shards ?? 0; let boom = { value: 0 }, shards: Mesh | undefined;
  if (n) {
    const r = rng(o.seed ?? "shards"), inside = INSIDE(pieces), g = new InstancedBufferGeometry(), V: number[] = [];
    // A splinter: two uneven tips around a crooked triangle.
    const a = new Vector3(0, .62, .04), b = new Vector3(.03, -.55, 0), ring = [new Vector3(.24, .05, .10), new Vector3(-.20, .12, .13), new Vector3(-.02, -.06, -.19)];
    for (let i = 0; i < 3; i++) { const p = ring[i]!, q = ring[(i + 1) % 3]!; for (const t of [[a, p, q], [b, q, p]]) for (const v of t) V.push(v.x, v.y, v.z); }
    const base = new BufferGeometry(); base.setAttribute("position", new BufferAttribute(new Float32Array(V), 3)); base.computeVertexNormals(); g.setAttribute("position", base.attributes.position!); g.setAttribute("normal", base.attributes.normal!); g.setAttribute("aBar", new BufferAttribute(new Float32Array(Array.from({ length: V.length / 9 }, () => [1, 0, 0, 0, 1, 0, 0, 0, 1]).flat()), 3));
    const at = new Float32Array(n * 3), sd = new Float32Array(n * 4); for (let i = 0; i < n; i++) { let x = 0, y = 0, k = 0; do { x = (r() - .5) * 10; y = (r() - .5) * 10; } while (!inside(x, y) && ++k < 400); at.set([x, y, (r() - .5) * depth], i * 3); sd.set([r(), r(), r(), r()], i * 4); }
    g.setAttribute("aAt", new InstancedBufferAttribute(at, 3)); g.setAttribute("aR", new InstancedBufferAttribute(sd, 4)); g.instanceCount = n;
    shards = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uBoom: boom, uTime: { value: 0 } },
      vertexShader: `attribute vec3 aBar; attribute vec3 aAt; attribute vec4 aR; uniform float uBoom,uTime; varying vec3 vN,vP,vB; varying float vR;
mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),k=1.-c; return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k); }
void main(){ vec3 ax=normalize(aR.xyz-.5+1e-3); mat3 m=rot(ax,aR.w*6.283+uBoom*(3.+aR.x*9.)+uTime*.12*aR.y); float size=mix(.16,.95,pow(aR.w,3.2)); vec3 dir=normalize(vec3(aAt.xy*.24,aAt.z*.5+(aR.z-.38)*2.1)+(aR.xyz-.5)*.9);
 vec3 q=aAt+dir*uBoom*(2.+17.*pow(aR.y,2.)); q.y-=uBoom*uBoom*1.6*aR.x; vec4 w=modelMatrix*vec4(m*(position*size)+q,1.); vP=w.xyz; vN=mat3(modelMatrix)*(m*normal); vB=aBar; vR=aR.y; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `precision highp float; varying vec3 vN,vP,vB; varying float vR; ${STUDIO}
void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); if(dot(n,v)<0.)n=-n; float f=pow(1.-dot(n,v),3.); vec3 r=normalize(reflect(-v,n)+vP*.02);
 float e=min(vB.x,min(vB.y,vB.z)); float line=1.-smoothstep(0.,.05,e); vec3 c=studio(r)*(.12+f*.9)+prism(-v,n,1.45,.09)*mix(vec3(.8),LIME*1.3,step(.35,vR))*.55+mix(vec3(1.),LIME*1.6,step(.35,vR))*line*.55; float near=smoothstep(.4,2.6,distance(cameraPosition,vP)); gl_FragColor=vec4(clamp(c*near*.34,0.,6.),1.); }` }));
    shards.frustumCulled = false; shards.layers.enable(2); shards.renderOrder = 6; shards.visible = false; group.add(shards);
  }
  return { group, body, parts, boom, shards, heat(p: number) { hot.color.setRGB(.647 * p * 1.25 + p * p * .05, p * 1.25 + p * p * .02, .0075 * p + p * p * .035); white.color.setScalar(p * .85); ghost.uniforms.uPower!.value = p; } };
}
/** The arrow in flight: a splinter of light with a wake. */
export function makeComet() {
  const g = new Group(), mat = new MeshPhysicalMaterial({ color: new Color("#b6ea00"), roughness: .12, emissive: new Color("#a4ff00"), emissiveIntensity: .22, clearcoat: 1, envMapIntensity: 1.6 }), m = new Mesh(solid(new Shape(ARROW), 1.4, .28, 4), mat); m.position.set(0, 0, 0); m.layers.enable(2);
  const w = new BufferGeometry(), L = 34; w.setAttribute("position", new BufferAttribute(new Float32Array([-.95, -.95, 0, -.55, -1.3, 0, -L, -L, 0, -.55, -.55, 0, -1.3, -.55, 0, -L, -L, 0, -.55, -1.3, 0, -1.3, -.55, 0, -L * .8, -L * .8, 0]), 3)); w.setAttribute("aK", new BufferAttribute(new Float32Array([1, 1, 0, 1, 1, 0, 1, 1, 0]), 1));
  const wake = new Mesh(w, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, vertexShader: "attribute float aK; varying float vK; void main(){ vK=aK; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "precision mediump float; varying float vK; void main(){ gl_FragColor=vec4(vec3(.7,1.,.08)*pow(vK,3.)*.55,1.); }" })); wake.layers.enable(2); g.add(m, wake); return { group: g, wake };
}
