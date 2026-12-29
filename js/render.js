// Rendering: materials with baked light, plus body-camera post-processing
import * as THREE from 'three';
import { boxes, thin, beams, cyls, panes, faces, AW, AH, PV, K, ROOM, SKYLIGHTS } from './level.js';
import { LM, PR } from './lightdata.js';

// ---- baked data ----
function decode(b64) {
  const s = atob(b64),
    n = s.length / 4,
    out = new Uint16Array(n * 4),
    H = THREE.DataUtils.toHalfFloat,
    one = H(1);
  for (let i = 0; i < n; i++) {
    const e = s.charCodeAt(i * 4 + 3),
      k = e ? 2 ** (e - 128) / 255 : 0;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = H(s.charCodeAt(i * 4 + c) * k);
    out[i * 4 + 3] = one;
  }
  return out;
}
const tLM = new THREE.DataTexture(decode(LM), AW, AH, THREE.RGBAFormat, THREE.HalfFloatType);
tLM.minFilter = tLM.magFilter = THREE.LinearFilter;
tLM.needsUpdate = true;
const tPR = new THREE.Data3DTexture(decode(PR), PV.nx, PV.ny, PV.nz * 6);
tPR.format = THREE.RGBAFormat;
tPR.type = THREE.HalfFloatType;
tPR.minFilter = tPR.magFilter = THREE.LinearFilter;
tPR.needsUpdate = true;

