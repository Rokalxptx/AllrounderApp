// Saison- und Feiertags-Designs
import { state } from './store.js';

export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

export const SEASONS = {
  none: { label: 'Standard', particles: [], deco: '' },
  christmas: { label: 'Weihnachten', particles: ['#ffffff'], deco: 'snow', greet: 'Frohe Weihnachtszeit' },
  newyear: { label: 'Silvester / Neujahr', particles: ['#f5c451', '#c4b5fd', '#ffffff'], deco: 'sparkle', greet: 'Guten Rutsch' },
  valentine: { label: 'Valentinstag', particles: ['#f9a8d4', '#fb7185'], deco: 'heart' },
  easter: { label: 'Ostern', particles: ['#f9a8d4', '#a7f3d0', '#fde68a'], deco: 'flower', greet: 'Frohe Ostern' },
  summer: { label: 'Sommer', particles: [], deco: 'sun' },
  autumn: { label: 'Herbst', particles: ['#ea580c', '#ca8a04'], deco: 'leaf' },
  halloween: { label: 'Halloween', particles: ['#f97316', '#a78bfa'], deco: 'moon', greet: 'Happy Halloween' },
};

export function detectSeason(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate(), y = d.getFullYear();
  const md = m * 100 + day;
  if (md >= 1229 || md <= 102) return 'newyear';
  if (m === 12) return 'christmas';
  if (md >= 210 && md <= 214) return 'valentine';
  const e = easter(y), diff = Math.round((d - e) / 864e5);
  if (diff >= -7 && diff <= 1) return 'easter';
  if (md >= 1025 && md <= 1101) return 'halloween';
  if (md >= 621 && md <= 831) return 'summer';
  if (md >= 922 && md <= 1024) return 'autumn';
  return 'none';
}

export function currentSeason() {
  const s = state.settings;
  if (!s.seasonal) return 'none';
  return s.seasonOverride && s.seasonOverride !== 'auto' ? s.seasonOverride : detectSeason();
}

let applied = null;
export function applySeason() {
  const season = currentSeason();
  const root = document.documentElement;
  if (season === 'none') root.removeAttribute('data-season'); else root.dataset.season = season;
  const fx = state.settings.design?.particles !== false;
  const dark = root.dataset.mode === 'dark', key = season + fx + dark; // Schnee ist auf hellem Grund bläulich, sonst sieht man ihn nicht
  if (applied === key) return;
  applied = key;
  const layer = document.getElementById('season-layer');
  layer.innerHTML = '';
  const parts = fx ? SEASONS[season]?.particles || [] : [];
  if (!parts.length) return;
  const count = window.innerWidth > 900 ? 26 : 14;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'p';
    const size = 3 + Math.random() * 5;
    const col = parts[i % parts.length];
    const c = col === '#ffffff' && !dark ? '#b9c6dd' : col;
    p.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;background:${c};--o:${(.25 + Math.random() * .5).toFixed(2)};opacity:var(--o);animation-duration:${7 + Math.random() * 8}s;animation-delay:-${Math.random() * 15}s;--drift:${(Math.random() * 80 - 40).toFixed(0)}px`;
    frag.appendChild(p);
  }
  layer.appendChild(frag);
}

export function applyMode() {
  const m = state.settings.mode;
  const h = new Date().getHours(), from = state.settings.darkFrom ?? 20, to = state.settings.darkTo ?? 7;
  const night = from > to ? (h >= from || h < to) : (h >= from && h < to);
  const dark = m === 'dark' || (m === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) || (m === 'time' && night);
  const next = dark ? 'dark' : 'light';
  if (document.documentElement.dataset.mode !== next) { document.documentElement.dataset.mode = next; if (applied) applySeason(); }
}
