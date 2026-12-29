// M4A1: model built in code, firing and reload mechanics
import * as THREE from 'three';
import { U, dynMat, paint, merge } from './render.js';
import { V, Spring, clamp, lerp, smooth, damp, rand } from './util.js';

const BLK = 0x1b1c1e, BLK2 = 0x232427, STEEL = 0x3a3a3c, POLY = 0x17181a, GLOVE = 0x57503f, GLOVE2 = 0x2b2925, CLOTH = 0x3a3b33;
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); return g; };
const box = (w, h, d, x, y, z, c = BLK, r = .42, m = .9, rot = [0, 0, 0]) => paint(at(new THREE.BoxGeometry(w, h, d), x, y, z, ...rot), c, r, m);
const tube = (r0, r1, z0, z1, x = 0, y = 0, c = BLK, n = 12, r = .42, m = .9) => paint(at(new THREE.CylinderGeometry(r1, r0, z0 - z1, n), x, y, (z0 + z1) / 2, -Math.PI / 2), c, r, m);
// side profile: points are [forward, up]
const side = (pts, w, x = 0, c = BLK, r = .42, m = .9, bev = .0016) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); const g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 1, curveSegments: 4 }); g.translate(0, 0, -w / 2 + bev); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return paint(g, c, r, m); };

function magGeo() {
  const f = [], b = [], n = 7; for (let i = 0; i <= n; i++) { const t = i / n, y = -.045 - t * .152, cv = t * t * .03; f.push([.181 + cv, y]); b.push([.119 + cv + t * .002, y - t * .01]); }
  const g = [side([...f, ...b.reverse()], .0235, 0, 0x2b2c2e, .5, .8)];
  for (const s of [-1, 1]) for (const q of [.137, .162]) g.push(side([[q, -.08], [q + .006, -.08], [q + .033, -.188], [q + .027, -.188]], .002, s * .0125, 0x242527, .5, .8, 0));
  g.push(at0(box(.027, .008, .072, 0, 0, 0, POLY, .7, .1), 0, -.205, -.181, -.16)); g.push(tube(.0028, .0028, -.13, -.172, 0, -.042, 0xb98d3e, 7, .3, 1)); return merge(g);
}
const at0 = (g, ...a) => { at(g, ...a); return g; };

// gloved hand wrapped around the Z axis
function handGeo(r, palm, from, to, th0, th1, skip = -1) {
  const g = [], P = (a, q) => [Math.cos(a) * q, Math.sin(a) * q], F = .0185;
  const seg = (a0, a1, z0, z1, w, q, c) => { const p = P(a0, q), e = P(a1, q), a = V(p[0], p[1], z0), b = V(e[0], e[1], z1), d = b.clone().sub(a), L = d.length(); const x = new THREE.CapsuleGeometry(w / 2, L, 2, 6); x.applyMatrix4(new THREE.Matrix4().compose(a.add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); g.push(paint(x, c, .85, 0)); };
  for (let i = 0; i < 4; i++) { if (i === skip) continue; const z = -.031 + i * .0207, k = i === 0 || i === 3 ? .9 : 1, q = r + F * .5; for (let s = 0; s < 3; s++) seg(lerp(from, to * k + from * (1 - k), s / 3), lerp(from, to * k + from * (1 - k), (s + 1) / 3), z, z, F * (1 - s * .07), q + (s === 0 ? .003 : 0), s === 1 ? GLOVE2 : GLOVE); }
  const c = P(palm, r + .015), b = new THREE.BoxGeometry(.03, .082, .083, 1, 2, 2); const A = b.attributes.position; for (let i = 0; i < A.count; i++) { if (Math.abs(A.getY(i)) > .03 && Math.abs(A.getZ(i)) > .03) A.setX(i, A.getX(i) * .72); } g.push(paint(at(b, c[0], c[1], 0, 0, 0, palm), GLOVE, .88, 0));
  const kn = P(palm, r + .031); g.push(paint(at(new THREE.BoxGeometry(.008, .034, .074), kn[0], kn[1], 0, 0, 0, palm), GLOVE2, .6, 0));
  seg(th0, lerp(th0, th1, .5), .034, .018, .023, r + .012, GLOVE); seg(lerp(th0, th1, .5), th1, .018, -.008, .021, r + .009, GLOVE); return merge(g);
}
function armGeo() { // unit length along -Z, from wrist to elbow
  const pts = [[.031, 0], [.034, .06], [.043, .08], [.047, .2], [.044, .3], [.054, .45], [.058, .7], [.064, 1]]; const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 9); g.rotateX(-Math.PI / 2); return merge([paint(g, CLOTH, .95, 0)]);
}

