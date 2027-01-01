import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CustomBlending, Data3DTexture, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, Points, RedFormat, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from "three";
import { ICON } from "./glass.ts";
import { rng } from "./stage.ts";

const MAP = 256, SPAN = 16;
/** The logo as a distance map: how far each point is from its edge, which part is nearer (ring below zero, arrow above), and how far from the spine. */
function logoMap() {
  const polys = ICON.map(p => p.shape.getPoints(40)), spines = ICON.map(p => p.light), out = new Uint16Array(MAP * MAP * 4);
  const seg = (x: number, y: number, a: Vector2, b: Vector2) => { const ex = b.x - a.x, ey = b.y - a.y, t = Math.min(1, Math.max(0, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1))); return Math.hypot(x - a.x - ex * t, y - a.y - ey * t); };
  for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
    const x = ((i + .5) / MAP - .5) * SPAN, y = ((j + .5) / MAP - .5) * SPAN, d = polys.map(q => { let m = 1e9, c = false; for (let k = 0, l = q.length - 1; k < q.length; l = k++) { m = Math.min(m, seg(x, y, q[l]!, q[k]!)); if (q[k]!.y > y !== q[l]!.y > y && x < (q[l]!.x - q[k]!.x) * (y - q[k]!.y) / (q[l]!.y - q[k]!.y) + q[k]!.x) c = !c; } return c ? -m : m; }), part = d[0]! < d[1]! ? 0 : 1; let s = 1e9; for (const l of spines[part]!) for (let k = 1; k < l.length; k++) s = Math.min(s, seg(x, y, l[k - 1]!, l[k]!));
    out.set([d[part]!, d[0]! - d[1]!, s, 1].map(v => DataUtils.toHalfFloat(v)), (j * MAP + i) * 4);
  }
  const t = new DataTexture(out, MAP, MAP, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t;
}
/** A block of cloud that tiles in every direction. */
function cloudBlock(n: number) {
  const r = rng("nebula"), out = new Uint8Array(n * n * n), acc = new Float32Array(n * n * n); let amp = .55, tot = 0;
  for (let f = 4; f <= n / 4; f *= 2) { const g = new Float32Array(f * f * f); for (let i = 0; i < g.length; i++) g[i] = r(); const at = (x: number, y: number, z: number) => g[(z % f) * f * f + (y % f) * f + x % f]!, k = f / n; for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) { const X = x * k, Y = y * k, Z = z * k, a = X | 0, b = Y | 0, c = Z | 0; let u = X - a, v = Y - b, w = Z - c; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const l = (p: number, q: number, t: number) => p + (q - p) * t; acc[o]! += amp * l(l(l(at(a, b, c), at(a + 1, b, c), u), l(at(a, b + 1, c), at(a + 1, b + 1, c), u), v), l(l(at(a, b, c + 1), at(a + 1, b, c + 1), u), l(at(a, b + 1, c + 1), at(a + 1, b + 1, c + 1), u), v), w); } tot += amp; amp *= .55; }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, ((acc[i]! / tot - .5) * 2.1 + .5) * 255)); const t = new Data3DTexture(out, n, n, n); t.format = RedFormat; t.type = UnsignedByteType; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const SPACE = `
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
// Three sheets of stars at different distances, cut into cells.
vec3 stars(vec3 d,float cells,float odds,float size,float time){ vec3 q=d*cells,id=floor(q),f=fract(q)-.5; float h=h31(id); vec3 o=(vec3(h31(id+7.1),h31(id+3.7),h31(id+9.3))-.5)*.6; float r=length(f-o); float k=step(1.-odds,h); float tw=.65+.35*sin(time*(1.+h*3.)+h*80.); vec3 tint=mix(vec3(.72,.86,1.),vec3(1.,.95,.78),fract(h*57.)); tint=mix(tint,vec3(.62,1.,.45),step(.72,fract(h*91.))); return tint*k*tw*pow(smoothstep(size,0.,r),2.)*(.4+2.6*pow(fract(h*313.),6.)); }`;

