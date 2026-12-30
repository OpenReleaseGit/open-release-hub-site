import { Color, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { glyph, makeWall, type Draw } from "./wall.ts";
/** The projects, one at a time, on the wall of arrows. Which ones exist comes from the page, never from here. */
export async function start(canvas: HTMLCanvasElement, data: { glyphs: Record<string, string>; kernel?: string }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }), scene = new Scene(), cam = new PerspectiveCamera(35, 1, .1, 100); renderer.setClearColor(new Color(0xeeefe9), 1);
  let ratio = Math.min(devicePixelRatio || 1, 2), wall!: Awaited<ReturnType<typeof makeWall>>, high = 1; const REACH = 18, art = new Map<string, Draw>(), stops = [...document.querySelectorAll<HTMLElement>("[data-glyph]")];
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: false }, v = new Vector3(); let now = "", hidden = false;
  async function resize() {
    const w = innerWidth, h = canvas.clientHeight || innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); const was = cam.aspect; cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.set(0, 0, REACH);
    if (wall && Math.abs(was - cam.aspect) < .12) return;
    if (wall) scene.remove(wall.group); high = 2 * Math.tan(cam.fov * Math.PI / 360) * REACH; const wide = high * cam.aspect, cell = cam.aspect < 1 ? .155 : Math.max(.2, Math.sqrt(wide * high * 1.5 / 9500));
    wall = await makeWall(Math.ceil(wide * 1.25 / cell), Math.ceil(high * 1.22 / cell), cell, data.kernel); scene.add(wall.group); art.clear(); now = ""; await pick();
  }
  async function pick() {
    const mid = innerHeight * .5, el = stops.find(s => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; }) ?? (stops[0]?.getBoundingClientRect().top! > mid ? stops[0] : stops.at(-1));
    hidden = !!el && el === stops.at(-1) && el.getBoundingClientRect().bottom < 0; const id = el?.dataset.glyph; if (!id || id === now) return; now = id;
    // Fit the picture into the space above this project's name.
    const H = innerHeight, slab = el!.querySelector<HTMLElement>(".slab")?.offsetHeight ?? 0, tall = cam.aspect < 1, room = H - slab - (tall ? 84 : 40), over = wall.height / high;
    const part = Math.min(tall ? .84 * innerWidth / Math.min(innerWidth * wall.width / (high * cam.aspect), H * over) : 1, room * .88 / Math.min(H * over, innerWidth * wall.width / (high * cam.aspect))), dy = ((H - slab + (tall ? 60 : 16)) / 2 - H / 2) / (H * over), key = `${id}|${part.toFixed(2)}|${dy.toFixed(2)}`;
    let d = art.get(key); if (!d) art.set(key, d = await glyph(data.glyphs[id]!, part, dy)); if (id === now) wall.show(d, 0, -high * .5, .05);
  }
  addEventListener("scroll", () => void pick(), { passive: true }); addEventListener("pointermove", (e: any) => { mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2; mouse.on = true; }, { passive: true });
  let rs = 0; addEventListener("resize", () => { clearTimeout(rs); rs = +setTimeout(resize, 120); });
  let prev = 0, slow = 0, seen = 0;
  function frame(t: number) {
    requestAnimationFrame(frame); const raw = (t - prev) / 1000; prev = t; if (hidden || document.hidden || raw <= 0 || !canvas.checkVisibility()) return;
    if (raw < .25 && ++seen > 40) { slow = slow * .95 + (raw > .024 ? .05 : 0); if (slow > .6 && ratio > .8) { ratio = Math.max(.75, ratio * .8); slow = 0; seen = 0; void resize(); } }
    const dt = Math.min(raw, 1 / 30), e = 1 - Math.exp(-dt * 4); mouse.x += (mouse.tx - mouse.x) * e; mouse.y += (mouse.ty - mouse.y) * e;
    cam.position.set(mouse.x * 1.1, mouse.y * .8, REACH); cam.lookAt(mouse.x * .35, mouse.y * .25, 0); cam.updateMatrixWorld();
    v.set(mouse.tx, mouse.ty, .5).unproject(cam).sub(cam.position); const k = -cam.position.z / v.z; wall.step(dt, cam.position.x + v.x * k, cam.position.y + v.y * k, mouse.on ? 1.9 : 0); renderer.render(scene, cam);
  }
  await resize(); wall.step(1 / 60, 0, 0, 0); requestAnimationFrame(t => { prev = t; frame(t); });
}
