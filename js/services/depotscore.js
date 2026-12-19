// Depot-Check: bewertet dein Depot mit festen Regeln (ohne KI), jede Eigenschaft von 1 bis 100, dazu Vorschläge
import { state, save } from '../store.js';
import { depot, universeNow, divTTM } from './stocks.js';

// ETFs: Art, laufende Kosten (TER, % im Jahr, laut Anbieter, Stand Dez. 2026, gerundet), grobe Zahl „wirksamer“ Einzelwerte
// typ: world = Industrieländer, all = Welt inkl. Schwellenländer, us, nas (Nasdaq), eu, de, em, theme, div, gold, cash
export const ETF = {
  'EUNL.DE': { t: 'world', ter: 0.20 }, 'XDWD.DE': { t: 'world', ter: 0.12 }, 'H4ZJ.DE': { t: 'world', ter: 0.15 }, 'SC0J.DE': { t: 'world', ter: 0.19 },
  'IUSQ.DE': { t: 'all', ter: 0.20 }, 'VWRL.AS': { t: 'all', ter: 0.14 }, 'VWCE.DE': { t: 'all', ter: 0.14 }, 'VGWL.DE': { t: 'all', ter: 0.14 }, 'SPYI.DE': { t: 'all', ter: 0.17 },
  'SXR8.DE': { t: 'us', ter: 0.07 }, 'VUAA.DE': { t: 'us', ter: 0.07 }, 'VUSA.DE': { t: 'us', ter: 0.07 }, SPY: { t: 'us', ter: 0.09 },
  'EXXT.DE': { t: 'nas', ter: 0.31 }, 'SXRV.DE': { t: 'nas', ter: 0.30 }, 'EQQQ.DE': { t: 'nas', ter: 0.30 }, QQQ: { t: 'nas', ter: 0.20 },
  'EXS1.DE': { t: 'de', ter: 0.16 }, 'EUNK.DE': { t: 'eu', ter: 0.12 }, 'EXSA.DE': { t: 'eu', ter: 0.20 }, 'SXRT.DE': { t: 'eu50', ter: 0.10 },
  'IS3N.DE': { t: 'em', ter: 0.18 }, 'EUNM.DE': { t: 'em', ter: 0.18 }, 'VFEM.DE': { t: 'em', ter: 0.22 }, 'QDV5.DE': { t: 'india', ter: 0.65 },
  'IUSN.DE': { t: 'small', ter: 0.35 }, 'ZPRV.DE': { t: 'ussmall', ter: 0.30 }, 'IS3Q.DE': { t: 'world', ter: 0.25 },
  'ISPA.DE': { t: 'div', ter: 0.46 }, 'VGWD.DE': { t: 'div', ter: 0.29 },
  'XDWT.DE': { t: 'theme', sec: 'Tech', ter: 0.25 }, 'QDVE.DE': { t: 'theme', sec: 'Tech', ter: 0.15 }, 'XAIX.DE': { t: 'theme', sec: 'Tech', ter: 0.35 },
  'VVSM.DE': { t: 'theme', sec: 'Halbleiter', ter: 0.35 }, 'DFEN.DE': { t: 'theme', sec: 'Rüstung & Luftfahrt', ter: 0.55 },
  'IQQH.DE': { t: 'theme', sec: 'Energie & Chemie', ter: 0.65 }, 'URNU.DE': { t: 'theme', sec: 'Energie & Chemie', ter: 0.65 },
  '4GLD.DE': { t: 'gold', ter: 0 }, 'XEON.DE': { t: 'cash', ter: 0.10 },
};
// grobe Aufteilung der Indizes (gerundet): Regionen und Branchen, wirksame Zahl an Einzelwerten
const R = (na, eu, ap, em) => ({ Nordamerika: na, Europa: eu, 'Asien-Pazifik': ap, Schwellenländer: em });
const WORLD_SEC = { Technologie: 0.32, Finanzen: 0.17, Gesundheit: 0.10, Industrie: 0.12, Konsum: 0.13, 'Energie & Rohstoffe': 0.09, Telekom: 0.04, Immobilien: 0.02, Auto: 0.01 };
const PROFILE = {
  world: { reg: R(0.75, 0.15, 0.10, 0), sec: WORLD_SEC, n: 60 },
  all: { reg: R(0.65, 0.13, 0.10, 0.12), sec: WORLD_SEC, n: 70 },
  us: { reg: R(1, 0, 0, 0), sec: { ...WORLD_SEC, Technologie: 0.40, Finanzen: 0.13, Industrie: 0.08, Konsum: 0.12, 'Energie & Rohstoffe': 0.06 }, n: 35 },
  nas: { reg: R(0.97, 0.03, 0, 0), sec: { Technologie: 0.62, Konsum: 0.16, Gesundheit: 0.06, Telekom: 0.08, Industrie: 0.05, Auto: 0.03 }, n: 15 },
  de: { reg: R(0, 1, 0, 0), sec: { Industrie: 0.25, Finanzen: 0.2, Technologie: 0.15, Konsum: 0.1, Auto: 0.1, Gesundheit: 0.08, 'Energie & Rohstoffe': 0.07, Telekom: 0.05 }, n: 12 },
  eu: { reg: R(0, 1, 0, 0), sec: { Finanzen: 0.22, Industrie: 0.18, Gesundheit: 0.14, Konsum: 0.16, Technologie: 0.1, 'Energie & Rohstoffe': 0.12, Telekom: 0.04, Auto: 0.04 }, n: 45 },
  eu50: { reg: R(0, 1, 0, 0), sec: { Finanzen: 0.22, Industrie: 0.18, Konsum: 0.18, Technologie: 0.17, Gesundheit: 0.08, 'Energie & Rohstoffe': 0.1, Auto: 0.04, Telekom: 0.03 }, n: 15 },
  em: { reg: R(0, 0, 0, 1), sec: { Technologie: 0.3, Finanzen: 0.22, Konsum: 0.18, 'Energie & Rohstoffe': 0.12, Industrie: 0.07, Gesundheit: 0.04, Telekom: 0.07 }, n: 50 },
  india: { reg: R(0, 0, 0, 1), sec: { Finanzen: 0.3, Technologie: 0.12, Konsum: 0.2, 'Energie & Rohstoffe': 0.15, Industrie: 0.1, Gesundheit: 0.06, Auto: 0.07 }, n: 25 },
  small: { reg: R(0.62, 0.17, 0.2, 0.01), sec: { Industrie: 0.2, Finanzen: 0.16, Technologie: 0.14, Konsum: 0.18, Gesundheit: 0.1, 'Energie & Rohstoffe': 0.12, Immobilien: 0.08, Telekom: 0.02 }, n: 80 },
  ussmall: { reg: R(1, 0, 0, 0), sec: { Finanzen: 0.3, Industrie: 0.2, Konsum: 0.2, 'Energie & Rohstoffe': 0.15, Technologie: 0.1, Gesundheit: 0.05 }, n: 60 },
  div: { reg: R(0.4, 0.35, 0.15, 0.1), sec: { Finanzen: 0.3, 'Energie & Rohstoffe': 0.18, Konsum: 0.15, Gesundheit: 0.1, Telekom: 0.1, Industrie: 0.1, Immobilien: 0.07 }, n: 40 },
  theme: { reg: R(0.75, 0.15, 0.1, 0), n: 10 },
  gold: { reg: { Weltweit: 1 }, sec: { 'Gold & Rohstoffe': 1 }, n: 1 },
  cash: { reg: { Weltweit: 1 }, sec: { Geldmarkt: 1 }, n: 1 },
};
// Branchen der App zu breiteren Gruppen (für Klumpen-Prüfung: Tech, Chips und Internet hängen eng zusammen)
const SEC_GROUP = { Tech: 'Technologie', Halbleiter: 'Technologie', Internet: 'Technologie', Versicherung: 'Finanzen', 'Energie & Chemie': 'Energie & Rohstoffe', 'Telekom & Medien': 'Telekom', 'Rüstung & Luftfahrt': 'Industrie', Rohstoffe: 'Gold & Rohstoffe' };
// Firmen mit US-Börsenkürzel, die nicht aus Nordamerika kommen
const HOME = {
  Europa: 'SAP ASML ARM SPOT RACE UBS HSBC UL NSRGY NVO SHEL BP RIO AZN GSK NVS RHHBY NXPI',
  'Asien-Pazifik': 'TM MUFG SONY BHP',
  Schwellenländer: 'TSM BABA PDD TCEHY XIACY BYDDY HDB INFY MELI',
};
const HOME_MAP = Object.fromEntries(Object.entries(HOME).flatMap(([r, s]) => s.split(' ').map(x => [x, r])));
export const WORLD_ETF = 'VWCE.DE';

