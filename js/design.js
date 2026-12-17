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
};
export const FONTS = { inter: ['Modern', 'Inter, sans-serif'], system: ['System', '-apple-system, "Segoe UI", sans-serif'], rounded: ['Rund', 'ui-rounded, "SF Pro Rounded", Nunito, sans-serif'], serif: ['Klassisch', 'ui-serif, "New York", Georgia, serif'] };
export const SIZES = { s: 'Klein', m: 'Normal', l: 'Groß', xl: 'Sehr groß' };
export const RADII = { round: 'Rund', soft: 'Weich', sharp: 'Eckig' };
export const BGS = { plain: 'Schlicht', tint: 'Getönt', gradient: 'Verlauf' };
export const DENSITY = { normal: 'Luftig', compact: 'Kompakt' };

// Schnellauswahl: fertige Stile
export const PRESETS = {
  klar: { label: 'Klar', theme: 'standard', font: 'inter', radius: 'round', bg: 'plain' },
  ruhig: { label: 'Ruhig', theme: 'wald', font: 'system', radius: 'soft', bg: 'tint' },
  verspielt: { label: 'Verspielt', theme: 'beere', font: 'rounded', radius: 'round', bg: 'gradient' },
  elegant: { label: 'Elegant', theme: 'graphit', font: 'serif', radius: 'sharp', bg: 'plain' },
  meer: { label: 'Meer', theme: 'ozean', font: 'rounded', radius: 'round', bg: 'gradient' },
};

export const designDefaults = { theme: 'standard', font: 'inter', textSize: 'm', radius: 'round', bg: 'plain', density: 'normal', motion: true, particles: true, glass: true, glassT: 42, glassBlur: 22, glassGlow: 100 };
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
  set('font', d.font, 'inter');
  set('text', d.textSize, 'm');
  set('radius', d.radius, 'round');
  set('bg', d.bg, 'plain');
  set('density', d.density, 'normal');
  set('motion', d.motion ? 'on' : 'off', 'on');
  r.dataset.glass = d.glass ? 'on' : 'off';
  // Glas-Regler: Durchsichtigkeit, Unschärfe, Farbschimmer
  const num = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  const op = 100 - num(d.glassT, 0, 85, 42);
  r.style.setProperty('--g-op', op + '%');
  r.style.setProperty('--g-op2', Math.min(96, op + 22) + '%');
  r.style.setProperty('--g-blur', num(d.glassBlur, 0, 40, 22) + 'px');
  r.style.setProperty('--g-glow', String(num(d.glassGlow, 0, 200, 100) / 100));
}
