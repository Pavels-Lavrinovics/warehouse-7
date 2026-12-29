// Player settings, kept in localStorage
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
