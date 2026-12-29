// M4A1 and the player's hands, built in code
import * as THREE from 'three';
import { dynMat, paint, merge } from '../render/materials.js';
import { RANGE } from '../render/shaders.js';
import { U } from '../render/uniforms.js';
import { V, lerp } from '../util.js';

const BLK = 0x1b1c1e,
  BLK2 = 0x232427,
  STEEL = 0x3a3a3c,
  POLY = 0x17181a,
  GLOVE = 0x57503f,
  GLOVE2 = 0x2b2925,
  CLOTH = 0x3a3b33;
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => {
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      V(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      V(1, 1, 1),
    ),
  );
  return g;
};
const box = (w, h, d, x, y, z, c = BLK, r = 0.42, m = 0.9, rot = [0, 0, 0]) =>
  paint(at(new THREE.BoxGeometry(w, h, d), x, y, z, ...rot), c, r, m);
const tube = (r0, r1, z0, z1, x = 0, y = 0, c = BLK, n = 12, r = 0.42, m = 0.9) =>
  paint(at(new THREE.CylinderGeometry(r1, r0, z0 - z1, n), x, y, (z0 + z1) / 2, -Math.PI / 2), c, r, m);
// side profile: points are [forward, up]
const side = (pts, w, x = 0, c = BLK, r = 0.42, m = 0.9, bev = 0.0016) => {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: w - bev * 2,
    bevelEnabled: bev > 0,
    bevelThickness: bev,
    bevelSize: bev,
    bevelOffset: -bev,
    bevelSegments: 1,
    curveSegments: 4,
  });
  g.translate(0, 0, -w / 2 + bev);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return paint(g, c, r, m);
};

function magGeo() {
  const f = [],
    b = [],
    n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      y = -0.045 - t * 0.152,
      cv = t * t * 0.03;
    f.push([0.181 + cv, y]);
    b.push([0.119 + cv + t * 0.002, y - t * 0.01]);
  }
  const g = [side([...f, ...b.reverse()], 0.0235, 0, 0x2b2c2e, 0.5, 0.8)];
  for (const s of [-1, 1])
    for (const q of [0.137, 0.162])
      g.push(
        side(
          [
            [q, -0.08],
            [q + 0.006, -0.08],
            [q + 0.033, -0.188],
            [q + 0.027, -0.188],
          ],
          0.002,
          s * 0.0125,
          0x242527,
          0.5,
          0.8,
          0,
        ),
      );
  g.push(at0(box(0.027, 0.008, 0.072, 0, 0, 0, POLY, 0.7, 0.1), 0, -0.205, -0.181, -0.16));
  g.push(tube(0.0028, 0.0028, -0.13, -0.172, 0, -0.042, 0xb98d3e, 7, 0.3, 1));
  return merge(g);
}
const at0 = (g, ...a) => {
  at(g, ...a);
  return g;
};