// A sharper way to read a small picture at a bigger size than the graphics card's own.
const SHARP = `vec4 sharp(sampler2D s,vec2 uv,vec2 size){ vec2 p=uv*size, c=floor(p-.5)+.5, f=p-c, a=f*(-.5+f*(1.-.5*f)), b=1.+f*f*(-2.5+1.5*f), d=f*(.5+f*(2.-1.5*f)), e=f*f*(-.5+.5*f), g=b+d, x=(c+d/g)/size, l=(c-1.)/size, r=(c+2.)/size;
  vec4 o=texture2D(s,x)*g.x*g.y+texture2D(s,vec2(x.x,l.y))*g.x*a.y+texture2D(s,vec2(l.x,x.y))*a.x*g.y+texture2D(s,vec2(r.x,x.y))*e.x*g.y+texture2D(s,vec2(x.x,r.y))*g.x*e.y; return max(o/(g.x*g.y+g.x*a.y+a.x*g.y+e.x*g.y+g.x*e.y),0.); }`;
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r - .5; };

export function makeUniverse(small: boolean) {
  const group = new Group(), noise = { value: cloudBlock(64) }, map = { value: logoMap() }, u = { uTime: { value: 0 }, uForm: { value: 1 }, uPull: { value: 0 }, uBoom: { value: 0 }, uHeat: { value: 1 }, uShow: { value: 1 } };

  /* ---------- The gas: light marched through a real volume, a few steps a frame, gathered over frames ---------- */
  const pic = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false }), rt = pic(), past = [pic(), pic()] as [WebGLRenderTarget, WebGLRenderTarget], tri = new BufferGeometry(); tri.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const gasU = { ...u, uNoise: noise, uMap: map, uEye: { value: new Vector3() }, uRot: { value: new Matrix3() }, uLens: { value: new Vector2() }, uSteps: { value: 24 }, uFrame: { value: 0 }, uGrid: { value: new Vector2(4, 4) }, uJit: { value: new Vector2() } };
  const gas = new Mesh(tri, new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, uniforms: gasU,
    vertexShader: "varying vec2 vQ; void main(){ vQ=position.xy; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: `precision highp float; precision highp sampler3D; varying vec2 vQ; uniform sampler3D uNoise; uniform sampler2D uMap; uniform vec3 uEye; uniform mat3 uRot; uniform vec2 uLens; uniform vec2 uJit; uniform int uSteps; uniform float uTime,uForm,uPull,uBoom,uHeat,uShow,uFrame;
float n3(vec3 p){ return textureLod(uNoise,p,0.).r; }
vec2 soft(vec3 f){ float big=n3(f); return vec2(big,n3(f*2.+vec3(big*.30,big*.22,uTime*.006))); }
vec2 hard(vec3 f,vec2 s){ float fine=n3(f*5.+vec3(s.y*.42,s.x*.5,s.y*.3)); return vec2(fine,n3(f*11.+vec3(fine*.35,s.y*.6,0.))); }
void main(){
  vec3 ro=uEye, rd=normalize(uRot*vec3((vQ+uJit)*uLens,-1.)); float D=mix(2.15,1.5,uPull)*(1.+uBoom*1.9); vec3 lo=(vec3(-8.,-8.,-D)-ro)/rd, hi=(vec3(8.,8.,D)-ro)/rd, a=min(lo,hi), b=max(lo,hi); float t0=max(max(a.x,max(a.y,a.z)),0.), t1=min(b.x,min(b.y,b.z));
  if(t1<=t0||uShow<.004){ gl_FragColor=vec4(0.,0.,0.,0.); return; }
  float dt=(t1-t0)/float(uSteps), j=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715)))); vec3 col=vec3(0.); float T=1.;
  for(int i=0;i<uSteps;i++){
    vec3 q=ro+rd*(t0+(float(i)+j)*dt); float rad=length(q.xy);
    // Charging twists everything inwards; letting go throws it out.
    float tw=uPull*1.5*exp(-rad*.22)+uBoom*.8+(1.-uForm)*(1.-uForm)*9.*exp(-rad*.12); float ca=cos(tw),sa=sin(tw); vec3 w=q; w.xy=mat2(ca,sa,-sa,ca)*w.xy; w.xy*=1.+uPull*.22; w/=1.+uBoom*1.9; w.xy*=1.+3.*pow(1.-uForm,3.);
    vec4 m=textureLod(uMap,w.xy/${SPAN}.+.5,0.); float reach=smoothstep(3.1,1.3,m.r); if(reach<=0.)continue; // empty space is free
    // Clouds are combed along the way the shape moves: round the ring, up the arrow.
    float an=atan(w.y,w.x)/6.28318, R=length(w.xy); vec2 al=mat2(.7071,.7071,-.7071,.7071)*w.xy; vec3 fr=vec3(an*2.-uTime*.0085,R*.135+an,w.z*.13), fa=vec3(al.x*.062-uTime*.021,al.y*.15+.4,w.z*.13);
    // Where the two meet they melt into each other, so there is no seam.
    float side=smoothstep(-.7,.7,m.g); vec2 s=side<1.?soft(fr):vec2(0.); if(side>0.)s=mix(s,soft(fa),side); float big=s.x, mid=s.y;
    float d=m.r+(big*.5+mid*.5-.5)*mix(3.6,2.1,uForm), thick=w.z*w.z/(.65+1.1*mid);
    float body=smoothstep(.35,-.70,d+thick*.62), haze=exp(-max(m.r,0.)*1.5-thick*1.3)*pow(mid,3.)*1.7*reach; if(body+haze<.004)continue;
    vec2 h=side<1.?hard(fr,s):vec2(0.); if(side>0.)h=mix(h,hard(fa,s),side); float fine=h.x, wisp=h.y;
    float n=big*.30+mid*.34+fine*.24+wisp*.12, ridge=1.-abs(2.*fine-1.); ridge*=ridge; float vein=ridge*(1.-abs(2.*wisp-1.));
    float dens=(body*(pow(n*1.45,4.5)*1.7+vein*.85)+haze*(.10+.45*vein))*uShow;
    float lane=body*smoothstep(.50,.66,mid*.45+wisp*.25+(1.-fine)*.32)*2.6;                         // cold dust in front of the light
    float core=exp(-m.b*m.b*5.-w.z*w.z*3.)*(.12+1.5*fine*fine+vein*.9)*uShow;
    vec3 deep=vec3(.000,.100,.130), green=vec3(.010,.42,.120), lime=vec3(.46,.95,.020), hot=vec3(1.,1.,.74);
    float in_=smoothstep(1.15,.05,m.b); vec3 e=mix(deep,green,smoothstep(.20,.85,in_+(mid-.5)*1.8)); e=mix(e,lime,smoothstep(.62,1.25,in_+(n-.5)*2.2)); e=mix(e,hot,vein*in_*.40);
    vec3 light=e*dens*1.05+mix(lime,hot,clamp(core*.9,0.,1.))*core*.46*uHeat*(.55+uForm*.45); light*=1.+uPull*3.2;
    float ab=dens*.34+lane*2.1; col+=T*light*dt/(1.+uBoom*3.); T*=exp(-ab*dt); if(T<.02)break;
  }
  gl_FragColor=vec4(min(col,vec3(30.)),1.-T);
}` })); gas.frustumCulled = false;
  /* Each frame sees the gas from a hair to the side and at other depths. Laid over what came before, moved to where it is now, they add up to a clean, sharp picture. */
  const size = new Vector2(4, 4), sumU = { uNow: { value: rt.texture }, uPast: { value: past[0].texture }, uSize: { value: size }, uGrid: gasU.uGrid, uOff: { value: new Vector2() }, uWas: { value: new Matrix4() }, uEye: gasU.uEye, uRot: gasU.uRot, uLens: gasU.uLens, uFresh: { value: 1 } };
  const sum = new Mesh(tri, new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, uniforms: sumU, vertexShader: "varying vec2 vQ; void main(){ vQ=position.xy; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: `precision highp float; varying vec2 vQ; uniform sampler2D uNow,uPast; uniform vec2 uSize,uGrid,uOff,uLens; uniform mat4 uWas; uniform vec3 uEye; uniform mat3 uRot; uniform float uFresh; ${SHARP}
