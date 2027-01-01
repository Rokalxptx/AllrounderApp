// Design-Einstellungen: Farbthema, Schrift, Größe, Ecken, Hintergrund, Dichte
import { state } from './store.js';

export const THEMES = {
  standard: { label: 'Standard', c: ['#4f5bd5', '#7c4dff'] },
  ozean: { label: 'Ozean', c: ['#0e7490', '#0ea5e9'] },
  wald: { label: 'Wald', c: ['#15803d', '#65a30d'] },
  koralle: { label: 'Koralle', c: ['#e4572e', '#f59e0b'] },
  beere: { label: 'Beere', c: ['#be185d', '#a855f7'] },
  lavendel: { label: 'Lavendel', c: ['#7c3aed', '#c084fc'] },
  gold: { label: 'Gold', c: ['#b7791f', '#d97706'] },
  graphit: { label: 'Graphit', c: ['#2b2f36', '#64748b'] },
  kirsche: { label: 'Kirsche', c: ['#dc2626', '#f43f5e'] },
  mitternacht: { label: 'Mitternacht', c: ['#1e3a8a', '#6366f1'] },
  mint: { label: 'Mint', c: ['#059669', '#2dd4bf'] },
  abendrot: { label: 'Abendrot', c: ['#ea580c', '#db2777'] },
  eis: { label: 'Eis', c: ['#0284c7', '#22d3ee'] },
  pfirsich: { label: 'Pfirsich', c: ['#f97316', '#fb7185'] },
  smaragd: { label: 'Smaragd', c: ['#047857', '#10b981'] },
  pflaume: { label: 'Pflaume', c: ['#7e22ce', '#db2777'] },
  schiefer: { label: 'Schiefer', c: ['#334155', '#0ea5e9'] },
  sonne: { label: 'Sonne', c: ['#ca8a04', '#f97316'] },
};
export const FONTS = { inter: ['Modern', 'Inter, sans-serif'], system: ['System', '-apple-system, "Segoe UI", sans-serif'], rounded: ['Rund', 'ui-rounded, "SF Pro Rounded", Nunito, sans-serif'], serif: ['Klassisch', 'ui-serif, "New York", Georgia, serif'] };
export const SIZES = { s: 'Klein', m: 'Normal', l: 'Groß', xl: 'Sehr groß' };
export const RADII = { round: 'Rund', soft: 'Weich', sharp: 'Eckig' };
export const PATTERNS = { none: 'Keins', map: 'Weltkarte', topo: 'Höhenlinien', dots: 'Punkte', grid: 'Raster', lines: 'Linien', waves: 'Wellen', hex: 'Waben' };
export const BGS = { plain: 'Schlicht', tint: 'Getönt', gradient: 'Verlauf', aurora: 'Polarlicht', oled: 'Tiefschwarz', photo: 'Eigenes Foto' };
export const ICONW = { thin: 'Fein', normal: 'Normal', bold: 'Kräftig' };
export const ART = { on: 'An', off: 'Aus' };
export const ICONTILE = { color: 'Farbig', soft: 'Zart' };
export const DENSITY = { normal: 'Luftig', compact: 'Kompakt' };
export const CARDS = { glass: 'Glas', solid: 'Matt', outline: 'Umriss', float: 'Schwebend' };
export const TABSTYLE = { float: 'Schwebend', classic: 'Klassisch', icons: 'Nur Symbole' };
export const HEADS = { large: 'Groß', compact: 'Kompakt', color: 'Farbverlauf' };

