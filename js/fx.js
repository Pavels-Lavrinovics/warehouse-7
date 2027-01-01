// Particles, shell casings, debris, bullet marks, flashes
import * as THREE from 'three';
import { VOLUME } from './config.js';
import { U } from './render/uniforms.js';
import { COMMON, RANGE } from './render/shaders.js';
import { dynMat, paint } from './render/materials.js';
import { K, boxes, ray, hit } from './level.js';
import { hollowAt } from './render/columns.js';
import { V, rand } from './util.js';

const BL = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};
const quad = new THREE.PlaneGeometry(1, 1);
const inst = (n, attrs) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', quad.attributes.position);
  g.setIndex(quad.index);
  for (const [k, s] of attrs) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(k, a);
  }
  g.instanceCount = 0;
  return g;
};
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _s = V(1, 1, 1),
  _v = V(),
  Z = V(0, 0, 1);

export class FX {
  constructor(scene, audio) {
    this.audio = audio;
    this.p = [];
    // particles: smoke, dust, sparks, blood
    this.pn = 700;
    this.pg = inst(this.pn, [
      ['iP', 4],
      ['iC', 4],
      ['iV', 4],
    ]);
    const pm = new THREE.Mesh(
      this.pg,
      new THREE.ShaderMaterial({
        ...BL,
        uniforms: U,
        vertexShader:
          COMMON +
          `
      attribute vec4 iP, iC, iV; varying vec2 vU; varying vec4 vC; varying float vR, vS;
      void main(){ vec4 c=viewMatrix*vec4(iP.xyz,1.); vec2 q=position.xy; vU=q*2.; vS=iV.w; vR=iV.z;
        if(iV.w>.5){ vec2 d=(viewMatrix*vec4(iV.xyz,0.)).xy; float l=length(d)+1e-4; d/=l; c.xy+=d*q.y*(iP.w+l)+vec2(-d.y,d.x)*q.x*iP.w; }
        else { float a=iV.x, s=sin(a), k=cos(a); c.xy+=mat2(k,s,-s,k)*q*iP.w; }
        float near=smoothstep(.12,.5,-c.z); vC=iC; vC.a*=near; if(iV.w<.5) vC.rgb*=ambAvg(iP.xyz)+dyn(iP.xyz,vec3(0.,1.,0.))*.5; gl_Position=projectionMatrix*c; }`,
        fragmentShader:
          RANGE +
          `uniform sampler2D tNoise; varying vec2 vU; varying vec4 vC; varying float vR, vS; void main(){ float r=length(vU); if(vS>.5){ float a=smoothstep(1.,.2,abs(vU.x))*smoothstep(1.,.5,abs(vU.y)); gl_FragColor=vec4(pack(vC.rgb*a*vC.a),0.); return; }
        float n=texture2D(tNoise,vU*.13+vR).g*.7+texture2D(tNoise,vU*.31+vR*1.7).g*.3; float a=smoothstep(1.,.15,r+(n-.5)*1.1)*smoothstep(1.,.8,r)*vC.a; gl_FragColor=vec4(pack(vC.rgb)*a,a); }`,
      }),
    );
    pm.frustumCulled = false;
    pm.renderOrder = 8;
    scene.add(pm);
    // bullet marks
    this.dn = 260;
    this.di = 0;
    this.dg = inst(this.dn, [
      ['iP', 4],
      ['iN', 4],
      ['iK', 2],
    ]);
    const dm = new THREE.Mesh(
      this.dg,
      new THREE.ShaderMaterial({
        ...BL,
        side: THREE.DoubleSide,
        uniforms: U,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -32, // in front of graffiti and paper
        vertexShader:
          COMMON +
          `
      attribute vec4 iP, iN; attribute vec2 iK; varying vec2 vU; varying float vK, vR; varying vec3 vL;
      void main(){ vec3 n=iN.xyz, t=abs(n.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.), b=normalize(cross(n,t)); t=cross(b,n); float s=sin(iN.w),k=cos(iN.w); vec2 q=mat2(k,s,-s,k)*position.xy; vU=position.xy*2.; vK=iK.x; vR=iK.y; vec3 p=iP.xyz+n*.004+(b*q.x+t*q.y)*iP.w; vL=amb(p+n*.2,n)+dyn(p,n); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        fragmentShader:
          RANGE +
          `uniform sampler2D tNoise; varying vec2 vU; varying float vK, vR; varying vec3 vL; void main(){ float n=texture2D(tNoise,vU*.12+vR).g, r=length(vU)+(n-.5)*.9; vec3 c; float a;
        if(vK<.5){ float h=smoothstep(.2,.1,r), k=smoothstep(.62,.42,r), d=smoothstep(1.,.3,r); c=mix(vec3(.36,.35,.32),vec3(.46,.45,.42)*(.6+.8*n),k); c=mix(c,vec3(.02),h); a=max(k*.95,d*.35); }
        else if(vK<1.5){ float h=smoothstep(.3,.2,r), k=smoothstep(.75,.5,r); c=mix(vec3(.42,.31,.18),vec3(.012),h); a=max(h,k*.7); }
        else if(vK<2.5){ float l=length(vU); float h=smoothstep(.3,.25,l), k=smoothstep(.5,.42,l); c=mix(vec3(.4),vec3(.01),h); c=mix(vec3(.05),c,k); a=max(k,smoothstep(.95,.4,r)*.5); }
        else { a=smoothstep(.75,.5,r)*.9; c=vec3(.10,.008,.006); }
        gl_FragColor=vec4(pack(c*vL)*a,a); }`,
      }),
    );
    dm.frustumCulled = false;
    dm.renderOrder = 1;
    scene.add(dm);
    // shell casings and debris
    const sh = new THREE.LatheGeometry(
      [
        [0, 0],
        [0.0047, 0],
        [0.0047, 0.0015],
        [0.0041, 0.003],
        [0.0048, 0.005],
        [0.0045, 0.035],
        [0.0032, 0.039],
        [0.0032, 0.0447],
        [0.0026, 0.0447],
        [0.0026, 0.02],
      ].map((p) => new THREE.Vector2(...p)),
      9,
    );
    sh.translate(0, -0.022, 0);
    this.shells = this.bits(scene, paint(sh, 0xc79a45, 0.28, 1), 110, 0.006, true);
    const ch = new THREE.TetrahedronGeometry(1);
    this.chunks = this.bits(scene, paint(ch, 0x8d8a82, 0.9, 0), 130, 0.01);
    this.splint = this.bits(scene, paint(new THREE.BoxGeometry(0.5, 0.5, 4), 0xa08355, 0.9, 0), 60, 0.008);
    // muzzle flash
    const fg = new THREE.BufferGeometry(),
      fp = [],
      fu = [];
    const Q = (a, b, c, d, t) => {
      for (const [p, u] of [
        [a, [-1, 0]],
        [b, [1, 0]],
        [c, [1, 1]],
        [a, [-1, 0]],
        [c, [1, 1]],
        [d, [-1, 1]],
      ]) {
        fp.push(...p);
        fu.push(...u, t);
      }
    };
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3,
        x = Math.cos(a) * 0.075,
        y = Math.sin(a) * 0.075;
      Q([-x, -y, 0.02], [x, y, 0.02], [x, y, -0.42], [-x, -y, -0.42], 0);
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + 0.3,
        x = Math.cos(a),
        y = Math.sin(a),
        w = 0.035;
      Q(
        [-y * w, x * w, 0],
        [y * w, -x * w, 0],
        [y * w + x * 0.2, -x * w + y * 0.2, -0.09],
        [-y * w + x * 0.2, x * w + y * 0.2, -0.09],
        1,
      );
    }
    Q([-0.2, -0.2, -0.04], [0.2, -0.2, -0.04], [0.2, 0.2, -0.04], [-0.2, 0.2, -0.04], 2);
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fg.setAttribute('aU', new THREE.Float32BufferAttribute(fu, 3));
    const mkF = (vm) => {
      const m = new THREE.Mesh(
        fg,
        new THREE.ShaderMaterial({
          ...BL,
          blendDst: THREE.OneFactor,
          side: THREE.DoubleSide,
          uniforms: { ...U, uI: { value: 0 }, uS: { value: 0 } },
          vertexShader: `attribute vec3 aU; varying vec3 vU; void main(){ vU=aU; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); ${vm ? 'gl_Position.z=gl_Position.z*.04-.96*gl_Position.w;' : ''} }`,
          fragmentShader:
            RANGE +
            `uniform sampler2D tNoise; uniform float uI,uS; varying vec3 vU; void main(){ float n=texture2D(tNoise,vU.xy*vec2(.05,.11)+uS).g; float a; if(vU.z<1.5){ float w=1.-abs(vU.x)/(.25+.75*sin(3.14*clamp(vU.y*.9+.08,0.,1.))); a=smoothstep(.0,.9,w+(n-.5)*1.3)*smoothstep(1.,.25,vU.y+(n-.5)*.9); } else { vec2 q=vec2(vU.x,vU.y*2.-1.); a=pow(max(0.,1.-length(q)),2.2)*1.2; }
      vec3 c=mix(vec3(1.,.33,.07),vec3(1.,.82,.5),smoothstep(.2,.9,a)); gl_FragColor=vec4(pack(c*a*a*uI),0.); }`,
        }),
      );
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 9;
      scene.add(m);
      return m;
    };
    this.pf = mkF(true);
    this.ef = Array.from({ length: 4 }, () => mkF(false));
    this.ei = 0;
    this.light = 0;
    this.lc = V(1, 0.72, 0.42);
  }
  initMags(scene, geo) {
    const g = geo.clone();
    g.translate(0, 0.13, 0.165);
    this.mags = this.bits(scene, g, 8, 0.02);
  }
  dropMag(gun) {
    const o = this.bit(this.mags, gun.world(V(0, -0.14, -0.165)), V(0, -1.2, 0).add(gun.G.player.vel), 1, 3);
    o.q.copy(gun.q);
    o.snd = 'magDrop';
    o.flat = true;
  }
  bits(scene, geo, n, r, shell) {
    const m = new THREE.InstancedMesh(geo, dynMat({ side: THREE.DoubleSide }), n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
    return { m, n, r, shell, i: 0, L: [] };
  }
  bit(set, pos, vel, scale = 1, spin = 25) {
    const o = {
      p: pos.clone(),
      v: vel.clone(),
      q: new THREE.Quaternion().setFromEuler(_e.set(rand(6), rand(6), rand(6))),
      w: V(rand(-spin, spin), rand(-spin, spin), rand(-spin, spin)),
      s: scale,
      rest: false,
      n: 0,
    };
    if (set.L.length < set.n) set.L.push(o);
    else {
      set.L[set.i] = o;
      set.i = (set.i + 1) % set.n;
    }
    return o;
  }
  stepBits(set, dt) {
    set.L.forEach((o, i) => {
      if (!o.rest) {
        o.v.y -= 9.81 * dt;
        const sp = o.v.length(),
          d = sp * dt;
        if (d > 1e-5 && ray(o.p.x, o.p.y, o.p.z, o.v.x / sp, o.v.y / sp, o.v.z / sp, d + set.r)) {
          const ax = 'xyz'[hit.ax],
            b = Math.abs(o.v[ax]);
          o.p.addScaledVector(o.v, Math.max(0, hit.t - set.r) / sp);
          o.v[ax] = b * hit.s * (set.shell ? 0.42 : 0.25);
          o.v.x *= 0.72;
          o.v.z *= 0.72;
          o.w.multiplyScalar(0.6);
          o.w.x += rand(-6, 6) * Math.min(b, 1);
          if (o.snd && o.n < 3 && b > 0.5) {
            this.audio.play(o.snd, { pos: o.p, g: o.snd === 'shell' ? 0.4 / (o.n + 1) : 0.7, wet: 0.35 });
            if (o.snd !== 'shell') o.snd = null;
          }
          o.n++;
          if (
            hit.ax === 1 &&
            b < 0.35 &&
            sp < 0.7 &&
            (!o.flat || Math.abs(_v.set(1, 0, 0).applyQuaternion(o.q).y) > 0.995)
          ) {
            o.rest = true;
            if (set.shell) {
              _v.set(0, 1, 0).applyQuaternion(o.q);
              _v.y = 0;
              _v.normalize();
              o.q.setFromUnitVectors(V(0, 1, 0), _v.lengthSq() ? _v : V(1));
            }
          }
        } else o.p.addScaledVector(o.v, dt);
        if (o.flat && o.n) {
          const x = _v.set(1, 0, 0).applyQuaternion(o.q),
            t = V(0, Math.sign(x.y) || 1, 0);
          _q.setFromUnitVectors(x, t).multiply(o.q);
          o.q.slerp(_q, 1 - Math.exp(-14 * dt));
          o.w.multiplyScalar(Math.exp(-9 * dt));
        }
        const w = o.w.length();
        if (w > 0.01) o.q.premultiply(_q.setFromAxisAngle(_v.copy(o.w).divideScalar(w), w * dt));
        if (o.p.y < -1) o.rest = true;
        o.dirty = true;
      }
      if (o.dirty !== false) {
        set.m.setMatrixAt(i, _m.compose(o.p, o.q, _s.setScalar(o.s)));
        set.m.instanceMatrix.needsUpdate = true;
        o.dirty = !o.rest;
      }
    });
    set.m.count = set.L.length;
    _s.setScalar(1);
  }
  part(o) {
    if (this.p.length >= this.pn) this.p.shift();
    this.p.push({
      age: 0,
      life: 1,
      size: 0.1,
      grow: 0,
      a: 0.5,
      col: [0.5, 0.5, 0.5],
      drag: 2,
      g: 0,
      rot: rand(6.28),
      rv: rand(-0.6, 0.6),
      seed: rand(),
      spark: 0,
      ...o,
    });
  }
  smoke(pos, vel, o = {}) {
    this.part({
      p: pos.clone(),
      v: vel,
      col: [0.62, 0.62, 0.6],
      life: rand(0.5, 1.1),
      size: 0.05,
      grow: 0.55,
      a: 0.22,
      drag: 3.5,
      g: -0.25,
      ...o,
    });
  }
  decal(p, n, s, kind) {
    const i = this.di,
      g = this.dg.attributes;
    this.di = (i + 1) % this.dn;
    g.iP.setXYZW(i, p.x, p.y, p.z, s);
    g.iN.setXYZW(i, n.x, n.y, n.z, rand(6.28));
    g.iK.setXY(i, kind, rand());
    g.iP.needsUpdate = g.iN.needsUpdate = g.iK.needsUpdate = true;
    this.dg.instanceCount = Math.max(this.dg.instanceCount, i + 1);
  }
  impact(p, n, kind, dir, exit) {
    const box = hit.i >= 0 ? boxes[hit.i] : null,
      q = p.clone().addScaledVector(n, 0.02),
      D = (s, sp) =>
        n
          .clone()
          .multiplyScalar(s)
          .add(V(rand(-sp, sp), rand(-sp, sp), rand(-sp, sp)));
    const wood = kind === K.WOOD || kind === K.CARD,
      metal = kind === K.CORR || kind === K.METAL || kind === K.DARK,
      barrel = metal && box?.vis === false, // only their collision boxes are hidden
      brick = kind === K.BRICK;
    const col = brick ? [0.42, 0.33, 0.28] : wood ? [0.42, 0.35, 0.25] : [0.55, 0.54, 0.5];
    if (!metal) {
      for (let i = 0; i < 7; i++)
        this.part({
          p: q.clone(),
          v: D(rand(0.6, 3.2), 0.7),
          col,
          life: rand(0.5, 1.6),
          size: rand(0.05, 0.13),
          grow: rand(0.4, 1.1),
          a: wood ? 0.4 : 0.7,
          drag: 4,
          g: 0.25,
        });
      this.part({ p: q.clone(), v: D(4.5, 0.3), col, life: 0.35, size: 0.05, grow: 1, a: 0.6, drag: 7 });
    } else {
      for (let i = 0; i < 9; i++)
        this.part({
          p: q.clone(),
          v: D(rand(1, 6), 3),
          col: [9, 5, 1.8],
          life: rand(0.08, 0.35),
          size: 0.006,
          a: 1,
          drag: 1.5,
          g: 9,
          spark: 1,
        });
      this.part({ p: q.clone(), v: D(1, 0.2), col: [0.5, 0.5, 0.5], life: 0.5, size: 0.04, grow: 0.4, a: 0.25 });
    }
    if (!metal && !wood)
      for (let i = 0; i < 2; i++)
        this.part({
          p: q.clone(),
          v: D(rand(2, 5), 2),
          col: [7, 4, 1.6],
          life: rand(0.05, 0.14),
          size: 0.005,
          a: 1,
          g: 9,
          spark: 1,
        });
    for (let i = 0; i < (metal ? 0 : 4); i++)
      this.bit(
        wood ? this.splint : this.chunks,
        q,
        D(rand(0.8, 3), 1.2),
        wood ? rand(0.004, 0.011) : rand(0.004, 0.014),
      );
    if (this.markable(box, p))
      this.decal(
        p,
        n,
        metal ? 0.06 : wood ? 0.085 : brick ? rand(0.2, 0.32) : rand(0.16, 0.25),
        metal ? 2 : wood ? 1 : 0,
      );
    if (!exit)
      this.audio.play(barrel ? 'barrel' : metal ? 'metal' : wood ? 'wood' : 'concrete', {
        pos: p,
        g: metal ? VOLUME.impactMetal : VOLUME.impact,
        wet: 0.5,
      });
  }
  // some boxes are only for collision and something else is drawn there: a mark would hang in the air
  markable(box, p) {
    return !box || (box.vis && !box.model && !(box.skin && hollowAt(box, p)));
  }
  blood(p, dir) {
    for (let i = 0; i < 7; i++)
      this.part({
        p: p.clone(),
        v: dir
          .clone()
          .multiplyScalar(rand(0.3, 2))
          .add(V(rand(-0.6, 0.6), rand(-0.3, 0.7), rand(-0.6, 0.6))),
        col: [0.2, 0.02, 0.016],
        life: rand(0.25, 0.6),
        size: rand(0.03, 0.07),
        grow: 0.4,
        a: 0.5,
        drag: 4,
        g: 2,
      });
    if (ray(p.x, p.y, p.z, dir.x, dir.y, dir.z, 2.5)) {
      const n = V();
      n.setComponent(hit.ax, hit.s);
      const at = p.clone().addScaledVector(dir, hit.t),
        size = rand(0.15, 0.35);
      if (this.markable(boxes[hit.i], at)) this.decal(at, n, size, 3);
    }
  }
  tracer(a, b, i = 1) {
    const d = b.clone().sub(a),
      L = d.length();
    if (L < 3) return;
    d.divideScalar(L);
    this.part({
      p: a.clone().addScaledVector(d, L * rand(0.25, 0.5)),
      v: d.multiplyScalar(260),
      col: [5 * i, 3.6 * i, 1.8 * i],
      life: Math.min(0.05, L / 520),
      size: 0.007,
      a: 1,
      drag: 0,
      spark: 1,
      len: 2.6,
    });
  }
  flash(pos, quat, mine) {
    const m = mine ? this.pf : this.ef[(this.ei = (this.ei + 1) % 4)];
    m.position.copy(pos);
    m.quaternion.copy(quat).multiply(_q.setFromAxisAngle(Z, rand(6.28)));
    m.scale.setScalar(mine ? rand(0.32, 0.72) : rand(0.6, 1.1));
    m.visible = !mine || Math.random() < 0.8;
    m.t = mine ? 0.034 : 0.05;
    m.material.uniforms.uI.value = rand(10, 24);
    m.material.uniforms.uS.value = rand();
    U.uFlashP.value.copy(pos).add(_v.set(0, 0, -0.12).applyQuaternion(quat));
    this.light = mine ? rand(4, 6.5) : 5;
    if (mine) this.mine = 1;
  }
  update(dt) {
    for (const m of [this.pf, ...this.ef])
      if (m.visible && (m.t -= dt) <= 0 && m.shown) m.visible = m.shown = false;
      else m.shown = m.visible;
    U.uFlashC.value.copy(this.lc).multiplyScalar(this.light);
    this.light = this.light < 0.02 ? 0 : this.light * Math.exp(-dt * 48);
    const g = this.pg.attributes;
    let n = 0;
    this.p = this.p.filter((o) => (o.age += dt) < o.life);
    for (const o of this.p) {
      const k = o.age / o.life;
      o.v.multiplyScalar(Math.exp(-o.drag * dt));
      o.v.y -= o.g * dt;
      o.p.addScaledVector(o.v, dt);
      o.rot += o.rv * dt;
      if (o.p.y < 0.01) {
        o.p.y = 0.01;
        o.v.y *= -0.3;
      }
      g.iP.setXYZW(n, o.p.x, o.p.y, o.p.z, o.size + (o.spark ? 0 : o.grow * Math.sqrt(k)));
      g.iC.setXYZW(n, ...o.col, o.a * (o.spark ? 1 - k * 0.7 : (1 - k) ** 1.4 * Math.min(1, k * 12 + 0.3)));
      if (o.spark) {
        const f = o.len ? o.len / (o.v.length() || 1) : 0.022;
        g.iV.setXYZW(n, o.v.x * f, o.v.y * f, o.v.z * f, 1);
      } else g.iV.setXYZW(n, o.rot, 0, o.seed, 0);
      n++;
    }
    this.pg.instanceCount = n;
    g.iP.needsUpdate = g.iC.needsUpdate = g.iV.needsUpdate = true;
    this.stepBits(this.shells, dt);
    this.stepBits(this.chunks, dt);
    this.stepBits(this.splint, dt);
    this.stepBits(this.mags, dt);
  }
  reset() {
    this.p = [];
    for (const s of [this.shells, this.chunks, this.splint, this.mags]) {
      s.L = [];
      s.i = 0;
    }
    this.di = 0;
    this.dg.instanceCount = 0;
  }
}
