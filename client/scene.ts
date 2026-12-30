import { AdditiveBlending, BackSide, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Shape as Path, Vector2, Vector3, Vector4, WebGLRenderer, DynamicDrawUsage } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { loadKernel, STRIDE } from "../kernel/kernel.ts";
import { blackHole, burst, fromGlyph, type Shape } from "./shapes.ts";

interface Data { start: string; kernel?: string; glyphs: Record<string, string> }

// One small studio, worked out in the shader: an overhead panel, two strips and the arrow's own light.
const STUDIO = `
const vec3 LIME = vec3(.647,1.,.0075);
const vec3 INK = vec3(.0627,.0667,.0745);
vec3 studio(vec3 r){
  float top = smoothstep(.15,.9,r.y) * (.5+.5*smoothstep(-.7,.6,r.x));
  float key = smoothstep(.30,.0,length(vec2(r.x-.42,r.y-.38)*vec2(.8,1.3))) * step(0.,r.z);
  float strip = smoothstep(.09,.02,abs(r.x-.70+r.y*.3));
  float rim = smoothstep(.13,.03,abs(r.x+.80)) * .8;
  return vec3(.93,.97,1.)*(top*.7+key*1.35+strip*1.6+rim) + LIME*smoothstep(0.,-.95,r.y)*.35 + vec3(.02);
}
vec3 tone(vec3 c){ c *= 1.12; c = c*(1.+c*.12)/(1.+c*.42); return pow(max(c,0.), vec3(1./2.2)); }`;

const cubeMaterial = () => new ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uFar: { value: new Vector2(24, 46) }, uDim: { value: 1 }, uLamp: { value: new Vector4() } },
  vertexShader: `
attribute vec4 aPos; attribute vec4 aVel; attribute vec2 aSeed; uniform float uTime;
varying vec3 vN; varying vec3 vP; varying vec3 vB; varying float vTint; varying float vSeed; varying float vDeep;
mat3 turn(vec3 a,float t){ float c=cos(t),s=sin(t),k=1.-c; return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k); }
void main(){
  float speed = length(aVel.xyz);
  float loose = max(aSeed.y, smoothstep(.6,7.,speed));
  vec3 axis = normalize(vec3(sin(aSeed.x*91.),cos(aSeed.x*57.),sin(aSeed.x*23.)+.01));
  mat3 m = turn(axis, loose*(aSeed.x*6.283+uTime*(.25+aSeed.x*.7)));
  vec4 w = modelMatrix*vec4(m*(position*aPos.w)+aPos.xyz,1.);
  vN = normalize(mat3(modelMatrix)*(m*normal)); vP = w.xyz; vB = position; vTint = aVel.w; vSeed = aSeed.x; vDeep = (1.-loose)*smoothstep(.7,-.6,aPos.z+position.z*aPos.w);
  gl_Position = projectionMatrix*viewMatrix*w;
}`,
  fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vP; varying vec3 vB; varying float vTint; varying float vSeed; varying float vDeep; uniform vec2 uFar; uniform float uDim; uniform vec4 uLamp;
