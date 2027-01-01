import { Color, HalfFloatType, MeshBasicMaterial, Mesh, BoxGeometry, PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, BackSide, Vector2, WebGLRenderer, WebGLRenderTarget, type Camera } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export const clamp = (x: number) => Math.min(1, Math.max(0, x)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Same number for the same text, so a story or project always gets the same look. */
export const rng = (seed: string | number) => { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };

/** Shared by every hand-written glass shader: one dark studio with a few hard lights. */
export const STUDIO = `
const vec3 LIME = vec3(.647,1.,.0075);
vec3 studio(vec3 d){
  float top = smoothstep(.55,.9,d.y)*(.4+.6*smoothstep(-.4,.7,d.x));
  float bar = smoothstep(.055,.0,abs(d.x-.62+d.y*.22))*smoothstep(-.7,.3,d.y);
  float bar2 = smoothstep(.03,.0,abs(d.x+.71-d.y*.1))*smoothstep(-.4,.5,d.y);
  float rim = smoothstep(.16,.0,abs(d.y-.06))*smoothstep(.2,-1.,d.z);
  return vec3(.94,.98,1.)*(top*2.2+bar*7.+bar2*5.) + LIME*(rim*2.4+smoothstep(-.2,-1.,d.y)*.12) + vec3(.012,.014,.016);
}
vec3 prism(vec3 v, vec3 n, float ior, float spread){ return vec3(studio(refract(v,n,1./(ior-spread))).r, studio(refract(v,n,1./ior)).g, studio(refract(v,n,1./(ior+spread))).b); }`;

const FILM = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAber: { value: .0016 }, uRush: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 1 }, uExposure: { value: 1.15 }, uAspect: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime,uAber,uRush,uFlash,uFade,uExposure,uAspect;
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 c = vUv-.5; float r2 = dot(c*vec2(uAspect,1.),c*vec2(uAspect,1.)); vec2 q = vUv + c*r2*-.035; vec3 col = vec3(0.);
  float j = hash(gl_FragCoord.xy+uTime);
  // Speed smears the edges outward; the lens splits colour towards the corners.
  const int N = 7;
  for(int i=0;i<N;i++){ float k = (float(i)+j)/float(N); vec2 o = c*uRush*k*(.25+r2*1.6); float a = uAber*(1.+r2*7.); vec2 s = q-o;
    col += min(vec3(texture2D(tDiffuse,s+c*a).r, texture2D(tDiffuse,s).g, texture2D(tDiffuse,s-c*a).b),vec3(40.)); if(uRush<.004){ col*=float(N); break; } }
  col = max(col/float(N)-.006,0.)*uExposure;
  col += vec3(.75,1.,.25)*uFlash*(1.2-r2);
  col = (col*(1.+col*.16))/(1.+col*.86); col = pow(col,vec3(1./2.2));
  col *= 1.-smoothstep(.16,1.15,r2)*.55;
  col += (hash(gl_FragCoord.xy*.7+fract(uTime)*91.)-.5)*.018;
  gl_FragColor = vec4(mix(vec3(.027,.031,.034),col,uFade),1.);
}`,
};

/** What goes first when a machine can't keep up: the cost of effects, then sharpness, and never below one pixel per pixel of the page. */
export const LEVELS = [{ work: 1, sharp: 1 }, { work: .65, sharp: .9 }, { work: .4, sharp: .75 }, { work: .22, sharp: .6 }, { work: .12, sharp: .5 }];
/** Picks a level from how long frames take. `tick` is true when the level changed. */
export function makePace(level = 0) {
  const last = LEVELS.length - 1; let times: number[] = [], sum = 0, warm = 12, good = 0, patience = 5, first = 0, stuck = false, raised = false;
  const go = (to: number) => { const moved = to !== pace.level; pace.level = to; times = []; sum = good = 0; warm = 6; return moved; };
  const pace = { level: Math.min(last, Math.max(0, level | 0)), tick(raw: number) {
    if (raw > .5 || (warm > 0 && warm--)) return false; // a stall or a fresh start says nothing about speed
    times.push(raw); sum += raw; if (times.length < 8 || (times.length < 40 && sum < .7)) return false;
    const mid = times.sort((a, b) => a - b)[times.length >> 1]!, span = sum; times = []; sum = 0;
    if (mid > .021) {
      good = 0; if (stuck) return false; if (raised) { patience = Math.min(120, patience * 3); raised = false; }
      if (!first) first = mid;
      // All the way down and no faster: the browser is holding the frame rate (a phone saving power), so blurring it was for nothing.
      if (pace.level === last) { if (mid > first * .85 && mid < .04) { stuck = true; return go(1); } return false; }
      return go(Math.min(last, pace.level + (mid > .045 ? 2 : 1)));
    }
    first = 0; stuck = false; good += span; if (good > patience) { raised = pace.level > 0; return go(Math.max(0, pace.level - 1)); }
    return false;
  } };
  return pace;
}
const KEY = "pace:" + (globalThis.location?.pathname ?? ""), saved = () => { try { return Number(sessionStorage.getItem(KEY)) || 0; } catch { return 0; } };

export interface Stage { renderer: WebGLRenderer; scene: Scene; cam: PerspectiveCamera; film: Record<string, { value: any }>; bloom: UnrealBloomPass; small: boolean; /** How much the heavy effects may cost right now, 0 to 1. */ work: number; mouse: { x: number; y: number; tx: number; ty: number; on: boolean }; resize(): void; onResize(fn: () => void): void; run(frame: (dt: number, time: number) => void): void; render(): void }
export function makeStage(canvas: HTMLCanvasElement): Stage {
  const small = Math.min(innerWidth, innerHeight) < 620, renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
  renderer.setClearColor(0x010202, 1); (renderer as any).transmissionResolutionScale = small ? .5 : .75;
  // A screen's own sharpness, unless that is more pixels than any effect needs. Zooming or changing screens is picked up on resize.
  const sharpest = () => { const d = devicePixelRatio || 1, px = innerWidth * (canvas.clientHeight || innerHeight); return Math.min(d, 2, Math.max(.75, Math.sqrt((small ? 2.4e6 : 5.2e6) / px))); };
  const pace = makePace(saved()); let ratio = 1;
  const scene = new Scene(), cam = new PerspectiveCamera(36, 1, .1, 900);
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: small ? 2 : 4 })), bloom = new UnrealBloomPass(new Vector2(4, 4), .5, .75, 1), glow = bloom.setSize.bind(bloom), film = new ShaderPass(FILM);
  bloom.setSize = (w, h) => { const k = Math.min(1, 1100 / h); glow(w * k, h * k); }; // a blur needs no more than this
  composer.addPass(new RenderPass(scene, cam as Camera)); composer.addPass(bloom); composer.addPass(film);
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: false }, subs: (() => void)[] = [];
  addEventListener("pointermove", (e: any) => { mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2; mouse.on = true; }, { passive: true });
  function resize() { const w = innerWidth, h = canvas.clientHeight || innerHeight, l = LEVELS[pace.level]!, max = sharpest(); ratio = Math.max(Math.min(max, 1), max * l.sharp); st.work = l.work;
    const n = l.work < .5 || ratio > 1.4 ? 2 : 4; for (const t of [composer.renderTarget1, composer.renderTarget2]) if (t.samples !== n) { t.samples = n; t.dispose(); }
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); film.uniforms.uAspect!.value = cam.aspect; for (const f of subs) f(); }
  let wait = 0, width = innerWidth; addEventListener("resize", () => { clearTimeout(wait); wait = +setTimeout(() => { if (small && innerWidth === width) return; width = innerWidth; resize(); }, 140); }); // a phone's address bar sliding away is not a resize
  const st: Stage = { renderer, scene, cam, film: film.uniforms as any, bloom, small, work: 1, mouse, resize, onResize: f => subs.push(f), render: () => composer.render(), run(frame) {
    let prev = 0, time = 0;
    const loop = (t: number) => {
      requestAnimationFrame(loop); const raw = (t - prev) / 1000; prev = t; if (document.hidden || raw <= 0 || !canvas.checkVisibility()) return;
      if (pace.tick(raw)) { resize(); try { sessionStorage.setItem(KEY, String(pace.level)); } catch {} }
      const dt = Math.min(raw, 1 / 30), e = 1 - Math.exp(-dt * 4); time += dt; mouse.x += (mouse.tx - mouse.x) * e; mouse.y += (mouse.ty - mouse.y) * e; film.uniforms.uTime!.value = time;
      frame(dt, time); composer.render();
    };
    requestAnimationFrame(t => { prev = t; loop(t); });
  } };
  return st;
}
/** Hard studio lights for the physically based glass to bend. */
export function environment(renderer: WebGLRenderer) {
  const s = new Scene(), add = (x: number, y: number, z: number, w: number, h: number, power: number, c = 0xffffff) => { const m = new Mesh(new BoxGeometry(w, h, .1), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(power) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new Mesh(new SphereGeometry(30, 16, 12), new MeshBasicMaterial({ color: new Color(.010, .012, .014), side: BackSide })));
  add(-7, 14, 5, 14, 2.4, 14); add(13, 5, 7, 1.1, 15, 22); add(-15, 3, 4, .7, 13, 16); add(0, 1, -18, 40, 1.6, 9, 0xd2ff15); add(8, -9, 9, 12, 1, 5, 0xd2ff15); add(3, 13, -10, 9, 1.4, 18);
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, .012).texture; p.dispose(); return t;
}
/** Points covering a picture, for skylines and swarms. Values are -0.5..0.5 of the width, y up. */
export function trace(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true })!; draw(g, w, h); return g.getImageData(0, 0, w, h).data;
}