void main(){
  vec2 p=(vQ*.5+.5)*uGrid-uOff, d=fract(p)-.5; ivec2 at=ivec2(floor(p)), top=ivec2(uGrid)-1; at=clamp(at,ivec2(0),top); vec4 now=texelFetch(uNow,at,0), m=vec4(0.), q=vec4(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 c=texelFetch(uNow,clamp(at+ivec2(x,y),ivec2(0),top),0); m+=c; q+=c*c; } m/=9.; q=sqrt(max(q/9.-m*m,0.));
  vec3 rd=uRot*vec3(vQ*uLens,-1.); float t=-uEye.z/rd.z; if(!(t>0.&&t<80.))t=20.; vec4 w=uWas*vec4(uEye+rd*t,1.); vec2 uv=w.xy/w.w*.5+.5;
  float k=uFresh; if(w.w<=0.||uv!=clamp(uv,0.,1.))k=1.;
  float wide=mix(2.6,1.2,smoothstep(.1,.4,k)); vec4 old=clamp(sharp(uPast,uv,uSize),m-q*wide-.002,m+q*wide+.002); if(k<1.)k*=mix(1.9*exp(-dot(d,d)*5.),1.,smoothstep(.2,.5,k)); else now=m; // a pixel trusts the samples that land on it
  gl_FragColor=max(mix(old,now,k),0.);
}` })); sum.frustumCulled = false; const adder = new Scene(); adder.add(sum); let turn = 0, fresh = true, show = 0;
  const lab = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1); lab.add(gas);
  const sheet = new Mesh(tri, new ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { t: { value: rt.texture }, uSize: { value: size } }, vertexShader: "varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }", fragmentShader: `precision highp float; uniform sampler2D t; uniform vec2 uSize; varying vec2 vUv; ${SHARP} void main(){ gl_FragColor=sharp(t,vUv,uSize); }` })); sheet.frustumCulled = false; sheet.renderOrder = -4; group.add(sheet);

  /* ---------- The stars that hold the shape. Every one of them is on its way round. ---------- */
  const N = small ? 42000 : 150000, g = new BufferGeometry(), A = new Float32Array(N * 4), B = new Float32Array(N * 4), r = rng("stars"), gauss = () => (r() + r() + r() + r() - 2) * .87;
  for (let i = 0; i < N; i++) { const k = r(), part = k < .60 ? 0 : k < .80 ? 1 : k < .985 ? 2 : 3, spread = r() < .14 ? 2.1 : 1; A.set([part, r(), part === 3 ? gauss() : gauss() * .74 * spread, gauss() * .62 * spread], i * 4); B.set([r(), r(), r(), r() < (small ? .0008 : .0005) ? .6 + r() * .4 : Math.pow(r(), 9) * .5], i * 4); }
  g.setAttribute("position", new BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute("aA", new BufferAttribute(A, 4)); g.setAttribute("aB", new BufferAttribute(B, 4));
  const px = { value: 1 }, starry = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: AdditiveBlending, uniforms: { ...u, uPx: px },
    vertexShader: `attribute vec4 aA,aB; uniform float uTime,uForm,uPull,uBoom,uPx,uHeat,uShow; varying vec3 vC; varying float vA,vBig;
