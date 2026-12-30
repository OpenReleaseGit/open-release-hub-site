import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, LineSegments, ShaderMaterial, Vector3 } from "three";
import { rng } from "./stage.ts";
export interface Form { a: Vector3[]; p: Vector3[]; twist: Vector3; tint: number }
/** A sculpture of light, grown from a word. The same story always grows the same one. */
export function formOf(seed: string): Form {
  const r = rng(seed), s = () => r() * 2 - 1, v = (k: number) => new Vector3(s() * k, s() * k, s() * k), P = Math.PI;
  return { a: [new Vector3(3.6 + r() * 1.6, 2.4 + r() * 2, 2.6 + r() * 1.6), v(2.6), v(1.5), v(.9)], p: [v(P), v(P), v(P), v(P)], twist: new Vector3(.5 + r() * 1.5, .4 + r() * 1.3, .5 + r() * 1.6), tint: r() };
}
export function makeStrands(small: boolean) {
  const S = small ? 90 : 190, N = 420, g = new BufferGeometry(), d = new Float32Array(S * N * 2 * 3); let o = 0; for (let i = 0; i < S; i++) for (let k = 0; k < N; k++) for (const q of [k, k + 1]) { d[o++] = q / N; d[o++] = i / (S - 1) - .5; d[o++] = (i * 7919 % 97) / 97; } g.setAttribute("position", new BufferAttribute(d, 3));
  const u = { uA: { value: [0, 1, 2, 3].map(() => new Vector3()) }, uP: { value: [0, 1, 2, 3].map(() => new Vector3()) }, uTwist: { value: new Vector3() }, uTint: { value: 0 }, uTime: { value: 0 }, uOpen: { value: 1 }, uPower: { value: 1 } };
  const lines = new LineSegments(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: u, vertexShader: `uniform vec3 uA[4],uP[4],uTwist; uniform float uTime,uOpen; varying float vU,vS,vK,vD;
vec3 curve(float t,float s){ vec3 c=vec3(0.); for(int k=0;k<4;k++){ float f=float(k+1); vec3 ph=uP[k]+s*uTwist*(1.+f*.55)*uOpen+uTime*(.05+.02*f); c+=uA[k]*sin(f*t+ph); } return c; }
void main(){ float t=position.x*6.28318; vec3 q=curve(t,position.y); vU=position.x; vS=position.y; vK=position.z; vec4 v=modelViewMatrix*vec4(q,1.); vD=-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `precision highp float; varying float vU,vS,vK,vD; uniform float uTime,uTint,uPower; void main(){ float run=pow(fract(vU*2.-uTime*(.10+vK*.16)+vK*9.),18.); float edge=pow(abs(vS)*2.,6.); vec3 lime=vec3(.50,1.,.01), ice=vec3(.55,.85,.95), c=mix(lime,ice,smoothstep(.1,.5,vS+uTint-.5)); float depth=smoothstep(34.,9.,vD); gl_FragColor=vec4((c*(.050+edge*.42)+vec3(1.,1.,.85)*run*1.9)*depth*uPower,1.); }` })); lines.frustumCulled = false;
  const group = new Group(); group.add(lines); const set = (f: Form) => { f.a.forEach((v, i) => u.uA.value[i]!.copy(v)); f.p.forEach((v, i) => u.uP.value[i]!.copy(v)); u.uTwist.value.copy(f.twist); u.uTint.value = f.tint; };
  return { group, u, set, toward(f: Form, k: number) { f.a.forEach((v, i) => u.uA.value[i]!.lerp(v, k)); f.p.forEach((v, i) => u.uP.value[i]!.lerp(v, k)); u.uTwist.value.lerp(f.twist, k); u.uTint.value += (f.tint - u.uTint.value) * k; } };
}
