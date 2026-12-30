import { AmbientLight, DirectionalLight, PointLight, type Group, type Object3D, Vector3 } from "three";
import { clamp, environment, makeStage, mix } from "./stage.ts";
import { makeLake } from "./lake.ts";
import { makeScreen } from "./screens.ts";
import { fromSvg, ICON, makeGlass } from "./glass.ts";
/** Every project's artwork stands on the water, lit up. Scrolling walks you from one to the next. A project without artwork gets its symbol in glass. */
export async function start(canvas: HTMLCanvasElement, data: { glyphs: Record<string, string> }) {
  const st = makeStage(canvas), { scene, cam, mouse, film, bloom, small } = st; cam.layers.enable(1); scene.environment = environment(st.renderer);
  const lake = makeLake(cam, small); scene.add(lake.group); const key = new DirectionalLight(0xffffff, 1.2), lamp = new PointLight(0xc8ff20, 0, 40, 1.5); key.position.set(-6, 12, 9); scene.add(key, lamp, new AmbientLight(0xffffff, .04)); key.layers.enable(2); lamp.layers.enable(2);
  const stops = [...document.querySelectorAll<HTMLElement>("[data-glyph]")], STEP = 44, spot = (i: number) => new Vector3((i % 2 ? 1 : -1) * (i ? 9 : 0), 6.1, -i * STEP), made = new Map<number, Piece>();
  interface Piece { group: Group; body: Object3D; pose(near: number, time: number, dt: number, k: number, tall: boolean): void }
  const get = (i: number) => {
    let m = made.get(i); if (m) return m; const pics = stops[i]!.dataset.art, id = stops[i]!.dataset.glyph!, place = spot(i);
    if (pics) { const x = makeScreen(JSON.parse(pics), Math.min(8, st.renderer.capabilities.getMaxAnisotropy())); m = { group: x.group, body: x.body, pose(near, time, dt, k, tall) { x.step(time, dt, near); const s = tall ? 9.7 / x.w : 1; x.group.scale.setScalar(s); x.group.position.y = 1.7 + x.h * s / 2 + Math.sin(time * .5 + k * 2) * .10; x.body.rotation.y = Math.sin(time * .22 + k) * .07 + (k - f) * .55 + mouse.x * .07 + (tall ? 0 : k % 2 ? .10 : -.10); } }; }
    else { const g = makeGlass(id === "symbol" ? ICON : fromSvg(data.glyphs[id]!), { depth: 1.7 }); m = { group: g.group, body: g.body, pose(near, time, _dt, k) { g.heat(.10 + 1.75 * near * near * (1 + .06 * Math.sin(time * 1.9))); g.body.rotation.y = Math.sin(time * .28 + k) * .16 + (k - f) * .5 + mouse.x * .10; g.group.position.y = 6.1 + Math.sin(time * .5 + k * 2) * .14; } }; }
    m.group.position.copy(place); scene.add(m.group); made.set(i, m); return m;
  };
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
    const back = tall ? 32 : 23, arc = Math.sin(e * Math.PI), sway = Math.sin(time * .2) * 1.2; eye.set(mix(a.x, b.x, e) + (i % 2 ? -1 : 1) * (4.2 * (1 - e) - 4.2 * e) + sway + mouse.x * 2.4 + arc * (i % 2 ? -7 : 7), 1.9 + mouse.y * .6 + arc * 1.6, mix(a.z, b.z, e) + back); look.set(at.x, tall ? 2.1 : 4.2, at.z);
    for (const [k, m] of made) m.group.visible = Math.abs(k - f) < 2.1;
    for (let k = Math.max(0, i - 1); k <= Math.min(stops.length - 1, i + 2); k++) { if (k > i + 1 && !made.has(k) && time < 1) continue; const m = get(k), near = 1 - clamp(Math.abs(k - f)); m.group.visible = Math.abs(k - f) < 2.1; m.pose(near, time, dt, k, tall); }
    lake.u.uAt.value.copy(at); lake.group.position.set(eye.x, 0, eye.z); lake.u.uHum.value = .22; lake.u.uDawn.value = 0; lake.step(dt); lamp.position.copy(at); lamp.position.z += 2.5; lamp.intensity = (stops[Math.round(f)]?.dataset.art ? 5 : 34) * (1 - arc * .7);
    cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov !== 36 && ((cam.fov = 36), cam.updateProjectionMatrix());
    film.uRush!.value = Math.min(.05, Math.abs(want - f) * .06); film.uExposure!.value = 1.12; bloom.strength = .24; bloom.radius = .62; bloom.threshold = 1;
  }
  st.resize(); f = want; shoot(1 / 60, 0); st.render();
  st.run((dt, time) => { f += (want - f) * (1 - Math.exp(-dt * 3.4)); if (Math.abs(want - f) < 1e-4) f = want; canvas.style.visibility = covered ? "hidden" : ""; shoot(dt, time); });
}
