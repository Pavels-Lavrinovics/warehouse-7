// GLSL for the level and for moving objects
import { IMAGE } from '../config.js';
import {
  panes,
  PV,
  SKYLIGHTS,
  ROOM,
  WIN,
  WINDOWS_X,
  WINDOWS_Z,
  GATE,
  DIVIDER,
  DOORWAY,
  OFFICE,
  FORKLIFT,
  shown,
} from '../level.js';

import { OCCLUSION } from './occlusion.js';

const f = (x) => x.toFixed(2); // a GLSL float
// 1 between the sides of the windows of a wall, u runs along it
const sillRow = (u, centers) =>
  `box1(mod(${u} - (${f(centers[0] - WIN.step / 2)}), ${f(WIN.step)}) - ${f(WIN.step / 2)}, ${f(WIN.hw)}, w)`;
// the same, only at the height of the windows
const windowRow = (u, centers) =>
  `${sillRow(u, centers)} * box1(q.y - ${f((WIN.y0 + WIN.y1) / 2)}, ${f((WIN.y1 - WIN.y0) / 2)}, w)`;

// How much rain gets in through every window of a wall: from .3 with all the glass in place to 1.5
const PANES = 12; // in one window
const rain = (centers, axis, wall) => {
  const o = axis === 'x' ? 0 : 2,
    kept = (c) => panes.filter((p) => p.axis === axis && p.c[2 - o] * wall > 0 && Math.abs(p.c[o] - c) < WIN.hw).length;
  const list = centers.map((c) => f(Math.min(1.5, 0.3 + 0.3 * (PANES - kept(c)))));
  return `float[${list.length}](${list.join()})`;
};
// the wind blew through two windows next to each other and flooded the floor along the wall
// and further into the hall: x, z, half width, half length
const STORM = [
  [5.4, 12.6, 2.9, 1.2],
  [7.4, 10.4, 0.9, 1.7],
];
// the roof leaks here: x, z, radius
const LEAKS = [
  [-5.8, -2.3, 1.3],
  [-16.2, 9.3, 1.7],
  [8.9, -7.4, 1.1],
  [17.3, -11, 1.6],
  [-1.9, -7.7, 1],
];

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

// distance from the openings in the walls of the office
const OPENINGS = `(abs(N.z) > .5 ? min(length(max(vec2(abs(P.x - ${f((OFFICE.door[0] + OFFICE.door[1]) / 2)}) - ${f((OFFICE.door[1] - OFFICE.door[0]) / 2)}, P.y - 2.2), 0.)), length(max(vec2(abs(P.x - ${f((OFFICE.window[0] + OFFICE.window[1]) / 2)}) - ${f((OFFICE.window[1] - OFFICE.window[0]) / 2)}, abs(P.y - 1.65) - .65), 0.))) : P.x < 11. ? length(max(vec2(abs(P.z - (${f((OFFICE.side[0] + OFFICE.side[1]) / 2)})) - ${f((OFFICE.side[1] - OFFICE.side[0]) / 2)}, P.y - 2.2), 0.)) : -9. - P.z)`;
// plaster came off around the door
const BESIDE_DOOR = shown('panels')
  ? `if (P.z > ${f(ROOM.z - 0.1)}) edge += .34 * smoothstep(.36, .0, length(max(vec2(abs(P.x - (${f(DOORWAY.x)})) - ${f(DOORWAY.hw)}, P.y - ${f(DOORWAY.h)}), 0.)) + .3 * (b.g - .5));`
  : '';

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
// One face of a cardboard box. b and d are the large and the middle noise. The lid is two flaps with tape
// over the seam; the tape hangs down a little on the two sides where the seam ends.
void carton(vec3 N, vec4 f, float sd, float face, vec4 b, vec4 d, inout vec3 c, inout float ro, out float h){
  vec2 p = f.xy, s = f.zw, mid = s * .5, e = min(p, s - p); float px = max(length(fwidth(p)), .0004), near = smoothstep(.004, .001, px);
  bool lid = abs(N.y) > .5, alongX = hash(vec2(sd, 1.)) < .5, end = !lid && (abs(N.x) > .5) == alongX;
  float r1 = hash(vec2(sd, 2.)), r2 = hash(vec2(sd, 3.)), r3 = hash(vec2(face, 4.)), r4 = hash(vec2(face, 5.));
  vec4 m = wild(p * 4.3 + face * 3.1); float fib = texture(tNoise, p * vec2(9., 2.3) + face).r;
  // paper: every box has its own shade, old ones are grey and dark
  vec3 grey = vec3(dot(c, vec3(.3, .5, .2))) * vec3(1.05, 1., .9); c = mix(c, grey, .25 * r2) * vec3(1.06, 1., .9) * (.78 + .4 * r1);
  c *= .8 + .2 * b.g + .16 * (d.g - .5) + .16 * (m.g - .5) + .14 * (fib - .5) + .1 * (m.a - .5) + .1;
  // the waves inside the board show through
  float flute = sin((lid && alongX ? p.y : p.x) * 785.) * smoothstep(.0028, .0009, px); c *= 1. + .035 * flute * (.4 + m.r);
  h = .024 * b.r + .007 * d.r + near * (.0006 * m.g + .00006 * flute);
  // crushed corners with a fold across
  vec2 cn = step(mid, p); float cr = hash(cn + face * 3.), size = .03 + .17 * cr * cr; vec2 lean = .7 + .6 * vec2(hash(cn + face + 7.), hash(cn + face + 9.));
  float fold = dot(e, lean) - size + .05 * (d.g - .5) + .012 * (m.g - .5), in1 = smoothstep(.006 + px, -.006 - px, fold);
  c *= 1. - .16 * in1 * (.5 + m.r); c *= 1. + .28 * smoothstep(.004 + px, 0., abs(fold)) * min(1., .004 / px + .2) * smoothstep(.35, .6, m.r + .2 * cr);
  h -= .1 * max(-fold, 0.) * in1;
  // soft creases across the board
  float bend = abs(dot(p - mid * (.6 + .8 * r3), normalize(vec2(r4 - .5, .25 + r3))) + .09 * (b.g - .5) + .02 * (d.g - .5)), crease = smoothstep(.009 + px, 0., bend) * smoothstep(.45, .62, b.r * .5 + d.g * .5) * step(.4, r3);
  c *= 1. + .13 * crease; h -= .0016 * crease * near;
  // edges are rubbed down to pale fibre
  float ed = min(e.x, e.y), rub = smoothstep(.013, .001, ed + .012 * (m.g - .5)) * smoothstep(.4, .62, d.g * .6 + m.r * .4); c = mix(c, c * 1.25 + .006, rub * .5);
  // water: a dark foot or a stain, with the sharp brown line it leaves when it dries
  float lev = lid ? .57 - (b.g * .75 + d.g * .25) : p.y - s.y * (.55 * r1 - .12) - .3 * (b.g - .5) - .08 * (d.g - .5);
  float wet = step(.65, r2) * smoothstep(.012 + px, -.012, lev), tide = step(.65, r2) * smoothstep(.014 + px, 0., abs(lev)) * (.5 + .5 * d.r); c *= mix(vec3(1.), vec3(.66,.58,.48), wet * .75); c *= 1. - .3 * tide;
  if (!lid) { c *= mix(vec3(.6,.57,.53), vec3(1.), smoothstep(-.02, .16, p.y + .12 * (d.g - .5)));
    // the glued joint of the board, a hole for the hand
    if (r3 < .4) { float j = p.x - .036 - .003 * (m.r - .5); c *= 1. - .4 * smoothstep(.0015 + px, 0., abs(j)) * min(1., .0025 / px); h += .0012 * smoothstep(.002 + px, -.002 - px, j); }
    if (end && r1 > .6 && s.y > .5) { vec2 q = vec2(max(abs(p.x - mid.x) - .035, 0.), p.y - s.y * (.66 + .14 * r4)); float hole = length(q) - .016 - .003 * (m.g - .5); c *= 1. + .25 * smoothstep(.005, .001, abs(hole - .003)); c *= mix(.09, 1., smoothstep(-.001 - px, .001 + px, hole)); } }
  float torn = 0.;
  // seam and tape: q across, l along or down from the edge
  if (lid || end) { float q = lid && alongX ? p.y - mid.y : p.x - mid.x, l = lid ? (alongX ? p.x : p.y) : s.y - p.y, opened = step(.85, hash(vec2(sd, 6.)));
    q += .004 * (d.r - .5);
    if (lid) { float gw = mix(.0012, .006, opened) * (.5 + b.g); c *= mix(1., .22, smoothstep(gw + .001 + px, gw, abs(q)) * min(1., 2. * gw / px + .15)); h -= .004 * smoothstep(.03, 0., abs(q)) * (.4 + opened); }
    float w = .024 + .012 * hash(vec2(sd, 7.)), tq = q + (hash(vec2(sd, 8.)) - .5) * (lid ? .03 * (l - .4) : .012), tail = lid ? 1. : .06 + .1 * r3 + .02 * (texture(tNoise, vec2(q * 5., face)).g - .5) - l;
    float peel = lid ? smoothstep(.72, .74, d.g * .5 + b.r * .5) : 0.;
    // tape pulled off in a hurry takes the top layer of paper with it: one spot on some of the boxes
    float at = lid ? (alongX ? s.x : s.y) * (.15 + .7 * r3) : .07 + .1 * r3, reach = lid ? .08 + .12 * r4 : .05 + .05 * r4;
    torn = step(.45, hash(vec2(sd, 10.))) * step(lid ? .25 : .5, hash(vec2(face, 12.)));
    torn *= smoothstep(0., .05 + 12. * px, 1. - length(vec2(tq / (w * 1.4), (l - at) / reach)) + 1.1 * (m.g - .5) + .6 * (d.g - .5));
    c = mix(c, c * (1.42 + .16 * sin(p.x * 785.) * near), torn); h -= .0012 * torn; peel = max(peel, torn);
    float tape = smoothstep(px + .0005, -px - .0005, abs(tq) - w) * smoothstep(-px - .0005, px + .0005, tail) * (1. - peel) * (1. - opened);
    // where the tape was pulled off the paper is pale
    c = mix(c, c * 1.14, opened * smoothstep(.003, -.003, abs(tq) - w) * smoothstep(-.004, .004, tail) * smoothstep(.4, .55, m.g * .5 + d.g * .5) * .7);
    bool clear = hash(vec2(sd, 9.)) < .5; float wr = texture(tNoise, vec2(tq * 7., l * 1.1) + face).g, air = smoothstep(.5, .66, wr * .6 + m.r * .4);
    vec3 tc = clear ? c * vec3(1.25, 1.12, .8) : vec3(.17, .085, .035) * (.8 + .4 * wr); tc = mix(tc, tc * 1.35 + .01, air * .6);
    tc *= 1. - .3 * smoothstep(.004 + px, 0., abs(abs(tq) - w)); // dirt sticks to the edges
    c = mix(c, tc, tape); ro = mix(ro, .42 + .2 * m.g, tape); h = mix(h, h + .0008 + .0012 * wr * near, tape); }
  // dust lies on the lids, thinner where somebody took hold of the box
  if (lid) { float du = (.12 + .3 * r1) * smoothstep(.2, .6, b.g * .5 + d.r * .35 + m.g * .25) * (1. - .7 * torn); c = mix(c, vec3(.23,.215,.19) * (.8 + .4 * m.g), du); ro = mix(ro, .9, du * 1.2); }
}
// The concrete floor. a, b and d are noises from large to small.
// distance from a net of cracks, in cells: the border between the nearest two of random points
float cracks(vec2 u){ vec2 i = floor(u), q = u - i; float d1 = 9., d2 = 9.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), n = i + g; float e = length(g + vec2(hash(n), hash(n + 37.)) - q); if (e < d1) { d2 = d1; d1 = e; } else d2 = min(d2, e); }
  return d2 - d1; }
