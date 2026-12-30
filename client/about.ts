import { AmbientLight, DirectionalLight, PointLight, Vector3 } from "three";
import { clamp, environment, makeStage, mix, ramp } from "./stage.ts";
import { makeLake } from "./lake.ts";
import { ICON, makeGlass } from "./glass.ts";
/** The icon comes apart as you read, and is whole again by the end. */
export async function start(canvas: HTMLCanvasElement) {
  const st = makeStage(canvas), { scene, cam, mouse, film, bloom, small } = st; cam.layers.enable(1); scene.environment = environment(st.renderer); const H = new Vector3(0, 5.8, 0), lake = makeLake(cam, small), glass = makeGlass(ICON, { shards: small ? 900 : 2400, seed: "about" }); glass.group.position.copy(H); lake.u.uAt.value.copy(H);
  const key = new DirectionalLight(0xffffff, 1.2), lamp = new PointLight(0xc8ff20, 30, 40, 1.5); key.position.set(-6, 12, 9); lamp.position.set(0, 5.8, 2.5); scene.add(lake.group, glass.group, key, lamp, new AmbientLight(0xffffff, .04)); key.layers.enable(2); lamp.layers.enable(2);
  let want = 0, p = 0; const read = () => { want = clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)); }; addEventListener("scroll", read, { passive: true }); st.onResize(() => { lake.px.value = st.renderer.getPixelRatio() * innerHeight / 900; read(); });
  function shoot(dt: number, time: number) {
    const tall = cam.aspect < 1, open = ramp(.05, .42, p) * (1 - ramp(.62, .93, p)), whole = open < .004, a = mix(.35, -Math.PI * 1.65, p) + mouse.x * .18, r = (tall ? 34 : 21) - open * (tall ? 14 : 9);
    glass.body.visible = whole; if (glass.shards) { glass.shards.visible = !whole; (glass.shards.material as any).uniforms.uTime.value = time; } glass.boom.value = open * .52; glass.heat(1.6 + Math.sin(time * 1.7) * .1);
    lake.u.uDawn.value = ramp(.72, 1, p); lake.u.uHum.value = open * .4; lake.step(dt); cam.position.set(Math.sin(a) * r, 2 + open * 3 + mouse.y * .5, Math.cos(a) * r); cam.up.set(0, 1, 0); cam.fov = 36; cam.updateProjectionMatrix(); cam.lookAt(tall ? 0 : Math.cos(a) * -3.6, tall ? 3 : 5, tall ? 0 : Math.sin(a) * 3.6);
    film.uExposure!.value = mix(1.12, .95, ramp(.72, 1, p)); bloom.strength = .22; bloom.radius = .62; bloom.threshold = 1; lamp.intensity = whole ? 34 : 10;
  }
  st.resize(); read(); p = want; shoot(1 / 60, 0); st.render(); st.run((dt, t) => { p += (want - p) * (1 - Math.exp(-dt * 3.5)); shoot(dt, t); });
}
