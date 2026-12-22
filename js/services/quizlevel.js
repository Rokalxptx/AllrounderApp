// Level-System für Flaggen- und Allgemeinwissen-Quiz: XP pro richtiger Antwort, Level mit Titeln
import { state } from '../store.js';
import { esc } from '../util.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';

// XP von Level L nach L+1: 60, 100, 140, … (wird langsam schwerer)
export const stepXp = L => 60 + 40 * (L - 1);
export const MAX_LEVEL = 50;
export function levelOf(xp = 0) {
  let L = 1, base = 0;
  while (L < MAX_LEVEL && xp >= base + stepXp(L)) { base += stepXp(L); L++; }
  const need = L < MAX_LEVEL ? stepXp(L) : 0;
  return { level: L, into: xp - base, need, pct: need ? Math.min(100, (xp - base) / need * 100) : 100 };
}
const TITLES = {
  flags: ['Tourist', 'Reisender', 'Weltenbummler', 'Kartograf', 'Globetrotter', 'Flaggen-Kenner', 'Diplomat', 'Botschafter', 'Flaggen-Meister', 'Vexillologe', 'Weltlegende'],
  games: ['Anfänger', 'Tüftler', 'Knobler', 'Rätselfreund', 'Denker', 'Stratege', 'Rätselprofi', 'Kopfakrobat', 'Meisterdenker', 'Großmeister', 'Legende'],
  quiz: ['Neuling', 'Wissbegierig', 'Schlaumeier', 'Bücherwurm', 'Gelehrter', 'Experte', 'Professor', 'Genie', 'Universalgelehrter', 'Quizkönig', 'Legende'],
};
// alle 4 Level ein neuer Titel, ab Level 41 der letzte
export const titleOf = (ns, L) => TITLES[ns][Math.min(TITLES[ns].length - 1, Math.floor((L - 1) / 4))];
// Farbe je Stufe (alle 4 Level eine neue): von Stein über Bronze, Silber, Gold … bis Regenbogen
const TIERS = [
  ['Stein', '#94a3b8', '#64748b'], ['Bronze', '#d08b4f', '#9a5b2e'], ['Silber', '#cbd5e1', '#7c8aa0'], ['Gold', '#fbbf24', '#d97706'],
  ['Smaragd', '#34d399', '#059669'], ['Türkis', '#22d3ee', '#0e7490'], ['Saphir', '#60a5fa', '#1d4ed8'], ['Amethyst', '#c084fc', '#7e22ce'],
  ['Rubin', '#fb7185', '#be123c'], ['Feuer', '#fb923c', '#dc2626'], ['Legende', '#f472b6', '#8b5cf6'],
];
export const tierOf = L => TIERS[Math.min(TIERS.length - 1, Math.floor((L - 1) / 4))];
const tierVars = L => { const t = tierOf(L); return `--lv1:${t[1]};--lv2:${t[2]}`; };
const tierCls = L => (L >= 41 ? ' lv-legend' : '');
const nextTitleAt = L => (Math.floor((L - 1) / 4) + 1) * 4 + 1;
const box = ns => state[ns];
export const xpOf = ns => box(ns)?.xp || 0;

// XP gutschreiben; bei Level-Aufstieg kurze Meldung
export function addXp(ns, n) {
  const b = box(ns); if (!b || !(n > 0)) return null;
  const before = levelOf(b.xp || 0).level;
  b.xp = (b.xp || 0) + Math.round(n);
  const after = levelOf(b.xp).level;
  if (after > before) {
    const t = titleOf(ns, after), newTitle = t !== titleOf(ns, before);
    toast(`Level ${after} erreicht${newTitle ? ` – neuer Titel: ${t}` : ''}!`);
    try { navigator.vibrate?.([12, 40, 12]); } catch { /* */ }
  }
  return { before, after };
}
// Neuer Bestwert? Bei Prozenten zählt nur eine ganze Runde, sonst wäre ein Abbruch nach „1 von 1“ für immer unschlagbar.
// Solche alten Einträge (weniger Fragen als eine ganze Runde) werden vom nächsten echten Ergebnis ersetzt.
export function beatsBest(old, v, { total, round = 0, fixed = true }) {
  if (!total || total < round) return false;
  return !old || v > old.v || (fixed && round > 0 && old.n < round);
}
// XP für eine richtige Antwort: Grundwert + Schwierigkeit + Serie
export const answerXp = (diffBonus, streak) => 10 + diffBonus + Math.min(10, Math.max(0, streak - 2) * 2);

export function levelCard(ns) {
  const xp = xpOf(ns), v = levelOf(xp), t = titleOf(ns, v.level), nt = nextTitleAt(v.level);
  const nextT = v.level < MAX_LEVEL && nt <= MAX_LEVEL && titleOf(ns, nt) !== t ? `Ab Level ${nt}: ${titleOf(ns, nt)}${tierOf(nt)[0] !== titleOf(ns, nt) ? ` (${tierOf(nt)[0]})` : ''}` : '';
  return `<div class="card lv-card${tierCls(v.level)}" style="${tierVars(v.level)}"><div class="lv-badge"><span class="small">Level</span><b>${v.level}</b></div>
    <div class="grow"><div class="lv-t"><b>${esc(t)}</b><span class="small muted"><span class="lv-tier">${tierOf(v.level)[0]}</span> · ${xp.toLocaleString('de-DE')} XP</span></div>
      <div class="lv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${v.need}" aria-valuenow="${v.into}"><i style="width:${v.pct}%"></i></div>
      <span class="small muted">${v.need ? `Noch ${(v.need - v.into).toLocaleString('de-DE')} XP bis Level ${v.level + 1}` : 'Höchstes Level erreicht'}${nextT ? ` · ${esc(nextT)}` : ''}</span></div></div>`;
}
// Zeile im Ergebnis: gewonnene XP + Level-Fortschritt
export function levelGain(ns, gained, startXp) {
  const a = levelOf(startXp), b = levelOf(xpOf(ns)), up = b.level > a.level;
  return `<div class="lv-gain ${up ? 'up' : ''}${tierCls(b.level)}" style="${tierVars(b.level)}">${icon(up ? 'star' : 'trend', 16)}<b>+${gained} XP</b>
    <span class="small">${up ? `Level ${b.level} erreicht · ${esc(titleOf(ns, b.level))}` : `Level ${b.level} · noch ${(b.need - b.into).toLocaleString('de-DE')} XP`}</span>
    <div class="lv-bar"><i style="width:${b.pct}%"></i></div></div>`;
}