// Where rain gets in, 0 to 1: skylights, windows with broken glass, the gate, a few holes in the roof
float beside(float along, float first, float away, float rain){ float x = along - first, i = floor(x / ${f(WIN.step)} + .5);
  x += 1.2 * (hash(vec2(i, first)) - .5) - ${f(WIN.step)} * i; // not right in the middle of the window
  return rain * smoothstep(${f(WIN.hw + 0.3)}, ${f(WIN.hw - 1)}, abs(x) * (1.4 - .3 * rain)) * smoothstep(1. + 2.6 * rain, 1.5 * rain, away); }
float rained(vec2 u, float n){
  float s = u.x < ${f(-ROOM.x)} ? 1. : smoothstep(4.5, .5, u.x + ${f(ROOM.x)} + 2. * n) * smoothstep(${f(GATE.hw + 0.8)}, ${f(GATE.hw - 0.8)}, abs(u.y));
  ${SKYLIGHTS.map((k) => `s = max(s, smoothstep(1.3, -.5, length(max(abs(u - vec2(${f(k[0])}, ${f(k[1])})) - vec2(${f(k[2])}, ${f(k[3])}), 0.)) + 1.6 * n));`).join('\n  ')}
  int i = clamp(int(floor((u.x - (${f(WINDOWS_X[0])})) / ${f(WIN.step)} + .5)), 0, ${WINDOWS_X.length - 1}), k = clamp(int(floor((u.y - (${f(WINDOWS_Z[0])})) / ${f(WIN.step)} + .5)), 0, ${WINDOWS_Z.length - 1});
  float north = ${rain(WINDOWS_X, 'x', -1)}[i], south = ${rain(WINDOWS_X, 'x', 1)}[i], east = ${rain(WINDOWS_Z, 'z', 1)}[k];
  s = max(s, beside(u.x + n, ${f(WINDOWS_X[0])}, ${f(ROOM.z)} - abs(u.y) + 2.5 * n, u.y < 0. ? north : south));
  if (u.y > ${f(WINDOWS_Z[0] - WIN.step / 2)}) s = max(s, beside(u.y + n, ${f(WINDOWS_Z[0])}, ${f(ROOM.x)} - u.x + 2.5 * n, east));
  ${LEAKS.map(([x, z, q]) => `s = max(s, smoothstep(${f(q)}, ${f(q * 0.4)}, length(u - vec2(${f(x)}, ${f(z)})) + n));`).join('\n  ')}
  if (u.x > ${f(OFFICE.x)} && u.y < ${f(OFFICE.z)}) return -.4; // the office has its own ceiling
  ${STORM.map((k) => `s = max(s, 1.5 * smoothstep(1.7, 0., length(max(abs(u - vec2(${f(k[0])}, ${f(k[1])})) - vec2(${f(k[2])}, ${f(k[3])}), 0.)) + 2. * n));`).join('\n  ')}
  return s; }
// how high water stands, from the three noises of surf(); above PUDDLE it is a puddle. Also drawn into a map for the sounds.
float water(vec2 u, vec4 a, vec4 b, vec4 d){ return .3 * a.r + .5 * b.g + .2 * d.g - .17 + .35 * rained(u, b.r - .5); }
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
  // oil, dust along the walls
  float oil = smoothstep(.66, .72, texture(tNoise, u * .083 + .4).g * .8 + .2 * d.g); c = mix(c, c * vec3(.4, .37, .33), oil * .8);
  float wall = min(min(${f(ROOM.x)} - abs(u.x), ${f(ROOM.z)} - abs(u.y)), abs(u.x - (${f(DIVIDER.x)})) - ${f(DIVIDER.hw)}), dust = smoothstep(.9, .05, wall + 1.2 * (b.r - .5) + .4 * (d.g - .5));
  // rain water stands in the lowest places and soaks into the concrete around them: wet concrete is dark but hardly shines
  float low = water(u, a, b, d), wet = smoothstep(.575, .635, low + .05 * (d.g - .5) + .02 * (m.g - .5)), film = smoothstep(.67, .72, low), pud = smoothstep(.715, .74, low);
  dust = max(dust * .75, smoothstep(.56, .8, d.g * .7 + m.g * .3) * .4) * (1. - wet); c = mix(c, vec3(.25, .235, .205) * (.75 + .5 * g.g), dust * .6);
  c *= mix(vec3(1.), vec3(.35, .338, .32), wet); ro = mix(mix(.75, .62, oil), .6, wet); ro = mix(ro, .32, film); ro = mix(ro, .03, pud);
  float near = smoothstep(.006, .0015, px);
  h = (.0012 * d.g + near * (.0007 * m.g + .00025 * g.g - .0006 * pore) - .0012 * worn - .002 * max(cut, line) * near) * (1. - .3 * wet) * (1. - .9 * film); }
