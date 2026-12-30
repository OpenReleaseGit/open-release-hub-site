import { BoxGeometry, Color, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Texture, TextureLoader, Vector2 } from "three";
/** A project's artwork as a sheet of light standing over the water. Several images take turns. */
export function makeScreen(pics: [string, number][], sharp = 8) {
  const first = pics[0]![1], w = Math.min(16.4, 8.8 * first), h = w / first, group = new Group(), body = new Group(), load = new TextureLoader(), tex: (Texture | undefined)[] = [], blank = new Texture();
  const get = (i: number) => { if (tex[i]) return tex[i]!; const t = (tex[i] = load.load(pics[i]![0], x => { x.userData.ready = true; })); t.colorSpace = SRGBColorSpace; t.anisotropy = sharp; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; return t; };
  const u = { uA: { value: blank }, uB: { value: blank }, uFitA: { value: new Vector2(1, 1) }, uFitB: { value: new Vector2(1, 1) }, uMix: { value: 0 }, uOn: { value: 0 }, uSize: { value: new Vector2(w, h) }, uTime: { value: 0 } };
  const face = new Mesh(new PlaneGeometry(w, h), new ShaderMaterial({ transparent: true, uniforms: u, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `varying vec2 vUv; uniform sampler2D uA,uB; uniform vec2 uFitA,uFitB,uSize; uniform float uMix,uOn,uTime;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 p=(vUv-.5)*uSize, q=abs(p)-uSize*.5+.26; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.26; float a=1.-smoothstep(-fwidth(d),fwidth(d),d); if(a<.01)discard;
  // It comes on, and changes, from the bottom left to the top right, the way the arrow points.
  float along=(vUv.x*uSize.x+vUv.y*uSize.y)/(uSize.x+uSize.y); vec2 cell=floor(vUv*uSize*4.5); float grain=(h(cell)-.5)*.10; float t=smoothstep(0.,.05,uMix*1.2-along+grain-.05), on=smoothstep(0.,.12,uOn*1.35-along+grain-.08);
  vec3 c=mix(texture2D(uA,(vUv-.5)*uFitA+.5).rgb,texture2D(uB,(vUv-.5)*uFitB+.5).rgb,t); float edge=(t*(1.-t)*4.)*step(.001,uMix)+on*(1.-on)*4.*step(.02,uOn);
  gl_FragColor=vec4(c*(.13+on*.77)+vec3(.55,1.,.04)*edge*1.5+vec3(.0015,.002,.002),a); }` }));
  const slab = new Mesh(new BoxGeometry(w - .3, h - .3, .3), new MeshStandardMaterial({ color: new Color(0x030404), roughness: .3, metalness: .7 })); slab.position.z = -.19; body.add(face, slab); group.add(body);
  const fit = (v: Vector2, asp: number) => (asp > first ? v.set(first / asp, 1) : v.set(1, asp / first)); let at = 0, next = -1, t0 = 0, lit = 0;
  return { group, body, w, h,
    /** `near` is 1 when you stand in front of it, 0 a whole stop away. */
    step(time: number, dt: number, near: number) {
      const a = get(at); u.uA.value = a; fit(u.uFitA.value, pics[at]![1]); lit += ((a.userData.ready && near > .35 ? 1 : 0) - lit) * (1 - Math.exp(-dt * 2.2)); u.uOn.value = lit; u.uTime.value = time;
      if (pics.length > 1 && near > .8 && lit > .97) { if (!t0) t0 = time + 4.5; const n = (at + 1) % pics.length; if (next < 0 && time > t0 - 2) get(n); if (time > t0 && get(n).userData.ready) { next = n; u.uB.value = get(n); fit(u.uFitB.value, pics[n]![1]); u.uMix.value = Math.min(1, (time - t0) / 1.5); if (u.uMix.value >= 1) { at = n; next = -1; t0 = 0; u.uMix.value = 0; u.uA.value = get(at); fit(u.uFitA.value, pics[at]![1]); } } }
    } };
}
