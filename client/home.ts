import { AmbientLight, BackSide, Color, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NoToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Quaternion, Scene, Shape, ShadowMaterial, SphereGeometry, SRGBColorSpace, Vector3, VSMShadowMap, WebGLRenderer, BoxGeometry, CanvasTexture } from "three";
import { ARROW, ringShape, solid } from "./icon.ts";
import { glyph, makeWall, words, type Draw } from "./wall.ts";

/*
 * One unbroken shot, scrubbed by scroll:
 *   0.00 the icon, held under tension   0.10 the arrow goes and the O telescopes into a tunnel
 *   0.55 the tunnel opens on a wall of arrows   0.84 they all let go   0.92 the arrow comes home
 */
const LIME = new Color("#D2FF15"), INK = new Color("#101113"), PAPER = new Color("#eeefe9");
const clamp = (x: number) => Math.min(1, Math.max(0, x)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const SLICES = 74, GAP = 1.42, END = -SLICES * GAP, WALL = END - 22;

function studio(renderer: WebGLRenderer) {
  const s = new Scene(), panel = (x: number, y: number, z: number, w: number, h: number, power: number, tint = 0xffffff) => { const m = new Mesh(new BoxGeometry(w, h, .1), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new Mesh(new SphereGeometry(30, 24, 16), new MeshBasicMaterial({ color: new Color(.34, .35, .33), side: BackSide })));
  panel(-9, 13, 9, 12, 5, 9); panel(14, 4, 8, 3, 13, 6); panel(-15, -2, 3, 2, 14, 4); panel(3, -14, 6, 16, 4, 1.1, 0xd2ff15); panel(0, 6, -16, 18, 3, 5); panel(6, 15, -4, 4, 4, 8);
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
function wordPlane(text: string, w: number) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 420; const g = c.getContext("2d")!;
  g.font = "700 300px Inter"; g.letterSpacing = "-14px"; const k = Math.min(1, 980 / g.measureText(text).width); g.font = `700 ${300 * k}px Inter`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(text, 505, 215);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const m = new Mesh(new PlaneGeometry(w, w * 420 / 1024), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); m.renderOrder = 5; return m;
}

export async function start(canvas: HTMLCanvasElement, data: { ring: string; kernel?: string }) {
  await Promise.all([document.fonts.load("700 40px Inter"), document.fonts.ready]);
  const small = innerWidth < 820, renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = VSMShadowMap; renderer.toneMapping = NoToneMapping;
  let ratio = Math.min(devicePixelRatio || 1, small ? 1.75 : 2);
  const scene = new Scene(), cam = new PerspectiveCamera(35, 1, .1, 240); scene.environment = studio(renderer);

  /* The icon: one ring, one arrow, cut from the brand path */
  const lime = new MeshPhysicalMaterial({ color: new Color("#c4f500"), roughness: .34, clearcoat: .7, clearcoatRoughness: .1, envMapIntensity: .62 });
  const shot = lime.clone(); const icon = new Group(), ringGeo = solid(ringShape(), 2.3, .5, 8, 96), arrowGeo = solid(new Shape(ARROW), 2.3, .5, 8);
  const ring = new Mesh(ringGeo, lime), arrow = new Mesh(arrowGeo, shot); for (const m of [ring, arrow]) m.castShadow = m.receiveShadow = true; icon.add(ring); scene.add(icon, arrow);
  const floor = new Mesh(new PlaneGeometry(120, 120), new ShadowMaterial({ color: 0x5d7a00, opacity: .62 })); floor.receiveShadow = true; scene.add(floor);
  const sun = new DirectionalLight(0xffffff, 1.75); sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); sun.shadow.radius = 9; sun.shadow.blurSamples = 18; sun.shadow.bias = -.0006;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 }); scene.add(sun, sun.target, new AmbientLight(0xffffff, .22));
  const lamp = new PointLight(0xd2ff15, 0, 26, 1.6), day = new PointLight(0xffffff, 0, 60, 1.2); scene.add(lamp, day); day.position.set(0, 0, END - 4);

  /* The tunnel is that same O, again and again */
  const tube = new InstancedMesh(solid(ringShape(), 1.02, .15, 3, 56), new MeshPhysicalMaterial({ color: 0xffffff, roughness: .24, metalness: .25, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: 1 }), SLICES);
  tube.frustumCulled = false; scene.add(tube);
  const dark = new Color("#1a1c1f"), bone = new Color("#f3f3ee");
  for (let i = 0; i < SLICES; i++) tube.setColorAt(i, i < 5 ? LIME.clone().lerp(dark, i / 5) : i % 11 === 0 ? LIME : i % 11 === 5 ? bone : dark);
  const say = [["We", 5.4], ["build", 7.4], ["apps", 7.4]].map(([t, w], i) => { const m = wordPlane(t as string, w as number); m.position.set(0, 0, -40 - i * 19); scene.add(m); return m; });

  /* The wall */
  let wall!: Awaited<ReturnType<typeof makeWall>>, text!: Draw, home!: Draw, reach = 18, wide = 1, high = 1;
  async function buildWall() {
    if (wall) scene.remove(wall.group);
    const aspect = innerWidth / innerHeight, tall = aspect < 1; reach = 18; high = 2 * Math.tan(cam.fov * Math.PI / 360) * reach; wide = high * aspect;
    const cell = tall ? .15 : Math.max(.2, Math.sqrt(wide * high * 1.6 / 9500));
    wall = await makeWall(Math.ceil(wide * 1.3 / cell), Math.ceil(high * 1.24 / cell), cell, data.kernel); wall.group.position.z = WALL; scene.add(wall.group);
    text = words(tall ? ["then", "we let", "them", "go"] : ["then we", "let them go"], .7, tall ? .6 : .56); home = await glyph(data.ring, .62);
  }

  /* ---------- State ---------- */
  const track = document.querySelector<HTMLElement>(".trip")!, hold = document.getElementById("hold")!, dial = document.getElementById("dial")!, arc = dial.querySelector("circle:last-child") as SVGCircleElement;
  let p = 0, want = 0, pull = 0, speed = 0, held = false, time = 0, riding = 0, fired = -1e4;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: false };
  const read = () => { const r = track.getBoundingClientRect(); if (!r.height) return; want = clamp(-r.top / (r.height - innerHeight)); };
  const topOf = (q: number) => track.offsetTop + q * (track.offsetHeight - innerHeight);
  async function resize() {
    const w = innerWidth, h = canvas.clientHeight || innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    const was = cam.aspect; cam.aspect = w / h; cam.updateProjectionMatrix(); if (!wall || Math.abs(was - cam.aspect) > .12) await buildWall(); read();
  }

  /* ---------- Hold, then let go ---------- */
  const down = () => { if (want < .05 && !riding) { held = true; document.body.classList.add("holding"); } };
  const up = () => { if (!held) return; held = false; document.body.classList.remove("holding"); pull = Math.max(pull, .35); launch(); };
  function launch() {
    const from = scrollY, to = topOf(.70), t0 = fired = performance.now(), ms = 7600 - pull * 1400, id = ++riding;
    const go = (t: number) => { if (riding !== id) return; const k = clamp((t - t0) / ms), e = k < .16 ? k * k * 3.4 : mix(.087, 1, 1 - Math.pow(1 - (k - .16) / .84, 1.55)); scrollTo({ top: from + (to - from) * clamp(e), behavior: "instant" }); if (k < 1) requestAnimationFrame(go); else riding = 0; };
    requestAnimationFrame(go);
  }
  const stop = () => { riding = 0; };
  addEventListener("pointerdown", (e: any) => { if (e.button === 0 && !(e.target as Element).closest("a")) down(); });
  addEventListener("pointerup", up); addEventListener("pointercancel", () => { held = false; document.body.classList.remove("holding"); });
  hold.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) down(); } }); hold.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") up(); });
  hold.addEventListener("click", e => { if (!e.detail && performance.now() - fired > 900) { pull = .6; launch(); } }); // assistive tech sends a plain click
  addEventListener("wheel", stop, { passive: true }); addEventListener("touchstart", stop, { passive: true }); addEventListener("keydown", (e: any) => { if (/Arrow|Page|Home|End/.test(e.key)) stop(); });
  addEventListener("scroll", read, { passive: true }); addEventListener("contextmenu", e => { if (held) e.preventDefault(); });
  addEventListener("pointermove", (e: any) => { mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2; mouse.on = true; dial.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, { passive: true });
  let rs = 0; addEventListener("resize", () => { clearTimeout(rs); rs = +setTimeout(resize, 120); });

  /* ---------- One frame ---------- */
  const m4 = new Matrix4(), q = new Quaternion(), pos = new Vector3(), one = new Vector3(1, 1, 1), nil = new Vector3(0, 0, 0), zAxis = new Vector3(0, 0, 1), eye = new Vector3(), look = new Vector3(), bg = new Color(), flat = new Quaternion(), nose = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -.92).multiply(new Quaternion().setFromAxisAngle(zAxis, Math.PI / 4)), roll = new Quaternion();
  function draw(dt: number) {
    const tall = cam.aspect < 1, lean = held ? pull : 0, shake = lean * lean * .035;
    /* camera */
    const dive = ramp(.07, .2, p), ride = clamp((p - .16) / (.6 - .16)), rideE = ride * ride * (3 - 2 * ride) * .35 + ride * .65, land = ramp(.54, .64, p);
    const far = tall ? 21 : 11;
    eye.set(mix(tall ? -2.2 : -4.2, 0, dive) + mouse.x * .5 * (1 - dive), mix(tall ? -5 : -4.6, 0, dive) + mouse.y * .35 * (1 - dive), mix(far - lean * 1.1, tall ? 15 : 10, dive));
    look.set(mix(tall ? .1 : -.45, 0, dive), mix(tall ? .3 : .3, 0, dive), 0);
    if (p > .16) { const z = mix(tall ? 15 : 10, WALL + reach, rideE); eye.set(Math.sin(z * .09) * .75 * ride * (1 - land) * 2 * (1 - ride * .5) + mouse.x * (.5 + land * .7), Math.cos(z * .075) * .5 * ride * (1 - land) + mouse.y * (.35 + land * .5), z); look.set(eye.x * .4 * land, eye.y * .4 * land, z - 14 - land * 4); }
    eye.x += Math.sin(time * 71) * shake; eye.y += Math.cos(time * 83) * shake;
    cam.position.copy(eye); cam.up.set(Math.sin(ride * (1 - land) * 1.1) * .5, 1, 0).normalize(); cam.lookAt(look);
    const fov = 35 + ramp(.13, .24, p) * (1 - ramp(.46, .6, p)) * (tall ? 34 : 27); if (Math.abs(fov - cam.fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }

    /* icon and tunnel */
    const back = ramp(.85, .935, p), last = p > .8, open = ramp(.06, .2, p), loose = ramp(.012, .1, p);
    icon.visible = !last || back > 0; arrow.visible = true;
    const fit = tall ? Math.min(wide / 11.5, .62) : .74;
    if (!last) { icon.position.set(0, 0, 0); icon.scale.setScalar(1); icon.rotation.set(0, 0, 0); ring.scale.set(1 - lean * .045, 1 - lean * .045, 1 + lean * .25); ring.rotation.z = -lean * .16 + open * .4; }
    else { ring.scale.setScalar(1); ring.rotation.z = (1 - back) * -3.6; icon.position.set(0, high * (tall ? .13 : .1), WALL + 1.35); icon.scale.setScalar(Math.max(.001, fit * back)); icon.rotation.set(mouse.y * -.12, mouse.x * .16, 0); }
    tube.visible = open > .001 && !last;
    if (tube.visible) { for (let i = 0; i < SLICES; i++) { const j = Math.min(i, open * SLICES), twist = j * .085 * open + open * time * .05 + Math.sin(j * .16 + time * .25) * .25 * open; q.setFromAxisAngle(zAxis, twist); pos.set(0, 0, -1.72 - j * GAP); m4.compose(pos, q, i < j + 1 ? one : nil); tube.setMatrixAt(i, m4); } tube.instanceMatrix.needsUpdate = true; }

    /* arrow: drawn back, gone, overtaking, then home */
    if (last) { const k = ramp(.9, .975, p), d = (1 - k) * (1 - k) * 22, s = fit; arrow.scale.setScalar(s); arrow.quaternion.copy(icon.quaternion); pos.set(-d, -d, (1 - k) * 5).applyQuaternion(icon.quaternion); arrow.position.copy(icon.position).add(pos); arrow.visible = k > 0; }
    else if (loose < 1) { const kick = loose * loose * 40, held2 = pull * 1.35 * (1 - loose); arrow.scale.setScalar(1); arrow.quaternion.copy(flat); arrow.position.set(kick - held2, kick - held2, loose * 9 + pull * 2.55 * (1 - loose)); }
    else {
      const lead = mix(9, -15, ramp(.17, .27, p)), hit = ramp(.5, .565, p); roll.setFromAxisAngle(zAxis, Math.sin(time * 1.15) * .55 - cam.up.x * .6);
      arrow.quaternion.copy(roll).multiply(nose); arrow.scale.setScalar(mix(.36, .22, hit)); arrow.position.set(eye.x * .5 + Math.sin(time * 1.3) * .35, eye.y * .5 - 1.5 + Math.cos(time * 1.1) * .2, mix(eye.z + lead, WALL, hit * hit)); arrow.visible = p > .165 && hit < .995;
    }
    lamp.position.copy(arrow.position); lamp.position.z -= 3.2; lamp.intensity = loose >= 1 && !last ? 55 * ramp(.17, .24, p) : 0; day.intensity = p > .3 && !last ? 26 * ramp(.3, .5, p) : 0;
    say.forEach(w => { const ahead = eye.z - w.position.z; w.visible = !last && p > .15 && ahead > .5 && ahead < 19; (w.material as MeshBasicMaterial).opacity = ramp(18.5, 15, ahead) * ramp(1, 3, ahead); w.position.y = eye.y * .6 + .7; w.position.x = eye.x * .6; w.quaternion.copy(cam.quaternion); });

    /* light, colour, shadow */
    const near = !last && open < .5; floor.visible = near || (last && back > 0); floor.position.z = last ? WALL + .05 : -1.75; (floor.material as ShadowMaterial).opacity = last ? .55 * back : .62 * (1 - ramp(.03, .12, p));
    sun.target.position.set(0, last ? icon.position.y : 0, last ? WALL : 0); sun.position.set(-7, 12, 15).add(sun.target.position); sun.intensity = last ? 1.75 : mix(1.75, .25, open); renderer.shadowMap.autoUpdate = near || last;
    bg.copy(LIME).lerp(INK, ramp(.09, .2, p)); renderer.setClearColor(last ? LIME : bg, 1);
    wall.group.visible = p > .24; wall.ground.color.copy(INK).lerp(PAPER, ramp(.43, .5, p)).lerp(LIME, ramp(.82, .9, p)); for (const t of wall.tiles) t.visible = p > .5 && p < .96; wall.go.value = ramp(.82, .955, p);
    wall.show(p > .566 && p < .765 ? text : p >= .765 ? home : null, 0, p > .7 ? -high * .5 : 0, p > .7 ? .05 : .075);
    if (wall.group.visible) { pos.set(mouse.tx, mouse.ty, .5).unproject(cam).sub(cam.position); const k = (WALL - cam.position.z) / pos.z; wall.step(dt, cam.position.x + pos.x * k, cam.position.y + pos.y * k, mouse.on && p > .55 && p < .84 ? (tall ? 1.5 : 2.1) : 0); }

    document.body.dataset.tone = p > .15 && p < .47 ? "light" : "dark"; document.body.classList.toggle("moving", p > .02);
    arc.style.strokeDashoffset = String(151 * (1 - pull)); renderer.render(scene, cam);
  }
  let prev = 0, slow = 0, seen = 0;
  function frame(t: number) {
    requestAnimationFrame(frame); const raw = (t - prev) / 1000; prev = t; if (document.hidden || raw <= 0 || !canvas.checkVisibility()) return;
    const dt = Math.min(raw, 1 / 30); time += dt;
    if (raw < .25 && ++seen > 40) { slow = slow * .95 + (raw > .024 ? .05 : 0); if (slow > .6 && ratio > .8) { ratio = Math.max(.75, ratio * .8); slow = 0; seen = 0; void resize(); } }
    p += (want - p) * (1 - Math.exp(-dt * (riding ? 14 : 6.5))); if (Math.abs(want - p) < 1e-5) p = want;
    if (held) { pull += (1 - pull) * (1 - Math.exp(-dt * 2.6)); speed = 0; } else { speed = (speed - pull * 260 * dt) * Math.exp(-dt * 7); pull += speed * dt; }
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 4)); mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 4)); draw(dt);
  }
  await resize(); p = want; renderer.compile(scene, cam); draw(1 / 60); requestAnimationFrame(t => { prev = t; frame(t); });
}
