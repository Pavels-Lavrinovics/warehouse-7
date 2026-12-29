// GLSL for the level and for moving objects
import { IMAGE } from '../config.js';
import { PV, SKYLIGHTS, ROOM, WIN, WINDOWS_X, WINDOWS_Z, GATE, DIVIDER, OFFICE } from '../level.js';

const f = (x) => x.toFixed(2); // a GLSL float
// 1 between the sides of the windows of a wall, u runs along it
const sillRow = (u, centers) =>
  `box1(mod(${u} - (${f(centers[0] - WIN.step / 2)}), ${f(WIN.step)}) - ${f(WIN.step / 2)}, ${f(WIN.hw)}, w)`;
// the same, only at the height of the windows
const windowRow = (u, centers) =>
  `${sillRow(u, centers)} * box1(q.y - ${f((WIN.y0 + WIN.y1) / 2)}, ${f((WIN.y1 - WIN.y0) / 2)}, w)`;

// Antialiasing averages samples before tone mapping, so one sample of a very bright window would turn
// the whole pixel white and edges would look like stairs. pack() squeezes the brightness that
// is far above white, unpack() restores it for the bloom and the motion blur. Fragment shaders only.
export const RANGE = /* glsl */ `
uniform sampler2D tExp;
float expo(sampler2D t){ return clamp(.27 / exp(texture2D(t, vec2(.5)).r), .16, 3.4); }
vec3 pack(vec3 c){ float m = max(c.r, max(c.g, c.b)), k = 1. / expo(tExp), r = 2. * k, x = m - k; return x > 0. ? c * (k + x / (1. + x / r)) / m : c; }
vec3 unpack(vec3 c){ float m = max(c.r, max(c.g, c.b)), k = 1. / expo(tExp), r = 2. * k, x = m - k; return x > 0. ? c * max(min(k + x / max(1. - x / r, .05), 9.), m) / m : c; } // 9 is the sky
`;

// Lighting, reflections and fog. Safe in vertex and fragment shaders.
export const COMMON = /* glsl */ `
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
  r += 1e-4; bool west = p.x < ${f(DIVIDER.x)};
  vec3 lo = vec3(west ? ${f(-ROOM.x)} : ${f(DIVIDER.x + DIVIDER.hw)}, 0., ${f(-ROOM.z)}), hi = vec3(west ? ${f(DIVIDER.x - DIVIDER.hw)} : ${f(ROOM.x)}, ${f(ROOM.h)}, ${f(ROOM.z)});
  vec3 tt = max((lo - p) / r, (hi - p) / r); float t = min(tt.x, min(tt.y, tt.z)); vec3 q = p + r * t;
  vec3 col = ambAvg(clamp(q, lo + .6, hi - .6)) * .3;
  if (p.x > ${f(OFFICE.x)} && p.z < ${f(OFFICE.z)} && p.y < ${f(OFFICE.h + 0.05)}) return col;
  float m = 0., w = b * min(t, 14.) + .02;
  if (t == tt.y) { if (r.y > 0.) { ${SKYLIGHTS.map((s) => `m += box1(q.x-(${s[0].toFixed(1)}),${s[2].toFixed(2)},w)*box1(q.z-(${s[1].toFixed(1)}),${s[3].toFixed(2)},w);`).join(' ')} } }
  else if (t == tt.z) m = ${windowRow('q.x', WINDOWS_X)} * .75;
  else if (r.x > 0. && !west && q.z > ${f(WINDOWS_Z[0] - WIN.step / 2)}) m = ${windowRow('q.z', WINDOWS_Z)} * .75;
  else if (r.x < 0. && west) m = box1(q.z, ${f(GATE.hw)}, w) * box1(q.y, ${f(GATE.h)}, w) * smoothstep(0., 2. * w, q.y); // no hard cut where the floor starts
  return col + SKY * m;
}
vec3 dyn(vec3 P, vec3 N){ // muzzle flash and flashlight
  vec3 l = uFlashP - P; float d2 = dot(l, l); vec3 o = uFlashC * (max(dot(N, l) / sqrt(d2), 0.) * .85 + .15) / (d2 + .25);
  if (uTorchI > 0.) { l = uTorchP - P; d2 = dot(l, l); l /= sqrt(d2); float c = dot(-l, uTorchD);
    o += vec3(1.,.96,.88) * uTorchI * max(dot(N, l), 0.) / (d2 + .4) * (smoothstep(.86, .97, c) * .25 + smoothstep(.955, .992, c)); }
  return o; }
vec3 fog(vec3 c, vec3 P){ vec3 d = P - cameraPosition; float L = length(d), f = 1. - exp(-L * ${IMAGE.fog.toFixed(5)});
  vec3 s = ambAvg(cameraPosition + d * .35) + ambAvg(cameraPosition + d * .8);
  return mix(c, s * .5 * vec3(.95,1.,1.02), f); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// Fragment shaders only: vertex shaders have no derivatives
const BUMP = /* glsl */ `
vec3 bump(vec3 P, vec3 N, float h){ vec3 dx = dFdx(P), dy = dFdy(P); float hx = dFdx(h), hy = dFdy(h);
  vec3 a = cross(dy, N), b = cross(N, dx); float det = dot(dx, a); vec3 g = sign(det) * (hx * a + hy * b);
  return normalize(abs(det) * N - g + 1e-9 * N); }