void main(){
  float u=aA.y, sp=.35+aB.x*.9, fade=1.; vec3 p;
  if(aA.x<.5){ float s=fract(u-uTime*.0125*sp); float a=mix(1.80,6.04,s); fade=smoothstep(0.,.03,s)*smoothstep(1.,.97,s); float rr=3.79+aA.z*(1.+.12*sin(a*5.+uTime*.3)); p=vec3(cos(a)*rr,sin(a)*rr,aA.w); }
  else if(aA.x<1.5){ float s=fract(u+uTime*.034*sp); vec2 c=mix(vec2(-1.0),vec2(4.1),s); fade=smoothstep(0.,.08,s)*smoothstep(1.,.93,s); p=vec3(c+vec2(-.7071,.7071)*aA.z*.92,aA.w); }
  else if(aA.x<2.5){ float s=fract(u+uTime*.022*sp); float side=step(.5,aB.y); float l=mix(4.55,.72,s); fade=smoothstep(0.,.05,s)*smoothstep(1.,.93,s); vec2 c=side>.5?vec2(l,3.95+aA.z*.72):vec2(3.95+aA.z*.72,l); p=vec3(c,aA.w); }
  else { float a=u*6.2832+uTime*.03*sp; float rr=5.4+aB.y*5.; p=vec3(cos(a)*rr,sin(a)*rr*.94,aA.z*2.4); fade=.5; }
  // A slow swell runs through the whole thing, so nothing is ever still.
  p.z+=sin(p.x*.7+uTime*.5)*.16+cos(p.y*.6-uTime*.4)*.16; p.xy+=vec2(sin(uTime*.6+aB.z*40.),cos(uTime*.5+aB.x*40.))*.045;
  // First light: out of one point, round, and into place.
  float k=clamp(uForm*1.55-aB.y*.55,0.,1.); k=1.-pow(1.-k,3.); float sw=(1.-k)*(5.+aB.x*5.); vec3 b=p; b.xy=mat2(cos(sw),sin(sw),-sin(sw),cos(sw))*b.xy; b*=mix(1.+sin(k*3.1416)*1.9*aB.z,1.,k)*smoothstep(0.,.28,k); b+=(aB.xyz-.5)*sin(k*3.1416)*9.; p=mix(b,p,k*k);
  float rad=length(p.xy); float tw=uPull*(2.6*exp(-rad*.16)); p.xy=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*p.xy; p*=1.-uPull*(.20+.32*aB.x);
  vec3 dir=normalize(p+(aB.xyz-.5)*2.5+vec3(0.,0.,.6)); p+=dir*uBoom*(7.+60.*aB.x*aB.x); p.xy+=normalize(p.xy+1e-4)*uBoom*7.;
  vec4 v=modelViewMatrix*vec4(p,1.); float z=max(.6,-v.z); gl_Position=projectionMatrix*v; float blur=clamp((4.5-z)*.25,0.,1.);
  vBig=step(.55,aB.w); float size=(4.+9.*aB.z*aB.z+34.*aB.w+vBig*300.*aB.w); gl_PointSize=clamp(uPx*size*(1.+uBoom*.8)*1.35/z*3.1*(1.+blur*3.),1.,uPx*190.);
  float twk=.72+.28*sin(uTime*(1.2+aB.x*4.)+aB.y*90.); float mid=1.-smoothstep(0.,.75,abs(aA.z)); vA=fade*twk*uShow*(.12+.24*mid+aB.w*.8+vBig*.5)*(1.+uPull*1.8)*smoothstep(0.,.12,uForm)/(1.+blur*9.)*mix(.8,1.15,uHeat*.5);
  vec3 lime=vec3(.55,1.,.05), mint=vec3(.12,.95,.48), white=vec3(1.,1.,.90), ice=vec3(.50,.85,1.); vC=aB.x<.46?lime:aB.x<.70?mint:aB.x<.92?white:ice; vC=mix(vC,white,mid*.35+vBig*.5);
}`,
    fragmentShader: `precision highp float; varying vec3 vC; varying float vA,vBig; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; if(d>1.)discard; float a=exp(-d*d*15.)*1.25+exp(-d*5.)*.22*(1.-d);
  // The brightest ones flare, the way they do through a big mirror.
  if(vBig>.5){ q=mat2(.966,.259,-.259,.966)*q; vec2 s=abs(q); a=exp(-d*d*150.)*3.+exp(-d*13.)*.6; a+=(exp(-s.y*150.)*exp(-s.x*9.)+exp(-s.x*150.)*exp(-s.y*9.))*.95*(1.-d); vec2 e=abs(mat2(.7071,.7071,-.7071,.7071)*q); a+=(exp(-e.y*190.)*exp(-e.x*17.)+exp(-e.x*190.)*exp(-e.y*17.))*.35*(1.-d); } gl_FragColor=vec4(vC*a*vA,1.); }` })); starry.frustumCulled = false; starry.renderOrder = -2; group.add(starry);

  /* ---------- Everything behind it ---------- */
  const deep = new Group(), sky = new Mesh(new SphereGeometry(600, 40, 28), new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { ...u, uNoise: noise }, vertexShader: "varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `precision highp float; precision highp sampler3D; varying vec3 vD; uniform sampler3D uNoise; uniform float uTime,uPull,uShow; ${SPACE}