void surf(int k, vec3 P, vec3 N, vec4 f, float sd, inout vec3 c, out float ro, out float me, out float h){
  vec2 u = f.xy + sd * 7.3; if (k < 3 || k == 6) u = abs(N.y) > .5 ? P.xz : abs(N.x) > .5 ? P.zy : P.xy;
  float face = 0.;
  if (k == 7) { // rounded for hash(), see crate(); every side of a box has its own noise
    sd = floor(sd * 1e3 + .5) / 1e3; face = floor(fract(sd * 7.13 + dot(floor(N + .5), vec3(.137, .291, .473))) * 97.) * .173; u += face * 5.3; }
  vec4 a = texture(tNoise, u * .055), b = wild(u * .23 + .3), d = wild(u * 1.3 + 5.); float v = u.y; vec2 e2 = min(f.xy, f.zw - f.xy); float e = min(e2.x, e2.y);
  ro = .9; me = 0.; h = 0.;
  if (k == 0) {
    ground(P, a, b, d, c, ro, h);
  } else if (k == 1 || (k == 6 && abs(N.y) < .5)) {
    bool room = P.x > ${f(OFFICE.x + 0.1)} && P.z < ${f(OFFICE.z - 0.1)} && P.y < ${f(OFFICE.h + 0.1)}; float line = room ? 1.31 : 1.71; // the office has its own paint
    vec4 m = wild(u * 4.7 + 9.); // seen only close up
    vec2 q = (u + (vec2(d.g, d.r) - .5) * .009) / vec2(.26, .078); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), g = abs(fract(q) - .5); float br = smoothstep(.49, .455, g.x) * smoothstep(.48, .37, g.y);
    br *= 1. - .7 * smoothstep(.68, .78, d.r * .3 + m.g * .3 + b.r * .4); // chipped bricks
    vec3 brick = mix(vec3(.27,.255,.23) * (.7 + .6 * m.g), mix(vec3(.20,.115,.085), vec3(.29,.18,.135), hash(id)) * (.45 + .5 * d.g + .5 * m.g), br);
    float edge = a.g * .6 + b.r * .5 + .05 * (d.g - .5) + .015 * (m.g - .5) + .1 * smoothstep(1., 0., v) + .06 * smoothstep(5.5, 8., v); ${BESIDE_DOOR}
    if (k == 6) edge += .05 * smoothstep(.3, 0., ${OPENINGS}) - .03; if (room) edge += .06 * smoothstep(.5, 0., ${f(OFFICE.h)} - v) - .015;
    float pl = smoothstep(.70, .685, edge);
    float vp = v + .02 * (d.g - .5); // the painter's hand was not steady
    vec3 pla = (room ? mix(vec3(.41,.39,.325), vec3(.2,.225,.165), smoothstep(line + .004, line - .004, vp)) : mix(vec3(.45,.44,.40), vec3(.21,.265,.25), smoothstep(1.715, 1.705, vp))) * (.75 + .35 * b.g + .12 * (d.a - .5)) * (.86 + .28 * m.g);
    float chip = smoothstep(.635, .66, a.r * .3 + b.g * .3 + d.r * .22 + m.g * .18); // flakes of paint are gone; four scales, so it does not repeat
    pla = mix(pla, vec3(.37,.365,.34) * (.75 + .4 * m.g), chip * .7);
    pla = mix(pla, vec3(.36,.35,.32), smoothstep(.62, .66, edge) * .8);
    pla *= 1. - .1 * smoothstep(.012, .004, abs(vp - line));
    pla *= mix(vec3(1.), vec3(.66,.60,.48), smoothstep(.5, .72, b.r * .6 + a.g * .4) * .8);
    float lip = smoothstep(.01, .0025, length(fwidth(u))); // the thickness of the plaster, from afar it would look like an outline
    brick *= 1. - .45 * lip * smoothstep(.73, .70, edge); pla *= 1. + .2 * lip * smoothstep(.67, .685, edge);
    c = mix(brick, pla, pl);
#ifdef PAPER
    c = mix(c, spray.rgb * (.85 + .25 * m.g), spray.a); pl = mix(pl, 1., spray.a); vp = mix(vp, 2., spray.a);
#elif defined(GRAFFITI)
    c = mix(c, spray.rgb * (.75 + .4 * m.g), spray.a * mix(.5 + .35 * br, 1. - .6 * chip, pl)); // dirt and streaks go over it
#endif
    c *= .74 + .34 * smoothstep(.2, .75, a.r * .5 + b.r * .5);
    float top = room ? leak(u.x + 9., ${f(OFFICE.h)} - v, 2.2) : leak(u.x, ${f(ROOM.h)} - v, 4.5), sill = room ? 0. : sillLeak(P, N, u.x, v);
    c *= mix(vec3(1.), vec3(.42,.39,.34), top * .85); c = mix(c, c * vec3(.62,.42,.27), sill * .9); c *= mix(.6, 1., smoothstep(0., .5, v + .2 * b.r));
    h = pl * (.004 + .012 * lip) + (1. - pl) * br * .008 + .0015 * d.g + .0006 * m.g - .0012 * chip * pl; ro = mix(.95, PAINT, pl * step(vp, line) * (1. - chip));
  } else if (k == 2) {
    c *= .6 + .45 * b.r + .3 * d.g; c *= .82 + .25 * a.g;
    if (abs(N.y) < .5) c *= mix(vec3(1.), vec3(.45,.42,.37), leak(u.x + f.z, ${f(ROOM.h)} - v, 4.5) * .8); h = .004 * d.g - .01 * smoothstep(.82, .9, b.b * d.b);
    if (f.w > .5 && f.w < .75 && abs(N.y) < .5 && P.y > .28 && f.z > .3) { float s = step(.5, fract((f.x + f.y) * 1.6)); c = mix(c, mix(vec3(.55,.52,.46), vec3(.26,.07,.055), s), .75 * smoothstep(.35, .55, b.g + .2 * d.g)); }
  } else if (k == 9) { // steel angle of the gate: warning stripes, matte, rust from the edges
    float along = abs(N.y) > .5 || P.y > 4. ? P.z : P.y, over = abs(N.x) > .5 ? (P.y > 4. ? P.y : abs(P.z)) : P.x, s = smoothstep(-.03, .03, sin((along + over) * 25.));
    vec4 q = texture(tNoise, vec2(along * .9, over * 1.1 + .4)), z = texture(tNoise, vec2(along, over) * 3.7);
    c = mix(vec3(.022, .021, .02), c * (.8 + .5 * q.g), s) * (.8 + .5 * z.g); c = mix(c, vec3(.06, .055, .048), .45 * smoothstep(.35, .6, b.r));
    float ru = .5 * q.r + .3 * z.g + .2 * q.g + .1 * smoothstep(.5, 0., P.y) - .6, on = smoothstep(0., .014, ru); c = mix(c * mix(vec3(1.), vec3(.6, .45, .33), smoothstep(-.04, 0., ru)), mix(vec3(.05,.026,.017), vec3(.16,.07,.032), z.g) * (.6 + .8 * z.a), on);
    ro = .97; h = .0008 * (1. - on) + .0009 * z.g * on;
  } else if (k == 3 && P.x < -20. && abs(N.y) < .5) { // the roller door has rusted through and through
    float run = texture(tNoise, vec2(u.x * .7, u.y * .045 + .2)).g, s = sin(P.y * 70.) * (1. - smoothstep(.7, 2.2, fwidth(P.y) * 70.)); vec4 z = texture(tNoise, vec2(u.x * 3.1, u.y * 2.3));
    float t = b.r * .4 + run * .35 + d.g * .25; c = mix(vec3(.05, .029, .021), vec3(.135, .069, .04), smoothstep(.36, .56, t)); c = mix(c, vec3(.2, .115, .066), .7 * smoothstep(.55, .68, z.g * .5 + b.g * .5));
    c = mix(c, vec3(.022,.017,.015), .75 * smoothstep(.52, .66, a.r * .4 + run * .3 + d.r * .3)); c *= (.65 + .7 * z.a) * (.78 + .3 * s);
    c *= mix(1., .55, smoothstep(.35, 0., P.y - 2.3)); h = s * .012 + .0016 * z.g; ro = .97;
  } else if (k == 3 && abs(N.y) > .5 && P.y > 5.) { // the roof: dull old sheets, rust, dark wet places under the holes
    float s = sin(P.x * 26.); s *= 1. - smoothstep(.7, 2.2, fwidth(P.x) * 26.); vec4 z = texture(tNoise, P.xz * .9), r2 = texture(tNoise, vec2(P.x * .19, P.z * .07));
    float sheet = hash(vec2(floor(P.x / 1.1), floor((P.z + 40.) / 3.4))), lap = smoothstep(.05, .0, abs(fract((P.z + 40.) / 3.4) - .5) * 3.4 - 1.67);
    c *= 1. + .8 * b.g + .6 * (sheet - .5); float ru = smoothstep(.44, .56, b.r * .45 + r2.r * .3 + z.g * .25 + .1 * (sheet - .5) + .05 * lap);
    c = mix(c, mix(vec3(.085,.043,.028), vec3(.23,.1,.047), z.g) * (.7 + .7 * z.a), ru * .92);
    float wet = 0.; ${LEAKS.map(([x, z, r]) => `wet = max(wet, 1. - length(P.xz - vec2(${f(x)}, ${f(z)})) / ${f(r * 1.7)});`).join(' ')}
    float rim = wet * .55 + .9 * (b.r - .5) + .45 * (r2.r - .5) + .25 * (z.r - .5) - .05; wet = max(smoothstep(0., .1, rim) * step(.001, wet) * (.75 + .25 * smoothstep(.12, .0, rim)), .7 * smoothstep(.6, .68, a.g * .4 + b.g * .4 + z.g * .2));
    c *= mix(vec3(1.), vec3(.42, .4, .42), wet); c *= .8 + .2 * s; h = s * .012; ro = .97;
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
    c *= .85 + .3 * wild(u * 4.7).g; h = .001 * d.g; if (P.y > 6.) { ro = .97; me = 0.; } // the trusses are as dull as the roof
  } else if (k == 6 && N.y < -.5) { // ceiling: whitewash comes off the concrete, slabs with open joints, damp around the hole
    float gap = 9.; ${OFFICE.holes.map(([x0, x1, z0, z1]) => `gap = min(gap, length(max(abs(P.xz - vec2(${f((x0 + x1) / 2)}, ${f((z0 + z1) / 2)})) - vec2(${f((x1 - x0) / 2)}, ${f((z1 - z0) / 2)}), 0.)));`).join(' ')}
    vec4 m = wild(u * 4.7 + 9.); float t = .42 * b.r + .26 * a.r + .2 * d.g + .12 * m.g + .16 * smoothstep(.45, 0., gap), off = smoothstep(.5, .508, t), px = max(length(fwidth(u)), .0004);
    c = mix(vec3(.43,.42,.37) * (.62 + .45 * b.g + .2 * m.g), vec3(.25,.24,.22) * (.5 + .5 * d.g + .5 * m.g), off);
    vec2 w = u + .3 * (b.gr - .5) + .05 * (d.gr - .5); float some = smoothstep(.48, .56, a.g * .6 + b.g * .4), cr = some > 0. ? cracks(w * .55) : 1.; c *= 1. - .6 * some * smoothstep(.006 + px * .5, .002, cr);
    float j = abs(fract(P.x / 1.48 + .3) - .5) * 1.48, gone = smoothstep(.42, .55, texture(tNoise, vec2(floor(P.x / 1.48) * .37, P.z * .21)).r); c *= 1. - mix(.18, .72, gone) * smoothstep(.006 + .012 * gone * d.g + px, .003, j);
    float far = gap + 1.5 * (b.r - .5) + .4 * (d.r - .5);
    c *= mix(vec3(1.), vec3(.6,.47,.34), max(smoothstep(.9, .55, far) * .55, .5 * smoothstep(.07, 0., abs(far - .85)))); c = mix(c, c * vec3(.5,.47,.42), smoothstep(.56, .7, b.b * .4 + a.r * .6));
    ro = .97; h = (1. - off) * .002 + .001 * d.g + .0007 * m.g;
  } else if (k == 6) {
    c *= .65 + .4 * a.g + .15 * b.r; c *= .8 + .28 * smoothstep(.2, .75, b.g);
    float pe = smoothstep(.7, .72, b.r * .8 + d.g * .2); c = mix(c, vec3(.36,.33,.29), pe); h = -.003 * pe;
  } else if (k == 7) {
    carton(N, f, sd, face, b, d, c, ro, h);
  } else { c *= .7 + .5 * b.g; ro = .7; }