`;

const SURF = /* glsl */ `
vec4 spray = vec4(0.); // graffiti at this point, set by main()
const float PAINT = .68; // roughness of the wall paint: .6 is glossy, .75 has no reflections
// The noise texture without visible tiling: patches of it are shifted and turned at random and blended
vec4 patchy(vec2 x, vec2 dx, vec2 dy, float i){ float a = i * 2.4, c = cos(a), n = sin(a); mat2 m = mat2(c, n, -n, c);
  return textureGrad(tNoise, m * x + fract(vec2(.754, .569) * i), m * dx, m * dy); }
vec4 wild(vec2 x){ vec2 dx = dFdx(x), dy = dFdy(x); float k = textureLod(tNoise, x * .1237, 3.).r * 11., i = floor(k);
  return mix(patchy(x, dx, dy, i), patchy(x, dx, dy, i + 1.), smoothstep(.25, .75, k - i)); }
// Dirty water running down a wall: x along the wall, d metres below the edge it comes from.
// Streaks come in groups with clean wall between them. The noise is a regular grid, so x is bent
// and two scales that do not line up are mixed, otherwise the streaks are evenly spaced.
float leak(float x, float d, float reach){
  vec4 g = texture(tNoise, vec2(x * .071, .37)); x += 1.1 * g.r + .25 * g.g;
  float len = texture(tNoise, vec2(x * .31, .71)).r; len = reach * (.1 + 2. * len * len) * (.4 + g.g);
  float n = .55 * texture(tNoise, vec2(x * .43, .13 + d * .01)).g + .45 * texture(tNoise, vec2(x * .157, .57 + d * .006)).g;
  float t = mix(.66, .12, smoothstep(.3, .65, g.r)) + .25 * d / len;
  return smoothstep(t, t + .25, n) * smoothstep(0., .04, d) * smoothstep(1.2, .1, d / len); }
// the same from the window sills of the outer walls
float sillLeak(vec3 P, vec3 N, float x, float y){
  float w = .04, m = abs(N.z) > .5 && abs(P.z) > ${f(ROOM.z - 0.05)} ? ${sillRow('x', WINDOWS_X)} : N.x < -.5 && P.x > ${f(ROOM.x - 0.05)} && x > ${f(WINDOWS_Z[0] - WIN.step / 2)} ? ${sillRow('x', WINDOWS_Z)} : 0.;
  return m > 0. ? m * leak(x + 3.7, ${f(WIN.y0)} - y, 2.6) : 0.; }
