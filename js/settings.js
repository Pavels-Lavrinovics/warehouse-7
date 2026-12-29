// Player settings, kept in localStorage, and difficulty levels
let save = {};
try {
  save = JSON.parse(localStorage.getItem('sklad7') || '{}');
} catch {}
export const opt = { sens: 1, vol: 0.8, q: 'auto', dif: 'norm', ...save };
export const store = () => {
  try {
    localStorage.setItem('sklad7', JSON.stringify(opt));
  } catch {}
};

// multipliers for enemy aim error, reaction time and damage
export const DIF = {
  easy: { aim: 1.6, react: 1.7, dmg: 0.7 },
  norm: { aim: 1, react: 1, dmg: 1 },
  hard: { aim: 0.65, react: 0.6, dmg: 1.35 },
};
