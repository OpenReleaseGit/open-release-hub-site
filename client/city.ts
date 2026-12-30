import { BoxGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { rng, trace } from "./stage.ts";
/** A night city. From the street it's a canyon of windows; from the air its rooftops spell something. */
export function makeCity(side = 170) {
  const group = new Group(), n = side * side, g = new InstancedBufferGeometry(), box = new BoxGeometry(1, 1, 1); box.translate(0, .5, 0); g.index = box.index; g.setAttribute("position", box.attributes.position!); g.setAttribute("normal", box.attributes.normal!); g.instanceCount = n;
  const at = new Float32Array(n * 4), hi = new InstancedBufferAttribute(new Float32Array(n * 2), 2), r = rng("city"), base = new Float32Array(n);
  const u = { uTime: { value: 0 }, uGrow: { value: 0 }, uFade: { value: 1 }, uLit: { value: 0 }, uFrom: { value: new Vector3() } };
  for (let i = 0; i < n; i++) {
    const x = i % side - (side - 1) / 2, z = Math.floor(i / side) - (side - 1) / 2, d = Math.hypot(x * .8, z), block = Math.floor(x / 5) % 7 === 0 || Math.floor(z / 6) % 6 === 0;
    const far = Math.min(1, Math.max(0, (Math.abs(z) - 34) / 22)), avenue = Math.abs(x) < 2.1 && z > 30;
    base[i] = avenue ? 0 : .25 + r() * 1.1 + far * (block ? 1.5 : 1) * (2 + 13 * Math.pow(r(), 2.6)) + (d > 74 ? r() * 5 : 0); at.set([x, z, r(), .7 + r() * .22], i * 4);
  }
  g.setAttribute("aAt", new InstancedBufferAttribute(at, 4)); g.setAttribute("aHi", hi);
  const FOG = "vec3 fogc = vec3(.0035,.0055,.0065); float fogged(float d){ return 1.-exp(-d*d*.000060); }";
  const towers = new Mesh(g, new ShaderMaterial({ uniforms: u, vertexShader: `attribute vec4 aAt; attribute vec2 aHi; uniform float uGrow; uniform vec3 uFrom; varying vec3 vW; varying vec3 vN; varying vec4 vI; varying float vH;
void main(){ float d=distance(aAt.xy,uFrom.xz); float k=clamp(uGrow*2.6-d*.011-aAt.z*.35,0.,1.); k=1.-pow(1.-k,3.); float h=aHi.x*k+.02; float wd=aAt.w*step(.01,aHi.x); vec3 q=vec3(position.x*wd,position.y*h,position.z*wd)+vec3(aAt.x,0.,aAt.y); vec4 w=modelMatrix*vec4(q,1.); vW=q; vN=normal; vI=vec4(aAt.z,aHi.y,aAt.xy); vH=h; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `precision highp float; varying vec3 vW; varying vec3 vN; varying vec4 vI; varying float vH; uniform float uTime,uFade,uLit; ${FOG}
float hash(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.54); }
void main(){
  vec3 lime=vec3(.60,1.,.01), c=vec3(.006,.007,.008); float d=distance(cameraPosition,vW);
  if(vN.y>.5){ vec2 q=abs(vW.xz-vI.zw); float edge=smoothstep(.27,.36,max(q.x,q.y)); float on=vI.y*uLit; c+=lime*(edge*.06)+vec3(.006); c=mix(c,lime*(1.55+edge*1.5)*(.75+.35*sin(uTime*2.+vI.x*40.)*vI.x),on); }
  else { float u=abs(vN.x)>.5?vW.z-vI.w:vW.x-vI.z; vec2 g=vec2(u*6.5,vW.y*4.2); vec2 id=floor(g); vec2 f=fract(g); float win=step(.18,f.x)*step(f.x,.82)*step(.25,f.y)*step(f.y,.75); float s=hash(vec3(id,vI.x*99.+vN.x*3.+vN.z)); float lit=step(.70,s)*step(vW.y,vH-.15);
    vec3 tint=s>.955?lime*2.6:mix(vec3(.95,.88,.66),vec3(.62,.80,.85),fract(s*37.)); float soft=1.-smoothstep(40.,150.,d); c+=mix(tint*.035*step(vW.y,vH),tint*win*lit*(.45+1.5*fract(s*91.)),soft);
    c+=lime*exp(-max(vW.y,0.)*2.6)*.16; c+=lime*vI.y*uLit*smoothstep(vH-1.6,vH,vW.y)*1.1; }
  c=mix(clamp(c,0.,6.),fogc,fogged(d)); gl_FragColor=vec4(c*uFade,1.);
}` })); towers.frustumCulled = false;
  const ground = new Mesh(new PlaneGeometry(700, 700), new ShaderMaterial({ uniforms: u, vertexShader: "varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: `precision highp float; varying vec3 vW; uniform float uTime,uFade,uGrow; ${FOG}
float h(float n){ return fract(sin(n*91.7)*4373.1); }
// Traffic: beads of light running down every street.
float run(float lane,float along){ float s=h(lane)-.5; float v=(6.+h(lane+7.)*20.)*sign(s); float x=fract((along+uTime*v)*.024+h(lane+3.)); return pow(x,s>0.?14.:14.)*step(.45,h(lane+11.)); }
void main(){ vec2 q=vW.xz+.5*0.; float d=distance(cameraPosition,vW); vec3 lime=vec3(.60,1.,.01); vec2 l=floor(q+.5), f=abs(fract(q+.5)-.5)*2.; vec2 st=smoothstep(.72,1.,1.-abs(1.-f)); vec2 near=1.-smoothstep(0.,.16,abs(fract(q)-.5));
  float a=run(floor(q.x),q.y)*near.x+run(floor(q.y)+500.,q.x)*near.y; float av=step(abs(q.x),2.1)*step(30.,q.y); float beads=pow(fract(q.y*.045+uTime*.9+step(0.,q.x)*.5),20.)*(1.-smoothstep(0.,.10,abs(abs(q.x)-.9)))*av;
  vec3 c=vec3(.004,.005,.004)+lime*a*2.2+mix(lime,vec3(1.),step(0.,q.x)*.7)*beads*5.+lime*av*(.03+.35*(1.-smoothstep(0.,.06,abs(abs(q.x)-2.05))));
  c=mix(clamp(c,0.,6.),fogc,fogged(d)); gl_FragColor=vec4(c*uFade,1.); }` })); ground.rotation.x = -Math.PI / 2; group.add(ground, towers);
  /** Raise the letters. Returns the rooftops, for anything that wants to lift off from them. */
  function say(lines: string[], wide: number) {
    const W = Math.round(wide), H = Math.min(side - 40, Math.round(wide * 1.1)), k = 3, d = trace((c, w, h) => { let s = 100; c.font = `700 ${s}px Inter`; c.letterSpacing = "-0.02em"; s = Math.min(s * w / Math.max(...lines.map(l => c.measureText(l).width)), h / lines.length / .95); c.font = `700 ${s}px Inter`; c.textAlign = "center"; c.fillStyle = "#fff"; lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * s * .93 + s * .34)); }, W * k, H * k), roofs: number[] = [];
    for (let i = 0; i < n; i++) { const x = at[i * 4]!, z = at[i * 4 + 1]!, cx = Math.floor((x + W / 2) * k + k / 2), cy = Math.floor((z + H / 2) * k + k / 2), on = cx >= 0 && cy >= 0 && cx < W * k && cy < H * k && d[(cy * W * k + cx) * 4 + 3]! > 120; hi.array[i * 2] = on ? 5.2 + at[i * 4 + 2]! * .8 : base[i]!; hi.array[i * 2 + 1] = on ? 1 : 0; if (on) roofs.push(x, hi.array[i * 2]!, z); }
    hi.needsUpdate = true; return roofs;
  }
  return { group, u, say };
}