// One face of a wooden crate: planks of different width and age, nailed to a frame. b is the large noise.
float plankEdge(float i, float face){ return i + .34 * (hash(vec2(i, face)) - .5); }
void crate(vec3 N, vec4 f, float sd, vec4 b, inout vec3 c, inout float h){
  vec2 p = f.xy, mid = f.zw * .5, e = min(p, f.zw - p); float px = max(length(fwidth(p)), .0004);
  bool lid = abs(N.y) > .5; 
  // rounded, because interpolated values differ a little from pixel to pixel and hash() makes noise of that
  sd = floor(sd * 1e3 + .5) / 1e3; float face = floor(fract(sd * 7.13 + dot(floor(N + .5), vec3(.137, .291, .473))) * 97.) * .173;
  int build = int(fract(sd * 5.31) * 3.); // 0: a frame, 1: a frame with a diagonal board, 2: only upright boards
  float fw = .085 + .03 * hash(vec2(face, 1.)), bend = texture(tNoise, p * .37 + face).r - .5;
  // how deep inside every board of the frame the point is
  vec2 di = normalize(f.zw * vec2(hash(vec2(face, 2.)) < .5 ? 1. : -1., 1.)), no = vec2(-di.y, di.x);
  float post = fw - e.x + .008 * bend, rail = fw - e.y + .006 * bend, brace = .05 - abs(dot(p - mid, no)) + .006 * bend, over = -1.;
  if (lid) post = rail = brace = -1.; if (build != 1) brace = -1.; if (build == 2) { rail = -1.; post = max(post, .045 - abs(p.x - mid.x) + .006 * bend); if (lid) post = -1.; }
  // planks behind the frame
  float pw = .125 + .06 * hash(vec2(face, 3.)), t = p.y / pw + .12 * bend, i = floor(t);
  if (t < plankEdge(i, face)) i -= 1.; else if (t > plankEdge(i + 1., face)) i += 1.;
  float lo = plankEdge(i, face), hi = plankEdge(i + 1., face), d = min(t - lo, hi - t) * pw, id = i, level = 0.;
  vec2 g = p; // along and across the board
  if (post > 0.) { g = p.yx; id = 40. + floor(p.x / f.z * 2.99); d = min(post, e.x); level = 2.; }
  else if (rail > 0.) { id = 50. + step(mid.y, p.y); d = min(rail, e.y); level = 1.; }
  else if (brace > 0.) { g = vec2(dot(p, di), dot(p, no)); id = 60.; d = brace; level = 1.; }
  else over = -max(post, max(rail, brace));
  float r1 = hash(vec2(id, face + 1.)), r2 = hash(vec2(id, face + 2.));
  // the grain bends around knots
  vec2 cell = vec2(g.x / .42 + r1 * 9., id); float kn = floor(cell.x); vec2 kp = vec2((fract(cell.x) - .2 - .6 * hash(vec2(kn, id + face))) * .42, g.y - (level > 0. ? (post > 0. ? (p.x < mid.x ? fw * .5 : f.z - fw * .5) : rail > 0. ? (p.y < mid.y ? fw * .5 : f.w - fw * .5) : dot(mid, no)) : (lo + hi) * .5 * pw) - .05 * (hash(vec2(kn + 3., id)) - .5));
  float kd = hash(vec2(kn + 5., id + face)) < .4 ? length(kp * vec2(.55, 1.)) : 1., knot = smoothstep(.013, .008, kd);
  float ac = g.y + .014 * exp(-kd * 45.) * sign(kp.y) + .006 * (texture(tNoise, vec2(g.x * .5 + r1, r2)).r - .5);
  float gr = textureGrad(tNoise, vec2(g.x * .3 + r1 * 7., ac * 3.1 + r2 * 5.), vec2(.3 * px, 0.), vec2(0., 3.1 * px)).g;
  float fi = textureGrad(tNoise, vec2(g.x * .9 + r2 * 7., ac * 13. + r1 * 5.), vec2(.9 * px, 0.), vec2(0., 13. * px)).r;
  float ring = .5 + .5 * sin(ac * 260. + gr * 16. + r1 * 40.); ring = mix(.5, ring, smoothstep(.02, .006, px));
  // every board has its own age: fresh ones are warm, old ones are grey
  float old = clamp(.35 + .75 * r2 + .5 * (b.r - .5), 0., 1.); vec3 grey = vec3(dot(c, vec3(.3, .5, .2))) * vec3(1.02, 1., .95);
  c = mix(c, grey, old * .75) * (.95 + .55 * r1);
  c *= .66 + .5 * gr + .32 * (fi - .5) + .12 * (ring - .5); c = mix(c, c * vec3(.4, .33, .27), max(knot, .5 * smoothstep(.03, .012, kd)));
  float crack = smoothstep(.58, .86, fi * .62 + .38 * gr) * step(.35, r1); c *= 1. - .5 * crack;
  // worn edges, dirt from the floor, dark water marks
  float wear = smoothstep(.012, .002, d) * smoothstep(.42, .6, gr * .5 + b.g * .5); c = mix(c, c * 1.5 + .02, wear * .7);
  float damp = smoothstep(.5, .66, b.r * .6 + b.g * .3 + .1 * gr); c *= mix(vec3(1.), vec3(.5, .46, .42), damp * .75);
  if (!lid) c *= mix(vec3(.42, .39, .35), vec3(1.), smoothstep(-.02, .34, p.y + .35 * (b.g - .5) + .1 * (gr - .5)));
  // nails where a plank meets the frame, rust runs down from them
  if (post > 0.) { vec2 n = vec2(abs(e.x - fw * .5) - .018, p.y - (lo + hi) * .5 * pw); if (abs(p.x - mid.x) < .06) n.x = abs(p.x - mid.x) - .02;
    float head = smoothstep(.0055, .0035, length(n)), run = smoothstep(.007, .001, abs(n.x + .004 * (gr - .5))) * smoothstep(-.02 - .07 * r2, 0., n.y) * step(n.y, 0.);
    c = mix(c, c * vec3(.55, .36, .24), run * .8); c = mix(c, vec3(.05, .035, .028), head); }
  // boards lie close together: a thin line, and from afar it fades instead of staying one pixel of black
  float gw = .0008 + .0012 * hash(vec2(id, face + 4.)), gap = 1. - (1. - smoothstep(gw, gw + .0015 + px, d)) * min(1., 2.2 * gw / px + .25);
  c *= mix(.3, 1., gap); if (over > 0.) c *= mix(.62, 1., smoothstep(0., .03, over)); // shadow of the frame
  spray.a *= .4 + .6 * gap;
  // the height must not jump at the joints: bump() works on 2 x 2 pixels and would draw black dots there
  float near = smoothstep(.0045, .0012, px), side = over > 0. ? min(d, over) : d;
  h = smoothstep(0., max(.012, 5. * px), side) * (.0018 + .0012 * near * gr); }
