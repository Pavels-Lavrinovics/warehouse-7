// HUD, menus and the result screen
import { blockAt } from './level.js';
import { opt, store } from './settings.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

export function updateHud(G) {
  const d = new Date(),
    g = G.gun;
  $('clock').textContent =
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const n = g.ammo + (g.chamber ? 1 : 0);
  $('ammo').textContent = g.rl && !g.rl.f.done ? 'reloading' : n === 0 ? 'empty' : n;
  $('mags').textContent = `mags ${g.mags}  ${g.auto ? 'auto' : 'semi'}`;
  $('am').style.display = G.explore ? 'none' : '';
  $('am').style.opacity = g.hud > 0 || n < 9 || g.rl ? 1 : 0.38;
  const { pos, aimYaw } = G.player,
    deg = Math.round((aimYaw * 180) / Math.PI);
  $('left').textContent = G.explore
    ? `${blockAt(pos.x, pos.z)}  x ${pos.x.toFixed(1)}  z ${pos.z.toFixed(1)}  yaw ${((deg % 360) + 360) % 360}`
    : `targets ${G.squad.list.length - G.squad.down}`;
}

export function showResult(G) {
  $('res').textContent = G.win ? 'Building clear' : 'Officer not responding';
  $('sub').textContent = G.win
    ? 'Recording stopped, every room checked.'
    : 'The camera is still recording. You can start over.';
  const m = (G.time / 60) | 0,
    s = (G.time % 60) | 0;
  $('stat').innerHTML = [
    ['Neutralised', `${G.squad.down} of ${G.squad.list.length}`],
    ['Time', `${m}:${String(s).padStart(2, '0')}`],
    ['Shots fired', G.shotsFired],
    ['Accuracy', G.shotsFired ? Math.round((G.hits / G.shotsFired) * 100) + '%' : '0%'],
  ]
    .map((r) => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`)
    .join('');
}

export function setupMenus(G, onQualityChange) {
  $('go').onclick = () => G.begin(true, false);
  $('explore').onclick = () => G.begin(true, true);
  $('tomenu').onclick = () => G.toMenu();
  $('res2').onclick = () => {
    G.audio.c?.resume();
    G.begin(false);
  };
  $('again').onclick = () => G.begin(true);
  $('again2').onclick = () => G.begin(true);
  for (const [id, k] of [
    ['sens', 'sens'],
    ['vol', 'vol'],
  ]) {
    $(id).value = opt[k];
    $(id).oninput = (e) => {
      opt[k] = +e.target.value;
      if (k === 'vol') G.audio.setVol(opt.vol);
      store();
    };
  }
  $('q').value = opt.q;
  $('q').onchange = (e) => {
    opt.q = e.target.value;
    store();
    onQualityChange();
  };

  $('dif').value = opt.dif;
  $('dif').onchange = (e) => {
    opt.dif = e.target.value;
    store();
  };
}