void main(){ vec3 d=normalize(vD); float s=uTime*.004; mat2 R=mat2(cos(s),sin(s),-sin(s),cos(s)); d.xz=R*d.xz; vec3 band=normalize(vec3(.45,.86,.22)); float m=dot(d,band);
  float a=texture(uNoise,d*.34).r, b=texture(uNoise,d*.95+a*.3).r, c=texture(uNoise,d*2.6+b*.2).r; float milky=exp(-m*m*7.)*(.35+.9*a);
  vec3 col=vec3(.0004,.0008,.0011)+mix(vec3(.002,.020,.021),vec3(.013,.070,.016),b)*pow(a*.55+b*.5,5.)*.8+vec3(.026,.078,.052)*milky*pow(b*.7+c*.45,3.6)*1.1+vec3(.010,.012,.045)*pow(1.-a,3.)*b*.9; col*=1.-smoothstep(.52,.75,b*.55+c*.5)*milky*.85;
  col+=stars(d,70.,.030,.16,uTime)*2.6+stars(d,150.,.045+milky*.09,.20,uTime)*2.1+stars(d,290.,.06+milky*.22,.28,uTime)*1.5; gl_FragColor=vec4(col*(1.+uPull*.5),1.); }` })); sky.renderOrder = -12; deep.add(sky);
  /* Whole other galaxies, small and far */
  const G = small ? 14 : 30, gg = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1); gg.index = quad.index; gg.setAttribute("position", quad.attributes.position!); gg.setAttribute("uv", quad.attributes.uv!); const ga = new Float32Array(G * 4), gb = new Float32Array(G * 4); for (let i = 0; i < G; i++) { const t = r() * 6.283, y = (r() - .5) * 1.1; ga.set([Math.cos(t) * 400, y * 330, Math.sin(t) * 400, 7 + 34 * Math.pow(r(), 3.4)], i * 4); gb.set([r(), r(), r(), r()], i * 4); } gg.setAttribute("aA", new InstancedBufferAttribute(ga, 4)); gg.setAttribute("aB", new InstancedBufferAttribute(gb, 4)); gg.instanceCount = G;
  const others = new Mesh(gg, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uTime: u.uTime }, vertexShader: "attribute vec4 aA,aB; varying vec2 vQ; varying vec4 vB; void main(){ vQ=position.xy*2.; vB=aB; vec4 v=modelViewMatrix*vec4(aA.xyz,1.); float t=aB.x*6.283; vec2 q=position.xy; q.y*=mix(.22,.95,aB.y); q=mat2(cos(t),sin(t),-sin(t),cos(t))*q; v.xy+=q*aA.w; gl_Position=projectionMatrix*v; }", fragmentShader: "precision highp float; varying vec2 vQ; varying vec4 vB; uniform float uTime; void main(){ float r=length(vQ),a=atan(vQ.y,vQ.x); if(r>1.)discard; float arm=.5+.5*cos(a*2.-log(r+.03)*(4.+vB.z*3.)*2.+uTime*.03*(vB.w>.5?1.:-1.)); float d=exp(-r*4.2)*(.18+.95*arm*arm)*(1.-r)+exp(-r*r*120.)*1.6; vec3 c=mix(vec3(.55,1.,.55),mix(vec3(.75,.9,1.),vec3(1.,.9,.7),vB.w),vB.z); gl_FragColor=vec4(c*d*.55,1.); }" })); others.frustumCulled = false; others.renderOrder = -10; deep.add(others);
  /* A world underneath, for scale: night side, thin green air, cities */
  const planet = new Group(), R = 74, ball = new Mesh(new SphereGeometry(R, 128, 96), new ShaderMaterial({ uniforms: { ...u, uNoise: noise }, vertexShader: "varying vec3 vN,vW; void main(){ vN=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `precision highp float; precision highp sampler3D; varying vec3 vN,vW; uniform sampler3D uNoise; uniform float uTime,uPull,uHeat;
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
// Single lamps, each about a pixel wide; where they would be smaller than that, the even glow they add up to.
float lamps(vec3 d,float cells,float odds,float px){ vec3 q=d*cells,id=floor(q),f=fract(q)-.5; float h=h31(id),w=px*cells,r=max(.16,w*.85); vec3 o=(vec3(h31(id+7.1),h31(id+3.7),h31(id+9.3))-.5)*.66; float one=step(1.-odds,h)*(.3+2.*pow(fract(h*313.),4.))*pow(smoothstep(r,0.,length(f-o)),2.)*min(1.,.0256/(r*r)*1.6); return mix(one,odds*.003,smoothstep(.35,.8,w)); }
void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vW),q=n; float s=uTime*.0045; q.yz=mat2(cos(s),sin(s),-sin(s),cos(s))*q.yz; float a=texture(uNoise,q*.9).r,b=texture(uNoise,q*2.7+a*.2).r,c=texture(uNoise,q*8.3).r,e=texture(uNoise,q*23.).r; float land=smoothstep(.47,.55,a*.6+b*.42); float cloud=smoothstep(.50,.78,texture(uNoise,q*1.9+vec3(uTime*.0012)).r*.6+b*.25+c*.22);
  float up=max(dot(n,normalize(vec3(0.,1.,.12))),0.); float glow=pow(up,60.)*.9+pow(up,14.)*.20; vec3 lime=vec3(.42,1.,.10); vec3 col=vec3(.0012,.0028,.0030)+mix(vec3(.004,.014,.013),vec3(.010,.020,.008),land)*glow*(1.+uPull*4.)*.50;
  float town=smoothstep(.47,.66,c*.55+b*.5)*land; float px=length(fwidth(q)); col+=mix(vec3(1.,.74,.36),lime*.8,smoothstep(.46,.62,c)*.7)*town*(lamps(q,430.,.25+.6*town,px)*17.+lamps(q,1000.,.15+.8*town*e,px)*9.)*(.25+.75*town)*(1.-cloud); col+=cloud*glow*vec3(.012,.034,.022)*(1.+uPull*4.); float f=pow(1.-max(dot(n,v),0.),4.5); f=f*f*f; col+=lime*f*(.02+glow*1.5)*(1.+uPull*1.5); gl_FragColor=vec4(col,1.); }` }));
  const air = new Mesh(new SphereGeometry(R * 1.035, 128, 96), new ShaderMaterial({ side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: u, vertexShader: "varying vec3 vN,vW; void main(){ vN=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: "precision highp float; varying vec3 vN,vW; uniform float uPull; void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vW); float k=clamp(-dot(n,v)*3.9,0.,1.); float up=max(dot(n,vec3(0.,1.,0.)),0.); gl_FragColor=vec4((vec3(.10,.62,.16)*pow(k,2.6)+vec3(.75,1.,.55)*pow(k,9.)*.55)*(.05+pow(up,22.)*1.15)*(1.+uPull),1.); }" })); planet.add(ball, air); deep.add(planet); group.add(deep);
  /* Rocks drifting past the lens */
  const K = small ? 60 : 170, rg = new InstancedBufferGeometry(), rock = new IcosahedronGeometry(1, 4), rp = rock.attributes.position!; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), m = 1 + .20 * Math.sin(x * 2.9 + y * 1.7) * Math.cos(z * 2.3) + .055 * Math.sin(y * 7 + z * 5) * Math.cos(x * 6) - .05 * Math.max(0, Math.sin(x * 9 + 2) * Math.sin(y * 8) * Math.sin(z * 9)); rp.setXYZ(i, x * m, y * m * .8, z * m); } rock.computeVertexNormals(); rg.setAttribute("position", rp); rg.setAttribute("normal", rock.attributes.normal!); const ra = new Float32Array(K * 4), rb = new Float32Array(K * 4); for (let i = 0; i < K; i++) { const a = r() * 6.283, q = 7 + r() * 9; ra.set([a, q, (r() - .5) * 2.6, .014 + .075 * Math.pow(r(), 4)], i * 4); rb.set([r(), r(), r(), r()], i * 4); } rg.setAttribute("aA", new InstancedBufferAttribute(ra, 4)); rg.setAttribute("aB", new InstancedBufferAttribute(rb, 4)); rg.instanceCount = K;
  const rocks = new Mesh(rg, new ShaderMaterial({ transparent: true, depthWrite: true, uniforms: u, vertexShader: "attribute vec4 aA,aB; uniform float uTime,uBoom,uPull; varying vec3 vN,vP; void main(){ float a=aA.x+uTime*(.010+.022*aB.x); vec3 c=vec3(cos(a)*aA.y,aA.z+sin(a*2.+aB.y*9.)*.9,sin(a)*aA.y); c.y+=c.x*.24; c*=1.+uBoom*(1.+aB.z*3.)-uPull*.12; float s=uTime*(.15+aB.w*.5)+aB.y*20.; vec3 q=position*aA.w*mix(1.,.45,smoothstep(0.,9.,c.z)); vec3 n=normal; mat2 m=mat2(cos(s),sin(s),-sin(s),cos(s)); q.xy=m*q.xy; n.xy=m*n.xy; q.yz=m*q.yz; n.yz=m*n.yz; vP=c+q; vN=n; gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.); }", fragmentShader: "precision highp float; varying vec3 vN,vP; uniform float uPull; void main(){ vec3 n=normalize(vN),l=normalize(-vP); float d=max(dot(n,l),0.); vec3 c=vec3(.0025,.0035,.0035)+vec3(.30,.55,.10)*d*9./(4.+dot(vP,vP)*.10)*(1.+uPull*2.)*.42+vec3(.3,.42,.5)*pow(max(dot(n,normalize(vec3(-.6,.7,.4))),0.),2.)*.028; gl_FragColor=vec4(c,1.); }" })); rocks.frustumCulled = false; rocks.renderOrder = -3; group.add(rocks);
  /* Something streaks by every few seconds */
  const lg = new BufferGeometry(), L = 5; { const v: number[] = [], e: number[] = []; for (let i = 0; i < L; i++) for (const [x, y] of [[0, -1], [1, 0], [0, 1]] as const) { v.push(x, y, 0); e.push(i / L, x); } lg.setAttribute("position", new BufferAttribute(new Float32Array(v), 3)); lg.setAttribute("aE", new BufferAttribute(new Float32Array(e), 2)); }
  const falling = new Mesh(lg, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: u, vertexShader: "attribute vec2 aE; uniform float uTime; varying float vK,vL; float h(float n){ return fract(sin(n*127.1)*43758.5); } void main(){ float per=9.+h(aE.x+3.)*9., t=uTime/per+aE.x*1.37, id=floor(t)+aE.x*77.; float k=fract(t)*per/1.5; vL=step(k,1.)*sin(clamp(k,0.,1.)*3.1416); vec3 a=vec3((h(id)-.5)*110.,18.+h(id+1.)*30.,-70.-h(id+2.)*50.); vec3 d=normalize(vec3(h(id+4.)>.5?1.:-1.,-.35-h(id+5.)*.4,.1)); vec3 s=normalize(cross(d,vec3(0.,0.,1.))); vec3 p=a+d*k*62.-d*(1.-position.x)*17.+s*position.y*.11; vK=position.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }", fragmentShader: "precision mediump float; varying float vK,vL; void main(){ gl_FragColor=vec4(vec3(.8,1.,.75)*pow(vK,3.)*vL*3.,1.); }" })); falling.frustumCulled = false; falling.renderOrder = -6; deep.add(falling);

  const inv = new Matrix4(); let boom = 0, pull = 0, form = 1;
  return { group, deep, planet, radius: R, u, px, starry, rocks,
    size(w: number, h: number, work: number) {
      // Marched small, gathered up to twice as sharp each way.
      const fit = (v: Vector2, px: number, most: number) => { const k = Math.min(most, Math.sqrt(px / (w * h))); return v.set(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); }, grid = fit(gasU.uGrid.value, (small ? 1.5e5 : 3.2e5) * work, .42); fit(size, Math.min((small ? 6e5 : 1.3e6), grid.x * grid.y * 4.1), .85);
      rt.setSize(grid.x, grid.y); for (const t of past) t.setSize(size.x, size.y); fresh = true;
      gasU.uSteps.value = Math.round((small ? 14 : 16) + 8 * work); g.setDrawRange(0, Math.round(N * (.4 + .6 * work)));
    },
    /** Marches the gas into its own small picture. Call before the main render. */
    march(renderer: WebGLRenderer, cam: PerspectiveCamera) { if (u.uShow.value < .004) { sheet.visible = false; return; } sheet.visible = true; cam.updateMatrixWorld(); group.updateMatrixWorld(); inv.copy(group.matrixWorld).invert(); gasU.uEye.value.copy(cam.position).applyMatrix4(inv); gasU.uRot.value.setFromMatrix4(inv.multiply(cam.matrixWorld)); const t = Math.tan(cam.fov * Math.PI / 360); gasU.uLens.value.set(t * cam.aspect, t); const was = renderer.getRenderTarget(); // After a change of size it gathers a few at once, so nobody sees it start from grain.
      for (let pass = fresh ? 4 : 1, n = 1; pass--; n++) { const i = ++show % 16 + 1; gasU.uFrame.value = show % 64; sumU.uOff.value.set(halton(i, 2), halton(i, 3)); gasU.uJit.value.copy(sumU.uOff.value).multiplyScalar(2).divide(gasU.uGrid.value);
      renderer.setRenderTarget(rt); renderer.render(lab, flat);
      // Gas that is being thrown about leaves no trail.
      const rush = Math.min(1, Math.abs(u.uBoom.value - boom) * 40 + Math.abs(u.uPull.value - pull) * 12 + Math.abs(u.uForm.value - form) * 30); boom = u.uBoom.value; pull = u.uPull.value; form = u.uForm.value;
      const next = past[turn ^= 1]!; sumU.uPast.value = past[turn ^ 1]!.texture; sumU.uFresh.value = fresh ? 1 / n : .1 + .4 * rush; renderer.setRenderTarget(next); renderer.render(adder, flat); renderer.setRenderTarget(was); sheet.material.uniforms.t!.value = next.texture;
      sumU.uWas.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(group.matrixWorld); } fresh = false; } };
}