const clamp = v => Math.max(1, Math.min(100, Math.round(v)));
// lineare Stützstellen: [[x, score], …]
const curve = (x, pts) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return pts[pts.length - 1][1];
};
const share = (o, k) => o[k] || 0;
const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);

function info(sym, U) {
  const u = U.get(sym), e = ETF[sym];
  if (e) return { etf: true, ...e, p: PROFILE[e.t] };
  const kind = u?.kind || (/-USD$/.test(sym) ? 'CRYPTO' : /=F$/.test(sym) ? 'CMD' : /\.DE$/.test(sym) ? 'DE' : 'US');
  if (kind === 'ETF') return { etf: true, t: 'world', ter: 0.2, p: PROFILE.world, guess: true };
  if (kind === 'CRYPTO' || u?.sector === 'Krypto') return { crypto: true, reg: 'Weltweit', sec: 'Krypto' };
  if (kind === 'CMD') return { reg: 'Weltweit', sec: 'Gold & Rohstoffe' };
  const reg = HOME_MAP[sym] || (kind === 'DE' ? 'Europa' : 'Nordamerika');
  return { reg, sec: SEC_GROUP[u?.sector] || u?.sector || 'Sonstige' };
}

// Rendite-Schwankung eines Depots aus dem Jahresverlauf der einzelnen Werte (Wochenpunkte), annualisiert in %
function volOf(ws, Q) {
  let n = Infinity; const rs = [];
  for (const [sym, w] of ws) {
    const y = Q[sym]?.sparkY; if (!y || y.length < 10) continue;
    const r = []; for (let i = 1; i < y.length; i++) r.push(y[i - 1] ? y[i] / y[i - 1] - 1 : 0);
    rs.push([w, r]); n = Math.min(n, r.length);
  }
  const wsum = rs.reduce((a, [w]) => a + w, 0);
  if (!rs.length || wsum < 0.5 || n < 8) return null;
  const port = []; for (let i = 0; i < n; i++) port.push(rs.reduce((a, [w, r]) => a + w / wsum * r[r.length - n + i], 0));
  const m = port.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(port.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
  return sd * Math.sqrt(n) * 100; // Punkte decken etwa ein Jahr ab
}

// Kern: Bewertung für eine Liste von Positionen [{ sym, value }]
export function scorePositions(pos) {
  const Q = state.stocks.quotes || {}, U = new Map(universeNow().map(u => [u.sym, u]));
  const total = pos.reduce((a, p) => a + p.value, 0);
  if (!pos.length || !(total > 0)) return null;
  const ws = pos.map(p => [p.sym, p.value / total]);
  const reg = {}, sec = {}, effParts = []; let ter = 0, crypto = 0, theme = 0, broad = 0, maxSingle = null;
  for (const [sym, w] of ws) {
    const i = info(sym, U);
    if (i.etf) {
      const p = i.p || PROFILE.world;
      for (const [k, v] of Object.entries(p.reg)) reg[k] = share(reg, k) + w * v;
      const ps = i.t === 'theme' ? { [SEC_GROUP[i.sec] || i.sec]: 1 } : p.sec;
      for (const [k, v] of Object.entries(ps)) sec[k] = share(sec, k) + w * v;
      for (let k = 0; k < p.n; k++) effParts.push(w / p.n);
      ter += w * (i.ter || 0);
      if (i.t === 'theme') theme += w;
      if (['world', 'all', 'us', 'eu', 'small', 'div'].includes(i.t)) broad += w;
    } else {
      reg[i.reg] = share(reg, i.reg) + w; sec[i.sec] = share(sec, i.sec) + w;
      effParts.push(w);
      if (i.crypto) crypto += w;
      if (!maxSingle || w > maxSingle[1]) maxSingle = [sym, w];
    }
  }
  const hhi = effParts.reduce((a, x) => a + x * x, 0), effN = 1 / hhi;
  const regs = top(reg), secs = top(sec);
  const maxReg = regs[0]?.[1] || 1, maxSec = secs[0]?.[1] || 1;
  const vol = volOf(ws, Q);
  const etfShare = ws.reduce((a, [s, w]) => a + (info(s, U).etf ? w : 0), 0);
  // Dividende: Rendite der Werte, die ausschütten; thesaurierende ETFs zählen nicht mit
  let yW = 0, yS = 0;
  for (const [sym, w] of ws) {
    const i = info(sym, U), q = Q[sym];
    const d = divTTM(sym);
    if (i.etf && !d) continue; // legt Dividenden automatisch wieder an
    if (!q?.price) continue;
    yW += w; yS += w * (d ? d / q.price * 100 : 0);
  }
  const yld = yW > 0.2 ? yS / yW : null;
  // Entwicklung 1 Jahr gegen MSCI World
  let pf = 0, pfW = 0; for (const [sym, w] of ws) { const y = Q[sym]?.yearPct; if (y != null) { pf += w * y; pfW += w; } }
  const perf = pfW > 0.5 ? pf / pfW : null, bench = Q['EUNL.DE']?.yearPct ?? null;

  const dims = [
    { k: 'spread', name: 'Streuung', w: 1.5, v: curve(effN, [[1, 5], [3, 25], [6, 45], [12, 65], [25, 82], [45, 95], [70, 100]]),
      val: `≈ ${Math.round(effN)} wirksame Einzelwerte`, why: 'Wie viele Firmen dein Geld wirklich trägt. Breite ETFs zählen dabei als viele Werte, eine einzelne Aktie als einer.' },
    { k: 'cluster', name: 'Klumpenrisiko', w: 1.5, v: maxSingle ? curve(maxSingle[1], [[0.05, 100], [0.1, 85], [0.2, 60], [0.35, 35], [0.6, 12], [1, 3]]) : 100,
      val: maxSingle ? `größte Einzelaktie ${Math.round(maxSingle[1] * 100)} %` : 'keine Einzelaktie', why: 'Je mehr eine einzelne Aktie ausmacht, desto stärker trifft dich ein schlechter Tag dieser Firma. Höher ist besser.', sym: maxSingle?.[0] },
    { k: 'sector', name: 'Branchenmix', w: 1, v: curve(maxSec, [[0.3, 100], [0.4, 80], [0.5, 62], [0.7, 35], [1, 8]]),
      val: `${secs[0]?.[0] || '–'} ${Math.round(maxSec * 100)} %`, why: 'Wie stark dein Depot an einer Branche hängt. Tech, Chips und Internet zählen zusammen, weil sie sich ähnlich bewegen.' },
    { k: 'region', name: 'Ländermix', w: 1, v: curve(maxReg, [[0.65, 100], [0.75, 88], [0.85, 70], [0.95, 45], [1, 30]]) - (share(reg, 'Schwellenländer') < 0.03 && maxReg > 0.6 ? 6 : 0),
      val: regs.slice(0, 2).map(([k, v]) => `${k} ${Math.round(v * 100)} %`).join(' · '), why: 'Ob dein Geld in mehreren Weltregionen steckt. Die USA sind auch im Welt-Index rund 65–75 %, darüber wird es einseitig.' },
    { k: 'vol', name: 'Schwankung', w: 1, v: vol == null ? null : curve(vol, [[10, 98], [15, 85], [20, 70], [28, 50], [40, 28], [60, 10]]) - (crypto > 0.15 ? 8 : 0),
      val: vol == null ? 'noch keine Kursdaten' : `≈ ${Math.round(vol)} % im Jahr`, why: 'Wie stark dein Depot im letzten Jahr hin und her ging. Ruhiger = höhere Punktzahl. Ein Welt-ETF liegt meist bei 12–18 %.' },
    { k: 'cost', name: 'Kosten', w: 0.7, v: etfShare < 0.05 ? null : curve(ter / etfShare, [[0.1, 100], [0.2, 90], [0.3, 78], [0.45, 60], [0.65, 40], [1, 15]]),
      val: etfShare < 0.05 ? 'keine ETFs' : `Ø ${(ter / etfShare).toFixed(2).replace('.', ',')} % im Jahr (ETF-Kosten)`, why: 'Laufende Kosten deiner ETFs (TER). Einzelaktien kosten nichts laufend. Unter 0,2 % ist sehr günstig.' },
    { k: 'perf', name: 'Entwicklung', w: 0.5, v: perf == null || bench == null ? null : curve(perf - bench, [[-30, 10], [-10, 35], [0, 60], [10, 80], [30, 95]]),
      val: perf == null ? '–' : `1 Jahr ${perf >= 0 ? '+' : '−'}${Math.abs(Math.round(perf))} %${bench != null ? ` (MSCI World ${bench >= 0 ? '+' : '−'}${Math.abs(Math.round(bench))} %)` : ''}`, why: 'Wie sich deine heutigen Werte im letzten Jahr gegen den MSCI World geschlagen haben. Zählt wenig, weil vergangene Kurse nichts versprechen.' },
    { k: 'div', name: 'Dividende', w: 0.3, v: yld == null ? null : curve(yld, [[0, 35], [1, 55], [2, 75], [3.5, 92], [6, 100]]),
      val: yld == null ? 'thesaurierend: wird automatisch angelegt' : `≈ ${yld.toFixed(1).replace('.', ',')} % im Jahr`, why: 'Ausschüttungen im Verhältnis zum Kurs. Zählt nur wenig: Wachstum ohne Dividende ist nicht schlechter.' },
  ];
  for (const d of dims) if (d.v != null) d.v = clamp(d.v);
  const act = dims.filter(d => d.v != null), wsum = act.reduce((a, d) => a + d.w, 0);
  const score = clamp(act.reduce((a, d) => a + d.v * d.w, 0) / wsum);
  return { score, dims, effN, reg, sec, regs, secs, maxSingle, crypto, theme, broad, etfShare, ter, vol, total, ws };
}

export const gradeTxt = s => (s >= 80 ? 'Sehr gut aufgestellt' : s >= 65 ? 'Gut aufgestellt' : s >= 50 ? 'Solide, mit Luft nach oben' : s >= 35 ? 'Ausbaufähig' : 'Sehr einseitig');
const pct = v => `${Math.round(v * 100)} %`;

// Vorschläge mit „Was wäre wenn“: wie sich die Note ändern würde
function suggestions(r, pos, nameOf) {
  const out = [], tot = r.total;
  const sim = (change, label) => {
    const m = new Map(pos.map(p => [p.sym, p.value]));
    change(m);
    const n = scorePositions([...m].filter(([, v]) => v > 0.01).map(([sym, value]) => ({ sym, value })));
    return n ? { to: n.score, label } : null;
  };
  const addTo = (sym, eur) => m => m.set(sym, (m.get(sym) || 0) + eur);
  const world = pos.find(p => ['world', 'all'].includes(ETF[p.sym]?.t));
  const wSym = world?.sym || WORLD_ETF;
  if (r.broad < 0.4) {
    const eur = Math.round(tot * 0.5 / 50) * 50 || 50;
    out.push({ key: 'core', tone: 'blue', title: 'Breiten Welt-ETF als Basis', text: `Nur ${pct(r.broad)} deines Depots stecken in breiten ETFs. Ein Welt-ETF (${esc(nameOf(wSym))}) als Fundament verteilt dein Geld auf tausende Firmen und senkt das Risiko deutlich.`, sym: wSym, sim: sim(addTo(wSym, eur), `mit ${fmt(eur)} € mehr ${nameOf(wSym)}`) });
  }
  if (r.maxSingle && r.maxSingle[1] > 0.15) {
    const [s, w] = r.maxSingle, target = 0.1, cut = (w - target) / (1 - target) * tot;
    out.push({ key: 'single', tone: 'amber', title: `${nameOf(s)} ist ein großer Klumpen`, text: `${nameOf(s)} macht ${pct(w)} aus. Viele Anleger halten eine einzelne Aktie unter 10–15 %. Du musst nichts verkaufen: Neues Geld woanders anlegen gleicht es mit der Zeit aus.`, sym: s, sim: sim(m => { m.set(s, m.get(s) - cut); m.set(wSym, (m.get(wSym) || 0) + cut); }, `${fmt(cut)} € von ${nameOf(s)} in ${nameOf(wSym)} umschichten`) });
  }
  const [sec0, secW] = r.secs[0] || [];
  if (secW > 0.45 && sec0) {
    const eur = Math.round(tot * 0.3 / 50) * 50 || 50;
    out.push({ key: 'sector', tone: 'amber', title: `Viel ${sec0}`, text: `${sec0} macht ${pct(secW)} deines Depots aus. Fällt die Branche, fällt fast alles gleichzeitig. Werte aus anderen Branchen wie Gesundheit, Konsum oder Finanzen, oder ein breiter ETF, gleichen das aus.`, sim: sim(addTo(wSym, eur), `mit ${fmt(eur)} € mehr ${nameOf(wSym)}`) });
  }
  const em = share(r.reg, 'Schwellenländer'), [reg0, regW] = r.regs[0] || [];
  if (regW > 0.85 && reg0) {
    const alt = reg0 === 'Nordamerika' ? 'EUNK.DE' : 'EUNL.DE', eur = Math.round(tot * 0.2 / 50) * 50 || 50;
    out.push({ key: 'region', tone: 'blue', title: `Fast nur ${reg0}`, text: `${pct(regW)} deines Geldes hängen an ${reg0}. ${reg0 === 'Nordamerika' ? 'Ein Europa-ETF oder ein All-World-ETF' : 'Ein Welt-ETF'} bringt andere Regionen dazu.`, sym: alt, sim: sim(addTo(alt, eur), `mit ${fmt(eur)} € ${nameOf(alt)}`) });
  } else if (em < 0.03 && tot > 2000 && r.broad > 0.3) {
    const eur = Math.round(tot * 0.1 / 50) * 50 || 50;
    out.push({ key: 'em', tone: 'blue', title: 'Schwellenländer fehlen', text: 'China, Indien, Taiwan & Co. machen rund 10 % der Weltwirtschaft an der Börse aus. Ein kleiner Schwellenländer-ETF (z. B. 10 %) oder ein All-World- statt MSCI-World-ETF deckt sie mit ab.', sym: 'IS3N.DE', sim: sim(addTo('IS3N.DE', eur), `mit ${fmt(eur)} € ${nameOf('IS3N.DE')}`) });
  }
  if (r.crypto > 0.15) out.push({ key: 'crypto', tone: 'red', title: 'Hoher Krypto-Anteil', text: `Krypto macht ${pct(r.crypto)} aus und schwankt oft 50 % und mehr im Jahr. Viele halten höchstens 5–10 %.` });
  if (r.theme > 0.3) out.push({ key: 'theme', tone: 'amber', title: 'Viele Themen-ETFs', text: `${pct(r.theme)} stecken in Themen-ETFs. Die sind enger gestreut und teurer als breite ETFs und eignen sich eher als Beimischung.` });
  // teure ETFs mit günstiger Alternative
  const cheap = { theme: null, world: 'XDWD.DE', all: 'VWCE.DE', us: 'SXR8.DE', nas: 'EQQQ.DE', em: 'IS3N.DE', eu: 'EUNK.DE' };
  for (const p of pos) {
    const e = ETF[p.sym]; if (!e || e.ter < 0.25) continue;
    const alt = cheap[e.t]; if (!alt || alt === p.sym || ETF[alt].ter >= e.ter - 0.05) continue;
    const spare = p.value * (e.ter - ETF[alt].ter) / 100;
    if (spare < 3) continue;
    out.push({ key: 'ter-' + p.sym, tone: 'green', title: `${nameOf(p.sym)} ist vergleichsweise teuer`, text: `Kostet ca. ${String(e.ter).replace('.', ',')} % im Jahr. ${nameOf(alt)} bildet Ähnliches für ca. ${String(ETF[alt].ter).replace('.', ',')} % ab, das spart dir rund ${fmt(spare)} € im Jahr. Bei Sparplänen reicht es, künftig in den günstigeren zu sparen.`, sym: alt });
  }
  // Überschneidung: Welt-ETF plus S&P 500 / Nasdaq
  const hasWorld = pos.some(p => ['world', 'all'].includes(ETF[p.sym]?.t)), usE = pos.filter(p => ['us', 'nas'].includes(ETF[p.sym]?.t));
  if (hasWorld && usE.length) out.push({ key: 'overlap', tone: 'blue', title: 'Doppelte US-Werte', text: `${usE.map(p => nameOf(p.sym)).join(' und ')} stecken großteils schon in deinem Welt-ETF. Das ist okay, verstärkt aber gezielt die US-Tech-Riesen. Bewusst so gewollt? Dann passt es.` });
  // Kleinstpositionen
  const tiny = pos.filter(p => p.value / tot < 0.01);
  if (tiny.length >= 4) out.push({ key: 'tiny', tone: 'blue', title: `${tiny.length} Mini-Positionen`, text: `${tiny.slice(0, 4).map(p => nameOf(p.sym)).join(', ')}${tiny.length > 4 ? ' …' : ''} machen je unter 1 % aus. Sie bewegen dein Ergebnis kaum, machen das Depot aber unübersichtlich. Zusammenlegen oder gezielt aufstocken.` });
  if (r.vol != null && r.vol > 32 && r.crypto <= 0.15) out.push({ key: 'vol', tone: 'amber', title: 'Starke Schwankungen', text: `Dein Depot ging im letzten Jahr um ca. ${Math.round(r.vol)} % hin und her, ein Welt-ETF etwa halb so viel. Mehr breite ETFs machen den Verlauf ruhiger.` });
  if (!out.length) out.push({ key: 'ok', tone: 'green', title: 'Nichts Dringendes', text: 'Dein Depot ist breit aufgestellt. Weiter regelmäßig sparen und nicht zu oft umschichten ist meist das Beste.' });
  return out.map(s => ({ ...s, sim: s.sim && s.sim.to > r.score ? s.sim : null }))
    .sort((a, b) => ((b.sim?.to ?? r.score) - r.score) - ((a.sim?.to ?? r.score) - r.score));
}
const fmt = v => Math.round(v).toLocaleString('de-DE');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Ergebnis zwischenspeichern: neu rechnen, wenn sich dein Depot oder die Kurse ändern
let cache = { key: '', res: null };
const nameOf = sym => {
  const u = universeNow().find(x => x.sym === sym);
  return (u?.name || state.stocks.quotes?.[sym]?.name || sym).replace(/\s*\((ETF|ETC|ADR, USD)\)$/, '');
};
export function depotScore() {
  const d = depot();
  const pos = d.pos.map(p => ({ sym: p.sym, value: p.value }));
  const s = state.stocks;
  const key = pos.map(p => `${p.sym}:${p.value.toFixed(0)}`).join('|') + '#' + (s.lastUpdate || '') + '#' + universeNow().length;
  if (cache.key === key) return cache.res;
  const r = scorePositions(pos);
  const res = r ? { ...r, tips: suggestions(r, pos, nameOf), nameOf } : null;
  cache = { key, res };
  if (res) logScore(res.score, pos);
  return res;
}
// Verlauf der Note: neuer Eintrag, wenn sich dein Depot ändert, sonst höchstens alle 2 Stunden
function logScore(score, pos) {
  const s = state.stocks, log = (s.scoreLog ||= []), last = log[log.length - 1];
  const sig = pos.map(p => p.sym).sort().join(',');
  const now = Date.now();
  if (last && last[1] === score && (last[2] === sig || now - last[0] < 2 * 3600e3)) return;
  if (last && now - last[0] < 2 * 3600e3 && last[2] === sig) { last[1] = score; last[0] = now; } else log.push([now, score, sig]);
  if (log.length > 120) log.splice(0, log.length - 120);
  save({ touch: false });
}
// Veränderung der Note gegenüber vor ~1 Tag (oder dem ältesten Eintrag)
export function scoreTrend() {
  const log = state.stocks.scoreLog || []; if (log.length < 2) return null;
  const now = log[log.length - 1], ref = [...log].reverse().find(e => now[0] - e[0] >= 20 * 3600e3) || log[0];
  return ref === now ? null : { diff: now[1] - ref[1], since: ref[0] };
}