${STUDIO}
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition-vP);
  // Bend reflections by position, so a wall of cubes catches one light that travels across it.
  vec3 r = normalize(reflect(-v,n)+vec3(vP.xy*.055,0.)+(vSeed-.5)*.10);
  float f = pow(1.-max(dot(n,v),0.),3.);
  vec3 env = studio(r);
  float edge = smoothstep(.40,.485,max(max(min(abs(vB.x),abs(vB.y)),min(abs(vB.y),abs(vB.z))),min(abs(vB.x),abs(vB.z))));
  vec3 key = normalize(vec3(.45,.75,.62)); float lit = max(dot(n,key),0.);
  vec3 steel = vec3(.05,.053,.06)*(.35+lit*1.5)*(.6+vSeed*.8) + env*(.24+vSeed*.20+f*.7) + edge*vec3(.10)*(.3+lit);
  vec3 through = studio(normalize(refract(-v,n,.72)+vec3(vP.xy*.05,0.)));
  vec3 glass = LIME*(.20+.55*lit+.8*f+.55*through.g+edge*.55) + env*(.16+f*.5);
  float t = smoothstep(.25,.75,vTint);
  vec3 c = mix(steel,glass,t);
  vec3 L = uLamp.xyz-vP; float ld = length(L);
  c += LIME*uLamp.w*(max(dot(n,L/ld),0.)*.9+.12)/(1.+ld*ld*.055)*mix(.42,.8,t);
  c *= 1.-vDeep*.72;
  float far = smoothstep(uFar.x,uFar.y,distance(cameraPosition,vP));
  gl_FragColor = vec4(mix(INK,tone(c*uDim),(1.-far*.92)*mix(.55,1.,uDim)),1.);
}` });

const OUTLINE = [[55, 2], [98, 2], [98, 45], [81, 45], [81, 31], [47, 65], [35, 53], [69, 19], [55, 19]].map(([x, y]) => new Vector2((x! - 50) / 10, (50 - y!) / 10));
const glass = (side: typeof FrontSide | typeof BackSide) => new ShaderMaterial({
  transparent: true, depthWrite: side === FrontSide, side, uniforms: { uAlpha: { value: 1 }, uEdge: { value: OUTLINE }, uTime: { value: 0 } },
  vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vL; varying vec3 vE; varying vec3 vO; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vL=position; vO=normal; vN=normalize(mat3(modelMatrix)*normal); vE=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-position; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vP; varying vec3 vL; varying vec3 vE; varying vec3 vO; uniform float uAlpha; uniform float uTime; uniform vec2 uEdge[9];
${STUDIO}
// Distance in from the arrow's outline. Sampled at two depths, it draws the edges you would see through real glass.
float inside(vec2 p){ float d=1e9; for(int i=0;i<9;i++){ vec2 a=uEdge[i],b=uEdge[i==8?0:i+1],e=b-a,w=p-a; vec2 q=w-e*clamp(dot(w,e)/dot(e,e),0.,1.); d=min(d,dot(q,q)); } return sqrt(d); }
float band(float d,float at,float w){ return smoothstep(w,0.,abs(d-at)); }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition-vP), e = normalize(vE);
  vec3 r = normalize(reflect(-v,n)+vec3(vP.xy*.07,0.));
  float f = pow(1.-max(dot(n,v),0.),2.4); vec3 env = studio(r);
  float cap = smoothstep(.9,.99,abs(vO.z));
  vec2 bend = e.xy/max(abs(e.z),.25);
  float d0 = inside(vL.xy), d1 = inside(vL.xy-bend*1.5), d2 = inside(vL.xy-bend*3.1);
  float along = dot(vL.xy,vec2(.7071)); // tail to tip
  float glow = smoothstep(-2.4,5.6,along);
  float sheen = pow(max(0.,sin((vL.x-vL.y)*1.15+bend.x*2.2+.6)),7.)*glow;
  ${side === BackSide
    ? "vec3 c = LIME*(.10+.35*glow+band(d0,0.,.30)*1.3) + env*.10; gl_FragColor = vec4(tone(c), uAlpha);"
    : `vec3 face = LIME*(.085+.40*glow*glow + band(d0,.02,.17)*1.35 + band(d1,.0,.09)*1.2 + band(d2,.0,.11)*.9 + sheen*.38 + smoothstep(1.3,0.,d1)*.20) + env*(.03+f*.5) + vec3(1.,1.,.8)*band(d0,.10,.035)*(.25+.55*glow);
  vec3 wall = LIME*(.38+.5*f+.45*glow) + env*(.55+f*.5);
  vec3 c = mix(wall,face,cap); gl_FragColor = vec4(tone(c), uAlpha*mix(.95,.80+.2*band(d0,0.,.2),cap));`}
}` });

