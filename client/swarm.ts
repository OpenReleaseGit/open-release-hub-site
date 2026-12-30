import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { rng, trace } from "./stage.ts";
export type Cloud = Float32Array;
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
/** Tens of thousands of lights that can be told to become anything. */
export function makeSwarm(count: number) {
  const g = new BufferGeometry(), r = rng("swarm"), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = r();
  const A = new BufferAttribute(new Float32Array(count * 3), 3), B = new BufferAttribute(new Float32Array(count * 3), 3); g.setAttribute("position", A); g.setAttribute("aB", B); g.setAttribute("aR", new BufferAttribute(seed, 4));
  const u = { uTime: { value: 0 }, uMix: { value: 0 }, uPx: { value: 1 }, uFocus: { value: 60 }, uBokeh: { value: 1 }, uPower: { value: 1 }, uSwirl: { value: 1 }, uAt: { value: new Vector3() }, uTouch: { value: new Vector3(0, 0, 1e6) }, uTouchR: { value: 0 }, uSize: { value: 1 } };
  const points = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: u,
    vertexShader: `attribute vec3 aB; attribute vec4 aR; uniform float uTime,uMix,uPx,uFocus,uBokeh,uPower,uSwirl,uTouchR,uSize; uniform vec3 uAt,uTouch; varying vec3 vC; varying float vA;
vec3 flow(vec3 p){ return vec3(sin(p.y*.11+uTime*.4)+cos(p.z*.09-uTime*.3),sin(p.z*.10+uTime*.35)+cos(p.x*.12+uTime*.25),sin(p.x*.08-uTime*.3)+cos(p.y*.10+uTime*.45)); }
void main(){
  float k=clamp(uMix*1.7-aR.x*.7,0.,1.); k=k*k*(3.-2.*k); float air=k*(1.-k)*4.;
  vec3 p=mix(position,aB,k); vec3 d=p-uAt; float a=air*(.9+aR.y*1.5)*uSwirl; d.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*d.xz; p=uAt+d*(1.+air*.55*aR.z);
  p+=flow(p+aR.xyz*9.)*(air*7.*uSwirl+.05+.05*aR.w); p+=(aR.xyz-.5)*air*16.*uSwirl;
  vec3 t=p-uTouch; float tl=length(t.xy); p.xy+=normalize(t.xy+1e-4)*uTouchR*exp(-tl*tl/(uTouchR*uTouchR+.01))*1.1; p.z+=uTouchR*exp(-tl*tl/(uTouchR*uTouchR+.01))*(aR.y-.3)*3.;
  vec4 v=modelViewMatrix*vec4(p,1.); float z=max(.5,-v.z); float blur=clamp(abs(z-uFocus)/uFocus*2.2*uBokeh,0.,1.); float big=step(.985,aR.w);
  gl_PointSize=min(90.*uPx,uPx*uSize*(150.+110.*aR.y+big*330.+blur*blur*1500.)/z); vA=uPower*(.55+big*1.4+air*.35)*(1.-.35*sin(uTime*(1.+aR.y*3.)+aR.x*60.))/(1.+blur*blur*40.); vC=aR.z<.2?vec3(1.,1.,.90):mix(vec3(.52,1.,.02),vec3(.80,1.,.10),aR.y); gl_Position=projectionMatrix*v;
}`, fragmentShader: "precision mediump float; varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.55,d)*.65+exp(-d*d*9.)*.9; if(d>1.)discard; gl_FragColor=vec4(vC*a*vA,1.); }" })); points.frustumCulled = false; points.renderOrder = 7;
  const fill = (n: number, f: (i: number, r: () => number) => [number, number, number]): Cloud => { const o = new Float32Array(count * 3), q = rng("fill" + n); for (let i = 0; i < count; i++) o.set(f(i, q), i * 3); return o; };
  return { points, u, count,
    set(from: Cloud, to: Cloud) { if (A.array !== from) { A.array = from as any; A.needsUpdate = true; } if (B.array !== to) { B.array = to as any; B.needsUpdate = true; } },
    /** A drawing, `wide` units across, `deep` units thick, centred on `at`. */
    draw(d: Draw, aspect: number, wide: number, deep: number, at: Vector3): Cloud { const w = 900, h = Math.round(w / aspect), px = trace(d, w, h), hits: number[] = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (px[(y * w + x) * 4 + 3]! > 120) hits.push(x, y); const m = Math.max(1, hits.length / 2); return fill(1, (_i, q) => { const j = Math.floor(q() * m) * 2; return [at.x + ((hits[j] ?? w / 2) + q() * 2 - w / 2) / w * wide, at.y - ((hits[j + 1] ?? h / 2) + q() * 2 - h / 2) / w * wide, at.z + (q() - .5) * deep]; }); },
    galaxy(at: Vector3, size: number, tilt: number): Cloud { return fill(2, (_i, q) => { const arm = Math.floor(q() * 3), t = Math.pow(q(), .62), a = arm * 2.094 + t * 7.2 + (q() - .5) * (.9 - t * .45), rr = size * (t * .96 + .02) + (q() - .5) * size * .09, y = (q() + q() + q() - 1.5) * size * .13 * (1.15 - t); const x = Math.cos(a) * rr, z = Math.sin(a) * rr; return [at.x + x, at.y + y * Math.cos(tilt) - z * Math.sin(tilt), at.z + y * Math.sin(tilt) + z * Math.cos(tilt)]; }); },
    from(list: number[], jitter: number): Cloud { const m = Math.max(1, list.length / 3); return fill(3, (i, q) => { const j = i % m * 3; return [(list[j] ?? 0) + (q() - .5) * jitter, (list[j + 1] ?? 0) + q() * .2, (list[j + 2] ?? 0) + (q() - .5) * jitter]; }); } };
}
export const lettering = (lines: string[]): Draw => (g, w, h) => { let s = 200; g.font = `700 ${s}px Inter`; g.letterSpacing = "-0.04em"; s = Math.min(s * w * .97 / Math.max(...lines.map(l => g.measureText(l).width)), h / lines.length / .92); g.font = `700 ${s}px Inter`; g.fillStyle = "#fff"; g.textAlign = "center"; lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * s * .9 + s * .34)); };
