import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial, SphereGeometry, Vector3, type PerspectiveCamera } from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`;
const SKY = `${NOISE}
// Night with a lime edge; uDawn lifts a sun out of it.
vec3 skyAt(vec3 d, float dawn, float time){
  float y = max(d.y,0.), az = d.x/max(.001,abs(d.z)+.2);
  float band = exp(-y*mix(17.,10.,dawn)), wide = exp(-az*az*mix(1.5,.30,dawn));
  vec3 lime = vec3(.50,.82,.02), warm = vec3(1.,.96,.72);
  vec3 c = mix(vec3(.0035,.0045,.0055),vec3(.010,.030,.040)*(1.4-y),dawn) + lime*band*wide*mix(.11,.22,dawn)*step(d.z,.4);
  c += vec3(.95,.62,.22)*exp(-y*7.)*wide*dawn*.13;
  c += warm*exp(-y*34.)*wide*mix(.04,.62,dawn);
  c += warm*dawn*step(.0045,d.y)*(smoothstep(.052,.046,length(vec2(az,y-.03)))*4.5+exp(-length(vec2(az,y-.03))*13.)*.34);
  float cloud = fbm(vec2(az*2.2+time*.006, y*17.)); c *= .62+.76*cloud;
  vec2 g = d.xz/(d.y+.35)*70.; vec2 id = floor(g); float s = h21(id); float tw = .6+.4*sin(time*2.+s*90.);
  c += vec3(.9,.97,1.)*step(.9955,s)*smoothstep(.42,.0,length(fract(g)-.5))*smoothstep(.04,.35,d.y)*(1.-dawn*.9)*1.6*tw;
  return c;
}`;

/** Black water under a night sky. Everything above it is mirrored live. */
export function makeLake(cam: PerspectiveCamera, small: boolean) {
  const group = new Group(), shared = { uTime: { value: 0 }, uDawn: { value: 0 }, uCalm: { value: 1 }, uRing: { value: 0 }, uRingPower: { value: 0 }, uHum: { value: 0 }, uAt: { value: new Vector3() } };
  const sky = new Mesh(new SphereGeometry(420, 48, 32), new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { uTime: shared.uTime, uDawn: shared.uDawn }, vertexShader: "varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: `precision highp float; varying vec3 vD; uniform float uTime,uDawn; ${SKY} void main(){ gl_FragColor=vec4(skyAt(normalize(vD),uDawn,uTime),1.); }` }));
  sky.renderOrder = -10; sky.layers.enable(2); group.add(sky);
  const px = small ? 512 : 1024;
  const water = new Reflector(new PlaneGeometry(900, 900), { textureWidth: px, textureHeight: px, multisample: 0, clipBias: .002, shader: { name: "water",
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uDawn: { value: 0 }, uRing: { value: 0 }, uRingPower: { value: 0 }, uHum: { value: 0 }, uAt: { value: new Vector3() } },
    vertexShader: "uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `precision highp float; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vW; uniform float uTime,uDawn,uRing,uRingPower,uHum; uniform vec3 uAt; ${SKY}
