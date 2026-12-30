import { AmbientLight, DirectionalLight, PointLight, Vector3 } from "three";
import { environment, makeStage, mix, ramp } from "./stage.ts";
import { makeCity } from "./city.ts";
import { lettering, makeSwarm, type Cloud } from "./swarm.ts";
import { makeLake } from "./lake.ts";
import { ICON, makeGlass } from "./glass.ts";
import { makeWall, words } from "./wall.ts";
/** Four worlds that spell whatever you type. */
export async function start(canvas: HTMLCanvasElement, data: { kernel?: string }) {
  await Promise.all([document.fonts.load("700 40px Inter"), document.fonts.ready]);
  const st = makeStage(canvas), { scene, cam, mouse, film, bloom, small } = st, box = document.getElementById("say") as HTMLInputElement, form = box.form!, tabs = [...document.querySelectorAll<HTMLButtonElement>("[data-mode]")], note = document.getElementById("note")!; cam.layers.enable(1);
  let mode = "", text = box.value, since = 0, clock = 0, tall = false, hold = 0, down = false;
  const lines = (s: string) => { const w = s.trim().split(/\s+/).filter(Boolean), cap = tall ? 7 : 11, out: string[] = []; for (const x of w) { const l = out.at(-1); if (l !== undefined && (l + " " + x).length <= cap) out[out.length - 1] = l + " " + x; else out.push(x); } return out.slice(0, 5).length ? out.slice(0, 5) : ["hello"]; };
  let city: ReturnType<typeof makeCity> | undefined, swarm: ReturnType<typeof makeSwarm> | undefined, from: Cloud | undefined, to: Cloud | undefined, wall: Awaited<ReturnType<typeof makeWall>> | undefined, lake: ReturnType<typeof makeLake> | undefined, glass: ReturnType<typeof makeGlass> | undefined;
  const key = new DirectionalLight(0xffffff, 1.2), lamp = new PointLight(0xc8ff20, 34, 40, 1.5); key.position.set(-6, 12, 9); lamp.position.set(0, 5.6, 2.5); scene.add(key, lamp, new AmbientLight(0xffffff, .04)); key.layers.enable(2); lamp.layers.enable(2);
  const O = new Vector3(), NOTES: Record<string, string> = { city: "Your words, as a skyline. Move to look around.", swarm: "Seventy thousand lights. Push them with your pointer.", wall: "Thousands of arrows on springs. They turn to follow you.", glass: "Press and hold to shatter it. Let go to put it back." }; if (small) NOTES.swarm = "Thousands of lights. Push them with your finger.";
  const wide = () => 2 * Math.tan(20 * Math.PI / 180) * 80 * cam.aspect;
  async function speak() {
    since = clock; tall = cam.aspect < 1; const l = lines(text);
    if (mode === "city" && city) city.say(l, tall ? 46 : 104);
    if (mode === "swarm" && swarm) { const next = swarm.draw(lettering(l), tall ? .75 : 2, Math.min(wide() * .82, 104), 3, O); from = to ?? swarm.galaxy(O, tall ? 26 : 46, .6); to = next; swarm.set(from, to); }
    if (mode === "wall" && wall) wall.show(words(l, .76, tall ? .5 : .6), 0, 0, .06);
  }
  async function go(m: string) {
    mode = m; tabs.forEach(t => t.setAttribute("aria-pressed", String(t.dataset.mode === m))); note.textContent = NOTES[m]!; form.classList.toggle("mute", m === "glass");
    if (m === "city" && !city) scene.add((city = makeCity(small ? 140 : 170)).group); if (m === "swarm" && !swarm) { swarm = makeSwarm(small ? 26000 : 70000); swarm.u.uPx.value = st.renderer.getPixelRatio() * innerHeight / 900; scene.add(swarm.points); }
    if (m === "wall" && !wall) await wallUp(); if (m === "glass" && !glass) { scene.environment = environment(st.renderer); lake = makeLake(cam, small); glass = makeGlass(ICON, { shards: small ? 900 : 2200 }); glass.group.position.set(0, 5.8, 0); lake.u.uAt.value.set(0, 5.8, 0); lake.px.value = st.renderer.getPixelRatio() * innerHeight / 900; scene.add(lake.group, glass.group); }
    if (city) city.group.visible = m === "city"; if (swarm) swarm.points.visible = m === "swarm"; if (wall) wall.group.visible = m === "wall"; if (lake) lake.group.visible = glass!.group.visible = m === "glass"; document.body.dataset.tone = m === "wall" ? "dark" : "light"; await speak();
  }
  async function wallUp() { const h = 2 * Math.tan(18 * Math.PI / 180) * 18, w = h * cam.aspect, cell = cam.aspect < 1 ? .155 : Math.max(.2, Math.sqrt(w * h * 1.5 / 9500)); if (wall) scene.remove(wall.group); wall = await makeWall(Math.ceil(w * 1.25 / cell), Math.ceil(h * 1.22 / cell), cell, data.kernel); wall.group.visible = mode === "wall"; scene.add(wall.group); }
  tabs.forEach(t => t.addEventListener("click", () => void go(t.dataset.mode!))); form.addEventListener("submit", e => { e.preventDefault(); text = box.value; box.blur(); void speak(); });
  canvas.parentElement!.addEventListener("pointerdown", (e: any) => { if (!e.target.closest("a,button,form,input,dialog")) down = true; }); addEventListener("pointerup", () => { down = false; }); addEventListener("pointercancel", () => { down = false; });
  const v = new Vector3(), ray = (z: number) => { cam.updateMatrixWorld(); v.set(mouse.tx, mouse.ty, .5).unproject(cam).sub(cam.position); const k = (z - cam.position.z) / v.z; return [cam.position.x + v.x * k, cam.position.y + v.y * k] as const; };
  st.onResize(() => { const was = tall; if (swarm) swarm.u.uPx.value = st.renderer.getPixelRatio() * innerHeight / 900; if (mode && was !== cam.aspect < 1) { tall = !was; void (async () => { if (wall) await wallUp(); await speak(); })(); } });
  function shoot(dt: number, time: number) {
    clock = time; const t = time - since; cam.up.set(0, 1, 0); cam.fov = mode === "city" || mode === "swarm" ? 40 : 36; film.uAber!.value = mode === "wall" ? .0003 : .0013; film.uExposure!.value = mode === "wall" ? 1.05 : 1.12; bloom.strength = mode === "wall" ? 0 : mode === "city" ? .32 : .24; bloom.radius = .62; bloom.threshold = 1;
    if (mode === "city" && city) { const W = tall ? 46 : 104, high = Math.max(W * 1.2 / (2 * Math.tan(20 * Math.PI / 180) * cam.aspect), 78), a = mouse.x * .5 + Math.sin(time * .12) * .12, e = .62 + mouse.y * .22; cam.position.set(Math.sin(a) * high * e, high * (1.12 - e * .3), Math.cos(a) * high * e); cam.lookAt(0, 0, 2); city.u.uTime.value = time; city.u.uFrom.value.set(0, 0, 0); city.u.uGrow.value = mix(.12, 1, ramp(0, 2.2, t)); city.u.uLit.value = ramp(.6, 1.9, t); city.u.uFade.value = 1; }
    if (mode === "swarm" && swarm) { cam.position.set(mouse.x * 14 + Math.sin(time * .2) * 4, mouse.y * 9, 80); cam.lookAt(0, 0, 0); swarm.u.uTime.value = time; swarm.u.uMix.value = Math.min(1, t / 2.6); swarm.u.uFocus.value = 80; swarm.u.uSwirl.value = .9; swarm.u.uBokeh.value = 1; const [x, y] = ray(0); swarm.u.uTouch.value.set(x, y, 0); swarm.u.uTouchR.value = mouse.on ? (down ? 15 : 7) : 0; }
    if (mode === "wall" && wall) { cam.position.set(mouse.x * 1.4, mouse.y, 18); cam.lookAt(mouse.x * .4, mouse.y * .3, 0); const [x, y] = ray(0); wall.step(dt, x, y, mouse.on ? (down ? 3.6 : 2) : 0); }
    if (mode === "glass" && glass && lake) { hold += ((down ? 1 : 0) - hold) * (1 - Math.exp(-dt * (down ? .9 : 1.8))); const broken = hold > .012; glass.body.visible = !broken; glass.shards!.visible = broken; glass.boom.value = hold * .6; (glass.shards!.material as any).uniforms.uTime.value = time; glass.heat(1.7 + Math.sin(time * 1.7) * .1); const a = mouse.x * .9 + Math.sin(time * .2) * .15, r = tall ? 35 : 21; cam.position.set(Math.sin(a) * r, 2 + mouse.y * 1.2 + 1.2, Math.cos(a) * r); cam.lookAt(0, 4.6, 0); lake.u.uHum.value = hold; lake.step(dt); }
    cam.updateProjectionMatrix();
  }
  st.resize(); tall = cam.aspect < 1; const q = new URLSearchParams(location.search).get("say"); if (q) box.value = text = q.slice(0, 40); await go("city"); since = -9; shoot(1 / 60, 0); st.render(); since = 0; st.run(shoot);
}