#ifdef PAPER
  if (k != 1) c = mix(c, spray.rgb * (.65 + .35 * b.g + .2 * d.g), spray.a);
  ro = mix(ro, .92, spray.a); me *= 1. - spray.a; h = mix(h, .0025 * b.b + .001 * d.g, spray.a); // slightly wavy sheet
#elif defined(GRAFFITI)
  if (k != 1) c = mix(c, spray.rgb * (.7 + .5 * b.g), spray.a * mix(.5, 1., smoothstep(.76, .58, d.r * .5 + b.g * .5)));
#endif
}`;

// A bare concrete column. dep is how deep the surface lies under the original face, rust is how much runs over it.
const COLUMN = /* glsl */ `
#ifdef COLUMN
varying vec3 vS, vD;
void column(vec3 P, vec3 N, vec4 f, float sd, inout vec3 c, out float ro, out float h){
  float px = max(length(fwidth(P)), .0004); vec2 u = (abs(N.y) > .5 ? P.xz : abs(N.x) > .5 ? P.zy : P.xy) + floor(sd * 1e3 + .5) * .0173 + 3.1 * N.xz;
  vec4 a = texture(tNoise, u * .17), b = wild(u * .55), d = wild(u * 2.3), g = texture(tNoise, u * 7.1); float dep = vD.x, y = P.y, tall = step(1., f.w);
  // cement skin: blotches, remains of whitewash, marks of the boards it was cast in
  c *= .5 + .55 * b.g + .35 * (a.g - .3) + .16 * (g.g - .5);
  float lime = smoothstep(.485, .52, .47 * a.r + .45 * b.r + .08 * d.g + .05 * smoothstep(1., 3., y)); c = mix(c, vec3(.4, .4, .375) * (.7 + .5 * d.g), lime * .5);
  float board = abs(fract(f.x / .138 + .02 * b.r) - .5) * .138, joint = abs(fract((y + .4) / 1.45) - .5) * 1.45; c *= 1. - .22 * smoothstep(.0035, .0, .069 - board) * smoothstep(.01, .003, px) * (1. - lime); c *= 1. - .3 * smoothstep(.006 + px, .0, .725 - joint - .004 * d.g) * tall;
  // small holes left by air bubbles
  float hole = smoothstep(.76, .82, wild(u * 8. + 1.7).g) * smoothstep(.5, .62, b.r * .5 + a.r * .5) * smoothstep(.006, .002, px); c *= 1. - .35 * hole;
  // water from the roof, damp and dirt from the floor
  float wet = leak(u.x * 1.7, ${f(ROOM.h)} - y, 5.5); c *= mix(vec3(1.), vec3(.42, .4, .36), wet * .85); c *= mix(vec3(.45, .43, .39), vec3(1.), smoothstep(-.1, .8, y + .7 * (b.r - .5)));
  // cracks: thin winding lines, some run up along the hidden bars
  float where = smoothstep(.45, .56, texture(tNoise, u * .083 + .7).g * .6 + a.r * .4);
  float cr = where > 0. ? cracks((u + .35 * (vec2(b.g, b.r) - .5) + .08 * (vec2(d.g, d.r) - .5)) * vec2(1.15, .62)) : 1., crack = smoothstep(.008 + px, .002, cr - .012 * (d.r - .4)) * where;
  // short crooked ones near the edges, where the bars rust inside: each wanders off its line and fades out
  float eu = min(f.x, f.z - f.x), es = sd * 7. + N.x * 1.3 + N.z * 2.7 + step(f.z * .5, f.x) * 4.1; vec4 e1 = texture(tNoise, vec2(es, y * .21)), e2 = texture(tNoise, vec2(es + .37, y * .9));
  float bar = abs(eu - .07 - .3 * (e1.r - .5) - .1 * (e2.r - .5) - .03 * (d.g - .5)), some = smoothstep(.56, .66, texture(tNoise, vec2(es + .71, y * .16)).g * .75 + e2.g * .25) * tall;
  crack = max(crack * (.55 + .45 * smoothstep(.35, .6, d.r)), .8 * smoothstep(.0026 * some + px * .5, .0004, bar) * some); c *= 1. - .46 * crack;
  // broken concrete: stones in grey sand, paler than the skin, sharp edge
  // the texture of a slanted break runs along the break, the same on both sides of the edge
  float side = sign(f.x - f.z * .5); vec2 sg = abs(N.x) > .5 ? vec2(N.x, side) : vec2(side, N.z), uc = vec2((P.x * sg.y - P.z * sg.x) * .707, y) + 5.1 * sg.x + 2.3 * sg.y; if (vD.z < .5) uc = u;
  vec4 dc = texture(tNoise, uc * 1.9), gc = texture(tNoise, uc * 6.3), sc = texture(tNoise, uc * 3.7 + .4);
  float in1 = smoothstep(.009, .0125, dep + .007 * (d.g - .5) + .005 * (g.g - .5)), stone = smoothstep(.47, .56, sc.g);
  vec3 core = mix(vec3(.155, .145, .13) * (.6 + .8 * gc.a), mix(vec3(.2, .195, .19), vec3(.27, .23, .19), dc.r), stone * .75) * (.55 + .75 * dc.g); core *= 1.5 * mix(1., .72, smoothstep(.07, .14, dep));
  c = mix(c * (1. - .35 * smoothstep(.004, .009, dep)), core, in1);
  float run = vD.y * smoothstep(.36, .6, texture(tNoise, vec2(u.x * 2.9, y * .13)).g * .7 + .3 * b.g); c = mix(c, c * vec3(.72, .4, .23) + vec3(.012, .003, 0.), run * .85);
  ro = .96; h = (1. - in1) * .003 + .0012 * d.g - .003 * crack - .0015 * hole + in1 * (.006 * stone + .003 * gc.g + .004 * dc.g); }