export function buildM4() {
  const root = new THREE.Group(), M = dynMat({ vm: true, side: THREE.DoubleSide }), add = (gs, p = root) => { const m = new THREE.Mesh(merge(gs), M); m.frustumCulled = false; p.add(m); return m; };
  const g = [];
  // upper receiver with the ejection port on the right (built from pieces around the cut-out)
  g.push(side([[0, -.008], [.2, -.008], [.2, .022], [.19, .027], [.004, .027], [0, .02]], .022, -.006), side([[0, -.008], [.055, -.008], [.055, .022], [0, .02]], .012, .0115), side([[.125, -.008], [.2, -.008], [.2, .022], [.125, .024]], .012, .0115), side([[.05, .012], [.13, .012], [.13, .024], [.05, .024]], .012, .0115), side([[.05, -.008], [.13, -.008], [.13, -.004], [.05, -.004]], .012, .0115));
  g.push(side([[.03, .006], [.052, .006], [.05, .02], [.036, .02]], .012, .018)); // brass deflector
  g.push(tube(.0075, .0075, .0, -.032, .021, .008, BLK2, 8)); g.push(tube(.0065, .0065, .012, -.004, .021, .008, STEEL, 8)); // forward assist
  // top rail
  g.push(box(.0155, .008, .198, 0, .029, -.1)); for (let i = 0; i < 20; i++) g.push(box(.021, .0042, .0055, 0, .0345, -.006 - i * .01));
  // lower receiver, magazine well
  g.push(side([[-.002, -.008], [.196, -.008], [.196, -.026], [.19, -.03], [.19, -.074], [.114, -.07], [.11, -.045], [.03, -.045], [.004, -.05], [-.012, -.03], [-.012, -.012]], .0235));
  g.push(side([[.113, -.062], [.192, -.066], [.193, -.075], [.112, -.071]], .029, 0, BLK2)); g.push(tube(.0035, .0035, 0, -.001, 0, 0));
  for (const s of [-1, 1]) for (const [z, y] of [[-.004, -.017], [-.186, -.016], [-.062, -.03], [-.083, -.03]]) g.push(paint(at(new THREE.CylinderGeometry(.0034, .0034, .0015, 8), s * .0126, y, z, 0, 0, Math.PI / 2), STEEL, .35, 1));
  g.push(box(.004, .02, .012, -.0135, -.022, -.126, BLK2), box(.004, .012, .012, .0135, -.03, -.108, BLK2)); // bolt catch, magazine release
  // trigger guard, grip
  g.push(side([[.044, -.047], [.049, -.047], [.052, -.066], [.098, -.066], [.109, -.05], [.114, -.05], [.102, -.071], [.048, -.071]], .012, 0, BLK, .45, .8, .0006));
  g.push(side([[.002, -.046], [.043, -.046], [.04, -.066], [.043, -.075], [.034, -.088], [.036, -.1], [.024, -.115], [.022, -.142], [-.022, -.15], [-.03, -.143], [-.012, -.09], [-.004, -.062]], .028, 0, POLY, .75, .05, .004));
  // buffer tube and stock
  g.push(tube(.0145, .0145, .165, 0, 0, .004, BLK2, 14)); g.push(tube(.018, .018, .008, 0, 0, .004, STEEL, 10));
  g.push(side([[-.075, .024], [-.2, .026], [-.232, .022], [-.24, -.09], [-.222, -.112], [-.205, -.085], [-.13, -.03], [-.075, -.016]], .030, 0, POLY, .95, .05, .005)); g.push(box(.038, .125, .012, 0, -.04, .238, 0x101011, .95, 0, [.05, 0, 0]));
  // handguard with four rails
  g.push(tube(.0215, .0215, -.202, -.386, 0, 0, BLK, 8, .5, .8)); g.push(tube(.025, .025, -.199, -.209, 0, 0, STEEL, 16));
  for (let r = 0; r < 4; r++) { const a = r * Math.PI / 2; for (let i = 0; i < 18; i++) { const b = new THREE.BoxGeometry(.021, .0045, .0054); b.translate(0, .0275, -.214 - i * .01); g.push(paint(at(b, 0, 0, 0, 0, 0, a), BLK, .5, .8)); } const b = new THREE.BoxGeometry(.0155, .01, .18); b.translate(0, .022, -.296); g.push(paint(at(b, 0, 0, 0, 0, 0, a), BLK, .5, .8)); }
  // barrel, gas block with front sight, flash hider
  g.push(tube(.0095, .0095, -.38, -.44, 0, 0, STEEL, 12, .4, 1), tube(.0082, .0082, -.44, -.462, 0, 0, STEEL, 12, .4, 1), tube(.0092, .0092, -.462, -.53, 0, 0, STEEL, 12, .4, 1));
  g.push(box(.022, .024, .012, 0, .004, -.396), box(.022, .024, .012, 0, .004, -.428)); g.push(side([[.39, .012], [.434, .012], [.42, .054], [.408, .054]], .004, -.0065), side([[.39, .012], [.434, .012], [.42, .054], [.408, .054]], .004, .0065)); g.push(box(.003, .016, .003, 0, .054, -.413, STEEL), box(.004, .018, .012, -.0095, .056, -.413), box(.004, .018, .012, .0095, .056, -.413));
  g.push(tube(.0105, .0105, -.53, -.543, 0, 0, BLK2, 12)); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .52; g.push(box(.0062, .0052, .03, Math.cos(a) * .0085, Math.sin(a) * .0085, -.557, BLK2, .5, .9, [0, 0, a + Math.PI / 2])); } g.push(tube(.011, .011, -.57, -.577, 0, 0, BLK2, 12));
  // flashlight on the left rail
  g.push(tube(.0115, .0115, -.29, -.352, -.041, .004, BLK2, 10), tube(.0115, .0155, -.352, -.366, -.041, .004, BLK2, 10), tube(.0155, .0155, -.366, -.384, -.041, .004, BLK2, 10), box(.012, .014, .03, -.031, .002, -.32, BLK2));
  // holographic sight
  g.push(box(.034, .013, .092, 0, .0435, -.108, BLK2, .55, .7), box(.03, .012, .034, 0, .055, -.137, BLK2, .55, .7), box(.036, .006, .03, 0, .037, -.09, STEEL));
  for (const s of [-1, 1]) { g.push(box(.0035, .05, .034, s * .0235, .074, -.088, BLK2, .55, .7), box(.012, .012, .02, s * .021, .047, -.088, BLK2, .55, .7)); } g.push(box(.0505, .0035, .034, 0, .0995, -.088, BLK2, .55, .7), box(.044, .003, .008, 0, .0515, -.088, BLK2, .55, .7));
  add(g);
  // bolt carrier visible through the ejection port
  const bolt = add([tube(.0092, .0092, -.05, -.13, .006, .006, 0x77777a, 14, .22, 1), box(.004, .006, .05, .0135, .008, -.09, 0x55555a, .3, 1)]); add([box(.002, .022, .08, .0045, .005, -.09, 0x070707, .9, 0)]);
  const cover = new THREE.Group(); cover.position.set(.0175, -.006, -.09); add([box(.0015, .019, .072, 0, .0095, 0, BLK2)], cover); root.add(cover);
  const charge = add([box(.042, .007, .009, 0, .0235, .008, BLK2), box(.012, .006, .03, 0, .0235, -.006, BLK2)]);
  const trig = new THREE.Group(); trig.position.set(0, -.042, -.075); add([side([[-.004, .0], [.004, 0], [.006, -.012], [.011, -.021], [.007, -.022], [-.001, -.012]], .007, 0, STEEL, .4, .9, 0)], trig); root.add(trig);
  const sel = new THREE.Group(); sel.position.set(-.0135, -.027, -.038); add([box(.004, .006, .022, 0, 0, -.006, STEEL)], sel); root.add(sel);
  const mg = magGeo(), mag = new THREE.Mesh(mg, M); mag.frustumCulled = false; root.add(mag);
  // sight glass: the reticle is visible only along the sight axis, like a real collimator
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(.0435, .045), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide,
    uniforms: { f: { value: V() }, r: { value: V() }, u: { value: V() } }, vertexShader: `varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=gl_Position.z*.04-.96*gl_Position.w; }`,
    fragmentShader: `uniform vec3 f,r,u; varying vec3 vP; varying vec2 vU; void main(){ vec3 d=normalize(vP-cameraPosition); vec2 a=vec2(dot(d,r),dot(d,u))/max(dot(d,f),.01)*1000.; float w=fwidth(a.x)*.8+.2; float l=length(a); float ring=smoothstep(1.3+w,1.3,abs(l-19.)); float dot0=smoothstep(2.+w,2.,l); float tk=smoothstep(.9+w,.9,min(abs(a.x),abs(a.y)))*step(19.,l)*step(l,24.); float m=clamp(ring*.75+dot0*1.2+tk*.7,0.,1.3); gl_FragColor=vec4(vec3(5.5,.28,.16)*m+vec3(.012,.018,.02),.06); }` }));
  glass.position.set(0, .0755, -.088); glass.frustumCulled = false; glass.renderOrder = 7; root.add(glass);
  // hands
  const rh = new THREE.Group(); rh.position.set(0, -.094, -.012); rh.rotation.set(-Math.PI / 2 - .32, 0, 0); add([handGeo(.017, 0, -.75 + Math.PI * .5 - .9, Math.PI + .5, -.9, -2.5, 3)], rh); root.add(rh);
  const finger = new THREE.Group(); finger.position.set(.02, -.05, -.02); { const cp = (x, y, z, rx, ry, L, c) => { const q = new THREE.CapsuleGeometry(.0088, L, 2, 6); return paint(at(q, x, y, z, rx, ry, 0), c, .85, 0); }; add([cp(0, 0, -.022, Math.PI / 2, 0, .04, GLOVE), cp(-.010, -.004, -.05, Math.PI / 2, 0, .012, GLOVE2)], finger); } root.add(finger);
  const lh = new THREE.Group(); add([handGeo(.031, -2.2, -1.75, .35, 2.9, 2.1)], lh); root.add(lh);
  const arms = [0, 1].map(() => { const m = new THREE.Mesh(armGeo(), M); m.frustumCulled = false; return m; });
  root.traverse(o => { if (o.isMesh && o !== glass) o.renderOrder = -2; }); arms.forEach(a => a.renderOrder = -2);
  return { root, bolt, cover, charge, trig, sel, mag, glass, rh, lh, finger, arms, M };
}

