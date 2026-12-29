// All sound is synthesised at start-up, there are no audio files
const N = () => Math.random() * 2 - 1;
export class Sound {
  constructor() { this.vol = .8; this.on = false; }
  start() {
    if (this.on) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.on = true; const S = this.S = c.sampleRate;
    this.out = c.createGain(); this.out.gain.value = this.vol;
    // body-worn camera mic: narrow band and a hard limiter
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9500;
    const co = c.createDynamicsCompressor(); co.threshold.value = -20; co.knee.value = 4; co.ratio.value = 14; co.attack.value = .0015; co.release.value = .22;
    this.bus = c.createGain(); this.bus.connect(hp); hp.connect(lp); lp.connect(co); co.connect(this.out); this.out.connect(c.destination);
    this.muffle = lp;
    // echo of a large empty hall
    const ir = c.createBuffer(2, S * 2.8 | 0, S);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / S, a = Math.min(1, .06 + .5 * Math.exp(-t * 2.2)); l += a * (N() - l); d[i] = l * Math.exp(-t / .5) * Math.min(1, t / .012); } for (const e of [.021, .034, .047, .066, .083, .11]) { const k = (e + ch * .004) * S | 0; for (let i = 0; i < 90; i++) d[k + i] += N() * .5 * Math.exp(-i / 30) * Math.exp(-e * 8); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .55; this.rev.connect(rg); rg.connect(this.bus);
    const B = (len, f) => { const b = c.createBuffer(1, len * S | 0, S), d = b.getChannelData(0); f(d); return b; };
    const ring = (d, t0, fs, dec, g) => { const s = t0 * S | 0; for (const f of fs) { const p = N() * 3, q = f * (1 + N() * .03), a = g * (.6 + Math.random() * .6); for (let i = 0; s + i < d.length && i < dec * S * 7; i++) d[s + i] += a * Math.sin(p + 6.283 * q * i / S) * Math.exp(-i / S / dec); } };
    const burst = (d, t0, dec, lpk, g) => { let l = 0; const s = t0 * S | 0; for (let i = 0; s + i < d.length; i++) { l += lpk * (N() - l); d[s + i] += l * g * Math.exp(-i / S / dec); } };
    const gun = (o) => B(1.1, d => {
      burst(d, 0, .0016, 1, 2.2); burst(d, .0004, o.blast, o.lp, o.g); burst(d, .004, .2, .07, 1.6);
      let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / S; ph += 6.283 * (o.f1 + (o.f0 - o.f1) * Math.exp(-t / .022)) / S; d[i] += Math.sin(ph) * 1.5 * Math.exp(-t / .055); }
      if (o.mech) { ring(d, .014, [1900, 2750, 4300, 6100], .009, .26); ring(d, .058, [1450, 2300, 3800, 5400], .013, .3); burst(d, .058, .006, .8, .5); }
      for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * o.drive) * .9;
    });
    const mk = (n, f) => Array.from({ length: n }, f);
    this.b = {
      shot: mk(5, () => gun({ blast: .04, lp: .5, g: 3.2, f0: 210, f1: 52, drive: 2.1, mech: true })),
      ak: mk(4, () => gun({ blast: .055, lp: .3, g: 3.4, f0: 170, f1: 46, drive: 1.8 })),
      shell: mk(5, () => B(.35, d => { ring(d, 0, [4200, 6300, 7900], .035, .22); ring(d, .07 + Math.random() * .05, [4400, 6700], .025, .12); ring(d, .15 + Math.random() * .06, [4800, 7100], .018, .06); })),
      magOut: [B(.3, d => { burst(d, 0, .006, .7, .8); ring(d, 0, [1700, 3100], .012, .2); burst(d, .04, .05, .25, .35); })],
      magIn: [B(.3, d => { burst(d, 0, .02, .3, .5); burst(d, .05, .007, .8, 1.2); ring(d, .05, [900, 1500, 2900], .018, .35); })],
      bolt: [B(.35, d => { burst(d, 0, .008, .9, 1.4); ring(d, 0, [1300, 2200, 3600, 5100], .022, .35); ring(d, .035, [1000, 2600], .03, .25); })],
      click: [B(.1, d => { burst(d, 0, .002, 1, .7); ring(d, 0, [2600, 4100], .006, .25); })],
      magDrop: [B(.5, d => { for (const t of [0, .11, .19, .24]) { burst(d, t, .01, .4, .8 * (1 - t * 3)); ring(d, t, [700, 1250, 2100], .02, .2 * (1 - t * 3)); } })],
      step: mk(6, () => B(.22, d => { burst(d, 0, .018, .12, 1.6); burst(d, .02, .035, .5, .22); for (let k = 0; k < 5; k++) burst(d, .02 + Math.random() * .08, .002, .9, .2); })),
      cloth: mk(3, () => B(.3, d => { let l = 0; for (let i = 0; i < d.length; i++) { l += .3 * (N() - l); d[i] = l * .4 * Math.sin(Math.PI * i / d.length) ** 2; } })),
      concrete: mk(4, () => B(.4, d => { burst(d, 0, .008, .7, 1.6); burst(d, 0, .05, .3, .6); for (let k = 0; k < 9; k++) burst(d, .04 + Math.random() * .25, .003, .8, .25); })),
      metal: mk(4, () => B(.8, d => { burst(d, 0, .004, .9, 1.4); ring(d, 0, [820, 1370, 2240, 3100, 4700], .11, .22); })),
      wood: mk(3, () => B(.3, d => { burst(d, 0, .01, .35, 1.8); ring(d, 0, [310, 540, 980], .03, .3); })),
      flesh: mk(3, () => B(.2, d => { burst(d, 0, .025, .15, 2.2); burst(d, 0, .006, .5, .5); })),
      whiz: mk(3, () => B(.25, d => { burst(d, 0, .0012, 1, 1.6); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / S; l += (.6 - t * 2) * (N() - l); d[i] += l * .35 * Math.exp(-t / .05); } })),
      fall: mk(2, () => B(.5, d => { burst(d, 0, .05, .06, 3); burst(d, .13, .06, .08, 2); ring(d, .1, [600, 1300, 2100], .03, .15); })),
      ear: [B(4, d => { for (let i = 0; i < d.length; i++) { const t = i / S; d[i] = Math.sin(6.283 * 4100 * t) * .11 * Math.exp(-t / 1.1); } })],
      drip: mk(3, () => B(.2, d => { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / S; p += 6.283 * (900 + 1700 * Math.min(1, t * 18)) / S; d[i] = Math.sin(p) * .25 * Math.exp(-t / .022); } })),
      wind: [B(6, d => { let l = 0, m = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; l += .018 * (N() - l); m += .2 * (l - m); d[i] = m * 2.2 * (.7 + .3 * Math.sin(t * 6.283 * 2)); } const f = S * .3 | 0; for (let i = 0; i < f; i++) d[i] = d[i] * i / f + d[d.length - f + i] * (1 - i / f); })],
    };
    const w = c.createBufferSource(); w.buffer = this.b.wind[0]; w.loop = true; w.loopEnd = 5.7; const wg = c.createGain(); wg.gain.value = .5; w.connect(wg); wg.connect(this.bus); w.start(); this.nextDrip = 1;
  }
  setVol(v) { this.vol = v; if (this.on) this.out.gain.value = v; }
  // pos: a point in the world; without it the sound is on the player
  play(name, { g = 1, pos = null, rate = 1, wet = .3, occl = false, delay = 0 } = {}) {
    if (!this.on || this.c.state !== 'running') return;
    const c = this.c, L = this.b[name], s = c.createBufferSource(); s.buffer = L[Math.random() * L.length | 0]; s.playbackRate.value = rate * (1 + N() * .035);
    let v = g, w = wet, pan = 0, lp = 0;
    if (pos && this.ear) { const dx = pos.x - this.ear.x, dy = pos.y - this.ear.y, dz = pos.z - this.ear.z, d = Math.hypot(dx, dy, dz); v = g / (1 + d * .16); w = wet * (1 + d * .09); pan = Math.max(-1, Math.min(1, (dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / (d + .6))) * .8; lp = occl ? 900 : 16000 / (1 + d * .06); }
    const a = c.createGain(); a.gain.value = v; let n = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; n.connect(f); n = f; }
    n.connect(a); const p = c.createStereoPanner(); p.pan.value = pan; a.connect(p); p.connect(this.bus); const r = c.createGain(); r.gain.value = w; a.connect(r); r.connect(this.rev);
    s.start(c.currentTime + delay); s.onended = () => { p.disconnect(); r.disconnect(); a.disconnect(); };
  }
  update(dt, pos, yaw, hurt) {
    this.ear = pos; this.yaw = yaw; if (!this.on) return; this.muffle.frequency.value = 9500 - 7800 * hurt;
    if ((this.nextDrip -= dt) < 0) { this.nextDrip = .6 + Math.random() * 3; const s = [[-12, -1], [2.5, 3], [14, 4]][Math.random() * 3 | 0]; this.play('drip', { pos: { x: s[0] + N() * 2, y: 0, z: s[1] + N() * 4 }, g: .5, wet: 1.2 }); }
  }
}
