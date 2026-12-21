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
};
export const FONTS = { inter: ['Modern', 'Inter, sans-serif'], system: ['System', '-apple-system, "Segoe UI", sans-serif'], rounded: ['Rund', 'ui-rounded, "SF Pro Rounded", Nunito, sans-serif'], serif: ['Klassisch', 'ui-serif, "New York", Georgia, serif'] };
export const SIZES = { s: 'Klein', m: 'Normal', l: 'Groß', xl: 'Sehr groß' };
export const RADII = { round: 'Rund', soft: 'Weich', sharp: 'Eckig' };
export const PATTERNS = { none: 'Keins', map: 'Weltkarte', topo: 'Höhenlinien', dots: 'Punkte', grid: 'Raster', lines: 'Linien', waves: 'Wellen', hex: 'Waben' };
export const BGS = { plain: 'Schlicht', tint: 'Getönt', gradient: 'Verlauf', aurora: 'Polarlicht', oled: 'Tiefschwarz' };
export const DENSITY = { normal: 'Luftig', compact: 'Kompakt' };
export const CARDS = { glass: 'Glas', solid: 'Matt', outline: 'Umriss', float: 'Schwebend' };
export const TABSTYLE = { float: 'Schwebend', classic: 'Klassisch', icons: 'Nur Symbole' };
export const HEADS = { large: 'Groß', compact: 'Kompakt' };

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
};

export const designDefaults = { theme: 'standard', font: 'inter', textSize: 'm', radius: 'round', bg: 'plain', pattern: 'none', density: 'normal', motion: true, particles: true, glass: true, cards: 'glass', tabStyle: 'float', head: 'large', glassT: 42, glassBlur: 22, glassGlow: 100, customColor: '#4f5bd5' };
export const GLASS_DEFAULTS = { glassT: 42, glassBlur: 22, glassGlow: 100 };
export const GLASS_STYLES = {
  standard: { label: 'Standard', ...GLASS_DEFAULTS },
  klar: { label: 'Klar', glassT: 22, glassBlur: 12, glassGlow: 70 },
  milch: { label: 'Milchglas', glassT: 38, glassBlur: 36, glassGlow: 110 },
  kristall: { label: 'Kristall', glassT: 68, glassBlur: 10, glassGlow: 150 },
  neon: { label: 'Neon', glassT: 55, glassBlur: 24, glassGlow: 200 },
};

export function applyDesign() {
  const s = state.settings, r = document.documentElement;
  const d = { ...designDefaults, ...(s.design || {}) };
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