// tiling noise: r stains, g detail, b cracks, a fine grain
function noiseTex() {
  const S = 256,
    d = new Uint8Array(S * S * 4);
  let sd = 7;
  const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
  const layer = (p) => {
    const g = Float32Array.from({ length: p * p }, R),
      o = new Float32Array(S * S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x / S) * p,
          v = (y / S) * p,
          i = u | 0,
          j = v | 0;
        let a = u - i,
          b = v - j;
        a = a * a * (3 - 2 * a);
        b = b * b * (3 - 2 * b);
        const q = (m, n) => g[(n % p) * p + (m % p)];
        o[y * S + x] =
          (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
      }
    return o;
  };
  const f = (ps, rid) => {
    const L = ps.map(layer),
      o = new Float32Array(S * S);
    let w = 0;
    ps.forEach((_, k) => {
      const a = 0.55 ** k;
      w += a;
      for (let i = 0; i < o.length; i++) o[i] += a * (rid ? 1 - Math.abs(L[k][i] * 2 - 1) : L[k][i]);
    });
    let lo = 9,
      hi = -9;
    for (let i = 0; i < o.length; i++) {
      o[i] /= w;
      lo = Math.min(lo, o[i]);
      hi = Math.max(hi, o[i]);
    }
    return o.map((v) => (v - lo) / (hi - lo));
  };
  const ch = [f([4, 8, 16, 32, 64]), f([8, 16, 32, 64, 128]), f([6, 12, 24, 48], true), f([128, 256])];
  for (let i = 0; i < S * S; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = ch[c][i] * 255;
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
export const tNoise = noiseTex();

export const U = {
  // shared by all materials
  tLM: { value: tLM },
  tPR: { value: tPR },
  tNoise: { value: tNoise },
  uTime: { value: 0 },
  uFlashP: { value: new THREE.Vector3() },
  uFlashC: { value: new THREE.Vector3() },
  uTorchP: { value: new THREE.Vector3() },
  uTorchD: { value: new THREE.Vector3(0, 0, -1) },
  uTorchI: { value: 0 },
};

const COMMON = /* glsl */ `
uniform sampler2D tNoise; uniform highp sampler3D tPR; uniform float uTime;
uniform vec3 uFlashP, uFlashC, uTorchP, uTorchD; uniform float uTorchI;
vec3 slab(vec3 g, float d){ return texture(tPR, vec3(g.xy, (clamp(g.z, .5, ${PV.nz}.-.5) + d * ${PV.nz}.) / ${PV.nz * 6}.)).rgb; }
vec3 pgrid(vec3 p){ vec3 g = (p - vec3(${PV.x0},${PV.y0},${PV.z0})) / vec3(${PV.dx.toFixed(2)},${PV.dy},${PV.dz.toFixed(2)}) + .5; g.xy /= vec2(${PV.nx}.,${PV.ny}.); return g; }
vec3 amb(vec3 p, vec3 n){ vec3 g = pgrid(p), q = n * n;
  return q.x * slab(g, n.x < 0. ? 1. : 0.) + q.y * slab(g, n.y < 0. ? 3. : 2.) + q.z * slab(g, n.z < 0. ? 5. : 4.); }
vec3 ambAvg(vec3 p){ vec3 g = pgrid(p); return .6 * slab(g, 2.) + .4 * slab(g, 3.); }
float box1(float x, float h, float b){ return smoothstep(-b, b, h - abs(x)); }
const vec3 SKY = vec3(.87,.94,1.) * 9.;
// approximate room reflection: windows, skylights, gate
vec3 env(vec3 p, vec3 r, float b){
  r += 1e-4; bool west = p.x < -4.;
  vec3 lo = vec3(west ? -20. : -3.85, 0., -14.), hi = vec3(west ? -4.15 : 20., 8., 14.);
  vec3 tt = max((lo - p) / r, (hi - p) / r); float t = min(tt.x, min(tt.y, tt.z)); vec3 q = p + r * t;
  vec3 col = ambAvg(clamp(q, lo + .6, hi - .6)) * .3;
  if (p.x > 10. && p.z < -5. && p.y < 3.25) return col;
  float m = 0., w = b * min(t, 14.) + .02;
  if (t == tt.y) { if (r.y > 0.) { ${SKYLIGHTS.map((s) => `m += box1(q.x-(${s[0].toFixed(1)}),${s[2].toFixed(2)},w)*box1(q.z-(${s[1].toFixed(1)}),${s[3].toFixed(2)},w);`).join(' ')} } }
  else if (t == tt.z) m = box1(mod(q.x + 20., 5.) - 2.5, 1.6, w) * box1(q.y - 4.6, 1.6, w) * .75;
  else if (r.x > 0. && !west && q.z > -1.) m = box1(mod(q.z + 1., 5.) - 2.5, 1.6, w) * box1(q.y - 4.6, 1.6, w) * .75;
  else if (r.x < 0. && west) m = box1(q.z, 3., w) * box1(q.y, 1.75, w);
  return col + SKY * m;
}
vec3 dyn(vec3 P, vec3 N){ // muzzle flash and flashlight
  vec3 l = uFlashP - P; float d2 = dot(l, l); vec3 o = uFlashC * (max(dot(N, l) / sqrt(d2), 0.) * .85 + .15) / (d2 + .25);
  if (uTorchI > 0.) { l = uTorchP - P; d2 = dot(l, l); l /= sqrt(d2); float c = dot(-l, uTorchD);
    o += vec3(1.,.96,.88) * uTorchI * max(dot(N, l), 0.) / (d2 + .4) * (smoothstep(.86, .97, c) * .25 + smoothstep(.955, .992, c)); }
  return o; }
vec3 fog(vec3 c, vec3 P){ vec3 d = P - cameraPosition; float L = length(d), f = 1. - exp(-L * .0095);
  vec3 s = ambAvg(cameraPosition + d * .35) + ambAvg(cameraPosition + d * .8);
  return mix(c, s * .5 * vec3(.95,1.,1.02), f); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 bump(vec3 P, vec3 N, float h){ vec3 dx = dFdx(P), dy = dFdy(P); float hx = dFdx(h), hy = dFdy(h);
  vec3 a = cross(dy, N), b = cross(N, dx); float det = dot(dx, a); vec3 g = sign(det) * (hx * a + hy * b);
  return normalize(abs(det) * N - g + 1e-9 * N); }
`;

const SURF = /* glsl */ `
void surf(int k, vec3 P, vec3 N, vec4 f, float sd, inout vec3 c, out float ro, out float me, out float h){
  vec2 u = f.xy + sd * 7.3; if (k < 3 || k == 6) u = abs(N.y) > .5 ? P.xz : abs(N.x) > .5 ? P.zy : P.xy;
  vec4 a = texture(tNoise, u * .055), b = texture(tNoise, u * .23 + .3), d = texture(tNoise, u * 1.3); float v = u.y; vec2 e2 = min(f.xy, f.zw - f.xy); float e = min(e2.x, e2.y);
  float drip = texture(tNoise, vec2(u.x * .45, u.y * .03 + .2)).g;
  ro = .9; me = 0.; h = 0.;
  if (k == 0) {
    c *= .62 + .55 * a.r + .28 * (d.a - .5) + .25 * (b.g - .5);
    c = mix(c, c * vec3(.62,.58,.52), smoothstep(.55, .75, b.r) * .7);
    vec2 j = abs(fract(u / 4.) - .5) * 4.; float jn = smoothstep(.022, .008, 2. - max(j.x, j.y)); float cr = smoothstep(.93, .985, b.b) * smoothstep(.45, .6, a.g);
    c *= 1. - .6 * max(jn, cr); h = -.0015 * max(jn, cr) + .0015 * d.g;
    float wet = smoothstep(.55, .66, a.r * .75 + b.g * .3), pud = smoothstep(.655, .685, a.r * .75 + b.g * .3);
    c *= mix(1., .5, wet); ro = mix(.75, .28, wet); ro = mix(ro, .03, pud); h *= 1. - .85 * wet;
    c = mix(c, vec3(.24,.225,.19), smoothstep(.6, .8, d.g) * .3 * (1. - wet));
  } else if (k == 1) {
    vec2 q = u / vec2(.26, .078); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), g = abs(fract(q) - .5); float br = smoothstep(.5, .46, g.x) * smoothstep(.5, .4, g.y);
    vec3 brick = mix(vec3(.30,.28,.25), mix(vec3(.24,.10,.065), vec3(.34,.17,.11), hash(id)) * (.7 + .5 * d.g), br);
    float edge = a.g * .6 + b.r * .5 + .05 * (d.a - .5) + .1 * smoothstep(1., 0., v) + .06 * smoothstep(5.5, 8., v), pl = smoothstep(.70, .685, edge);
    vec3 pla = mix(vec3(.45,.44,.40), vec3(.20,.29,.25), smoothstep(1.72, 1.70, v)) * (.75 + .35 * b.g + .12 * (d.a - .5));
    pla = mix(pla, vec3(.36,.35,.32), smoothstep(.62, .66, edge) * .8);
    pla *= 1. - .1 * smoothstep(.012, .004, abs(v - 1.71));
    c = mix(brick, pla, pl); c *= .55 + .6 * smoothstep(.15, .75, drip); c *= mix(.6, 1., smoothstep(0., .5, v + .2 * b.r));
    h = pl * .016 + (1. - pl) * br * .008 + .0015 * d.g; ro = mix(.95, .6, pl * step(v, 1.7));
  } else if (k == 2) {
    c *= .6 + .45 * b.r + .3 * d.g; c *= .6 + .5 * smoothstep(.2, .7, drip); h = .004 * d.g - .01 * smoothstep(.82, .9, b.b * d.b);
    if (f.w > .5 && f.w < .75 && abs(N.y) < .5 && P.y > .28 && f.z > .3) { float s = step(.5, fract((f.x + f.y) * 1.6)); c = mix(c, mix(vec3(.55,.52,.46), vec3(.33,.05,.035), s), .75 * smoothstep(.35, .55, b.g + .2 * d.g)); }
  } else if (k == 3) {
    float w = abs(N.y) > .5 ? P.x : u.x, s = sin(w * 26.); if (abs(N.y) < .5 && P.x < -20.) { w = P.y; s = sin(w * 70.); }
    h = s * .012; float ru = smoothstep(.5, .72, b.r * .6 + drip * .45 + .1 * (d.a - .5));
    c *= .8 + .3 * b.g; c = mix(c, vec3(.17,.075,.035) * (.6 + .8 * d.g), ru); c *= .78 + .22 * s; ro = mix(.42, .95, ru); me = .4 * (1. - ru);
    if (abs(N.y) < .5 && f.w > 2. && P.x > -20. && e < .09) { c *= .8; h = 0.; }
  } else if (k == 4) {
    bool big = f.z > .7 && f.w > .7; float pw = big ? .165 : .3; float t = f.y / pw, id = floor(t); float gap = smoothstep(.0, .05, fract(t)) * smoothstep(1., .95, fract(t));
    float fr = big ? step(e, .1) : 0.; vec2 gu = f.xy; if (fr > .5 && e2.x < e2.y) gu = gu.yx;
    float gr = texture(tNoise, vec2(gu.x * .25, gu.y * 3.) + id * .37 + sd).g; c *= .55 + .7 * gr + .25 * (hash(vec2(id, sd)) - .5) * (1. - fr);
    if (fr < .5) { c *= .35 + .65 * gap; if (big) c *= .72 + .28 * smoothstep(.1, .16, e); h = -.02 + .006 * gap; } h += .002 * gr;
    c *= .7 + .4 * b.r; vec2 n = abs(e2 - .05); c *= 1. - .6 * fr * smoothstep(.012, .006, length(n)) ; ro = .85;
    c = mix(c, vec3(dot(c, vec3(.33))) , .25);
  } else if (k == 5) {
    float ru = smoothstep(.52, .62, b.g * .55 + d.g * .3 + .2 * smoothstep(.02, .0, e)); c *= .75 + .35 * b.r; c = mix(c, vec3(.15,.07,.035) * (.5 + d.g), ru * .85); ro = mix(.45, .9, ru); me = .5 * (1. - ru); h = .001 * d.g;
  } else if (k == 6) {
    c *= .65 + .4 * a.g + .15 * b.r; c *= .6 + .5 * smoothstep(.15, .7, drip); float pe = smoothstep(.7, .72, b.r * .8 + d.g * .2); c = mix(c, vec3(.36,.33,.29), pe); c = mix(c, c * vec3(.62,.70,.62), smoothstep(1.32, 1.30, v)); h = -.003 * pe;
  } else if (k == 7) {
    c *= .75 + .3 * b.g; c *= 1. - .35 * smoothstep(.006, .002, abs(f.x - f.z * .5)); c = mix(c, vec3(.42,.36,.25), .5 * step(abs(f.x - f.z * .5), .03) * step(.5, abs(N.y) + step(f.w - .1, f.y))); c *= .8 + .2 * smoothstep(0., .03, e);
  } else { c *= .7 + .5 * b.g; ro = .7; }
}`;

const VS_STATIC = /* glsl */ `
attribute vec3 aCol; attribute vec2 aLm; attribute vec4 aF; attribute vec2 aK;
varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
void main(){ vP = position; vN = normal; vC = aCol; vL = aLm; vF = aF; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const FS_STATIC =
  COMMON +
  SURF +
  /* glsl */ `
uniform sampler2D tLM; varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
void main(){
  vec3 N = normalize(vN), c = vC, V = normalize(cameraPosition - vP); float ro, me, h;
  surf(int(vK.x + .5), vP, N, vF, vK.y, c, ro, me, h);
  vec3 L = vL.x < 0. ? amb(vP + N * .3, N) : texture2D(tLM, vL).rgb;
  float dist = length(cameraPosition - vP); vec3 B = normalize(mix(bump(vP, N, h), N, smoothstep(8., 26., dist)));
  vec3 q = vP + N * .35; L *= clamp(dot(amb(q, B), vec3(1.)) / max(dot(amb(q, N), vec3(1.)), 1e-3), .35, 1.9);
  vec3 o = c * (1. - me * .6) * (L + dyn(vP, B));
  if (ro < .7) { vec3 R = reflect(-V, B); float f = pow(1. - max(dot(N, V), 0.), 5.); vec3 F = mix(vec3(.03), c, me); F += (1. - ro) * (1. - F) * f;
    float occ = clamp(dot(L, vec3(.33)) * 5., 0., 1.); o += F * env(vP, R, ro * ro * .9 + .004) * occ * (1. - ro * .8); }
  gl_FragColor = vec4(fog(o, vP), 1.);
}`;
const VS_DYN = /* glsl */ `
attribute vec3 aCol; attribute vec2 aM; varying vec3 vP, vN, vC, vO; varying vec2 vM; uniform float uVM;
void main(){ mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 w = m * vec4(position, 1.); vP = w.xyz; vO = position; vN = mat3(m) * normal; vC = aCol; vM = aM;
#ifdef USE_INSTANCING_COLOR
  vC *= instanceColor;
#endif

  gl_Position = projectionMatrix * viewMatrix * w;
  if (uVM > .5) gl_Position.z = gl_Position.z * .04 - .96 * gl_Position.w; }`;
const FS_DYN =
  COMMON +
  /* glsl */ `
uniform float uVM, uMask; varying vec3 vP, vN, vC, vO; varying vec2 vM;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), c = vC; float ro = vM.x, me = vM.y;
  float s = uVM > .5 || uMask < .5 ? 9. : 2.5; vec3 w = abs(normalize(cross(dFdx(vO), dFdy(vO)))); vec2 u = (w.x > w.y && w.x > w.z ? vO.zy : w.y > w.z ? vO.xz : vO.xy) * s;
  vec4 a = texture2D(tNoise, u * .35), d = texture2D(tNoise, u * 1.7);
  if (me > .5) { c *= .8 + .4 * a.r; float wear = smoothstep(.72, .86, a.g * .6 + d.g * .5); c = mix(c, vec3(.13,.125,.12), wear * .5); ro = clamp(ro + (d.a - .5) * .22 - wear * .1 + .15 * a.r, .1, 1.); }
  else { c *= .72 + .42 * a.r + .22 * (d.a - .5); }
  if (!gl_FrontFacing) N = -N;
  vec3 L = amb(vP, N); vec3 o = c * (1. - me * .7) * (L + dyn(vP, N));
  float f = pow(1. - max(dot(N, V), 0.), 5.); vec3 F = mix(vec3(.035), c * 1.6 + .05, me); F += (1. - ro) * (1. - F) * f * .7; vec3 R = reflect(-V, N);
  if (ro < .85) o += F * env(vP, R, ro * ro * 1.1 + .02) * (1. - ro * .55); 
  vec3 l = normalize(uFlashP - vP), H = normalize(l + V); float d2 = dot(uFlashP - vP, uFlashP - vP); o += uFlashC * F * pow(max(dot(N, H), 0.), mix(90., 6., ro)) * (1.2 - ro) * 2. / (d2 + .25);
  gl_FragColor = vec4(fog(o, vP), uMask);
}`;

export const dynMat = (o = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VS_DYN,
    fragmentShader: FS_DYN,
    uniforms: { ...U, uVM: { value: o.vm ? 1 : 0 }, uMask: { value: o.vm ? 0 : 1 } },
    side: o.side ?? THREE.FrontSide,
  });
export const worldDyn = dynMat({ side: THREE.DoubleSide });
export const COMMON_GLSL = COMMON;

// gives a geometry its colour and material (roughness, metalness), drops unused attributes
export function paint(g, hex, rough = 0.8, metal = 0) {
  if (g.index) g = g.toNonIndexed();
  g.computeVertexNormals();
  const c = new THREE.Color(hex),
    n = g.attributes.position.count,
    C = new Float32Array(n * 3),
    M = new Float32Array(n * 2); // Color is already linear
  for (let i = 0; i < n; i++) {
    C.set([c.r, c.g, c.b], i * 3);
    M.set([rough, metal], i * 2);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', g.attributes.position);
  o.setAttribute('normal', g.attributes.normal);
  o.setAttribute('aCol', new THREE.BufferAttribute(C, 3));
  o.setAttribute('aM', new THREE.BufferAttribute(M, 2));
  return o;
}
export function merge(gs) {
  const o = new THREE.BufferGeometry();
  for (const [k, s] of [
    ['position', 3],
    ['normal', 3],
    ['aCol', 3],
    ['aM', 2],
  ]) {
    const L = gs.reduce((a, g) => a + g.attributes[k].array.length, 0),
      A = new Float32Array(L);
    let p = 0;
    for (const g of gs) {
      A.set(g.attributes[k].array, p);
      p += g.attributes[k].array.length;
    }
    o.setAttribute(k, new THREE.BufferAttribute(A, s));
  }
  return o;
}

// ---- scene ----
export function buildWorld(scene) {
  const P = [],
    N = [],
    Cc = [],
    Lm = [],
    F = [],
    Kd = [],
    I = [];
  const fmap = new Map(faces.map((f) => [f.i * 6 + f.ax * 2 + (f.s > 0 ? 1 : 0), f]));
  const add = (b, i, seed) => {
    for (let ax = 0; ax < 3; ax++)
      for (const s of [-1, 1]) {
        const f = i >= 0 ? fmap.get(i * 6 + ax * 2 + (s > 0 ? 1 : 0)) : null;
        if (i >= 0 && !f && b.bake && b.a[0] > -21) continue;
        const u = (ax + 1) % 3,
          v = (ax + 2) % 3,
          w = b.b[u] - b.a[u],
          h = b.b[v] - b.a[v],
          base = P.length / 3,
          n = [0, 0, 0];
        n[ax] = s;
        for (const [p, q] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          const o = [0, 0, 0];
          o[ax] = s > 0 ? b.b[ax] : b.a[ax];
          o[u] = b.a[u] + p * w;
          o[v] = b.a[v] + q * h;
          P.push(...o);
          N.push(...n);
          Cc.push(...b.col);
          Kd.push(b.kind, seed);
          if (ax === 2) F.push(p * w, q * h, w, h);
          else F.push(q * h, p * w, h, w);
          if (f) Lm.push((f.x + 0.5 + p * (f.nu - 1)) / AW, (f.y + 0.5 + q * (f.nv - 1)) / AH);
          else Lm.push(-1, -1);
        }
        I.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => k + base));
      }
  };
  boxes.forEach((b, i) => b.vis && add(b, i, (i * 0.618) % 1));
  thin.forEach((b, i) => add(b, -1, (i * 0.618) % 1));
  const g = new THREE.BufferGeometry();
  const A = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  A('position', P, 3);
  A('normal', N, 3);
  A('aCol', Cc, 3);
  A('aLm', Lm, 2);
  A('aF', F, 4);
  A('aK', Kd, 2);
  g.setIndex(I);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({ vertexShader: VS_STATIC, fragmentShader: FS_STATIC, uniforms: U }),
  );
  m.frustumCulled = false;
  scene.add(m);

  // beams, barrels, rubble
  const gs = [],
    q = new THREE.Quaternion(),
    M = new THREE.Matrix4(),
    hex = (c) => new THREE.Color().setRGB(...c);
  for (const b of beams) {
    const a = new THREE.Vector3(...b.a),
      e = new THREE.Vector3(...b.b),
      d = e.clone().sub(a),
      L = d.length();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
    const x = new THREE.BoxGeometry(b.w, b.h, L);
    x.applyMatrix4(M.compose(a.add(e).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    gs.push(paint(x, hex(b.col), 0.85, 0));
  }
  for (const c of cyls) {
    const x = new THREE.LatheGeometry(
      [
        [0, 0],
        [c.r, 0],
        [c.r, 0.28],
        [c.r + 0.012, 0.3],
        [c.r, 0.32],
        [c.r, 0.56],
        [c.r + 0.012, 0.58],
        [c.r, 0.6],
        [c.r, 0.87],
        [c.r - 0.02, 0.88],
        [c.r - 0.03, 0.85],
        [0, 0.85],
      ].map((p) => new THREE.Vector2(...p)),
      14,
    );
    x.translate(c.x, 0, c.z);
    gs.push(paint(x, hex(c.col), 0.55, 0.3));
  }
  const pm = new THREE.Mesh(merge(gs), worldDyn);
  pm.frustumCulled = false;
  scene.add(pm);

  // glass
  const gp = [],
    gd = [],
    gi = [];
  for (const p of panes) {
    const b = gp.length / 3;
    for (const [s, t] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = (s * p.w) / 2,
        y = (t * p.h) / 2;
      gp.push(
        ...(p.axis === 'x'
          ? [p.c[0] + x, p.c[1] + y, p.c[2]]
          : p.axis === 'z'
            ? [p.c[0], p.c[1] + y, p.c[2] + x]
            : [p.c[0] + x, p.c[1], p.c[2] + y]),
      );
      gd.push(p.d);
    }
    gi.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gg.setAttribute('aD', new THREE.Float32BufferAttribute(gd, 1));
  gg.setIndex(gi);
  const gm = new THREE.Mesh(
    gg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: U,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: `attribute float aD; varying float vD; varying vec3 vP; void main(){ vD=aD; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D tNoise; varying float vD; varying vec3 vP; void main(){ vec2 u=vec2(vP.x+vP.z,vP.y+vP.z*.2); float n=texture2D(tNoise,u*.4+vD).r*.6+texture2D(tNoise,u*2.).g*.4; float a=clamp(.25+vD*.45+(n-.5)*.7,.1,.93); gl_FragColor=vec4(vec3(.80,.86,.86)*4.2*a*(.75+.4*n),a); }`,
    }),
  );
  gm.frustumCulled = false;
  gm.renderOrder = 2;
  scene.add(gm);

  // overcast sky and tree silhouettes
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: U,
      vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`,
      fragmentShader: `uniform sampler2D tNoise; varying vec3 vD; void main(){ vec3 d=normalize(vD); float a=atan(d.x,d.z)/6.2832; float n=texture2D(tNoise,vec2(a*3.,d.y*.8)).r; vec3 c=vec3(.87,.94,1.)*7.*(1.+2.*max(d.y,0.))/3.*(.85+.3*n)+1.2;
      float t=texture2D(tNoise,vec2(a*8.,.3)).g*.2+texture2D(tNoise,vec2(a*34.,.6)).g*.07-.04; c=mix(c,vec3(1.1,1.25,1.2),smoothstep(t+.02,t-.02,d.y)*.72); c=mix(c,vec3(.5,.5,.46),smoothstep(0.,-.03,d.y)); gl_FragColor=vec4(c,1.); }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // airborne dust around the camera
  const dn = 420,
    dp = new Float32Array(dn * 3).map(() => Math.random());
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(
    dg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: U,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader:
        COMMON.replace(/vec3 bump[\s\S]*?\n.*\n.*}\n/, '') +
        `varying vec3 vC; void main(){ vec3 s=vec3(7.,4.,7.); vec3 p=position*s+vec3(sin(uTime*.13+position.z*30.)*.4,-uTime*.03,uTime*.05+position.y); p=mod(p-cameraPosition+s*.5,s)-s*.5+cameraPosition; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float z=-v.z; gl_PointSize=clamp(5.5/z,1.,5.); vC=(ambAvg(p)*.35+dyn(p,vec3(0.,1.,0.))*.2)*smoothstep(.25,.9,z)*smoothstep(3.5,2.,z)*(.3+position.x)*min(1.,5.5/z)*.55; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; gl_FragColor=vec4(vC*smoothstep(.5,.1,length(q)),0.); }`,
    }),
  );
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  scene.add(dust);
}

// ---- post-processing ----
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
      `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb; return first>.5?min(c,vec3(14.)):c; } void main(){ gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.1875,1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } },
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
  if(dot(v,v)>1e-7){ for(int i=0;i<7;i++){ float f=(float(i)+j)/6.-.5; vec4 s=texture2D(tC,a+v*f); float g=mix(.12,1.,s.a); c+=min(s.rgb,vec3(14.))*g; w+=g; } c/=w; } else c=min(e0,vec3(14.));
  vec2 ca=(a-.5)*dot(a-.5,a-.5)*.012; c.r=mix(c.r,texture2D(tC,a+ca).r,.8); c.b=mix(c.b,texture2D(tC,a-ca).b,.8);
  // the over-sharpening typical of a cheap camera
  vec3 bl=(texture2D(tC,a+px*vec2(1.3,0.)).rgb+texture2D(tC,a-px*vec2(1.3,0.)).rgb+texture2D(tC,a+px*vec2(0.,1.3)).rgb+texture2D(tC,a-px*vec2(0.,1.3)).rgb)*.25;
  c=max(c+clamp(e0-bl,-c*.5,c*.5+.05)*.7,0.);
  vec3 bloom=texture2D(tB,a).rgb; float L=texture2D(tE,vec2(.5)).r; float ex=clamp(.27/exp(L),.16,3.4)*ev;
  c=mix(c,bloom,.13); c*=ex; vec2 q=(vUv-.5)*asp; c*=mix(1.,.36,smoothstep(.25,1.05,dot(q,q)*1.15));
  c*=1.+flash*smoothstep(.0,.12,abs(fract(vUv.y*.8+time*17.)-.35))*.3;
  vec3 y=tone(c); vec3 hc=tone(mix(texture2D(tH,a).rgb,bloom,.13)*ex); const vec3 W=vec3(.299,.587,.114);
  y=max(mix(y,vec3(dot(y,W))+hc-dot(hc,W),.5),0.);           // chroma at a lower resolution, as in compressed video
  float l=dot(y,W); y=mix(vec3(l),y,.74); y=mix(y*vec3(.93,1.01,1.0),y*vec3(1.02,1.0,.95),smoothstep(.1,.8,l)); y=y*.965+vec3(.010,.013,.013);
  y=mix(y,y*y*(3.-2.*y),.5); y=pow(max(y,0.),vec3(1./2.2));
  float gn=texture2D(tNoise,gl_FragCoord.xy/256.+vec2(h1(vec2(time,1.)),h1(vec2(1.,time)))).a-.5; float g2=h1(gl_FragCoord.xy+fract(time)*91.)-.5;
  y+=(gn*.066+g2*.026)*mix(1.25,.25,smoothstep(.1,.9,l))*clamp(.7+ex*.25,.7,1.7);
  vec2 bk=floor(gl_FragCoord.xy/8.); y+=(h1(bk+floor(time*8.))-.5)*.012;
  float rr=length(max(abs(q)-asp*.5+.13,0.)); y*=smoothstep(.155,.1,rr);
  y=mix(y,y*vec3(1.1,.45,.4),hurt*smoothstep(.12,.75,dot(q,q))); y*=1.-dead; y+=glitch*(h1(vec2(ln,time))-.5)*.12;
  gl_FragColor=vec4(y,1.); }`,
      {
        tC: { value: null },
        tB: { value: null },
        tH: { value: null },
        tE: { value: null },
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