// gloved hand wrapped around the Z axis
function handGeo(r, palm, from, to, th0, th1, skip = -1) {
  const g = [],
    P = (a, q) => [Math.cos(a) * q, Math.sin(a) * q],
    F = 0.0185;
  const seg = (a0, a1, z0, z1, w, q, c) => {
    const p = P(a0, q),
      e = P(a1, q),
      a = V(p[0], p[1], z0),
      b = V(e[0], e[1], z1),
      d = b.clone().sub(a),
      L = d.length();
    const x = new THREE.CapsuleGeometry(w / 2, L, 2, 6);
    x.applyMatrix4(
      new THREE.Matrix4().compose(
        a.add(b).multiplyScalar(0.5),
        new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()),
        V(1, 1, 1),
      ),
    );
    g.push(paint(x, c, 0.85, 0));
  };
  for (let i = 0; i < 4; i++) {
    if (i === skip) continue;
    const z = -0.031 + i * 0.0207,
      k = i === 0 || i === 3 ? 0.9 : 1,
      q = r + F * 0.5;
    for (let s = 0; s < 3; s++)
      seg(
        lerp(from, to * k + from * (1 - k), s / 3),
        lerp(from, to * k + from * (1 - k), (s + 1) / 3),
        z,
        z,
        F * (1 - s * 0.07),
        q + (s === 0 ? 0.003 : 0),
        s === 1 ? GLOVE2 : GLOVE,
      );
  }
  const c = P(palm, r + 0.015),
    b = new THREE.BoxGeometry(0.03, 0.082, 0.083, 1, 2, 2);
  const A = b.attributes.position;
  for (let i = 0; i < A.count; i++) {
    if (Math.abs(A.getY(i)) > 0.03 && Math.abs(A.getZ(i)) > 0.03) A.setX(i, A.getX(i) * 0.72);
  }
  g.push(paint(at(b, c[0], c[1], 0, 0, 0, palm), GLOVE, 0.88, 0));
  const kn = P(palm, r + 0.031);
  g.push(paint(at(new THREE.BoxGeometry(0.008, 0.034, 0.074), kn[0], kn[1], 0, 0, 0, palm), GLOVE2, 0.6, 0));
  seg(th0, lerp(th0, th1, 0.5), 0.034, 0.018, 0.023, r + 0.012, GLOVE);
  seg(lerp(th0, th1, 0.5), th1, 0.018, -0.008, 0.021, r + 0.009, GLOVE);
  return merge(g);
}
function armGeo() {
  // unit length along -Z, from wrist to elbow
  const pts = [
    [0.031, 0],
    [0.034, 0.06],
    [0.043, 0.08],
    [0.047, 0.2],
    [0.044, 0.3],
    [0.054, 0.45],
    [0.058, 0.7],
    [0.064, 1],
  ];
  const g = new THREE.LatheGeometry(
    pts.map((p) => new THREE.Vector2(...p)),
    9,
  );
  g.rotateX(-Math.PI / 2);
  return merge([paint(g, CLOTH, 0.95, 0)]);
}