// The concrete floor. a, b and d are noises from large to small.
// distance from a net of cracks, in cells: the border between the nearest two of random points
float cracks(vec2 u){ vec2 i = floor(u), q = u - i; float d1 = 9., d2 = 9.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), n = i + g; float e = length(g + vec2(hash(n), hash(n + 37.)) - q); if (e < d1) { d2 = d1; d1 = e; } else d2 = min(d2, e); }
  return d2 - d1; }
// where the forklift used to drive: from the gate through the doorway to the place where it stands
float tyres(vec2 p, float bend){ float s = p.x < 10.4 ? p.y - 7.3 : p.y > 4.3 ? length(p - vec2(10.4, 4.3)) - 3. : p.x - 13.4;
  if (p.x > 10.4 && p.y < 2.6) return 0.; float t = abs(abs(s + bend) - .43), o = abs(abs(length(p - vec2(-10.6, 3.2)) - 4.1) - .43) + step(p.x, -11.) * 9.;
  return smoothstep(.1, .05, t) + .8 * smoothstep(.09, .05, o); }
void ground(vec3 P, vec4 a, vec4 b, vec4 d, inout vec3 c, out float ro, out float h){
  vec2 u = P.xz; float px = max(length(fwidth(u)), .0004); vec4 m = wild(u * 4.3 + 11.), g = wild(u * 17. + 3.); // m and g show only close up
  // cement with sand: cloudy, with grains and pores
  c *= .66 + .42 * a.r + .22 * (b.g - .5) + .2 * (d.g - .5) + .22 * (m.g - .5) + .3 * (g.a - .5) + .14 * (d.a - .5);
  c = mix(c, c * vec3(1.05, 1., .92), smoothstep(.4, .7, b.g)); c = mix(c, c * vec3(.62,.58,.52), smoothstep(.55, .75, b.r) * .6);
  float pore = smoothstep(.74, .84, g.g * .7 + m.r * .3) * smoothstep(.004, .0012, px); c *= 1. - .5 * pore;
  // the top layer is worn off in places, coarse sand shows there
  float worn = smoothstep(.55, .62, a.g * .45 + b.r * .3 + d.g * .17 + m.g * .08); c = mix(c, c * (1.12 + .5 * (g.g - .5)) + .012, worn * .8);
  // saw cuts every 4 m with chipped edges, full of dirt
  vec2 j = 2. - abs(fract(u / 4.) - .5) * 4.; float jd = min(j.x, j.y), chip = .016 * smoothstep(.5, .8, d.g * .45 + b.g * .35 + m.g * .2), cut = smoothstep(.007 + 1.6 * chip + px, .003 + .5 * chip, jd) * (.75 + .25 * b.g);
  // cracks run in some of the slabs only
  vec2 w = u + .5 * (vec2(b.g, b.r) - .5) + .1 * (vec2(d.g, d.r) - .5) + .02 * (m.rg - .5); float where = smoothstep(.42, .54, a.g * .6 + b.r * .4), cr = where > 0. ? cracks(w * .42) : 1.;
  float line = smoothstep(.006 + px * .42, .002, cr) * where, side = smoothstep(.05, 0., cr) * where;
  c *= 1. - .3 * side * smoothstep(.4, .6, m.g); c *= 1. - .72 * max(cut, line * min(1., .4 + .003 / px));
  // rubber, oil, dust along the walls
  float rub = tyres(u, .12 * (a.r - .5) + .03 * (d.r - .5)) * smoothstep(.38, .6, b.g * .6 + d.g * .4); c *= 1. - .42 * rub;
  float oil = smoothstep(.66, .72, texture(tNoise, u * .083 + .4).g * .8 + .2 * d.g); c = mix(c, c * vec3(.4, .37, .33), oil * .8);
  float wall = min(min(${f(ROOM.x)} - abs(u.x), ${f(ROOM.z)} - abs(u.y)), abs(u.x - (${f(DIVIDER.x)})) - ${f(DIVIDER.hw)}), dust = smoothstep(.9, .05, wall + 1.2 * (b.r - .5) + .4 * (d.g - .5));
  float wet = smoothstep(.55, .66, a.r * .75 + b.g * .3), pud = smoothstep(.655, .685, a.r * .75 + b.g * .3);
  dust = max(dust * .75, smoothstep(.56, .8, d.g * .7 + m.g * .3) * .4) * (1. - wet); c = mix(c, vec3(.25, .235, .205) * (.75 + .5 * g.g), dust * .6);
  c *= mix(1., .5, wet); ro = mix(mix(.75, .62, oil), .28, wet); ro = mix(ro, .03, pud);
  float near = smoothstep(.006, .0015, px);
  h = (.0012 * d.g + near * (.0007 * m.g + .00025 * g.g - .0006 * pore) - .0012 * worn - .002 * max(cut, line) * near) * (1. - .85 * wet); }
