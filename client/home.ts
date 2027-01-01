import { AmbientLight, DirectionalLight, PointLight, Quaternion, Vector2, Vector3 } from "three";
import { clamp, environment, makeStage, mix, ramp } from "./stage.ts";
import { makeLake } from "./lake.ts";
import { ICON, makeComet, makeGlass } from "./glass.ts";
import { makeTunnel } from "./tunnel.ts";
import { makeCity } from "./city.ts";
import { lettering, makeSwarm, type Cloud } from "./swarm.ts";
import { makeSound } from "./sound.ts";
import { makeUniverse } from "./universe.ts";

/*
 * A universe in the shape of the logo, always turning. Hold to pull it in; let go and the film plays to the end.
 *   .00 the universe                  .03 it bursts            .16 the tunnel    .34 the city at street level
 *   .52 the skyline, read from above  .60 the lights lift off  .72 they speak     .86 dawn, and the logo in glass
 */
const REEL: [number, number][] = [[0, 0], [1.2, .035], [4.2, .125], [5.6, .17], [8.6, .335], [11.4, .43], [13.4, .545], [15.4, .59], [17.4, .67], [19.2, .755], [21, .785], [22.6, .865], [25, 1]];
const at = (t: number) => { for (let i = 1; i < REEL.length; i++) { const [a, x] = REEL[i - 1]!, [b, y] = REEL[i]!; if (t < b) return mix(x, y, (t - a) / (b - a)); } return 1; };
const HEART = new Vector3(0, 5.6, 0), SKY = new Vector3(0, 130, -70);

