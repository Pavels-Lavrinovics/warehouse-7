// Sound is synthesised at start-up. Recordings from sounds/ replace some of it as soon as they are loaded.
import { VOLUME } from './config.js';
import { SKYLIGHTS } from './level.js';

// number of recordings: sounds/step-1.wav and so on, cut with tools/cut-sound.py
const RECORDED = {
  step: 10,
  puddle: 6,
  shot: 3,
  ak: 3,
  selector: 2,
  trigger: 3,
  magOut: 3,
  magIn: 3,
  bolt: 3, // the trigger recording, slowed down
  shell: 6,
  flesh: 3,
  concrete: 3,
  metal: 3,
  barrel: 3,
  whiz: 6,
};
const INSTEAD = { puddle: 'step', barrel: 'metal', selector: 'click', trigger: 'click' }; // these are not synthesised, so until they are loaded

const N = () => Math.random() * 2 - 1;
export class Sound {
  constructor() {
    this.vol = 0.8;
    this.on = false;
  }
  start() {
    if (this.on) {
      this.c.resume();
      return;
    }
    const c = (this.c = new (window.AudioContext || window.webkitAudioContext)());
    this.on = true;
    const S = (this.S = c.sampleRate);
    this.out = c.createGain();
    this.out.gain.value = this.vol;
    // body-worn camera mic: narrow band and a hard limiter
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 85;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9500;
    const co = c.createDynamicsCompressor();
    co.threshold.value = -20;
    co.knee.value = 4;
    co.ratio.value = 14;
    co.attack.value = 0.0015;
    co.release.value = 0.22;
    this.bus = c.createGain();
    this.bus.connect(hp);
    hp.connect(lp);
    lp.connect(co);
    co.connect(this.out);
    this.out.connect(c.destination);
    this.muffle = lp;
    // echo of a large empty hall
    const ir = c.createBuffer(2, (S * 2.8) | 0, S);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let l = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / S,
          a = Math.min(1, 0.06 + 0.5 * Math.exp(-t * 2.2));
        l += a * (N() - l);
        d[i] = l * Math.exp(-t / 0.5) * Math.min(1, t / 0.012);
      }
      for (const e of [0.021, 0.034, 0.047, 0.066, 0.083, 0.11]) {
        const k = ((e + ch * 0.004) * S) | 0;
        for (let i = 0; i < 90; i++) d[k + i] += N() * 0.5 * Math.exp(-i / 30) * Math.exp(-e * 8);
      }
    }
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    const rg = c.createGain();
    rg.gain.value = 0.55;
    this.rev.connect(rg);
    rg.connect(this.bus);
    const B = (len, f) => {
      const b = c.createBuffer(1, (len * S) | 0, S),
        d = b.getChannelData(0);
      f(d);
      return b;
    };
    const ring = (d, t0, fs, dec, g) => {
      const s = (t0 * S) | 0;
      for (const f of fs) {
        const p = N() * 3,
          q = f * (1 + N() * 0.03),
          a = g * (0.6 + Math.random() * 0.6);
        for (let i = 0; s + i < d.length && i < dec * S * 7; i++)
          d[s + i] += a * Math.sin(p + (6.283 * q * i) / S) * Math.exp(-i / S / dec);
      }
    };
    const burst = (d, t0, dec, lpk, g) => {
      let l = 0;
      const s = (t0 * S) | 0;
      for (let i = 0; s + i < d.length; i++) {
        l += lpk * (N() - l);
        d[s + i] += l * g * Math.exp(-i / S / dec);
      }
    };
    const gun = (o) =>
      B(1.1, (d) => {
        burst(d, 0, 0.0016, 1, 2.2);
        burst(d, 0.0004, o.blast, o.lp, o.g);
        burst(d, 0.004, 0.2, 0.07, 1.6);
        let ph = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / S;
          ph += (6.283 * (o.f1 + (o.f0 - o.f1) * Math.exp(-t / 0.022))) / S;
          d[i] += Math.sin(ph) * 1.5 * Math.exp(-t / 0.055);
        }
        if (o.mech) {
          ring(d, 0.014, [1900, 2750, 4300, 6100], 0.009, 0.26);
          ring(d, 0.058, [1450, 2300, 3800, 5400], 0.013, 0.3);
          burst(d, 0.058, 0.006, 0.8, 0.5);
        }
        for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * o.drive) * 0.9;
      });
    const mk = (n, f) => Array.from({ length: n }, f);
    this.b = {
      shot: mk(5, () => gun({ blast: 0.04, lp: 0.5, g: 3.2, f0: 210, f1: 52, drive: 2.1, mech: true })),
      ak: mk(4, () => gun({ blast: 0.055, lp: 0.3, g: 3.4, f0: 170, f1: 46, drive: 1.8 })),
      shell: mk(5, () =>
        B(0.35, (d) => {
          ring(d, 0, [4200, 6300, 7900], 0.035, 0.22);
          ring(d, 0.07 + Math.random() * 0.05, [4400, 6700], 0.025, 0.12);
          ring(d, 0.15 + Math.random() * 0.06, [4800, 7100], 0.018, 0.06);
        }),
      ),
      magOut: [
        B(0.3, (d) => {
          burst(d, 0, 0.006, 0.7, 0.8);
          ring(d, 0, [1700, 3100], 0.012, 0.2);
          burst(d, 0.04, 0.05, 0.25, 0.35);
        }),
      ],
      magIn: [
        B(0.3, (d) => {
          burst(d, 0, 0.02, 0.3, 0.5);
          burst(d, 0.05, 0.007, 0.8, 1.2);
          ring(d, 0.05, [900, 1500, 2900], 0.018, 0.35);
        }),
      ],
      bolt: [
        B(0.35, (d) => {
          burst(d, 0, 0.008, 0.9, 1.4);
          ring(d, 0, [1300, 2200, 3600, 5100], 0.022, 0.35);
          ring(d, 0.035, [1000, 2600], 0.03, 0.25);
        }),
      ],
      click: [
        B(0.1, (d) => {
          burst(d, 0, 0.002, 1, 0.7);
          ring(d, 0, [2600, 4100], 0.006, 0.25);
        }),
      ],
      magDrop: [
        B(0.5, (d) => {
          for (const t of [0, 0.11, 0.19, 0.24]) {
            burst(d, t, 0.01, 0.4, 0.8 * (1 - t * 3));
            ring(d, t, [700, 1250, 2100], 0.02, 0.2 * (1 - t * 3));
          }
        }),
      ],
      step: mk(6, () =>
        B(0.22, (d) => {
          burst(d, 0, 0.018, 0.12, 1.6);
          burst(d, 0.02, 0.035, 0.5, 0.22);
          for (let k = 0; k < 5; k++) burst(d, 0.02 + Math.random() * 0.08, 0.002, 0.9, 0.2);
        }),
      ),
      cloth: mk(3, () =>
        B(0.3, (d) => {
          let l = 0;
          for (let i = 0; i < d.length; i++) {
            l += 0.3 * (N() - l);
            d[i] = l * 0.4 * Math.sin((Math.PI * i) / d.length) ** 2;
          }
        }),
      ),
      concrete: mk(4, () =>
        B(0.4, (d) => {
          burst(d, 0, 0.008, 0.7, 1.6);
          burst(d, 0, 0.05, 0.3, 0.6);
          for (let k = 0; k < 9; k++) burst(d, 0.04 + Math.random() * 0.25, 0.003, 0.8, 0.25);
        }),
      ),
      metal: mk(4, () =>
        B(0.8, (d) => {
          burst(d, 0, 0.004, 0.9, 1.4);
          ring(d, 0, [820, 1370, 2240, 3100, 4700], 0.11, 0.22);
        }),
      ),
      wood: mk(3, () =>
        B(0.3, (d) => {
          burst(d, 0, 0.01, 0.35, 1.8);
          ring(d, 0, [310, 540, 980], 0.03, 0.3);
        }),
      ),
      flesh: mk(3, () =>
        B(0.2, (d) => {
          burst(d, 0, 0.025, 0.15, 2.2);
          burst(d, 0, 0.006, 0.5, 0.5);
        }),
      ),
      whiz: mk(3, () =>
        B(0.25, (d) => {
          burst(d, 0, 0.0012, 1, 1.6);
          let l = 0;
          for (let i = 0; i < d.length; i++) {
            const t = i / S;
            l += (0.6 - t * 2) * (N() - l);
            d[i] += l * 0.35 * Math.exp(-t / 0.05);
          }
        }),
      ),
      fall: mk(2, () =>
        B(0.5, (d) => {
          burst(d, 0, 0.05, 0.06, 3);
          burst(d, 0.13, 0.06, 0.08, 2);
          ring(d, 0.1, [600, 1300, 2100], 0.03, 0.15);
        }),
      ),
      ear: [
        B(4, (d) => {
          for (let i = 0; i < d.length; i++) {
            const t = i / S;
            d[i] = Math.sin(6.283 * 4100 * t) * 0.11 * Math.exp(-t / 1.1);
          }
        }),
      ],
      drip: mk(3, () =>
        B(0.2, (d) => {
          let p = 0;
          for (let i = 0; i < d.length; i++) {
            const t = i / S;
            p += (6.283 * (900 + 1700 * Math.min(1, t * 18))) / S;
            d[i] = Math.sin(p) * 0.25 * Math.exp(-t / 0.022);
          }
        }),
      ),
      wind: [
        B(6, (d) => {
          let l = 0,
            m = 0;
          for (let i = 0; i < d.length; i++) {
            const t = i / d.length;
            l += 0.018 * (N() - l);
            m += 0.2 * (l - m);
            d[i] = m * 2.2 * (0.7 + 0.3 * Math.sin(t * 6.283 * 2));
          }
          const f = (S * 0.3) | 0;
          for (let i = 0; i < f; i++) d[i] = (d[i] * i) / f + d[d.length - f + i] * (1 - i / f);
        }),
      ],
    };
    const w = c.createBufferSource();
    w.buffer = this.b.wind[0];
    w.loop = true;
    w.loopEnd = 5.7;
    const wg = c.createGain();
    wg.gain.value = VOLUME.wind;
    w.connect(wg);
    wg.connect(this.bus);
    w.start();
    this.nextDrip = 1;
    for (const name in RECORDED) this.load(name, RECORDED[name]);
  }
  async load(name, count) {
    const get = async (_, i) => {
      const r = await fetch(new URL(`../sounds/${name}-${i + 1}.wav`, import.meta.url));
      if (!r.ok) throw new Error(`${r.url}: ${r.status}`);
      return this.c.decodeAudioData(await r.arrayBuffer());
    };
    try {
      this.b[name] = await Promise.all(Array.from({ length: count }, get));
    } catch (e) {
      console.warn('The synthesised sound stays:', e);
    }
  }
  setVol(v) {
    this.vol = v;
    if (this.on) this.out.gain.value = v;
  }
  // pos: a point in the world; without it the sound is on the player
  play(name, { g = 1, pos = null, rate = 1, wet = 0.3, occl = false, delay = 0 } = {}) {
    if (!this.on || this.c.state !== 'running') return;
    const c = this.c,
      L = this.b[name] ?? this.b[INSTEAD[name]],
      s = c.createBufferSource();
    s.buffer = L[(Math.random() * L.length) | 0];
    s.playbackRate.value = rate * (1 + N() * 0.035);
    let v = g,
      w = wet,
      pan = 0,
      lp = 0;
    if (pos && this.ear) {
      const dx = pos.x - this.ear.x,
        dy = pos.y - this.ear.y,
        dz = pos.z - this.ear.z,
        d = Math.hypot(dx, dy, dz);
      v = g / (1 + d * 0.16);
      w = wet * (1 + d * 0.09);
      pan = Math.max(-1, Math.min(1, (dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / (d + 0.6))) * 0.8;
      lp = occl ? 900 : 16000 / (1 + d * 0.06);
    }
    const a = c.createGain();
    a.gain.value = v;
    let n = s;
    if (lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      n.connect(f);
      n = f;
    }
    n.connect(a);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    a.connect(p);
    p.connect(this.bus);
    const r = c.createGain();
    r.gain.value = w;
    a.connect(r);
    r.connect(this.rev);
    s.start(c.currentTime + delay);
    s.onended = () => {
      p.disconnect();
      r.disconnect();
      a.disconnect();
    };
  }
  update(dt, pos, yaw, hurt) {
    this.ear = pos;
    this.yaw = yaw;
    if (!this.on) return;
    this.muffle.frequency.value = 9500 - 7800 * hurt;
    if ((this.nextDrip -= dt) < 0) {
      this.nextDrip = 0.6 + Math.random() * 3;
      const s = SKYLIGHTS[(Math.random() * SKYLIGHTS.length) | 0];
      this.play('drip', { pos: { x: s[0] + N() * 2, y: 0, z: s[1] + N() * 4 }, g: 0.5, wet: 1.2 });
    }
  }
}
