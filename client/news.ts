import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { makeStage } from "./stage.ts";
import { formOf, makeStrands, type Form } from "./strands.ts";
/** One light sculpture that reshapes itself into whichever story you're reading. */
export async function start(canvas: HTMLCanvasElement) {
  const st = makeStage(canvas), { scene, cam, mouse, film, bloom, small } = st, s = makeStrands(small), items = [...document.querySelectorAll<HTMLElement>("[data-seed]")], forms = new Map<string, Form>(); scene.add(s.group);
  const g = new BufferGeometry(), n = 900, a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = (Math.random() - .5) * 60; g.setAttribute("position", new BufferAttribute(a, 3)); const px = { value: 1 }, dust = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uPx: px }, vertexShader: "uniform float uPx; varying float vA; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); float b=clamp(abs(-v.z-24.)*.07,0.,1.); gl_PointSize=uPx*(30.+b*210.)/max(1.,-v.z); vA=.7/(1.+b*b*50.); gl_Position=projectionMatrix*v; }", fragmentShader: "precision mediump float; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.8,1.,.5)*smoothstep(.5,.1,d)*vA,1.); }" })); scene.add(dust);
  let goal!: Form, on = "", dim = 1, faded = 1; const pick = (el?: HTMLElement) => { const k = el?.dataset.seed; if (!k || k === on) return; on = k; let f = forms.get(k); if (!f) forms.set(k, (f = formOf(k))); goal = f; items.forEach(i => i.classList.toggle("on", i === el)); };
  function read() { const mid = innerHeight * .45; let best: HTMLElement | undefined, d = 1e9; for (const e of items) { const r = e.getBoundingClientRect(), q = Math.abs(r.top + Math.min(r.height, innerHeight) / 2 - mid); if (q < d) { d = q; best = e; } } pick(best); const t = document.querySelector<HTMLElement>("[data-dim]")?.getBoundingClientRect(); dim = t ? Math.max(.16, Math.min(1, t.top / innerHeight)) : 1; }
  addEventListener("scroll", read, { passive: true }); items.forEach(e => { e.addEventListener("pointerenter", () => pick(e)); e.addEventListener("focusin", () => pick(e)); });
  const eye = new Vector3(), at = new Vector3(); st.onResize(() => { px.value = st.renderer.getPixelRatio() * innerHeight / 900; read(); });
  function shoot(dt: number, time: number) {
    s.toward(goal, 1 - Math.exp(-dt * 1.7)); faded += (dim - faded) * (1 - Math.exp(-dt * 3)); s.u.uTime.value = time; s.u.uPower.value = (small ? 1.7 : .8) * faded; const tall = cam.aspect < 1, side = tall ? 1.5 : 7.2; s.group.position.set(side, tall ? 5 : 1.2, 0); s.group.rotation.set(Math.sin(time * .11) * .25 + mouse.y * .2, time * .07 + mouse.x * .35, 0);
    eye.set(mouse.x * 1.5, mouse.y, tall ? 32 : 20); cam.position.copy(eye); cam.fov = 38; cam.updateProjectionMatrix(); cam.lookAt(at.set(0, 0, 0)); dust.rotation.y = time * .012; film.uExposure!.value = 1.15; bloom.strength = .5; bloom.radius = .7; bloom.threshold = .6;
  }
  st.resize(); read(); if (!goal) goal = formOf("OpenRelease"); s.set(goal); shoot(1 / 60, 0); st.render(); st.run(shoot);
}