export async function start(canvas: HTMLCanvasElement) {
  await Promise.all([document.fonts.load("700 40px Inter"), document.fonts.ready]);
  const st = makeStage(canvas), { scene, cam, film, bloom, mouse, small } = st; cam.layers.enable(1); scene.environment = environment(st.renderer);
  const lake = makeLake(cam, small), glass = makeGlass(ICON), universe = makeUniverse(small), tunnel = makeTunnel(), city = makeCity(small ? 140 : 170), swarm = makeSwarm(small ? 26000 : 70000), comet = makeComet();
  glass.group.position.copy(HEART); tunnel.group.position.copy(HEART); lake.u.uAt.value.copy(HEART); universe.group.position.copy(HEART); universe.planet.position.set(0, -12.4 - universe.radius, -30); scene.add(universe.group, lake.group, glass.group, tunnel.group, city.group, swarm.points, comet.group);
  const key = new DirectionalLight(0xffffff, 1.2), lamp = new PointLight(0xc8ff20, 0, 40, 1.5); key.position.set(-6, 12, 9); scene.add(key, lamp, new AmbientLight(0xffffff, .04)); for (const l of [key, lamp]) l.layers.enable(2);

  const size = new Vector2(); let seen = false; try { seen = !!sessionStorage.getItem("seen"); sessionStorage.setItem("seen", "1"); } catch {}
  let birth = seen ? .8 : 0; // the first visit watches it form
  let clouds!: { roofs: Cloud; galaxy: Cloud; words: Cloud; icon: Cloud }, tall = false, roofWide = 0;
  function build() {
    const t = cam.aspect < 1; if (clouds && t === tall) return; tall = t; roofWide = tall ? 46 : 104;
    const roofs = city.say(tall ? ["We", "build", "apps"] : ["We build", "apps"], roofWide);
    clouds = { roofs: swarm.from(roofs, .8), galaxy: swarm.galaxy(SKY, tall ? 34 : 56, .5), words: swarm.draw(lettering(tall ? ["then", "we", "let", "them", "go"] : ["then we", "let them go"]), tall ? .62 : 2.05, tall ? 22 : 86, 3, SKY),
      icon: swarm.draw((g, w, h) => { const s = h / 100; g.setTransform(s, 0, 0, s, (w - h) / 2, 0); g.fillStyle = "#fff"; for (const d of document.querySelectorAll("#ring path")) g.fill(new Path2D(d.getAttribute("d")!)); }, 1, tall ? 22 : 46, 6, SKY) };
  }
  st.onResize(() => { build(); const px = st.renderer.getPixelRatio() * innerHeight / 900; swarm.u.uPx.value = lake.px.value = universe.px.value = px; const b = st.renderer.getDrawingBufferSize(size); universe.size(b.x, b.y, st.work); read(); });

  /* ---------- Scroll, hold, let go ---------- */
  const track = document.querySelector<HTMLElement>(".trip")!, hold = document.getElementById("hold")!, dial = document.getElementById("dial")!, arc = dial.querySelector("circle:last-child") as SVGCircleElement, sound = makeSound(document.getElementById("sound") as HTMLButtonElement);
  let p = 0, want = 0, pull = 0, held = false, riding = 0, fired = -1e4, spring = 0, last = 0, speed = 0;
  function read() { const r = track.getBoundingClientRect(); if (r.height) want = clamp(-r.top / (r.height - innerHeight)); }
  const down = () => { if (want < .03 && !riding && canvas.isConnected) { held = true; document.body.classList.add("holding"); } }, drop = () => { held = false; document.body.classList.remove("holding"); }, up = () => { if (held) { drop(); pull = Math.max(pull, .35); play(); } };
  function play() {
    sound.hit(.5 + pull * .5); const t0 = fired = performance.now(), id = ++riding, span = track.offsetHeight - innerHeight, end = REEL.at(-1)![0];
    const go = (now: number) => { if (riding !== id) return; const t = (now - t0) / 1000; scrollTo({ top: track.offsetTop + at(t) * span, behavior: "instant" }); if (t < end) requestAnimationFrame(go); else riding = 0; }; requestAnimationFrame(go);
  }
  const stop = () => { riding = 0; };
  addEventListener("pointerdown", (e: any) => { if (e.button === 0 && !e.target.closest("a,button:not(#hold),dialog,input")) down(); }); addEventListener("pointerup", up); addEventListener("pointercancel", drop);
  hold.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) down(); } }); hold.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") up(); });
  hold.addEventListener("click", e => { if (!e.detail && performance.now() - fired > 900) { pull = .6; play(); } });
  addEventListener("wheel", stop, { passive: true }); addEventListener("touchstart", stop, { passive: true }); addEventListener("keydown", (e: any) => { if (/Arrow|Page|Home|End/.test(e.key)) stop(); }); addEventListener("scroll", read, { passive: true }); addEventListener("contextmenu", e => { if (held) e.preventDefault(); });
  addEventListener("pointermove", (e: any) => { dial.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, { passive: true });

  /* ---------- The film ---------- */
  const eye = new Vector3(), look = new Vector3(), v = new Vector3(), w = new Vector3(), up3 = new Vector3(0, 1, 0), nose = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -.78).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 4)), roll = new Quaternion(), zed = new Vector3(0, 0, 1);
  function shoot(dt: number, time: number) {
    const A = p < .345, C = p >= .345 && p < .72, D = p > .585 && p < .872, E = p >= .872, lean = held ? pull : 0;
    const boom = ramp(.022, .20, p) * 1.05 + clamp((p - .022) / .02) * .06, open = ramp(.075, .17, p); let flash = 0, fov = 36, rush = 0; up3.set(0, 1, 0);
    lake.group.visible = glass.group.visible = E; universe.group.visible = A; tunnel.group.visible = A && open > 0; city.group.visible = C; swarm.points.visible = D;

    if (A) {
      /* Drifting round it, then through the middle of the O and down the tunnel */
      birth = Math.min(1, birth + dt / 5.2); const form = p > .02 ? 1 : birth, near = 1 - Math.pow(1 - form, 3), dive = ramp(.03, .155, p), far = (tall ? 36 : 20.5) * mix(2.3, 1, near) - pull * 2.6;
      const turn = (Math.sin(time * .17) * .36 + mouse.x * .34) * (1 - dive) + (1 - near) * -1.1, rise = (Math.sin(time * .121 + 1) * .13 + mouse.y * .2) * (1 - dive) + (1 - near) * .5;
      eye.set(Math.sin(turn) * Math.cos(rise) * far, Math.sin(rise) * far, Math.cos(turn) * Math.cos(rise) * far).add(HEART).lerp(v.set(0, HEART.y, 1.5), dive); look.set(0, HEART.y, mix(0, -14, dive)); up3.set(Math.sin(time * .13) * .05 + (1 - near) * .4, 1, 0); fov = mix(36 - pull * 4, 64, dive);
      if (p > .155) { const t = clamp((p - .155) / .19), z = mix(1.5, -tunnel.length + 2, t * t * .35 + t * .65); eye.set(Math.sin(t * 7) * .8, HEART.y + Math.cos(t * 5.3) * .6 - .6, z); look.set(eye.x * .3, HEART.y - .1, z - 12); up3.set(Math.sin(t * 5.2) * .55, 1, 0); fov = mix(64, 82, ramp(0, .3, t)); rush = .035 + .075 * t; flash = ramp(.93, 1, t) * 2.6; }
      eye.x += (Math.sin(time * 67) + Math.sin(time * 41)) * lean * lean * .035; eye.y += Math.cos(time * 73) * lean * lean * .035;
      const U = universe.u; U.uTime.value = time; U.uForm.value = form; U.uPull.value = Math.max(0, pull) * (p < .03 ? 1 : 0); U.uBoom.value = boom; U.uHeat.value = 1 + Math.sin(time * .9) * .10 + pull * 2.6; U.uShow.value = 1 - ramp(.10, .19, p); universe.rocks.visible = p < .16; U.uShow.value *= ramp(.04, .75, form); universe.starry.visible = p < .2;
      flash += Math.exp(-Math.pow((p - .026) * 190, 2)) * 1.5 + pull * pull * .05 + Math.exp(-Math.pow((birth - .10) * 14, 2)) * (seen || p > .02 ? 0 : .22);
      if (open > 0) tunnel.step(open, time, -eye.z + 9);
      lamp.intensity = 0;
    }
    /* The arrow: your guide from the tunnel on */
    comet.group.visible = false;
    if (p > .165 && p < .52) { const lead = A ? mix(8, -11.5, ramp(.165, .20, p)) : -10.5; roll.setFromAxisAngle(zed, Math.sin(time * 1.2) * .45 - up3.x * .7); comet.group.visible = true; comet.group.scale.setScalar(A ? .33 : .30); comet.group.quaternion.copy(roll).multiply(nose); }

    if (C) {
      /* A canyon of windows, then straight up until it reads */
      const q = clamp((p - .345) / .245), fly = clamp(q / .62), climb = ramp(.42, .98, q), grow = ramp(0, .5, q); fov = mix(74, 40, climb);
      const high = Math.max(roofWide * 1.16 / (2 * Math.tan(20 * Math.PI / 180) * cam.aspect), tall ? 70 : 76);
      const z = mix(84, 30, fly * (2 - fly)), lift = Math.pow(climb, 1.5); eye.set(Math.sin(q * 9) * .6 * (1 - climb) + mouse.x * mix(.25, 5, climb), mix(1.7, high * .93, lift), mix(z, high * .36, climb)); look.set(0, mix(3.2, 0, climb), mix(z - 22, -1, climb)); up3.set(Math.sin(q * 6) * .16 * (1 - climb), 1, 0);
      city.u.uTime.value = time; city.u.uGrow.value = .25 + grow * .75; city.u.uFrom.value.set(0, 0, 84); city.u.uLit.value = ramp(.5, .82, q); city.u.uFade.value = 1 - ramp(.60, .70, p); rush = .055 * (1 - climb); flash = Math.max(flash, 1.9 * (1 - ramp(0, .10, q)));
      comet.group.position.set(eye.x * .5 + Math.sin(time * 1.1) * .4, mix(1.25, 30, climb * climb), eye.z - 10.5 - climb * 40); if (climb > .75) comet.group.visible = false;
      lamp.position.copy(comet.group.position); lamp.intensity = 5;
    } else if (comet.group.visible && p > .165) { comet.group.position.set(eye.x * .45 + Math.sin(time * 1.3) * .3, eye.y + mix(5.5, -1.5, ramp(.17, .20, p)) + Math.cos(time * 1.1) * .15, eye.z + mix(8, -11.5, ramp(.165, .20, p))); lamp.position.copy(comet.group.position); lamp.intensity = 20; }

    if (D) {
      /* The rooftops come loose. Down becomes up. */
      const tilt = ramp(.60, .70, p), dist = tall ? 74 : 78; if (p > .59) { const e0 = v.copy(eye), l0 = w.copy(look); const high = Math.max(roofWide * 1.16 / (2 * Math.tan(20 * Math.PI / 180) * cam.aspect), tall ? 70 : 76); if (!C) { e0.set(mouse.x * 5, high * .93, high * .36); l0.set(0, 0, -1); } eye.lerpVectors(e0, new Vector3(mouse.x * 9 + Math.sin(time * .2) * 3, SKY.y + mouse.y * 5 - 2, SKY.z + dist), tilt); look.lerpVectors(l0, SKY, tilt); fov = 40; }
      const a = ramp(.59, .685, p), b = ramp(.695, .755, p), c = ramp(.79, .85, p); if (c > 0) { swarm.set(clouds.words, clouds.icon); swarm.u.uMix.value = c; } else if (b > 0) { swarm.set(clouds.galaxy, clouds.words); swarm.u.uMix.value = b; } else { swarm.set(clouds.roofs, clouds.galaxy); swarm.u.uMix.value = a; }
      swarm.u.uTime.value = time; swarm.u.uAt.value.copy(a < 1 ? v.set(0, 60, -30).lerp(SKY, a) : SKY); swarm.u.uFocus.value = Math.max(8, eye.distanceTo(tilt > .5 ? SKY : v.set(0, 5, 0))); swarm.u.uPower.value = ramp(.585, .615, p) * (1 + c * .8); swarm.u.uSwirl.value = c > 0 ? .55 : b > 0 ? .7 : 1; swarm.u.uBokeh.value = 1; flash = Math.max(flash, ramp(.852, .872, p) * 2.8);
      if (mouse.on && tilt > .9) { cam.updateMatrixWorld(); v.set(mouse.tx, mouse.ty, .5).unproject(cam).sub(cam.position); const k = (SKY.z - cam.position.z) / v.z; swarm.u.uTouch.value.set(cam.position.x + v.x * k, cam.position.y + v.y * k, SKY.z); swarm.u.uTouchR.value = 6; } else swarm.u.uTouchR.value = 0;
    }
    if (E) {
      const q = clamp((p - .872) / .128), a = mix(-.95, .22, 1 - Math.pow(1 - q, 2.4)) + mouse.x * .10, r = mix(tall ? 30 : 17, tall ? 41 : 25, ramp(0, 1, q)); eye.set(Math.sin(a) * r, mix(.8, 2.6, q) + mouse.y * .6, Math.cos(a) * r); look.set(0, tall ? 2.2 : 3.0, 0); fov = 36; glass.body.rotation.y = Math.sin(time * .3) * .08; glass.parts[1]!.position.set(0, 0, 0); glass.group.scale.setScalar(1); glass.heat(1.5 + Math.sin(time * 1.7) * .1);
      lake.u.uDawn.value = ramp(0, .8, q); lake.u.uHum.value = 0; lake.pull.value = 0; lake.u.uRing.value = q * 80; lake.u.uRingPower.value = .7 * (1 - ramp(0, .6, q)); lamp.position.copy(HEART).setZ(2.5); lamp.intensity = 34; flash = Math.max(flash, 2.8 * (1 - ramp(0, .16, q)));
    }
    cam.position.copy(eye); cam.up.copy(up3).normalize(); cam.lookAt(look); if (Math.abs(cam.fov - fov) > .005) { cam.fov = fov; cam.updateProjectionMatrix(); }
    lake.step(dt); if (A) universe.march(st.renderer, cam);
    film.uRush!.value = rush + Math.min(.08, speed * .3); film.uFlash!.value = flash; film.uAber!.value = (p < .02 ? .0002 : .0014) + pull * .004 + rush * .012 + (p > .022 && p < .06 ? .004 : 0); bloom.strength = E ? .17 : C ? .34 : p < .16 ? .13 : .22; bloom.radius = .62; bloom.threshold = 1; film.uExposure!.value = E ? .92 : 1.12;
    document.body.dataset.tone = "light"; document.body.classList.toggle("moving", p > .012); arc.style.strokeDashoffset = String(151 * (1 - pull)); sound.level(pull, rush * 3);
  }
  st.resize(); read(); p = last = want; shoot(1 / 60, 0); st.renderer.compile(scene, cam); st.render();
  st.run((dt, time) => {
    p += (want - p) * (1 - Math.exp(-dt * (riding ? 9 : 5.5))); if (Math.abs(want - p) < 1e-5) p = want; speed += (Math.abs(p - last) / Math.max(dt, .001) - speed) * .1; last = p;
    if (held) { pull += (1 - pull) * (1 - Math.exp(-dt * 1.9)); spring = 0; } else { spring = (spring - pull * 260 * dt) * Math.exp(-dt * 9); pull = Math.max(-.1, pull + spring * dt); }
    shoot(dt, time);
  });
}
