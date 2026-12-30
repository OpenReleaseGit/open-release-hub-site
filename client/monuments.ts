import { AmbientLight, DirectionalLight, PointLight, Vector3 } from "three";
import { clamp, environment, makeStage, mix } from "./stage.ts";
import { makeLake } from "./lake.ts";
import { fromSvg, ICON, makeGlass } from "./glass.ts";
/** Every project is cast in glass and stands on the water. Scrolling walks you from one to the next. */
export async function start(canvas: HTMLCanvasElement, data: { glyphs: Record<string, string> }) {
  const st = makeStage(canvas), { scene, cam, mouse, film, bloom, small } = st; cam.layers.enable(1); scene.environment = environment(st.renderer);
  const lake = makeLake(cam, small); scene.add(lake.group); const key = new DirectionalLight(0xffffff, 1.2), lamp = new PointLight(0xc8ff20, 0, 40, 1.5); key.position.set(-6, 12, 9); scene.add(key, lamp, new AmbientLight(0xffffff, .04)); key.layers.enable(2); lamp.layers.enable(2);
  const stops = [...document.querySelectorAll<HTMLElement>("[data-glyph]")], STEP = 44, spot = (i: number) => new Vector3((i % 2 ? 1 : -1) * (i ? 9 : 0), 6.1, -i * STEP), made = new Map<number, ReturnType<typeof makeGlass>>();
  const get = (i: number) => { let m = made.get(i); if (!m) { const id = stops[i]!.dataset.glyph!; m = makeGlass(id === "symbol" ? ICON : fromSvg(data.glyphs[id]!), { depth: 1.7 }); m.group.position.copy(spot(i)); scene.add(m.group); made.set(i, m); } return m; };
  let want = 0, f = 0, covered = false;
  function read() {
    const mid = innerHeight / 2; let best = 0, n = 0; covered = true;
    for (let i = 0; i < stops.length; i++) { const r = stops[i]!.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) covered = false; if (r.top + r.height / 2 <= mid) n = i; }
    const a = stops[n]!.getBoundingClientRect(), b = stops[n + 1]?.getBoundingClientRect(), ca = a.top + a.height / 2; best = n; if (b) { const gap = b.top + b.height / 2 - ca; best = gap > innerHeight * 1.6 ? (b.top < mid ? n + 1 : n) : n + clamp((mid - ca) / gap); } want = best;
  }
  addEventListener("scroll", read, { passive: true }); st.onResize(() => { lake.px.value = st.renderer.getPixelRatio() * innerHeight / 900; read(); });
  const eye = new Vector3(), look = new Vector3(), at = new Vector3();
  function shoot(dt: number, time: number) {
    const tall = cam.aspect < 1, i = Math.min(stops.length - 1, Math.floor(f)), t = f - i, e = t * t * (3 - 2 * t), a = spot(i), b = spot(Math.min(stops.length - 1, i + 1)); at.lerpVectors(a, b, e);
    const back = tall ? 32 : 23, arc = Math.sin(e * Math.PI), sway = Math.sin(time * .2) * 1.2; eye.set(mix(a.x, b.x, e) + (i % 2 ? -1 : 1) * (4.2 * (1 - e) - 4.2 * e) + sway + mouse.x * 2.4 + arc * (i % 2 ? -7 : 7), 1.9 + mouse.y * .6 + arc * 1.6, mix(a.z, b.z, e) + back); look.set(at.x, tall ? 2.5 : 4.2, at.z);
    for (const [k, m] of made) m.group.visible = Math.abs(k - f) < 2.1;
    for (let k = Math.max(0, i - 1); k <= Math.min(stops.length - 1, i + 2); k++) { if (k > i + 1 && !made.has(k) && time < 1) continue; const m = get(k), near = 1 - clamp(Math.abs(k - f)); m.group.visible = Math.abs(k - f) < 2.1; m.heat(.10 + 1.75 * near * near * (1 + .06 * Math.sin(time * 1.9))); m.body.rotation.y = Math.sin(time * .28 + k) * .16 + (k - f) * .5 + mouse.x * .10; m.group.position.y = 6.1 + Math.sin(time * .5 + k * 2) * .14; }
    lake.u.uAt.value.copy(at); lake.group.position.set(eye.x, 0, eye.z); lake.u.uHum.value = .22; lake.u.uDawn.value = 0; lake.step(dt); lamp.position.copy(at); lamp.position.z += 2.5; lamp.intensity = 34 * (1 - arc * .7);
    cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov !== 36 && ((cam.fov = 36), cam.updateProjectionMatrix());
    film.uRush!.value = Math.min(.05, Math.abs(want - f) * .06); film.uExposure!.value = 1.12; bloom.strength = .24; bloom.radius = .62; bloom.threshold = 1;
  }
  st.resize(); f = want; shoot(1 / 60, 0); st.render();
  st.run((dt, time) => { f += (want - f) * (1 - Math.exp(-dt * 3.4)); if (Math.abs(want - f) < 1e-4) f = want; canvas.style.visibility = covered ? "hidden" : ""; shoot(dt, time); });
}