void surf(int k, vec3 P, vec3 N, vec4 f, float sd, inout vec3 c, out float ro, out float me, out float h){
  vec2 u = f.xy + sd * 7.3; if (k < 3 || k == 6) u = abs(N.y) > .5 ? P.xz : abs(N.x) > .5 ? P.zy : P.xy;
  vec4 a = texture(tNoise, u * .055), b = wild(u * .23 + .3), d = wild(u * 1.3 + 5.); float v = u.y; vec2 e2 = min(f.xy, f.zw - f.xy); float e = min(e2.x, e2.y);
  ro = .9; me = 0.; h = 0.;
  if (k == 0) {
    ground(P, a, b, d, c, ro, h);
  } else if (k == 1) {
    vec4 m = wild(u * 4.7 + 9.); // seen only close up
    vec2 q = (u + (vec2(d.g, d.r) - .5) * .009) / vec2(.26, .078); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), g = abs(fract(q) - .5); float br = smoothstep(.49, .455, g.x) * smoothstep(.48, .37, g.y);
    br *= 1. - .7 * smoothstep(.68, .78, d.r * .3 + m.g * .3 + b.r * .4); // chipped bricks
    vec3 brick = mix(vec3(.27,.255,.23) * (.7 + .6 * m.g), mix(vec3(.20,.115,.085), vec3(.29,.18,.135), hash(id)) * (.45 + .5 * d.g + .5 * m.g), br);
    float edge = a.g * .6 + b.r * .5 + .05 * (d.g - .5) + .015 * (m.g - .5) + .1 * smoothstep(1., 0., v) + .06 * smoothstep(5.5, 8., v), pl = smoothstep(.70, .685, edge);
    float vp = v + .02 * (d.g - .5); // the painter's hand was not steady
    vec3 pla = mix(vec3(.45,.44,.40), vec3(.21,.265,.25), smoothstep(1.715, 1.705, vp)) * (.75 + .35 * b.g + .12 * (d.a - .5)) * (.86 + .28 * m.g);
    float chip = smoothstep(.635, .66, a.r * .3 + b.g * .3 + d.r * .22 + m.g * .18); // flakes of paint are gone; four scales, so it does not repeat
    pla = mix(pla, vec3(.37,.365,.34) * (.75 + .4 * m.g), chip * .7);
    pla = mix(pla, vec3(.36,.35,.32), smoothstep(.62, .66, edge) * .8);
    pla *= 1. - .1 * smoothstep(.012, .004, abs(vp - 1.71));
    float ck = smoothstep(.9, .97, b.b) * smoothstep(.42, .55, a.g); pla *= 1. - .6 * ck;
    pla *= mix(vec3(1.), vec3(.66,.60,.48), smoothstep(.5, .72, b.r * .6 + a.b * .4) * .8);
    float lip = smoothstep(.012, .003, fwidth(edge)); // the thickness of the plaster, from afar it would look like an outline
    brick *= 1. - .45 * lip * smoothstep(.73, .70, edge); pla *= 1. + .2 * lip * smoothstep(.67, .685, edge);
    c = mix(brick, pla, pl);
#ifdef PAPER
    c = mix(c, spray.rgb * (.85 + .25 * m.g), spray.a); pl = mix(pl, 1., spray.a); vp = mix(vp, 2., spray.a);
#elif defined(GRAFFITI)
    c = mix(c, spray.rgb * (.75 + .4 * m.g), spray.a * mix(.5 + .35 * br, 1. - .6 * chip, pl)); // dirt and streaks go over it
#endif
    c *= .74 + .34 * smoothstep(.2, .75, a.r * .5 + b.r * .5);
    float top = leak(u.x, ${f(ROOM.h)} - v, 4.5), sill = sillLeak(P, N, u.x, v);
    c *= mix(vec3(1.), vec3(.42,.39,.34), top * .85); c = mix(c, c * vec3(.62,.42,.27), sill * .9); c *= mix(.6, 1., smoothstep(0., .5, v + .2 * b.r));
    h = pl * (.004 + .012 * lip - .002 * ck) + (1. - pl) * br * .008 + .0015 * d.g + .0006 * m.g - .0012 * chip * pl; ro = mix(.95, PAINT, pl * step(vp, 1.71) * (1. - chip));
  } else if (k == 2) {
    c *= .6 + .45 * b.r + .3 * d.g; c *= .82 + .25 * a.g;
    if (abs(N.y) < .5) c *= mix(vec3(1.), vec3(.45,.42,.37), leak(u.x + f.z, ${f(ROOM.h)} - v, 4.5) * .8); h = .004 * d.g - .01 * smoothstep(.82, .9, b.b * d.b);
    if (f.w > .5 && f.w < .75 && abs(N.y) < .5 && P.y > .28 && f.z > .3) { float s = step(.5, fract((f.x + f.y) * 1.6)); c = mix(c, mix(vec3(.55,.52,.46), vec3(.26,.07,.055), s), .75 * smoothstep(.35, .55, b.g + .2 * d.g)); }
  } else if (k == 3) {
    float drip = texture(tNoise, vec2(u.x * .45, u.y * .03 + .2)).g, w = abs(N.y) > .5 ? P.x : u.x, s = sin(w * 26.), rib = 26.; if (abs(N.y) < .5 && P.x < -20.) { w = P.y; s = sin(w * 70.); rib = 70.; }
    s *= 1. - smoothstep(.7, 2.2, fwidth(w) * rib); // ribs thinner than a pixel would turn into dots
    h = s * .012; float ru = smoothstep(.5, .72, b.r * .6 + drip * .45 + .1 * (d.a - .5));
    c *= .8 + .3 * b.g; c = mix(c, vec3(.17,.075,.035) * (.6 + .8 * d.g), ru); c *= .78 + .22 * s; bool roof = abs(N.y) > .5; ro = mix(roof ? .64 : .46, .95, ru); me = (roof ? .15 : .4) * (1. - ru); // the old roof is dull
    if (abs(N.y) < .5 && f.w > 2. && P.x > -20. && e < .09) { c *= .8; h = 0.; }
  } else if (k == 4) {
    ro = .88; if (f.z > .7 && f.w > .7) crate(N, f, sd, b, c, h);
    else {
      sd = floor(sd * 1e3 + .5) / 1e3; float t = f.y / .3, id = floor(t), gap = smoothstep(.0, .05, fract(t)) * smoothstep(1., .95, fract(t));
      float gr = texture(tNoise, vec2(f.x * .25, f.y * 3.) + id * .37 + sd).g; c *= .55 + .7 * gr + .25 * (hash(vec2(id, sd)) - .5);
      c *= .35 + .65 * gap; c *= .7 + .4 * b.r; h = -.02 + .006 * gap + .002 * gr;
      c = mix(c, vec3(dot(c, vec3(.33))), .25 + .5 * hash(vec2(sd, 3.)));
    }
  } else if (k == 5) {
    float ru = smoothstep(.46, .64, b.g * .55 + d.g * .3 + .2 * smoothstep(.02, .0, e)); c *= .75 + .35 * b.r; c = mix(c, vec3(.15,.07,.035) * (.5 + d.g), ru * .85); ro = mix(.6, .9, ru); me = .15 * (1. - ru); // old paint, not chrome
    c *= .85 + .3 * wild(u * 4.7).g; h = .001 * d.g;
  } else if (k == 6) {
    c *= .65 + .4 * a.g + .15 * b.r; c *= .8 + .28 * smoothstep(.2, .75, b.g);
    if (abs(N.y) < .5) c *= mix(vec3(1.), vec3(.48,.42,.32), leak(u.x, ${f(OFFICE.h)} - v, 2.) * .85);
    float pe = smoothstep(.7, .72, b.r * .8 + d.g * .2); c = mix(c, vec3(.36,.33,.29), pe); c = mix(c, c * vec3(.62,.70,.62), smoothstep(1.32, 1.30, v)); h = -.003 * pe;
  } else if (k == 7) {
    c *= .75 + .3 * b.g; c *= 1. - .35 * smoothstep(.006, .002, abs(f.x - f.z * .5)); c = mix(c, vec3(.42,.36,.25), .5 * step(abs(f.x - f.z * .5), .03) * step(.5, abs(N.y) + step(f.w - .1, f.y))); c *= .8 + .2 * smoothstep(0., .03, e);
  } else { c *= .7 + .5 * b.g; ro = .7; }