function arrowMesh() {
  // The icon's own arrow, from its path on the 100 x 100 grid.
  const p = new Path(OUTLINE);
  const g = new ExtrudeGeometry(p, { depth: 1.1, bevelEnabled: true, bevelSize: -.02, bevelOffset: -.2, bevelThickness: .2, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -.55);
  const group = new Group(), back = new Mesh(g, glass(BackSide)), front = new Mesh(g, glass(FrontSide));
  back.renderOrder = 2; front.renderOrder = 3; group.add(back, front);
  return group;
}
function streaks(n: number) {
  const g = new BufferGeometry(), pos: number[] = [], uv: number[] = [], a: number[] = [];
  const plane = new PlaneGeometry(1, 1).toNonIndexed();
  for (let i = 0; i < n; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 6; k++) { pos.push(plane.attributes.position!.getX(k), plane.attributes.position!.getY(k), 0); uv.push(plane.attributes.uv!.getX(k), plane.attributes.uv!.getY(k)); a.push(...s); } }
  g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new Float32BufferAttribute(uv, 2)); g.setAttribute("aR", new Float32BufferAttribute(a, 4));
  const m = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uTravel: { value: 0 }, uPower: { value: 0 } },
    vertexShader: `attribute vec4 aR; uniform float uTravel; uniform float uPower; varying vec2 vUv; varying float vA; void main(){ vUv=uv; float len=5.+aR.y*13.+uPower*9.; float t=fract(aR.x+uTravel*(.3+aR.z))*56.-28.; float lane=(aR.w-.5)*30.; vec2 d=normalize(vec2(1.,.72)),q=vec2(-d.y,d.x); vec2 p=d*(t+position.x*len)+q*(lane+position.y*(.018+.05*aR.z)); vA=(.22+.5*aR.y)*(.5+uPower)*(1.-abs(t)/28.); gl_Position=projectionMatrix*viewMatrix*vec4(p,-7.+aR.z*5.,1.); }`,
    fragmentShader: `precision mediump float; varying vec2 vUv; varying float vA; void main(){ float a=pow(vUv.x,2.5)*smoothstep(1.,.96,vUv.x); gl_FragColor=vec4(vec3(.82,1.,.08)*a*vA,1.); }` }));
  m.frustumCulled = false; return m;
}