// Schnellauswahl: fertige Stile
export const PRESETS = {
  klar: { label: 'Klar', theme: 'standard', font: 'inter', radius: 'round', bg: 'plain' },
  ruhig: { label: 'Ruhig', theme: 'wald', font: 'system', radius: 'soft', bg: 'tint' },
  verspielt: { label: 'Verspielt', theme: 'beere', font: 'rounded', radius: 'round', bg: 'gradient' },
  elegant: { label: 'Elegant', theme: 'graphit', font: 'serif', radius: 'sharp', bg: 'plain' },
  meer: { label: 'Meer', theme: 'ozean', font: 'rounded', radius: 'round', bg: 'gradient' },
  flink: { label: 'Flink', theme: 'mitternacht', font: 'system', radius: 'soft', bg: 'plain', cards: 'solid', particles: false },
  nacht: { label: 'Nacht', theme: 'kirsche', font: 'inter', radius: 'round', bg: 'oled', cards: 'outline', tabStyle: 'icons' },
  polar: { label: 'Polarlicht', theme: 'mint', font: 'rounded', radius: 'round', bg: 'aurora', cards: 'glass' },
  atlas: { label: 'Atlas', theme: 'graphit', font: 'serif', radius: 'soft', bg: 'plain', cards: 'solid', pattern: 'map', particles: false },
  gipfel: { label: 'Gipfel', theme: 'wald', font: 'inter', radius: 'soft', bg: 'tint', cards: 'outline', pattern: 'topo', particles: false },
  papier: { label: 'Papier', theme: 'standard', font: 'system', radius: 'sharp', bg: 'plain', cards: 'outline', pattern: 'grid', particles: false },
  gletscher: { label: 'Gletscher', theme: 'eis', font: 'inter', radius: 'round', bg: 'aurora', cards: 'glass', iconW: 'thin' },
  sommer: { label: 'Sommer', theme: 'sonne', font: 'rounded', radius: 'round', bg: 'gradient', cards: 'float', pattern: 'waves' },
  studio: { label: 'Studio', theme: 'schiefer', font: 'system', radius: 'sharp', bg: 'oled', cards: 'outline', tabStyle: 'classic', iconW: 'bold', particles: false },
};

export const designDefaults = { theme: 'standard', font: 'inter', textSize: 'm', radius: 'round', bg: 'plain', pattern: 'none', density: 'normal', motion: true, particles: true, glass: true, cards: 'glass', tabStyle: 'float', head: 'large', iconW: 'normal', iconTile: 'color', art: 'on', photoDim: 35, photoBlur: 0, glassT: 42, glassBlur: 22, glassGlow: 100, customColor: '#4f5bd5' };
export const GLASS_DEFAULTS = { glassT: 42, glassBlur: 22, glassGlow: 100 };
export const GLASS_STYLES = {
  standard: { label: 'Standard', ...GLASS_DEFAULTS },
  klar: { label: 'Klar', glassT: 22, glassBlur: 12, glassGlow: 70 },
  milch: { label: 'Milchglas', glassT: 38, glassBlur: 36, glassGlow: 110 },
  kristall: { label: 'Kristall', glassT: 68, glassBlur: 10, glassGlow: 150 },
  neon: { label: 'Neon', glassT: 55, glassBlur: 24, glassGlow: 200 },
};

let photoRev = 0;
// Läuft nach jedem Speichern: nur etwas tun, wenn sich am Design wirklich etwas geändert hat
let appliedKey = '';
export function applyDesign({ force = false } = {}) {
  const s = state.settings, r = document.documentElement;
  const d = { ...designDefaults, ...(s.design || {}) };
  const key = JSON.stringify(d) + photoRev;
  if (!force && key === appliedKey) return;
  appliedKey = key;
  const set = (k, v, def) => { if (v === def) delete r.dataset[k]; else r.dataset[k] = v; };
  set('theme', d.theme, 'standard');
  // Eigene Farbe: Akzent, zweite Farbe (Farbton verschoben), dunkler Kopf
  const custom = d.theme === 'custom' && /^#[0-9a-f]{6}$/i.test(d.customColor || '');
  for (const [k, v] of Object.entries(custom ? customVars(d.customColor) : { '--accent': '', '--accent-2': '', '--accent-soft': '', '--hero': '' })) {
    if (v) r.style.setProperty(k, v); else r.style.removeProperty(k);
  }
  set('font', d.font, 'inter');
  set('text', d.textSize, 'm');
  set('radius', d.radius, 'round');
  set('bg', d.bg, 'plain');
  set('pattern', PATTERNS[d.pattern] ? d.pattern : 'none', 'none');
  set('density', d.density, 'normal');
  set('motion', d.motion ? 'on' : 'off', 'on');
  // Karten-Stil: „Glas“ nutzt die Glas-Optik, die anderen kommen ohne Unschärfe aus (schneller)
  const cards = d.glass === false && d.cards === 'glass' ? 'solid' : (d.cards || 'glass');
  r.dataset.glass = cards === 'glass' ? 'on' : 'off';
  set('cards', cards, 'glass');
  set('tabs', d.tabStyle || 'float', 'float');
  set('head', d.head || 'large', 'large');
  set('iconw', ICONW[d.iconW] ? d.iconW : 'normal', 'normal');
  r.dataset.art = d.art === 'off' ? 'off' : 'on';
  set('icontile', ICONTILE[d.iconTile] ? d.iconTile : 'color', 'color');
  if (!document.getElementById('bg-fx') && document.body) { const fx = document.createElement('div'); fx.id = 'bg-fx'; fx.setAttribute('aria-hidden', 'true'); document.body.prepend(fx); }
  applyPhoto(d);
  // Glas-Regler: Durchsichtigkeit, Unschärfe, Farbschimmer
  const num = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  const op = 100 - num(d.glassT, 0, 85, 42);
  r.style.setProperty('--g-op', op + '%');
  r.style.setProperty('--g-op2', Math.min(96, op + 22) + '%');
  r.style.setProperty('--g-blur', num(d.glassBlur, 0, 40, 22) + 'px');
  r.style.setProperty('--g-glow', String(num(d.glassGlow, 0, 200, 100) / 100));
}