float waves(vec2 p){
  float s = fbm(p*.55+vec2(uTime*.10,uTime*.06))*.55 + fbm(p*1.9-vec2(uTime*.16,-uTime*.11))*.22 + vn(p*6.5+uTime*.5)*.035;
  float d = length(p-uAt.xz);
  s += sin(d*7.-uTime*15.)*exp(-d*.16)*uHum*.10;                       // trembling under load
  float w = d-uRing; s += uRingPower*exp(-w*w*.12)*sin(w*1.7)*1.25;     // the shockwave
  return s;
}
void main(){
  vec2 p = vW.xz; float dist = length(cameraPosition-vW), e = .035+dist*.0035;
  float h = waves(p); vec3 n = normalize(vec3(h-waves(p+vec2(e,0.)),e*2.6,h-waves(p+vec2(0.,e))));
  vec3 v = normalize(cameraPosition-vW); float f = .05+.95*pow(1.-max(dot(n,v),0.),4.2);
  vec2 uv = vUv.xy/vUv.w, o = n.xz*vec2(.085,.20)/(1.+dist*.022);
  // Long vertical streaks, the way lamps smear on dark water.
  vec3 r = vec3(0.); float ws = 0.; for(int i=0;i<6;i++){ float k=float(i); float w=1./(1.+k*.45); r += min(texture2D(tDiffuse,uv+o*(1.+k*.35)+vec2(0.,-k*.0045)).rgb,vec3(9.))*w; ws+=w; } r/=ws;
  vec3 c = r*(f*.92+.10) + vec3(.0025,.0035,.0035);
  float fog = 1.-exp(-dist*.0065); vec3 d = normalize(vW-cameraPosition); d.y = .004; c = mix(c,skyAt(normalize(d),uDawn,uTime),fog);
  gl_FragColor = vec4(c,1.);
}` } });
  const rc = water.getReflectionCamera(cam) as PerspectiveCamera; rc.layers.set(0); rc.layers.enable(2);
  Object.assign((water.material as ShaderMaterial).uniforms, shared); water.rotation.x = -Math.PI / 2; group.add(water);

  /* Low mist, drifting */
  const mg = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1); mg.index = quad.index; mg.setAttribute("position", quad.attributes.position!); mg.setAttribute("uv", quad.attributes.uv!);
  const M = small ? 10 : 20, at = new Float32Array(M * 4); for (let i = 0; i < M; i++) at.set([(Math.random() - .5) * 110, Math.random(), -55 + Math.random() * 58, Math.random()], i * 4); mg.setAttribute("aAt", new InstancedBufferAttribute(at, 4)); mg.instanceCount = M;
  const mist = new Mesh(mg, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uTime: shared.uTime, uDawn: shared.uDawn, uAt: shared.uAt }, vertexShader: "attribute vec4 aAt; uniform float uTime; uniform vec3 uAt; varying vec2 vUv; varying float vS; void main(){ vUv=uv; vS=aAt.w; vec3 c=vec3(aAt.x+sin(uTime*.05+aAt.w*40.)*9.,.6+aAt.y*2.2,aAt.z)+vec3(uAt.x,0.,uAt.z); vec4 v=viewMatrix*vec4(c,1.); v.xy+=position.xy*vec2(46.,8.+aAt.y*7.); gl_Position=projectionMatrix*v; }", fragmentShader: `precision highp float; varying vec2 vUv; varying float vS; uniform float uTime,uDawn; ${NOISE} void main(){ vec2 q=vUv-.5; float a=smoothstep(.5,.05,length(q))*smoothstep(.28,.75,fbm(vUv*vec2(5.,2.4)+vec2(uTime*.05+vS*30.,vS*9.))); gl_FragColor=vec4(mix(vec3(.10,.14,.08),vec3(.9,.80,.55),uDawn)*a*mix(.075,.035,uDawn),1.); }` }));
  mist.frustumCulled = false; mist.layers.set(1); mist.renderOrder = 8; group.add(mist);

  /* Motes that hang in the air, and spiral into the glass while it charges */
  const N = small ? 1600 : 5200, g = new BufferGeometry(), pos = new Float32Array(N * 3), sd = new Float32Array(N); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 3 + 34 * Math.pow(Math.random(), .8); pos.set([Math.cos(a) * r, Math.random() * 17, Math.sin(a) * r], i * 3); sd[i] = Math.random(); }
  g.setAttribute("position", new BufferAttribute(pos, 3)); g.setAttribute("aS", new BufferAttribute(sd, 1));
  const pull = { value: 0 }, motes = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: shared.uTime, uPull: pull, uAt: shared.uAt, uPx: { value: 1 } },
    vertexShader: `attribute float aS; uniform float uTime,uPull,uPx; uniform vec3 uAt; varying float vA; varying float vS;
void main(){ vec3 q=position+vec3(uAt.x,0.,uAt.z)+vec3(sin(uTime*.21+aS*50.),sin(uTime*.33+aS*70.),cos(uTime*.18+aS*30.))*.9; float k=fract(aS*7.+uTime*(.12+aS*.35)*step(.02,uPull)); float w=uPull*smoothstep(0.,1.,k); vec3 c=uAt; vec3 d=q-c; float a=w*4.5; d.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*d.xy; q=c+d*(1.-w*.93);
 vec4 v=viewMatrix*vec4(q,1.); float focus=abs(-v.z-length(cameraPosition-uAt)); float blur=clamp(focus*.07,0.,1.); gl_PointSize=uPx*(26.+blur*150.+uPull*30.*w)*(.35+aS)/max(1.,-v.z); vA=(.55+uPull*2.2*w)/(1.+blur*blur*34.)*(.4+.6*sin(uTime*1.3+aS*90.)*sin(uTime*1.3+aS*90.)); vS=aS; gl_Position=projectionMatrix*v; }`,
    fragmentShader: "precision mediump float; varying float vA; varying float vS; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(mix(vec3(.75,1.,.12),vec3(1.,1.,.92),step(.6,vS))*smoothstep(.5,.12,d)*vA*1.5,1.); }" }));
  motes.frustumCulled = false; motes.renderOrder = 9; motes.layers.set(1); group.add(motes);
  return { group, water, u: shared, pull, px: (motes.material as ShaderMaterial).uniforms.uPx!, step(dt: number) { shared.uTime.value += dt; } };
}
