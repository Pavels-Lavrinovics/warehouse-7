// Body-camera look: bloom, auto exposure, lens, motion blur, tone mapping, grain
import * as THREE from 'three';
import { IMAGE } from '../config.js';
import { tNoise, U } from './uniforms.js';
import { RANGE } from './shaders.js';

const f = (x) => x.toFixed(4); // a GLSL float
const VQ = `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
export class Post {
  constructor(r) {
    this.r = r;
    this.scene = new THREE.Scene();
    this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.q = new THREE.Mesh(g);
    this.q.frustumCulled = false;
    this.scene.add(this.q);
    const M = (fs, u) =>
      new THREE.ShaderMaterial({
        vertexShader: VQ,
        fragmentShader: `varying vec2 vUv;\n` + fs,
        uniforms: u,
        depthTest: false,
        depthWrite: false,
      });
    this.down = M(
      RANGE +
        `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; return first>.5?min(unpack(c),vec3(14.)):c; } void main(){ gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.1875,1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 }, tExp: U.tExp },
    );
    this.up = M(
      `uniform sampler2D t, b; uniform vec2 px; void main(){ vec3 s=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*.7854; s+=texture2D(t,vUv+vec2(cos(a),sin(a))*px*1.4).rgb; } gl_FragColor=vec4(mix(texture2D(b,vUv).rgb,s/8.,.62),1.); }`,
      { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } },
    );
    this.lum = M(
      `uniform sampler2D t, p; uniform float k; void main(){ float s=0.,w=0.; for(int i=0;i<8;i++)for(int j=0;j<8;j++){ vec2 u=(vec2(i,j)+.5)/8.; float g=exp(-3.*dot(u-.5,u-.5)); s+=g*log(max(dot(texture2D(t,u).rgb,vec3(.3,.55,.15)),.004)); w+=g; } s=s/w; float o=texture2D(p,vec2(.5)).r; gl_FragColor=vec4(o==0.?s:mix(o,s,s>o?min(1.,k*1.8):k)); }`,
      { t: { value: null }, p: { value: null }, k: { value: 1 } },
    );
    this.fin = M(
      RANGE +
        /* glsl */ `
uniform sampler2D tC, tB, tH, tE, tNoise; uniform vec2 px, asp, vel; uniform float time, roll, ev, flash, hurt, glitch, dead;
vec2 lens(vec2 u, float k){ vec2 p=(u-.5)*asp; float r=dot(p,p), m=dot(asp,asp)*.25; return p*(1.+k*r)/(1.+k*m)/asp+.5; }
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
vec3 tone(vec3 x){ x*=1.05; vec3 y=1.-exp(-x*1.25); return mix(y,min(x,1.),.18); }
void main(){
  vec2 u=vUv; float ln=floor(u.y*70.); if(glitch>.01){ float g=h1(vec2(ln,floor(time*24.))); u.x+=(g-.5)*step(1.-glitch*.35,g)*.09*glitch; }
  vec2 a=lens(u,.27); vec3 e0=texture2D(tC,a).rgb; float mask=texture2D(tC,a).a;
  // motion blur from camera rotation, the weapon barely blurs
  vec2 v=(vel+vec2(-(u.y-.5),(u.x-.5))*roll)*mask; vec3 c=vec3(0.); float w=0.; float j=h1(gl_FragCoord.xy+time*60.)-.5;
  float still=1.-smoothstep(4.,16.,length(v/px));
  if(dot(v,v)>1e-7){ for(int i=0;i<7;i++){ float f=(float(i)+j)/6.-.5; vec4 s=texture2D(tC,a+v*f); float g=mix(.12,1.,s.a); c+=min(mix(unpack(s.rgb),s.rgb,still),vec3(14.))*g; w+=g; } c/=w; } else c=min(e0,vec3(14.));
  float ex=expo(tE)*ev;
  // the edge of the lens splits light into a spectrum; fast turns blur it away
  vec2 ca=(a-.5)*dot(a-.5,a-.5)*${f(IMAGE.prism)}; float edge=smoothstep(1.,4.,length(ca/px));
  float rim=length((u-.5)*asp)/(length(asp)*.5); // 0 in the centre, 1 in the corners
  float soft=${f(IMAGE.blur)}*smoothstep(.35,.95,length((a-.5)*asp))*(1.+1.5*smoothstep(.75,1.,rim)); // out of focus, as a share of the picture height
  if(length(ca/px)>.3){ vec3 sp=vec3(0.), sw=vec3(0.), lim=vec3(mix(14.,2.5/ex,edge)); // the limit keeps the colours of very bright windows
    for(int i=0;i<12;i++){ float t=(float(i)+j+.5)/12.; vec3 k=clamp(1.5-abs(4.*t-vec3(3.,2.,1.)),0.,1.); float an=(float(i)+j)*2.4; vec2 o=vec2(cos(an),sin(an))*sqrt(fract(float(i)*.618+.3))*soft/asp;
      sp+=k*min(texture2D(tC,a+ca*(t*2.-1.)+o).rgb,lim); sw+=k; }
    c=mix(c,sp/sw,still); }
  // the over-sharpening typical of a cheap camera
  vec3 bl=(texture2D(tC,a+px*vec2(1.3,0.)).rgb+texture2D(tC,a-px*vec2(1.3,0.)).rgb+texture2D(tC,a+px*vec2(0.,1.3)).rgb+texture2D(tC,a-px*vec2(0.,1.3)).rgb)*.25;
  c=max(c+clamp(e0-bl,-c*.5,c*.5+.05)*${f(IMAGE.sharpen)}*(1.-edge),0.);
  vec3 bloom=texture2D(tB,a).rgb; 
  vec3 halo=${f(IMAGE.glow)}*max(bloom-.3/ex,0.); // spreads from bright windows, leaves the rest of the picture clear
  c=mix(c,bloom,${f(IMAGE.bloom)})+halo; c*=ex; vec2 q=(vUv-.5)*asp; c*=mix(1.,.36,smoothstep(.25,1.05,dot(q,q)*1.15));
  // the round lens housing covers only the corners; it is out of focus and red light bends furthest past its edge
  vec3 hole=1.-smoothstep(vec3(0.),vec3(1.),(rim-1.+${f(IMAGE.corner)}*vec3(.75,.93,1.1))/${f(IMAGE.corner * 0.75 + 1e-4)}); hole*=hole; c*=hole;
  c*=1.+flash*smoothstep(.0,.12,abs(fract(vUv.y*.8+time*17.)-.35))*.3;
  vec3 y=tone(c); vec3 hc=tone((mix(texture2D(tH,a).rgb,bloom,${f(IMAGE.bloom)})+halo)*ex*hole); const vec3 W=vec3(.299,.587,.114);
  y=max(mix(y,vec3(dot(y,W))+hc-dot(hc,W),.5*(1.-edge*still)),0.);           // chroma at a lower resolution, as in compressed video
  float l=dot(y,W); y=mix(vec3(l),y,${f(IMAGE.color)}); y*=mix(vec3(1.),vec3(.86,.99,1.14),${f(IMAGE.cool)}*(1.-smoothstep(.45,.95,l)));
  // deeper shadows, but not in dark rooms, where the player still has to see. The exposure is at its limit
  // almost everywhere, so look at the brightness itself: the halls are above -3.1, the office is below -3.9
  float dark=smoothstep(3.4,5.,-texture2D(tE,vec2(.5)).r), li=${f(IMAGE.light)}+${f(IMAGE.dark)}*dark, sh=l*li;
  y*=mix(li*sh/(sh+${f(IMAGE.shadow)}*(1.-dark)+1e-5),1.,smoothstep(.3,.9,l));
  y=y*.965+vec3(.010,.013,.013)*${f(IMAGE.black)};
  y=mix(y,y*y*(3.-2.*y),.5); y=pow(max(y,0.),vec3(1./2.2));
  float gn=texture2D(tNoise,gl_FragCoord.xy/256.+vec2(h1(vec2(time,1.)),h1(vec2(1.,time)))).a-.5; float g2=h1(gl_FragCoord.xy+fract(time)*91.)-.5;
  y+=(gn*.066+g2*.026)*${f(IMAGE.grain)}*mix(1.25,.25,smoothstep(.1,.9,l))*clamp(.7+ex*.25,.7,1.7);
  vec2 bk=floor(gl_FragCoord.xy/8.); y+=(h1(bk+floor(time*8.))-.5)*.012;
  y=mix(y,y*vec3(1.1,.45,.4),hurt*smoothstep(.12,.75,dot(q,q))); y*=1.-dead; y+=glitch*(h1(vec2(ln,time))-.5)*.12;
  gl_FragColor=vec4(y,1.); }`,
      {
        tC: { value: null },
        tB: { value: null },
        tH: { value: null },
        tE: { value: null },
        tExp: U.tExp,
        tNoise: { value: tNoise },
        px: { value: new THREE.Vector2() },
        asp: { value: new THREE.Vector2() },
        vel: { value: new THREE.Vector2() },
        time: { value: 0 },
        roll: { value: 0 },
        ev: { value: 1 },
        flash: { value: 0 },
        hurt: { value: 0 },
        glitch: { value: 0 },
        dead: { value: 0 },
      },
    );
    const F = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    };
    this.F = F;
    this.E = [0, 1].map(
      () => new THREE.WebGLRenderTarget(1, 1, { ...F, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
    );
    this.first = true;
  }
  size(w, h, samples = 4) {
    this.main?.dispose();
    this.d?.forEach((x) => x.dispose());
    this.u?.forEach((x) => x.dispose());
    this.main = new THREE.WebGLRenderTarget(w, h, { ...this.F, depthBuffer: true, samples });
    this.d = [];
    this.u = [];
    for (let i = 1; i <= 6; i++) {
      const a = Math.max(2, w >> i),
        b = Math.max(2, h >> i);
      this.d.push(new THREE.WebGLRenderTarget(a, b, this.F));
      if (i < 6) this.u.push(new THREE.WebGLRenderTarget(a, b, this.F));
    }
    this.fin.uniforms.px.value.set(1 / w, 1 / h);
    this.fin.uniforms.asp.value.set(w / h, 1);
  }
  pass(m, t) {
    this.q.material = m;
    this.r.setRenderTarget(t);
    this.r.render(this.scene, this.cam);
  }
  render(scene, cam, dt) {
    const { r } = this;
    U.tExp.value = this.E[0].texture;
    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, cam);
    let s = this.main.texture,
      D = this.down.uniforms,
      V = this.up.uniforms;
    this.d.forEach((t, i) => {
      D.t.value = s;
      D.px.value.set(1 / (t.width * 2), 1 / (t.height * 2));
      D.first.value = i ? 0 : 1;
      this.pass(this.down, t);
      s = t.texture;
    });
    for (let i = 4; i >= 0; i--) {
      V.t.value = s;
      V.b.value = this.d[i].texture;
      V.px.value.set(1 / this.d[i + 1].width, 1 / this.d[i + 1].height);
      this.pass(this.up, this.u[i]);
      s = this.u[i].texture;
    }
    const l = this.lum.uniforms;
    l.t.value = this.d[4].texture;
    l.p.value = this.E[0].texture;
    l.k.value = this.first ? 1 : 1 - Math.exp(-dt * 1.7);
    this.first = false;
    this.pass(this.lum, this.E[1]);
    this.E.reverse();
    const f = this.fin.uniforms;
    f.tC.value = this.main.texture;
    f.tB.value = s;
    f.tH.value = this.d[0].texture;
    f.tE.value = this.E[0].texture;
    this.pass(this.fin, null);
  }
}