export function buildM4() {
  const root = new THREE.Group(),
    M = dynMat({ vm: true, side: THREE.DoubleSide }),
    add = (gs, p = root) => {
      const m = new THREE.Mesh(merge(gs), M);
      m.frustumCulled = false;
      p.add(m);
      return m;
    };
  const g = [];
  // upper receiver with the ejection port on the right (built from pieces around the cut-out)
  g.push(
    side(
      [
        [0, -0.008],
        [0.2, -0.008],
        [0.2, 0.022],
        [0.19, 0.027],
        [0.004, 0.027],
        [0, 0.02],
      ],
      0.022,
      -0.006,
    ),
    side(
      [
        [0, -0.008],
        [0.055, -0.008],
        [0.055, 0.022],
        [0, 0.02],
      ],
      0.012,
      0.0115,
    ),
    side(
      [
        [0.125, -0.008],
        [0.2, -0.008],
        [0.2, 0.022],
        [0.125, 0.024],
      ],
      0.012,
      0.0115,
    ),
    side(
      [
        [0.05, 0.012],
        [0.13, 0.012],
        [0.13, 0.024],
        [0.05, 0.024],
      ],
      0.012,
      0.0115,
    ),
    side(
      [
        [0.05, -0.008],
        [0.13, -0.008],
        [0.13, -0.004],
        [0.05, -0.004],
      ],
      0.012,
      0.0115,
    ),
  );
  g.push(
    side(
      [
        [0.03, 0.006],
        [0.052, 0.006],
        [0.05, 0.02],
        [0.036, 0.02],
      ],
      0.012,
      0.018,
    ),
  ); // brass deflector
  g.push(tube(0.0075, 0.0075, 0.0, -0.032, 0.021, 0.008, BLK2, 8));
  g.push(tube(0.0065, 0.0065, 0.012, -0.004, 0.021, 0.008, STEEL, 8)); // forward assist
  // top rail
  g.push(box(0.0155, 0.008, 0.198, 0, 0.029, -0.1));
  for (let i = 0; i < 20; i++) g.push(box(0.021, 0.0042, 0.0055, 0, 0.0345, -0.006 - i * 0.01));
  // lower receiver, magazine well
  g.push(
    side(
      [
        [-0.002, -0.008],
        [0.196, -0.008],
        [0.196, -0.026],
        [0.19, -0.03],
        [0.19, -0.074],
        [0.114, -0.07],
        [0.11, -0.045],
        [0.03, -0.045],
        [0.004, -0.05],
        [-0.012, -0.03],
        [-0.012, -0.012],
      ],
      0.0235,
    ),
  );
  g.push(
    side(
      [
        [0.113, -0.062],
        [0.192, -0.066],
        [0.193, -0.075],
        [0.112, -0.071],
      ],
      0.029,
      0,
      BLK2,
    ),
  );
  g.push(tube(0.0035, 0.0035, 0, -0.001, 0, 0));
  for (const s of [-1, 1])
    for (const [z, y] of [
      [-0.004, -0.017],
      [-0.186, -0.016],
      [-0.062, -0.03],
      [-0.083, -0.03],
    ])
      g.push(
        paint(
          at(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0015, 8), s * 0.0126, y, z, 0, 0, Math.PI / 2),
          STEEL,
          0.35,
          1,
        ),
      );
  g.push(box(0.004, 0.02, 0.012, -0.0135, -0.022, -0.126, BLK2), box(0.004, 0.012, 0.012, 0.0135, -0.03, -0.108, BLK2)); // bolt catch, magazine release
  // trigger guard, grip
  g.push(
    side(
      [
        [0.044, -0.047],
        [0.049, -0.047],
        [0.052, -0.066],
        [0.098, -0.066],
        [0.109, -0.05],
        [0.114, -0.05],
        [0.102, -0.071],
        [0.048, -0.071],
      ],
      0.012,
      0,
      BLK,
      0.45,
      0.8,
      0.0006,
    ),
  );
  g.push(
    side(
      [
        [0.002, -0.046],
        [0.043, -0.046],
        [0.04, -0.066],
        [0.043, -0.075],
        [0.034, -0.088],
        [0.036, -0.1],
        [0.024, -0.115],
        [0.022, -0.142],
        [-0.022, -0.15],
        [-0.03, -0.143],
        [-0.012, -0.09],
        [-0.004, -0.062],
      ],
      0.028,
      0,
      POLY,
      0.75,
      0.05,
      0.004,
    ),
  );
  // buffer tube and stock
  g.push(tube(0.0145, 0.0145, 0.165, 0, 0, 0.004, BLK2, 14));
  g.push(tube(0.018, 0.018, 0.008, 0, 0, 0.004, STEEL, 10));
  g.push(
    side(
      [
        [-0.075, 0.024],
        [-0.2, 0.026],
        [-0.232, 0.022],
        [-0.24, -0.09],
        [-0.222, -0.112],
        [-0.205, -0.085],
        [-0.13, -0.03],
        [-0.075, -0.016],
      ],
      0.03,
      0,
      POLY,
      0.95,
      0.05,
      0.005,
    ),
  );
  g.push(box(0.038, 0.125, 0.012, 0, -0.04, 0.238, 0x101011, 0.95, 0, [0.05, 0, 0]));
  // handguard with four rails
  g.push(tube(0.0215, 0.0215, -0.202, -0.386, 0, 0, BLK, 8, 0.5, 0.8));
  g.push(tube(0.025, 0.025, -0.199, -0.209, 0, 0, STEEL, 16));
  for (let r = 0; r < 4; r++) {
    const a = (r * Math.PI) / 2;
    for (let i = 0; i < 18; i++) {
      const b = new THREE.BoxGeometry(0.021, 0.0045, 0.0054);
      b.translate(0, 0.0275, -0.214 - i * 0.01);
      g.push(paint(at(b, 0, 0, 0, 0, 0, a), BLK, 0.5, 0.8));
    }
    const b = new THREE.BoxGeometry(0.0155, 0.01, 0.18);
    b.translate(0, 0.022, -0.296);
    g.push(paint(at(b, 0, 0, 0, 0, 0, a), BLK, 0.5, 0.8));
  }
  // barrel, gas block with front sight, flash hider
  g.push(
    tube(0.0095, 0.0095, -0.38, -0.44, 0, 0, STEEL, 12, 0.4, 1),
    tube(0.0082, 0.0082, -0.44, -0.462, 0, 0, STEEL, 12, 0.4, 1),
    tube(0.0092, 0.0092, -0.462, -0.53, 0, 0, STEEL, 12, 0.4, 1),
  );
  g.push(box(0.022, 0.024, 0.012, 0, 0.004, -0.396), box(0.022, 0.024, 0.012, 0, 0.004, -0.428));
  g.push(
    side(
      [
        [0.39, 0.012],
        [0.434, 0.012],
        [0.42, 0.054],
        [0.408, 0.054],
      ],
      0.004,
      -0.0065,
    ),
    side(
      [
        [0.39, 0.012],
        [0.434, 0.012],
        [0.42, 0.054],
        [0.408, 0.054],
      ],
      0.004,
      0.0065,
    ),
  );
  g.push(
    box(0.003, 0.016, 0.003, 0, 0.054, -0.413, STEEL),
    box(0.004, 0.018, 0.012, -0.0095, 0.056, -0.413),
    box(0.004, 0.018, 0.012, 0.0095, 0.056, -0.413),
  );
  g.push(tube(0.0105, 0.0105, -0.53, -0.543, 0, 0, BLK2, 12));
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.52;
    g.push(
      box(0.0062, 0.0052, 0.03, Math.cos(a) * 0.0085, Math.sin(a) * 0.0085, -0.557, BLK2, 0.5, 0.9, [
        0,
        0,
        a + Math.PI / 2,
      ]),
    );
  }
  g.push(tube(0.011, 0.011, -0.57, -0.577, 0, 0, BLK2, 12));
  // flashlight on the left rail
  g.push(
    tube(0.0115, 0.0115, -0.29, -0.352, -0.041, 0.004, BLK2, 10),
    tube(0.0115, 0.0155, -0.352, -0.366, -0.041, 0.004, BLK2, 10),
    tube(0.0155, 0.0155, -0.366, -0.384, -0.041, 0.004, BLK2, 10),
    box(0.012, 0.014, 0.03, -0.031, 0.002, -0.32, BLK2),
  );
  // holographic sight
  g.push(
    box(0.034, 0.013, 0.092, 0, 0.0435, -0.108, BLK2, 0.55, 0.7),
    box(0.03, 0.012, 0.034, 0, 0.055, -0.137, BLK2, 0.55, 0.7),
    box(0.036, 0.006, 0.03, 0, 0.037, -0.09, STEEL),
  );
  for (const s of [-1, 1]) {
    g.push(
      box(0.0035, 0.05, 0.034, s * 0.0235, 0.074, -0.088, BLK2, 0.55, 0.7),
      box(0.012, 0.012, 0.02, s * 0.021, 0.047, -0.088, BLK2, 0.55, 0.7),
    );
  }
  g.push(
    box(0.0505, 0.0035, 0.034, 0, 0.0995, -0.088, BLK2, 0.55, 0.7),
    box(0.044, 0.003, 0.008, 0, 0.0515, -0.088, BLK2, 0.55, 0.7),
  );
  add(g);
  // bolt carrier visible through the ejection port
  const bolt = add([
    tube(0.0092, 0.0092, -0.05, -0.13, 0.006, 0.006, 0x77777a, 14, 0.22, 1),
    box(0.004, 0.006, 0.05, 0.0135, 0.008, -0.09, 0x55555a, 0.3, 1),
  ]);
  add([box(0.002, 0.022, 0.08, 0.0045, 0.005, -0.09, 0x070707, 0.9, 0)]);
  const cover = new THREE.Group();
  cover.position.set(0.0175, -0.006, -0.09);
  add([box(0.0015, 0.019, 0.072, 0, 0.0095, 0, BLK2)], cover);
  root.add(cover);
  const charge = add([
    box(0.042, 0.007, 0.009, 0, 0.0235, 0.008, BLK2),
    box(0.012, 0.006, 0.03, 0, 0.0235, -0.006, BLK2),
  ]);
  const trig = new THREE.Group();
  trig.position.set(0, -0.042, -0.075);
  add(
    [
      side(
        [
          [-0.004, 0.0],
          [0.004, 0],
          [0.006, -0.012],
          [0.011, -0.021],
          [0.007, -0.022],
          [-0.001, -0.012],
        ],
        0.007,
        0,
        STEEL,
        0.4,
        0.9,
        0,
      ),
    ],
    trig,
  );
  root.add(trig);
  const sel = new THREE.Group();
  sel.position.set(-0.0135, -0.027, -0.038);
  add([box(0.004, 0.006, 0.022, 0, 0, -0.006, STEEL)], sel);
  root.add(sel);
  const mg = magGeo(),
    mag = new THREE.Mesh(mg, M);
  mag.frustumCulled = false;
  root.add(mag);
  // sight glass: the reticle is visible only along the sight axis, like a real collimator
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0435, 0.045),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
      uniforms: { f: { value: V() }, r: { value: V() }, u: { value: V() }, tExp: U.tExp },
      vertexShader: `varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=gl_Position.z*.04-.96*gl_Position.w; }`,
      fragmentShader:
        RANGE +
        `uniform vec3 f,r,u; varying vec3 vP; varying vec2 vU; void main(){ vec3 d=normalize(vP-cameraPosition); vec2 a=vec2(dot(d,r),dot(d,u))/max(dot(d,f),.01)*1000.; float w=fwidth(a.x)*.8+.2; float l=length(a); float ring=smoothstep(1.3+w,1.3,abs(l-19.)); float dot0=smoothstep(2.+w,2.,l); float tk=smoothstep(.9+w,.9,min(abs(a.x),abs(a.y)))*step(19.,l)*step(l,24.); float m=clamp(ring*.75+dot0*1.2+tk*.7,0.,1.3); gl_FragColor=vec4(pack(vec3(5.5,.28,.16)*m+vec3(.012,.018,.02)),.06); }`,
    }),
  );
  glass.position.set(0, 0.0755, -0.088);
  glass.frustumCulled = false;
  glass.renderOrder = 7;
  root.add(glass);
  // hands
  const rh = new THREE.Group();
  rh.position.set(0, -0.094, -0.012);
  rh.rotation.set(-Math.PI / 2 - 0.32, 0, 0);
  add([handGeo(0.017, 0, -0.75 + Math.PI * 0.5 - 0.9, Math.PI + 0.5, -0.9, -2.5, 3)], rh);
  root.add(rh);
  const finger = new THREE.Group();
  finger.position.set(0.02, -0.05, -0.02);
  {
    const cp = (x, y, z, rx, ry, L, c) => {
      const q = new THREE.CapsuleGeometry(0.0088, L, 2, 6);
      return paint(at(q, x, y, z, rx, ry, 0), c, 0.85, 0);
    };
    add(
      [cp(0, 0, -0.022, Math.PI / 2, 0, 0.04, GLOVE), cp(-0.01, -0.004, -0.05, Math.PI / 2, 0, 0.012, GLOVE2)],
      finger,
    );
  }
  root.add(finger);
  const lh = new THREE.Group();
  add([handGeo(0.031, -2.2, -1.75, 0.35, 2.9, 2.1)], lh);
  root.add(lh);
  const arms = [0, 1].map(() => {
    const m = new THREE.Mesh(armGeo(), M);
    m.frustumCulled = false;
    return m;
  });
  root.traverse((o) => {
    if (o.isMesh && o !== glass) o.renderOrder = -2;
  });
  arms.forEach((a) => (a.renderOrder = -2));
  return { root, bolt, cover, charge, trig, sel, mag, glass, rh, lh, finger, arms, M };
}