#endif
`;

export const VS_STATIC = /* glsl */ `
attribute vec3 aCol; attribute vec2 aLm; attribute vec4 aF; attribute vec2 aK;
#ifdef GRAFFITI
attribute vec2 aG; varying vec2 vG;
#endif
#ifdef COLUMN
attribute vec3 aS, aD; varying vec3 vS, vD;
#endif
varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
void main(){ vP = position; vN = normal; vC = aCol; vL = aLm; vF = aF; vK = aK;
#ifdef GRAFFITI
  vG = aG;
#endif
#ifdef COLUMN
  vS = aS; vD = aD;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const FS_STATIC =
  COMMON +
  RANGE +
  BUMP +
  SURF +
  COLUMN +
  /* glsl */ `
uniform sampler2D tLM; varying vec3 vP, vN, vC; varying vec2 vL, vK; varying vec4 vF;
#ifdef GRAFFITI
uniform sampler2D tGraf; varying vec2 vG;
#endif
void main(){
#ifdef GRAFFITI
  spray = texture2D(tGraf, vG); if (spray.a < .01) discard; // the wall itself is already drawn
  spray.rgb = pow(spray.rgb / spray.a, vec3(2.2));
#ifndef PAPER
  { // old paint: faded, dusty, thinner in places and worn off in small flakes
    vec2 g = abs(vN.x) > .5 ? vP.zy : abs(vN.y) > .5 ? vP.xz : vP.xy; vec4 y = texture2D(tNoise, g * .31 + .2), z = texture2D(tNoise, g * 1.9);
    spray.rgb = mix(spray.rgb, vec3(dot(spray.rgb, vec3(.3, .55, .15))), .36) * (.55 + .4 * y.g) + .01;
    spray.a *= mix(.8, 1., smoothstep(.3, .6, y.r)) * (1. - .55 * smoothstep(.63, .7, .55 * z.g + .3 * z.r + .15 * y.g)); }
#endif
#endif
  vec3 N = normalize(vN), c = vC, V = normalize(cameraPosition - vP); float ro, me, h;
#ifdef COLUMN
  column(vP, N, vF, vK.y, c, ro, h); me = 0.; vec3 S = normalize(vS);
#else
  surf(int(vK.x + .5), vP, N, vF, vK.y, c, ro, me, h); vec3 S = N;
#endif
  vec3 L = vL.x < 0. ? amb(vP + N * .3, N) : texture2D(tLM, vL).rgb;
  float dist = length(cameraPosition - vP); vec3 B = normalize(mix(bump(vP, S, h), S, smoothstep(8., 26., dist)));
#ifdef COLUMN
  L *= mix(1., .7, smoothstep(.02, .12, vD.x)); // less light gets into the holes
#endif
  vec3 q = vP + N * .35; L *= clamp(dot(amb(q, B), vec3(1.)) / max(dot(amb(q, N), vec3(1.)), 1e-3), .35, 1.9);
  vec3 o = c * (1. - me * .6) * (L + dyn(vP, B));
  if (ro < .75) { // rough surfaces reflect a blurred room: small bumps widen the blur instead of tearing the picture
    float rg = smoothstep(.1, .4, ro), wide = rg * length(B - N); vec3 R = reflect(-V, normalize(mix(B, N, rg * .7))); float f = pow(1. - max(dot(N, V), 0.), 5.); vec3 F = mix(vec3(.03), c, me); F += (1. - ro) * (1. - F) * f;
    float occ = clamp(dot(L, vec3(.33)) * 5., 0., 1.); o += F * env(vP, R, ro * ro * .9 + .004 + wide * .5) * occ * (1. - ro * .8) * smoothstep(.75, .6, ro); }
  gl_FragColor = vec4(pack(fog(o, vP)), 1.);
}`;
// The floor from above, white where water stands, see puddles.js
export const VS_WATER = /* glsl */ `varying vec2 vU; void main(){ vU = position.xy * vec2(${f(ROOM.x)}, ${f(ROOM.z)}); gl_Position = vec4(position.xy, 0., 1.); }`;
export const FS_WATER =
  COMMON +
  SURF +
  /* glsl */ `
varying vec2 vU;
void main(){ gl_FragColor = vec4(step(.7, water(vU, texture(tNoise, vU * .055), wild(vU * .23 + .3), wild(vU * 1.3 + 5.)))); }`;
// Paint, rust and marks of a steel drum. P is the point, vB the middle of the drum, its seed and where the mark is.
// The noise repeats every 1, so whole numbers of repeats around the drum leave no seam. Returns how open the place is to light.
const BARREL = /* glsl */ `
#ifdef BARREL
varying vec4 vB; varying float vKind; uniform sampler2D tLabel; uniform vec4 uSlot;
vec4 around(float kx, float ky, float o, vec2 p, vec4 g){ return textureGrad(tNoise, p * vec2(kx, ky) + o * vec2(3.7, 5.3), g.xy * vec2(kx, ky), g.zw * vec2(kx, ky)); }
float below(float y, float edge, float reach){ return step(y, edge) * exp((y - edge) / reach); }
float barrel(vec3 P, vec3 N, inout vec3 c, out float ro, out float me, out float h){
  float sd = floor(vB.z * 1e3 + .5) / 1e3, age = hash(vec2(sd, 1.)), y = P.y; vec2 q = P.xz - vB.xy, qx = dFdx(q), qy = dFdy(q); float r = length(q), rr = max(r * r, .02) * 6.28319;
  bool lid = r < .274 && y > .855;
  vec2 p = vec2(atan(q.y, q.x) / 6.28319, y / 1.8); vec4 g = vec4(cross(vec3(q, 0.), vec3(qx, 0.)).z / rr, dFdx(y) / 1.8, cross(vec3(q, 0.), vec3(qy, 0.)).z / rr, dFdy(y) / 1.8);
  if (lid) { p = q / 1.8; g = vec4(qx, qy) / 1.8; }
  vec4 a = around(1., 1., sd, p, g), b = around(3., 3., sd + .3, p, g), d = around(9., 9., sd + .6, p, g);
  float hoop = max(exp(-pow((y - .3) / .013, 2.)), exp(-pow((y - .58) / .013, 2.))), rim = lid ? smoothstep(.24, .274, r) : max(smoothstep(.85, .872, y), smoothstep(.045, .01, y)); if (lid) hoop = 0.;
  float low = lid ? 0. : smoothstep(.3, 0., y);
  // paint: faded in patches, dull with dirt
  vec3 k = c * (.7 + .6 * a.g); k = mix(k, vec3(dot(k, vec3(.35, .5, .15))) * 1.5 + .012, .15 + .45 * smoothstep(.42, .62, a.r * .6 + b.r * .4));
  float oily = step(9.5, vKind), mark = vKind - 10. * oily;
  if (mark > .5 && mark < 1.5 && !lid) k = mix(k, vec3(.36, .355, .32) * (.75 + .5 * a.g), smoothstep(.003, .0, abs(y - .44) - .085));
  k *= .82 + .36 * b.g; k = mix(k, k * .6 + vec3(.012, .011, .009), low * .7 * smoothstep(.3, .6, b.r)); 
  // rust eats the paint from the rims, the hoops and the bottom
  float n = .42 * a.r + .33 * b.r + .25 * b.g + .12 * (d.g - .5), ru = n + .1 * low + .11 * rim + .05 * hoop + .13 * age - (lid ? .65 : .715);
  float bare = smoothstep(0., .012, ru), lip = smoothstep(-.03, 0., ru) * (1. - bare);
  // and runs down in streaks
  if (!lid) { float s = around(5., .22, sd + .1, p, g).g * .6 + around(13., .5, sd + .8, p, g).g * .4;
    float run = smoothstep(.56, .7, s) * smoothstep(.42, .56, a.b * .5 + b.r * .5) * max(below(y, .86, .16), .8 * max(below(y, .575, .07), below(y, .295, .08))); k = mix(k, k * vec3(.5, .3, .19) + vec3(.012, .005, .001), run * .85); }
  k = mix(k, k * vec3(.62, .45, .33), lip * .8);
  vec3 rust = mix(vec3(.062, .032, .021), vec3(.17, .075, .034), smoothstep(.35, .68, .5 * b.g + .5 * d.g)) * (.65 + .7 * d.a);
  c = mix(k, rust, bare); ro = mix(.5 + .22 * a.r + .15 * low, .95, bare); me = 0.;
  // steel shows where the drum was rolled and dragged
  float worn = max(hoop, .7 * rim) * smoothstep(.5, .62, .5 * d.g + .5 * b.r) * (1. - bare); c = mix(c, vec3(.17, .165, .16), worn * .75); me = worn * .5; ro = mix(ro, .5, worn);
  h = .0009 * (1. - bare) + .0011 * d.g * bare + .0004 * b.g;
  if (mark > 1.5 && !lid) { float t = fract(vB.w / 6.28319 - p.x + .5) - .5; vec2 u = vec2(t * 1.8 / .42, (y - .44) / .21); vec4 w = textureGrad(tLabel, uSlot.xy + clamp(u + .5, 0., 1.) * uSlot.zw, -vec2(g.x, -g.y) * vec2(1.8 / .42, 1.8 / .21) * uSlot.zw, -vec2(g.z, -g.w) * vec2(1.8 / .42, 1.8 / .21) * uSlot.zw);
    if (max(abs(u.x), abs(u.y)) < .5 && w.a > .01) { float on = w.a * (1. - .85 * smoothstep(-.02, .01, ru)); c = mix(c, pow(w.rgb / w.a, vec3(2.2)) * (.6 + .5 * b.g), on); ro = mix(ro, .85, on); } }
  // old oil: a pool around the bung, over the rim and down the side
  float oil = 0.;
  if (oily > .5) { vec2 at = vec2(cos(vB.w), sin(vB.w)); float edge = .5 * b.r + .3 * b.g + .2 * d.g - .5;
    if (lid || r < .279) oil = smoothstep(.012, -.004, length((q - at * .215) * mat2(at.x, -at.y, at.y, at.x) * vec2(.8, 1.)) - .085 - .34 * edge);
    else { float t = abs(fract(vB.w / 6.28319 - p.x + .5) - .5) * 1.8, s = around(17., .16, sd + .4, p, g).g * .7 + around(41., .3, sd + .9, p, g).g * .3, len = .62 * smoothstep(.36, .66, s) * smoothstep(.13, .02, t);
      oil = smoothstep(.02, -.01, .885 - y - len - .03 * edge) * smoothstep(.13, .11, t); }
    c = mix(c, vec3(.0075, .0068, .006) * (.7 + .8 * d.g), oil * .95); ro = mix(ro, .42 + .2 * b.r, oil); me *= 1. - oil; h = mix(h, .0002 * b.g, oil); }
  if (lid) { float dust = (1. - .8 * oil) * smoothstep(.3, .6, a.r * .5 + b.g * .5); c = mix(c, vec3(.13, .125, .115), dust * .55); ro = mix(max(ro, .7), .92, dust); return mix(1., .45, smoothstep(.235, .276, r)); }
  return mix(.42, 1., smoothstep(-.02, .22, y)); }
#endif
`;

// The forklift: what every part is made of, see the list of materials in forklift.js. Returns how open the place is to light.
const OCCLUSION_IF = `#ifdef MACHINE\n${OCCLUSION}#endif\n`;
const MACHINE = /* glsl */ `
#ifdef MACHINE
varying float vKind; uniform sampler2D tLabel;
float machine(vec3 P, vec3 N, inout vec3 c, out float ro, out float me, out float h){
  int k = int(vKind + .5); vec3 w = abs(N); vec2 u = w.x > w.y && w.x > w.z ? P.zy : w.y > w.z ? P.xz : P.xy, ux = dFdx(P.xy), uy = dFdy(P.xy);
  if (w.x > w.y && w.x > w.z) { ux = dFdx(P.zy); uy = dFdy(P.zy); } else if (w.y > w.z) { ux = dFdx(P.xz); uy = dFdy(P.xz); }
  #define SMP(f, o) textureGrad(tNoise, u * (f) + (o), ux * (f), uy * (f))
  vec4 a = SMP(.43, .13), b = SMP(1.37, .57), d = SMP(5.3, .31);
  float edge = smoothstep(.99, .93, max(w.x, max(w.y, w.z))), low = smoothstep(.75, .1, P.y), up = smoothstep(.6, .9, N.y), x = P.x - ${f(FORKLIFT.x)};
  float n = .42 * a.r + .33 * b.r + .25 * b.g + .12 * (d.g - .5);
  float open = pow(arrives(P + N * .1, N), 1.2);
  vec3 rust = mix(vec3(.062, .032, .021), vec3(.17, .075, .034), smoothstep(.35, .68, .5 * b.g + .5 * d.g)) * (.65 + .7 * d.a);
  h = .0004 * b.g; me = 0.; ro = .6;
  if (k <= 2) {
    vec3 p = c * (.72 + .55 * a.g); p = mix(p, vec3(dot(p, vec3(.35, .5, .15))) * 1.25, .05 + .22 * smoothstep(.42, .62, a.r * .5 + b.r * .5));
    if (k == 1 && N.z > .5 && P.y > .78 && P.y < 1.0) p = mix(p, mix(vec3(.4, .25, .05), vec3(.02), smoothstep(-.02, .02, sin((abs(x) + P.y) * 32.))) * (.6 + .6 * a.g), .85); // stripes on the back
    vec2 q = vec2(9.); float right = 0.; // signs
    if (k == 0 && w.x > .9) q = vec2(-sign(N.x) * (P.z - 2.5) / .26, (P.y - .73) / .26);
    if (k == 1 && w.x > .9) { q = vec2(-sign(N.x) * (P.z - 3.2) / .34, (P.y - 1.17) / .34); right = 1.; }
    if (max(abs(q.x), abs(q.y)) < .49) { vec4 s = textureLod(tLabel, vec2((q.x + .5 + right) * .5, q.y + .5), clamp(log2(length(fwidth(P)) * 800.), 0., 6.)); if (s.a > .01) p = mix(p, pow(s.rgb / s.a, vec3(2.2)), s.a * smoothstep(.72, .5, .6 * d.g + .4 * b.r) * .9); }
    p *= .82 + .36 * b.g;
    float run = smoothstep(.5, .7, texture(tNoise, vec2(u.x * 2.7, u.y * .11 + .3)).g) * step(w.y, .5); p *= mix(vec3(1.), vec3(.55, .47, .38), run * .45);
    float grime = max(low * .8, up * .6) * smoothstep(.25, .6, b.r * .6 + a.g * .4); p = mix(p, vec3(.045, .04, .034), grime * .75);
    float ru = n + .05 * low + .05 * edge - (k == 0 ? .7 : .73), bare = smoothstep(0., .012, ru); p = mix(p, p * vec3(.6, .45, .33), smoothstep(-.03, 0., ru) * .8);
    c = mix(p, rust, bare); ro = mix(k == 0 ? .5 + .2 * a.r + .3 * grime : .68, .95, bare);
    float worn = edge * smoothstep(.45, .6, .5 * d.g + .5 * b.r) * (1. - bare); c = mix(c, vec3(.16, .155, .15), worn * .8); me = worn * .4;
    h += .0009 * (1. - bare) + .001 * d.g * bare; if (k == 1) h += .0012 * d.g; // rough casting
  } else if (k == 3) { // bare steel, brown where nothing rubs it
    float ru = smoothstep(.4, .56, n - .08 * up); c = mix(c * (.7 + .6 * b.g), rust, ru); me = .45 * (1. - ru); ro = mix(.5 + .2 * d.r, .95, ru); h += .0009 * d.g * ru;
  } else if (k == 4) { // rubber: grey with dust, more of it where it touches the floor
    c = mix(c, vec3(.1, .095, .085), (.25 + .5 * smoothstep(.35, .65, b.r)) * mix(.5, 1., low)); ro = .92; h += .0006 * d.g;
  } else if (k == 5) { // cracked seat with foam showing through
    float tear = smoothstep(.675, .685, .5 * b.r + .3 * d.g + .2 * a.r + .02 * up); c = mix(c * (.7 + .6 * a.g), vec3(.25, .19, .1) * (.5 + .7 * d.g), tear); c = mix(c, vec3(.1, .095, .085), .35 * up); ro = mix(.7, .95, tear); h += .003 * (1. - tear) + .0006 * d.g;
  } else if (k == 6) { float oil = smoothstep(.35, .6, b.r * .6 + d.g * .4); c = mix(c * .8, vec3(.035, .028, .02), oil * .8); me = .8 * (1. - oil); ro = mix(.3, .6, oil); }
  else if (k == 7) { float link = abs(fract(P.y * 26.) - .5), far = smoothstep(.25, 1., fwidth(P.y * 26.)); c *= mix(.45 + 1.4 * smoothstep(.12, .3, link), 1.05, far); ro = .62; me = .3; }
  else { c = mix(c, vec3(.12, .11, .09), .35 + .4 * smoothstep(.4, .6, b.r)); ro = .35; }
  return open; }
#endif
`;

// The door, the cabinets and the pipes. vU: place on the surface in metres and a number of the part, vM.x: how much light gets there
const FITTING = /* glsl */ `
#ifdef FITTING
varying float vKind; varying vec3 vU; uniform sampler2D tLabel;
void fitting(vec3 P, vec3 N, inout vec3 c, out float ro, out float me, out float h){
  int k = int(vKind + .5); vec2 ux = dFdx(vU.xy), uy = dFdy(vU.xy), u = vU.xy + floor(vU.z * 97. + .5) * vec2(.373, .519);
  #define SMP(f, o) textureGrad(tNoise, u * (f) + (o), ux * (f), uy * (f))
  vec4 a = SMP(.43, .13), b = SMP(1.37, .57), d = SMP(5.3, .31); float n = .42 * a.r + .33 * b.r + .25 * b.g + .12 * (d.g - .5), up = smoothstep(.6, .9, N.y);
  vec3 rust = mix(vec3(.05, .029, .021), vec3(.14, .068, .036), smoothstep(.35, .68, .5 * b.g + .5 * d.g)) * (.65 + .7 * d.a); float dust = up * smoothstep(.2, .5, b.g + .2 * d.r);
  ro = .9; me = 0.; h = .0003 * d.g;
  if (k <= 1) { // old enamel: faded, chipped to primer and rust, dirt runs down
    vec3 p = c * (.68 + .5 * a.g + .2 * (d.g - .5)); p = mix(p, vec3(dot(p, vec3(.35, .5, .15))) * 1.2, .3 * smoothstep(.4, .6, a.r));
    float run = smoothstep(.45, .7, textureGrad(tNoise, vec2(P.x * 2.3, P.y * .12), dFdx(P.xy) * vec2(2.3, .12), dFdy(P.xy) * vec2(2.3, .12)).g) * step(abs(N.y), .5); p *= mix(vec3(1.), vec3(.58, .5, .42), run * (k == 0 ? .4 : .55) * smoothstep(.35, .6, b.r * .5 + a.g * .5));
    float low = k == 0 ? smoothstep(.55, .02, P.y + .3 * (b.r - .5)) : 0.; p = mix(p, vec3(.05, .045, .038), low * .65);
    if (k == 0) {
      vec2 q = vec2((-17.6 - P.x) / .78 + .5, (P.y - 1.48) / .39 + .5); // words on the door
      if (N.z < -.5 && all(lessThan(abs(q - .5), vec2(.49)))) { float s = textureLod(tLabel, vec2(q.x, .5 + q.y * .5), clamp(log2(length(fwidth(P)) * 660.), 0., 6.)).a; p = mix(p, vec3(.42, .39, .32) * (.6 + .5 * a.g), s * smoothstep(.62, .42, .6 * d.g + .4 * b.r) * .75); }
      float hand = smoothstep(.3, .03, length((P.xy - vec2(-17.17, 1.15)) * vec2(1.2, .7))); p = mix(p, vec3(.055, .05, .043), hand * .55 * smoothstep(.25, .6, b.g)); // hands
      h += .012 * smoothstep(.4, .7, a.r) * smoothstep(1.3, .5, P.y); // dents from boots and pallets
    }
    float ru = n + .11 * low - (k == 0 ? .69 : .7);
    if (k == 0) { // rust runs down from the hinges, the hasp and the handle; paint stands up where it peels
      float w = textureGrad(tNoise, vec2(P.x * 3.7, P.y * .09), dFdx(P.xy) * vec2(3.7, .09), dFdy(P.xy) * vec2(3.7, .09)).g, s = 0.;
      vec3 from[4] = vec3[4](vec3(-18.12, 1.84, .05), vec3(-18.12, .28, .05), vec3(-17.1, 1.43, .07), vec3(-17.12, 1., .03));
      for (int i = 0; i < 4; i++) { float y = from[i].y - P.y; s = max(s, smoothstep(from[i].z, 0., abs(P.x - from[i].x + .02 * (b.g - .5))) * smoothstep(-.01, .03, y) * smoothstep(.75, .05, y)); }
      s *= smoothstep(.3, .6, w); p = mix(p, p * vec3(.62, .4, .27), s * .9); ru += .035 * s;
      float scratch = smoothstep(.84, .88, textureGrad(tNoise, mat2(.97, .24, -.24, .97) * P.xy * vec2(.5, 21.), dFdx(P.xy) * vec2(.5, 21.), dFdy(P.xy) * vec2(.5, 21.)).g) * smoothstep(.5, .6, b.r); p = mix(p, vec3(.2, .19, .17), scratch * .35);
      vec2 o = vec2(0., .0045); vec4 b2 = SMP(1.37, .57 + o * 1.37), d2 = SMP(5.3, .31 + o * 5.3);
      float over = .42 * a.r + .33 * b2.r + .25 * b2.g + .12 * (d2.g - .5) - n, near = smoothstep(.004, .0008, length(ux)); // the same 4.5 mm higher
      float here = smoothstep(0., .006, ru), above = smoothstep(0., .006, ru + over);
      rust *= 1. - .75 * near * here * (1. - above); p *= 1. + .9 * near * (1. - here) * above;
      rust = mix(rust, vec3(.03, .024, .021), .7 * smoothstep(.5, .66, .6 * d.r + .4 * b.g)); h += .0012 * (1. - here);
    }
    float bare = smoothstep(0., .01, ru), prim = smoothstep(-.03, -.022, ru + .02 * (d.r - .5)); p = mix(p, vec3(.17, .1, .075) * (.7 + .6 * d.g), prim * .55);
    c = mix(p, rust, bare); c = mix(c, vec3(.13, .125, .11), dust * .6); ro = .97; h += .0007 * (1. - bare) + .0008 * d.g * bare;
  } else if (k == 2) { // zinc and bare steel gone dull
    float ru = smoothstep(.5, .62, n); c = mix(c * (.6 + .6 * b.g + .3 * (d.a - .5)), rust, ru); c = mix(c, vec3(.13, .125, .11), dust * .5); ro = .92; h += .0005 * d.g * ru;
  } else if (k == 3) { // pipes: thick old paint that comes off in flakes
    float under = smoothstep(.2, -.9, N.y), fl = n + .05 * under - .52, off = smoothstep(0., .008, fl), deep = smoothstep(.05, .075, fl + .06 * (d.r - .5));
    vec3 p = c * (.65 + .6 * a.g + .25 * (d.g - .5)); c = mix(p, vec3(.15, .085, .06) * (.6 + .8 * d.g), off * .8); c = mix(c, rust, max(deep, off * .35)); c = mix(c, vec3(.15, .145, .13), dust * .75); ro = .95; h += .0011 * (1. - off) + .0008 * d.g * off;
  } else if (k == 4) { c = vec3(.006); ro = 1.; }
  else if (k == 6) { c *= .45 + .5 * a.g + .5 * (d.g - .3) + .2 * (d.a - .5); c = mix(c, rust, .5 * smoothstep(.55, .7, b.r)); ro = 1.; h += .004 * d.g + .004 * b.g; }
  else if (k >= 7) { // painted wood: the paint cracks along the grain and falls off, the wood under it went grey
    vec2 g = k == 7 ? vU.yx : vU.xy; g += vU.z * 7.; vec2 gx = dFdx(k == 7 ? vU.yx : vU.xy), gy = dFdy(k == 7 ? vU.yx : vU.xy); vec2 s1 = vec2(.5, 9.), s2 = vec2(1.9, 31.);
    vec4 r = textureGrad(tNoise, g * s1, gx * s1, gy * s1), t = textureGrad(tNoise, g * s2, gx * s2, gy * s2);
    float off = smoothstep(.5, .515, .4 * a.r + .22 * b.r + .22 * r.g + .16 * t.g); vec3 wood = mix(vec3(.085,.07,.055), vec3(.21,.185,.155), .5 * r.g + .5 * t.g);
    c = mix(c * (.6 + .45 * b.g + .2 * (t.g - .5)), wood, off); c *= 1. - .5 * smoothstep(.72, .8, t.g) * off; c = mix(c, vec3(.06,.052,.042), .5 * smoothstep(.5, .7, a.g)); c = mix(c, vec3(.13,.125,.11), dust * .6); ro = .95; h += .0006 * (1. - off) + .0012 * t.g * off;
  }
  else { // enamel plate
    vec4 s = texture2D(tLabel, vU.xy); if (s.a < .4) discard; c = pow(s.rgb / s.a, vec3(2.2)) * (.55 + .5 * a.g); vec4 z = texture2D(tNoise, P.xy * 3.1), y = texture2D(tNoise, P.xy * 9.7); c = mix(c, rust, smoothstep(.66, .68, .6 * z.r + .4 * y.g)); ro = .95; }
}
#endif
`;

export const VS_DYN = /* glsl */ `
attribute vec3 aCol; attribute vec2 aM; varying vec3 vP, vN, vC, vO; varying vec2 vM; uniform float uVM;
#ifdef BARREL
attribute vec4 aB; attribute float aKind; varying vec4 vB; varying float vKind;
#elif defined(MACHINE)
attribute float aKind; varying float vKind;
#elif defined(FITTING)
attribute float aKind; attribute vec3 aU; varying float vKind; varying vec3 vU;
#endif
void main(){ mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 w = m * vec4(position, 1.); vP = w.xyz; vO = position; vN = mat3(m) * normal; vC = aCol; vM = aM;
#ifdef BARREL
  vB = aB; vKind = aKind;
#elif defined(MACHINE)
  vKind = aKind;
#elif defined(FITTING)
  vKind = aKind; vU = aU;
#endif
#ifdef USE_INSTANCING_COLOR
  vC *= instanceColor;
#endif

  gl_Position = projectionMatrix * viewMatrix * w;
  if (uVM > .5) gl_Position.z = gl_Position.z * .04 - .96 * gl_Position.w; }`;
export const FS_DYN =
  COMMON +
  RANGE +
  BUMP +
  BARREL +
  OCCLUSION_IF +
  MACHINE +
  FITTING +
  /* glsl */ `
uniform float uVM, uMask; varying vec3 vP, vN, vC, vO; varying vec2 vM;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), c = vC; float ro = vM.x, me = vM.y;
#ifdef BARREL
  float h, shade = barrel(vP, N, c, ro, me, h); N = bump(vP, N, h);
#elif defined(MACHINE)
  if (!gl_FrontFacing) N = -N;
  float h, shade = machine(vP, N, c, ro, me, h); N = bump(vP, N, h);
#elif defined(FITTING)
  float h, shade = vM.x; fitting(vP, N, c, ro, me, h); N = bump(vP, N, h);
#else
  float shade = 1.; float s = uVM > .5 || uMask < .5 ? 9. : 2.5; vec3 w = abs(normalize(cross(dFdx(vO), dFdy(vO)))); vec2 u = (w.x > w.y && w.x > w.z ? vO.zy : w.y > w.z ? vO.xz : vO.xy) * s;
  vec4 a = texture2D(tNoise, u * .35), d = texture2D(tNoise, u * 1.7);
  if (me > .5) { c *= .8 + .4 * a.r; float wear = smoothstep(.72, .86, a.g * .6 + d.g * .5); c = mix(c, vec3(.13,.125,.12), wear * .5); ro = clamp(ro + (d.a - .5) * .22 - wear * .1 + .15 * a.r, .1, 1.); }
  else { c *= .72 + .42 * a.r + .22 * (d.a - .5); }
#endif
#ifndef MACHINE
  if (!gl_FrontFacing) N = -N;
#endif
  vec3 L = amb(vP, N) * shade; vec3 o = c * (1. - me * .7) * (L + dyn(vP, N));
  float f = pow(1. - max(dot(N, V), 0.), 5.); vec3 F = mix(vec3(.035), c * 1.6 + .05, me); F += (1. - ro) * (1. - F) * f * .7; vec3 R = reflect(-V, N);
  if (ro < .85) o += F * shade * env(vP, R, ro * ro * 1.1 + .02) * (1. - ro * .55); 
  vec3 l = normalize(uFlashP - vP), H = normalize(l + V); float d2 = dot(uFlashP - vP, uFlashP - vP); o += uFlashC * F * pow(max(dot(N, H), 0.), mix(90., 6., ro)) * (1.2 - ro) * 2. / (d2 + .25);
  gl_FragColor = vec4(pack(fog(o, vP)), uMask);
}`;
