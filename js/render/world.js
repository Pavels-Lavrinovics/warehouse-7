// Builds the level: boxes with baked light, details, glass, sky, dust
import * as THREE from 'three';
import { boxes, thin, DOORWAY, ROOM, beams, panes, faces, AW, AH, shown } from '../level.js';
import { U } from './uniforms.js';
import { COMMON, RANGE, VS_STATIC, FS_STATIC } from './shaders.js';
import { worldDyn, paint, merge } from './materials.js';
import { graffitiTexture, graffitiQuads } from './graffiti.js';
import { paperTexture, paperQuads } from './papers.js';
import { columnGeometry, reinforcement } from './columns.js';
import { barrels } from './barrels.js';
import { forklift } from './forklift.js';
import { fittings } from './fittings.js';
import { office } from './office.js';
import { debris } from './debris.js';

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
        if (ax === 2 && s < 0 && f && inDoorway(b)) {
          // the opening for the door: four more corners, no seams in the wall
          const { x, hw, h: top } = DOORWAY;
          for (const [X, Y] of [[x - hw, 0], [x - hw, top], [x + hw, top], [x + hw, 0]]) {
            const p = (X - b.a[0]) / w,
              q = (Y - b.a[1]) / h;
            P.push(X, Y, b.a[2]);
            N.push(...n);
            Cc.push(...b.col);
            Kd.push(b.kind, seed);
            F.push(p * w, q * h, w, h);
            Lm.push((f.x + 0.5 + p * (f.nu - 1)) / AW, (f.y + 0.5 + q * (f.nv - 1)) / AH);
          } // prettier-ignore
          I.push(...[0, 5, 4, 0, 3, 5, 3, 6, 5, 3, 2, 6, 2, 1, 6, 6, 1, 7].map((k) => k + base));
        } else I.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => k + base));
      }
  };
  const inDoorway = (b) =>
    shown('panels') && b.a[2] === ROOM.z && b.a[1] === 0 && b.a[0] < DOORWAY.x && b.b[0] > DOORWAY.x;
  boxes.forEach((b, i) => b.vis && !b.model && !b.skin && add(b, i, (b.n * 0.618) % 1));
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
  m.name = 'walls and floor'; // names are used by test/gpu.mjs
  scene.add(m);

  // graffiti and paper: pieces of the walls drawn once more, with the same light and the picture on top
  const decals = (quads, texture, defines, order) => {
    const G = { position: [], normal: [], aCol: [], aLm: [], aF: [], aK: [], aG: [] },
      gx = [];
    for (const { i, ax, s, corners } of quads) {
      const b = boxes[i],
        f = fmap.get(i * 6 + ax * 2 + (s > 0 ? 1 : 0)),
        u = (ax + 1) % 3,
        v = (ax + 2) % 3,
        o = ax === 0 ? 2 : 0,
        base = G.position.length / 3,
        n = [0, 0, 0];
      n[ax] = s;
      for (const { pos, uv } of corners) {
        const p = (pos[u] - b.a[u]) / (b.b[u] - b.a[u]),
          q = (pos[v] - b.a[v]) / (b.b[v] - b.a[v]);
        G.position.push(...pos);
        G.normal.push(...n);
        G.aCol.push(...b.col);
        G.aLm.push((f.x + 0.5 + p * (f.nu - 1)) / AW, (f.y + 0.5 + q * (f.nv - 1)) / AH);
        G.aF.push(pos[o] - b.a[o], pos[1] - b.a[1], b.b[o] - b.a[o], b.b[1] - b.a[1]);
        G.aK.push(b.kind, (b.n * 0.618) % 1);
        G.aG.push(...uv);
      }
      gx.push(...[0, 1, 2, 0, 2, 3].map((k) => k + base));
    }
    const gq = new THREE.BufferGeometry();
    for (const k in G)
      gq.setAttribute(k, new THREE.Float32BufferAttribute(G[k], G[k].length / (G.position.length / 3)));
    gq.setIndex(gx);
    const gmesh = new THREE.Mesh(
      gq,
      new THREE.ShaderMaterial({
        defines: { GRAFFITI: 1, ...defines },
        vertexShader: VS_STATIC,
        fragmentShader: FS_STATIC,
        uniforms: { ...U, tGraf: { value: texture } },
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -12, // fewer leaves stripes of bare wall; bullet marks need more
      }),
    );
    gmesh.frustumCulled = false;
    gmesh.name = 'graffiti and papers';
    gmesh.renderOrder = order; // after the walls, before bullet marks
    scene.add(gmesh);
  };
  if (shown('graffiti')) decals(graffitiQuads(), graffitiTexture(), {}, 0.5);
  const papers = paperTexture();
  if (shown('papers')) decals(paperQuads(), papers, { PAPER: 1 }, 0.6);
  if (shown('barrels')) barrels(scene, papers);
  if (shown('forklift')) forklift(scene);
  office(scene);
  fittings(scene);

  const cm = new THREE.Mesh(
    columnGeometry(),
    new THREE.ShaderMaterial({
      defines: { COLUMN: 1 },
      vertexShader: VS_STATIC,
      fragmentShader: FS_STATIC,
      uniforms: U,
    }),
  );
  cm.frustumCulled = false;
  cm.name = 'columns';
  scene.add(cm);

  // beams, rubble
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
  gs.push(...reinforcement());
  if (shown('litter')) gs.push(...debris());
  const pm = new THREE.Mesh(merge(gs), worldDyn);
  pm.frustumCulled = false;
  pm.name = 'beams, litter';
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
      fragmentShader:
        RANGE +
        `uniform sampler2D tNoise; varying float vD; varying vec3 vP; void main(){ vec2 u=vec2(vP.x+vP.z,vP.y+vP.z*.2); float n=texture2D(tNoise,u*.4+vD).r*.6+texture2D(tNoise,u*2.).g*.4; float a=clamp(.25+vD*.45+(n-.5)*.7,.1,.93); gl_FragColor=vec4(pack(vec3(.80,.86,.86)*4.2*(.75+.4*n))*a,a); }`,
    }),
  );
  gm.frustumCulled = false;
  gm.name = 'glass';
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
      fragmentShader:
        RANGE +
        `uniform sampler2D tNoise; varying vec3 vD; void main(){ vec3 d=normalize(vD); float a=atan(d.x,d.z)/6.2832; float n=texture2D(tNoise,vec2(a*3.,d.y*.8)).r; vec3 c=vec3(.87,.94,1.)*7.*(1.+2.*max(d.y,0.))/3.*(.85+.3*n)+1.2;
      float t=texture2D(tNoise,vec2(a*8.,.3)).g*.2+texture2D(tNoise,vec2(a*34.,.6)).g*.07-.04; c=mix(c,vec3(1.1,1.25,1.2),smoothstep(t+.02,t-.02,d.y)*.72); c=mix(c,vec3(.5,.5,.46),smoothstep(0.,-.03,d.y)); gl_FragColor=vec4(pack(c),1.); }`,
    }),
  );
  sky.frustumCulled = false;
  sky.name = 'sky';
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
        COMMON +
        `varying vec3 vC; void main(){ vec3 s=vec3(7.,4.,7.); vec3 p=position*s+vec3(sin(uTime*.13+position.z*30.)*.4,-uTime*.03,uTime*.05+position.y); p=mod(p-cameraPosition+s*.5,s)-s*.5+cameraPosition; vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float z=-v.z; gl_PointSize=clamp(5.5/z,1.,5.); vC=(ambAvg(p)*.35+dyn(p,vec3(0.,1.,0.))*.2)*smoothstep(.25,.9,z)*smoothstep(3.5,2.,z)*(.3+position.x)*min(1.,5.5/z)*.55; }`,
      fragmentShader:
        RANGE +
        `varying vec3 vC; void main(){ vec2 q=gl_PointCoord-.5; gl_FragColor=vec4(pack(vC)*smoothstep(.5,.1,length(q)),0.); }`,
    }),
  );
  dust.frustumCulled = false;
  dust.name = 'dust in the air';
  dust.renderOrder = 5;
  scene.add(dust);
}