export async function start(canvas: HTMLCanvasElement, data: Data) {
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const cores = navigator.hardwareConcurrency || 4, narrow = innerWidth < 820;
  const count = narrow ? 2200 : cores > 6 ? 5600 : 3800;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(new Color().setHex(0x101113, "srgb-linear"), 1); renderer.info.autoReset = true;
  (renderer as any).outputColorSpace = "srgb-linear"; // the shaders already finish in sRGB
  let ratio = Math.min(devicePixelRatio || 1, narrow ? 1.75 : 2);
  const scene = new Scene(), cam = new PerspectiveCamera(34, 1, .1, 120), kernel = await loadKernel(count, data.kernel);
  const { state, params } = kernel;

  const box = new RoundedBoxGeometry(1, 1, 1, 1, .09), geo = new InstancedBufferGeometry();
  geo.index = box.index; geo.setAttribute("position", box.attributes.position!); geo.setAttribute("normal", box.attributes.normal!);
  const buf = new InstancedInterleavedBuffer(state, STRIDE, 1); buf.setUsage(DynamicDrawUsage);
  geo.setAttribute("aPos", new InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute("aVel", new InterleavedBufferAttribute(buf, 4, 4)); geo.setAttribute("aSeed", new InterleavedBufferAttribute(buf, 2, 13));
  geo.instanceCount = count;
  const mat = cubeMaterial(), cubes = new Mesh(geo, mat); cubes.frustumCulled = false;
  const group = new Group(), arrow = arrowMesh(), lines = streaks(narrow ? 9 : 18); group.add(cubes, arrow); scene.add(group, lines);

  // Build each formation once. Only the first is needed to show the page.
  const shapes = new Map<string, Promise<Shape>>();
  const shape = (id: string) => { let s = shapes.get(id); if (!s) { s = id === "burst" ? Promise.resolve(burst(count)) : id === "hole" ? Promise.resolve(blackHole(count)) : fromGlyph(id === "symbol" ? data.glyphs.symbol!.split("<path").slice(0, 2).join("<path") : data.glyphs[id] ?? data.glyphs.symbol!, count); shapes.set(id, s); } return s; };

  const order = Uint32Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  let current = "", swirl = 0;
  async function form(id: string) {
    if (id === current) return; current = id;
    const s = await shape(id); if (id !== current) return;
    for (let i = 0; i < count; i++) {
      const o = i * STRIDE, k = order[i]! * 6;
      state[o + 8] = s[k]!; state[o + 9] = s[k + 1]!; state[o + 10] = s[k + 2]!; state[o + 11] = s[k + 3]!; state[o + 12] = s[k + 4]!; state[o + 14] = s[k + 5]!;
    }
    swirl = still ? 0 : 1;
    if (still) { settle(); draw(); }
  }
  const settle = () => { for (let o = 0; o < state.length; o += STRIDE) { state[o] = state[o + 8]!; state[o + 1] = state[o + 9]!; state[o + 2] = state[o + 10]!; state[o + 3] = state[o + 11]!; state[o + 7] = state[o + 12]!; state[o + 4] = state[o + 5] = state[o + 6] = 0; } };

  /* ---------- Where things stand on the page ---------- */
  const marks = [...document.querySelectorAll<HTMLElement>("[data-shape]")];
  const place = { x: 0, y: 0, s: 1 }, goal = { x: 0, y: 0, s: 1, dim: 1 }; let halfW = 1, halfH = 1, hidden = false, progress = 0;
  const DIST = 30;
  function resize() {
    const w = innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.position.set(0, 0, DIST); cam.updateProjectionMatrix();
    halfH = Math.tan(cam.fov * Math.PI / 360) * DIST; halfW = halfH * cam.aspect; look(); if (still) draw();
  }
  function look() {
    const mid = innerHeight * .56; let el = marks[0]!, best = Infinity;
    for (const m of marks) { const r = m.getBoundingClientRect(), d = r.top > mid ? r.top - mid : r.bottom < mid ? mid - r.bottom : 0; if (d < best) { best = d; el = m; } }
    const r = el.getBoundingClientRect(); progress = Math.max(-1, Math.min(1, (innerHeight / 2 - (r.top + r.height / 2)) / (r.height / 2 + innerHeight / 2)));
    const at = el.dataset.at, tall = halfW < halfH * .95, fit = Math.min(halfW * (tall ? 1.5 : .92), halfH * 1.42) / 10;
    goal.dim = 1;
    if (at === "center") { goal.x = 0; goal.y = 0; goal.s = tall ? .8 : 1; goal.dim = .62; }
    else if (tall) { goal.x = halfW * .04; goal.y = halfH * (at === "hero" || at === "project" ? .38 : .36); goal.s = fit * (at === "hero" ? .82 : .74); }
    else if (at === "hero") { goal.x = halfW * .47; goal.y = halfH * .10; goal.s = fit * 1.02; }
    else if (at === "project") { goal.x = halfW * .50; goal.y = halfH * .12; goal.s = fit * .84; }
    else { goal.x = halfW * (el.matches(".foot") ? .47 : at === "right" ? -.46 : .46); goal.y = 0; goal.s = fit * .9; }
    if (el.dataset.shape === "hole") goal.s *= .84;
    void form(el.dataset.shape!);
    // Skip drawing while a solid section covers the whole window.
    hidden = [...document.querySelectorAll(".index,.who,.block")].some(s => { const b = s.getBoundingClientRect(); return b.top <= 0 && b.bottom >= innerHeight; });
  }
  let lastY = scrollY, rush = 0;
  addEventListener("scroll", () => { rush = Math.min(1, rush + Math.abs(scrollY - lastY) / 1600); lastY = scrollY; look(); }, { passive: true });
  addEventListener("resize", resize);
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, live: false };
  addEventListener("pointermove", ev => { const e = ev as PointerEvent; if (e.pointerType === "touch") return; mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2; mouse.live = true; }, { passive: true });
  document.addEventListener("pointerleave", () => { mouse.live = false; });

  /* ---------- Frames ---------- */
  let fly = data.start === "symbol" ? 0 : 1, time = 0, dim = 1;
  const v = new Vector3(), lamp = new Vector3();
  function draw() {
    if (still) { Object.assign(place, goal); fly = current === "symbol" ? 0 : 1; dim = goal.dim; }
    group.position.set(place.x, place.y, 0); group.scale.setScalar(place.s);
    const hole = current === "hole", calm = current === "burst" ? .25 : 1;
    group.rotation.set((hole ? .42 : .10) - mouse.y * .16 * calm - progress * .10, (-.36 + mouse.x * .30 + progress * .5 + Math.sin(time * .35) * .05) * calm, hole ? -.28 : 0);
    arrow.position.set(fly * fly * 26, fly * fly * 26, fly * 7); arrow.visible = fly < .99; arrow.rotation.set(0, fly * 1.4, 0);
    for (const m of arrow.children as Mesh[]) (m.material as ShaderMaterial).uniforms.uAlpha!.value = 1 - fly * fly;
    lamp.set(3.1, 2.4, 1.6).applyMatrix4(group.matrixWorld); mat.uniforms.uLamp!.value.set(lamp.x, lamp.y, lamp.z, Math.max(0, 1 - fly * 2.2));
    mat.uniforms.uTime!.value = time; mat.uniforms.uDim!.value = dim;
    const u = (lines.material as ShaderMaterial).uniforms; u.uTravel!.value += rush * .012 + .0009; u.uPower!.value = rush;
    buf.needsUpdate = true; renderer.render(scene, cam);
  }
  let prev = 0, slow = 0, seen = 0;
  function frame(t: number) {
    requestAnimationFrame(frame);
    const raw = (t - prev) / 1000; prev = t;
    if (hidden || document.hidden || raw <= 0) return;
    const dt = Math.min(raw, 1 / 30); time += dt;
    // Give up pixels before smoothness on slower machines.
    if (raw < .25 && ++seen > 40) { slow = slow * .95 + (raw > .024 ? .05 : 0); if (slow > .6 && ratio > .8) { ratio = Math.max(.75, ratio * .8); slow = 0; seen = 0; resize(); } }
    const e = 1 - Math.exp(-dt * 3.6); place.x += (goal.x - place.x) * e; place.y += (goal.y - place.y) * e; place.s += (goal.s - place.s) * e; dim += (goal.dim - dim) * e;
    mouse.x += (mouse.tx - mouse.x) * e; mouse.y += (mouse.ty - mouse.y) * e;
    const out = current === "symbol" ? 0 : 1; fly += (out - fly) * (1 - Math.exp(-dt * (out ? 2.1 : 3.2)));
    rush *= Math.exp(-dt * 2.4); swirl *= Math.exp(-dt * 1.9);
    v.set(mouse.tx * halfW, mouse.ty * halfH, 0); group.worldToLocal(v);
    const spin = current === "hole" ? dt * .55 : 0;
    params.set([dt, 17, Math.exp(-dt * 4.6), 1 - Math.exp(-dt * 3.4), Math.cos(spin), Math.sin(spin), swirl * 5, swirl * 9, -swirl * 7, v.x, v.y, mouse.live && !still && current !== "burst" ? 2.6 : 0]);
    kernel.step(); draw();
  }

  await form(data.start === "symbol" ? "symbol" : data.start);
  for (let i = 0; i < count; i++) { const o = i * STRIDE; state[o + 13] = Math.random(); }
  settle();
  if (!still) for (let o = 0; o < state.length; o += STRIDE) { const a = Math.random() * 6.283, d = 7 + Math.random() * 16; state[o] = Math.cos(a) * d - 5; state[o + 1] = Math.sin(a) * d - 5; state[o + 2] = (Math.random() - .5) * 20; state[o + 3] = 0; }
  resize(); Object.assign(place, goal);
  if (still) draw(); else { fly = data.start === "symbol" ? .75 : 1; requestAnimationFrame(t => { prev = t; frame(t); }); }
  // Prepare the rest while the page is quiet.
  const rest = marks.map(m => m.dataset.shape!); const next = () => { const id = rest.shift(); if (id) shape(id).then(() => setTimeout(next, 60)); }; setTimeout(next, 900);
  if (location.hash === "#kernel") console.info("cube kernel:", kernel.name);
}