const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)), P = {
  guard: [V(0, -.002, -.3), E(0, .06, 0)], mag: [V(0, -.142, -.158), E(-1.75, 0, .5)], below: [V(-.03, -.31, -.12), E(-1.6, .1, .7)], pouch: [V(-.12, -.5, .12), E(-1.2, .2, .9)], bolt: [V(-.052, -.028, -.118), E(-.5, .5, -.7)],
};
const TL = {
  tac: { dur: 2.45, k: [[0, 'guard'], [.38, 'mag'], [.52, 'mag'], [.95, 'pouch'], [1.12, 'pouch'], [1.5, 'below'], [1.72, 'mag'], [1.86, 'mag'], [2.4, 'guard']], out: .5, swap: 1.0, ins: 1.72 },
  empty: { dur: 2.75, k: [[0, 'guard'], [.55, 'pouch'], [.7, 'pouch'], [1.12, 'below'], [1.36, 'mag'], [1.5, 'mag'], [1.8, 'bolt'], [1.95, 'bolt'], [2.65, 'guard']], drop: .22, swap: .6, ins: 1.36, rel: 1.88 },
};
export const RPM = 800, CAP = 30, MUZZLE = V(0, 0, -.58), SIGHT = V(0, .0755, -.088);

export class Gun {
  constructor(scene, G) {
    this.G = G; this.m = buildM4(); scene.add(this.m.root, ...this.m.arms);
    this.sp = { z: new Spring(420, 27), p: new Spring(230, 19), y: new Spring(200, 17), r: new Spring(260, 15), up: new Spring(300, 24) };
    this.pos = V(); this.q = new THREE.Quaternion(); this.swayX = this.swayY = 0; this.reset();
  }
  reset() { Object.assign(this, { ammo: CAP, chamber: true, mags: 5, auto: true, ads: 0, cd: 0, since: 9, heat: 0, rl: null, locked: false, held: false, wall: 0, spr: 0, coverOpen: 0, burst: 0, hud: 3, smokeT: 0, kick: 0, sw: 0 }); this.m.mag.visible = true; }
  get busy() { return !!this.rl; }
  world(v, o = V()) { return o.copy(v).applyQuaternion(this.q).add(this.pos); }
  fwd() { return V(0, 0, -1).applyQuaternion(this.q); }
  reload() { if (this.rl || this.mags <= 0 || this.ammo >= CAP) return; const e = !this.chamber; this.rl = { t: 0, d: e ? TL.empty : TL.tac, e, f: {} }; this.G.audio.play('cloth', { g: .5 }); }
  mode() { this.auto = !this.auto; this.sw = 1; this.hud = 2; this.G.audio.play('click', { g: .5 }); }
  shoot() {
    const { fx, audio, player } = this.G; this.cd = Math.max(this.cd, -.02) + 60 / RPM; this.since = 0; this.coverOpen = 1; this.hud = 1.2;
    this.ammo > 0 ? this.ammo-- : this.chamber = false; if (!this.chamber) this.locked = true; // the chambered round is gone, the next one comes from the magazine
    this.burst++; this.heat = Math.min(1, this.heat + .07);
    // the point the sight is on; the bullet travels there from the muzzle
    const f = this.fwd(), s = this.world(SIGHT), mz = this.world(MUZZLE), d = this.G.sightDist(s, f), t = d < 2.5 ? f.clone() : s.addScaledVector(f, d).sub(mz).normalize(); this.G.shotsFired++; this.G.noise(player.pos, 24);
    t.x += rand(-1, 1) * .0009; t.y += rand(-1, 1) * .0009; t.z += rand(-1, 1) * .0009; this.G.bullet(mz, t.normalize(), 'player', this.burst % 4 === 0);
    // recoil
    const a = this.ads, c = player.crouch, k = lerp(1.25, 1, a) * lerp(1, .8, c), up = Math.min(1.35, .8 + this.burst * .1);
    this.sp.z.v += 2.1 * k; this.sp.p.v += rand(.85, 1.15) * .62 * k * up; this.sp.y.v += rand(-1, 1) * .42 * k; this.sp.r.v += rand(-1, .6) * 1.5 * k; this.sp.up.v += .16 * k;
    player.aimPitch += rand(.0042, .0068) * k * up; player.aimYaw += rand(-.0042, .0034) * k; player.shake(.55);
    // sound, flash, smoke, casing
    audio.play('shot', { g: 1.1, wet: .8 }); fx.flash(mz, this.q, true); this.kick = 1;
    for (let i = 0; i < 3; i++) fx.smoke(mz.clone().addScaledVector(f, .05 + i * .08), f.clone().multiplyScalar(rand(1.5, 4)).add(V(rand(-.3, .3), rand(-.1, .4), rand(-.3, .3))), { a: .13 + this.heat * .12, grow: rand(.3, .6) });
    const r = V(1, 0, 0).applyQuaternion(this.q), u = V(0, 1, 0).applyQuaternion(this.q), ej = this.world(V(.024, .006, -.088));
    const o = fx.bit(fx.shells, ej, r.clone().multiplyScalar(rand(2.1, 3)).addScaledVector(u, rand(1.1, 1.9)).addScaledVector(f, rand(-1.3, -.3)).add(player.vel), 1, 40); o.snd = 'shell'; o.q.copy(this.q).multiply(E(-Math.PI / 2, 0, 0)); fx.smoke(ej, r.multiplyScalar(.8), { a: .07, size: .015, grow: .15, life: .4 });
  }
  update(dt, inp) {
    const { player, audio, fx } = this.G, m = this.m; this.cd -= dt; this.since += dt; this.heat = Math.max(0, this.heat - dt * .12); this.hud -= dt; this.sw = Math.max(0, this.sw - dt * 5);
    const sprint = player.sprinting && !inp.fire, wantAds = inp.ads && !this.rl && !sprint && player.alive; this.ads = damp(this.ads, wantAds ? 1 : 0, wantAds ? 10 : 12, dt); this.spr = damp(this.spr, sprint ? 1 : 0, 9, dt); this.wall = damp(this.wall, player.wallNear, 9, dt);
    const can = player.alive && !this.rl && this.spr < .35 && this.wall < .55;
    if (!inp.fire) { this.held = false; if (this.since > .12) this.burst = 0; }
    if (inp.fire && can && this.cd <= 0 && (this.auto || !this.held)) { if (this.chamber && !this.locked) this.shoot(); else if (!this.held) { audio.play('click', { g: .6 }); this.hud = 2; if (this.mags > 0) this.dry = .25; } this.held = true; }
    if (this.dry > 0 && (this.dry -= dt) <= 0) this.reload();
    // reload
    let hp = P.guard[0], hq = P.guard[1], inHand = false, rp = 0;
    if (this.rl) {
      const R = this.rl, D = R.d, f = R.f; R.t += dt; const once = (k, t, fn) => { if (t !== undefined && R.t >= t && !f[k]) { f[k] = 1; fn(); } };
      once('drop', D.drop, () => { audio.play('magOut', { g: .6 }); m.mag.visible = false; fx.dropMag(this); }); once('out', D.out, () => { audio.play('magOut', { g: .7 }); });
      once('swap', D.swap, () => { audio.play('cloth', { g: .6 }); m.mag.visible = true; }); once('ins', D.ins, () => { audio.play('magIn', { g: .9 }); this.sp.up.v += .35; this.sp.p.v += .25; this.mags--; this.ammo = CAP; f.done = 1; });
      once('rel', D.rel, () => { audio.play('bolt', { g: 1 }); this.locked = false; this.chamber = true; this.ammo--; this.sp.r.v += 1.2; this.sp.p.v -= .2; });
      let i = 0; while (i < D.k.length - 2 && D.k[i + 1][0] < R.t) i++; const [t0, a] = D.k[i], [t1, b] = D.k[i + 1], q = smooth((R.t - t0) / (t1 - t0)); hp = P[a][0].clone().lerp(P[b][0], q); hq = P[a][1].clone().slerp(P[b][1], q); if (a !== b) hp.x -= Math.sin(q * Math.PI) * .035;
      inHand = (D.out ? R.t > D.out : R.t > D.swap) && R.t < D.ins; rp = smooth(R.t / .35) * smooth((D.dur - R.t) / .5); if (R.t >= D.dur) { this.rl = null; this.hud = 2.5; }
    }
    m.lh.position.copy(hp); m.lh.quaternion.copy(hq);
    if (inHand) { m.mag.position.copy(hp).sub(P.mag[0]); m.mag.rotation.set((hq.x - P.mag[1].x) * 1.4, 0, (hq.z - P.mag[1].z) * 1.6); } else { m.mag.position.set(0, 0, 0); m.mag.rotation.set(0, 0, 0); }
    // bolt: about 60 ms of travel per shot
    const c = this.since / .062, bk = this.locked ? 1 : c < 1 ? (c < .4 ? smooth(c / .4) : 1 - smooth((c - .4) / .6)) : 0; m.bolt.position.z = bk * .068; m.cover.rotation.z = -this.coverOpen * 2.9; if (this.locked && this.since < .1) this.lockSnd = this.lockSnd || (audio.play('click', { g: .4, delay: .03 }), 1); if (!this.locked) this.lockSnd = 0;
    m.trig.rotation.x = inp.fire && player.alive ? .28 : 0; m.finger.position.z = -.02 + (inp.fire ? .004 : 0); m.sel.rotation.x = damp(m.sel.rotation.x, this.auto ? Math.PI * .95 : Math.PI * .5, 25, dt);
    // poses: shoulder, aiming, sprint, near a wall, reload
    const S = this.sp; for (const k in S) S[k].step(dt); const A = smooth(this.ads), w = this.wall * (1 - .2 * A), b = player.bob, t = player.time, calm = lerp(1, .35, A);
    this.swayX = damp(this.swayX, clamp(player.dYaw * .55, -.07, .07), 9, dt); this.swayY = damp(this.swayY, clamp(player.dPitch * .5, -.06, .06), 9, dt);
    const br = lerp(1, .4, player.crouch) * lerp(1, .55, A) * (1 + player.tired);
    const p = V(.085, -.148, -.30).lerp(V(0, -SIGHT.y, -.262), A); p.y += w * -.03; p.z += w * .1; p.x += this.spr * -.02; p.y -= this.spr * .05; p.z += this.spr * .06; p.add(V(-.02, .055, -.02).multiplyScalar(rp));
    p.x += (Math.sin(b) * .008 * player.move * calm) + Math.sin(t * .7) * .0012 * br - this.swayX * .12; p.y += (-Math.abs(Math.cos(b)) * .010 + .005) * player.move * calm + Math.sin(t * 1.35) * .0018 * br + S.up.x * .4; p.z += S.z.x * lerp(.62, .5, A);
    const pitch = S.p.x + Math.sin(t * 1.35 + .6) * .0022 * br + Math.sin(t * .53) * .0018 * br - this.swayY * .5 * calm + w * .75 - this.spr * .42 + rp * .16 + Math.cos(b * 2) * .006 * player.move * calm;
    const yaw = S.y.x + Math.sin(t * .83) * .0026 * br + this.swayX * .6 * calm + this.spr * .62 + rp * .1 + Math.sin(b) * .008 * player.move * calm; const roll = S.r.x * .35 + this.swayX * .5 + lerp(-.05, 0, A) + rp * -.42 + this.spr * .25 + w * .12 + player.lean * -.05;
    const aim = new THREE.Quaternion().setFromEuler(new THREE.Euler(player.aimPitch, player.aimYaw, player.lean * -.16, 'YXZ')); this.pos.copy(p).applyQuaternion(aim).add(player.eye); this.q.copy(aim).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')));
    if (!player.alive) { this.dead = Math.min(1, (this.dead || 0) + dt * 1.6); this.pos.add(V(.1, -.9, -.2).applyQuaternion(aim).multiplyScalar(this.dead ** 2)); this.q.multiply(E(-this.dead, .4 * this.dead, this.dead)); } else this.dead = 0;
    m.root.position.copy(this.pos); m.root.quaternion.copy(this.q); m.root.updateMatrixWorld(true);
    const g = m.glass.material.uniforms; g.f.value.copy(this.fwd()); g.r.value.set(1, 0, 0).applyQuaternion(this.q); g.u.value.set(0, 1, 0).applyQuaternion(this.q);
    // forearms stretch from the hands to the elbows
    const el = [V(.3, -.36, .06), V(-.27, -.36, -.02)].map(v => v.applyQuaternion(aim).add(player.eye)); [[V(.036, -.112, .03), 0], [V(-.032, -.056, .045), 1]].forEach(([o, i]) => { const h = i ? o.applyMatrix4(m.lh.matrixWorld) : this.world(o), d = el[i].clone().sub(h), L = d.length(); const a = m.arms[i]; a.position.copy(h); a.quaternion.setFromUnitVectors(V(0, 0, -1), d.divideScalar(L)); a.scale.set(1, 1, L); });
    // barrel smoke after a burst
    if (this.heat > .35 && this.since > .08 && this.since < 3) { this.smokeT -= dt; if (this.smokeT < 0) { this.smokeT = .035; fx.smoke(this.world(MUZZLE), V(rand(-.04, .04), .22, rand(-.04, .04)), { size: .008, grow: .12, a: .16 * this.heat * (1 - this.since / 3), life: .9, drag: 1, g: -.1 }); } }
    U.uTorchP.value.copy(this.world(V(-.041, .004, -.39))); U.uTorchD.value.copy(this.fwd()); U.uTorchI.value = this.torch ? 26 : 0; this.kick = Math.max(0, this.kick - dt * 22);
  }
}