#ifdef PAPER
  if (k != 1) c = mix(c, spray.rgb * (.65 + .35 * b.g + .2 * d.g), spray.a);
  ro = mix(ro, .92, spray.a); me *= 1. - spray.a; h = mix(h, .0025 * b.b + .001 * d.g, spray.a); // slightly wavy sheet
#elif defined(GRAFFITI)
  if (k != 1) c = mix(c, spray.rgb * (.7 + .5 * b.g), spray.a * mix(.5, 1., smoothstep(.76, .58, d.r * .5 + b.g * .5)));
#endif
}`;

export const VS_STATIC = /* glsl */ `
attribute vec3 aCol; attribute vec2 aLm; attribute vec4 aF; attribute vec2 aK;
#ifdef GRAFFITI
attribute vec2 aG; varying vec2 vG;
#endif
varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
void main(){ vP = position; vN = normal; vC = aCol; vL = aLm; vF = aF; vK = aK;
#ifdef GRAFFITI
  vG = aG;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const FS_STATIC =
  COMMON +
  RANGE +
  BUMP +
  SURF +
  /* glsl */ `
uniform sampler2D tLM; varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
#ifdef GRAFFITI
uniform sampler2D tGraf; varying vec2 vG;
#endif
void main(){
#ifdef GRAFFITI
  spray = texture2D(tGraf, vG); if (spray.a < .01) discard; // the wall itself is already drawn
  spray.rgb = pow(spray.rgb / spray.a, vec3(2.2));
#endif
  vec3 N = normalize(vN), c = vC, V = normalize(cameraPosition - vP); float ro, me, h;
  surf(int(vK.x + .5), vP, N, vF, vK.y, c, ro, me, h);
  vec3 L = vL.x < 0. ? amb(vP + N * .3, N) : texture2D(tLM, vL).rgb;
  float dist = length(cameraPosition - vP); vec3 B = normalize(mix(bump(vP, N, h), N, smoothstep(8., 26., dist)));
  vec3 q = vP + N * .35; L *= clamp(dot(amb(q, B), vec3(1.)) / max(dot(amb(q, N), vec3(1.)), 1e-3), .35, 1.9);
  vec3 o = c * (1. - me * .6) * (L + dyn(vP, B));
  if (ro < .75) { // rough surfaces reflect a blurred room: small bumps widen the blur instead of tearing the picture
    float rg = smoothstep(.1, .4, ro), wide = rg * length(B - N); vec3 R = reflect(-V, normalize(mix(B, N, rg * .7))); float f = pow(1. - max(dot(N, V), 0.), 5.); vec3 F = mix(vec3(.03), c, me); F += (1. - ro) * (1. - F) * f;
    float occ = clamp(dot(L, vec3(.33)) * 5., 0., 1.); o += F * env(vP, R, ro * ro * .9 + .004 + wide * .5) * occ * (1. - ro * .8) * smoothstep(.75, .6, ro); }
  gl_FragColor = vec4(pack(fog(o, vP)), 1.);
}`;
export const VS_DYN = /* glsl */ `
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
export const FS_DYN =
  COMMON +
  RANGE +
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
  gl_FragColor = vec4(pack(fog(o, vP)), uMask);
}`;