// #rrggbb ↔ Farbton/Sättigung/Helligkeit (0–360, 0–100, 0–100)
export function hexToHsl(hex) {
  const n = parseInt(String(hex).slice(1), 16) || 0, R = (n >> 16) / 255, G = ((n >> 8) & 255) / 255, B = (n & 255) / 255;
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, dd = mx - mn;
  let h = 0, s = 0;
  if (dd) {
    s = dd / (1 - Math.abs(2 * l - 1));
    h = mx === R ? ((G - B) / dd) % 6 : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4;
    h = Math.round(h * 60 + 360) % 360;
  }
  return [h, Math.round(s * 100), Math.round(l * 100)];
}
export function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}
export const CUSTOM_L = [34, 58];

// #rrggbb → Farbvariablen für das eigene Farbthema
export function customVars(hex) {
  const [h, S0, l] = hexToHsl(hex);
  const S = S0, L = Math.min(CUSTOM_L[1], Math.max(CUSTOM_L[0], l));
  return {
    '--accent': `hsl(${h} ${S}% ${L}%)`,
    '--accent-2': `hsl(${(h + 35) % 360} ${Math.min(90, S + 5)}% ${Math.min(62, L + 8)}%)`,
    '--accent-soft': `hsl(${h} ${S}% ${L}% / .12)`,
    '--hero': `hsl(${h} ${Math.min(40, S)}% 9%)`,
  };
}

// ---------- Eigenes Hintergrundfoto (liegt getrennt vom übrigen Speicher, damit das Speichern schnell bleibt) ----------
export const PHOTO_KEY = 'hub.bgphoto';
let photoCache = null; // das Foto ist bis zu 1,4 MB groß: nur einmal aus dem Speicher lesen
export const getPhoto = () => { if (photoCache == null) { try { photoCache = localStorage.getItem(PHOTO_KEY) || ''; } catch { photoCache = ''; } } return photoCache; };
let photoUrl = '';
function applyPhoto(d) {
  const r = document.documentElement, on = d.bg === 'photo' && !!getPhoto();
  let el = document.getElementById('bg-photo');
  if (!on) { el?.remove(); photoUrl = ''; if (d.bg === 'photo') delete r.dataset.bg; return; }
  if (!el) { el = document.createElement('div'); el.id = 'bg-photo'; el.setAttribute('aria-hidden', 'true'); document.body.prepend(el); }
  const url = getPhoto();
  if (url !== photoUrl) { el.style.backgroundImage = `url("${url}")`; photoUrl = url; }
  const n = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  el.style.setProperty('--ph-dim', String(n(d.photoDim, 0, 85, 35) / 100));
  el.style.setProperty('--ph-blur', n(d.photoBlur, 0, 20, 0) + 'px');
}
// Bild verkleinern (lange Seite höchstens 1600 px) und als JPEG speichern
export function storePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('Bitte ein Bild wählen')); return; }
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(u);
      const sc = Math.min(1, 1600 / Math.max(img.width, img.height)), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      let q = 0.8, data = c.toDataURL('image/jpeg', q);
      while (data.length > 1_400_000 && q > 0.4) { q -= 0.1; data = c.toDataURL('image/jpeg', q); }
      try { localStorage.setItem(PHOTO_KEY, data); photoCache = data; photoRev++; resolve(data); } catch { reject(new Error('Bild zu groß für den Speicher')); }
    };
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('Bild konnte nicht gelesen werden')); };
    img.src = u;
  });
}
export function clearPhoto() { photoCache = ''; photoRev++; try { localStorage.removeItem(PHOTO_KEY); } catch { /* */ } }
