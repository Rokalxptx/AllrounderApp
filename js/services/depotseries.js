// Depot-Verlauf als echte Rendite: Käufe und Verkäufe zählen ab ihrem Tag, Ein- und Auszahlungen verändern die Linie nicht
// (zeitgewichtet, wie bei Fonds). Alles in Euro, US-Werte mit dem Wechselkurs des jeweiligen Tages.
import { state } from '../store.js';
import { depot, historyNow, historyTried, lotsOf, quoteCur, toEur, quoteDay } from './stocks.js';
import { dkey } from '../util.js';

export const BENCH = 'EUNL.DE'; // MSCI World in Euro
const FX = 'EURUSD=X';
const Q = () => state.stocks.quotes || {};
const localDay = ms => { const d = new Date(ms); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
// Treppenfunktion: letzter Wert an oder vor t (davor der erste)
const stepper = (t, c) => { let j = 0; return x => { while (j + 1 < t.length && t[j + 1] <= x) j++; return c[j]; }; };

export const intraOf = (q, field) => {
  const o = q?.[field]; if (!(o?.c?.length > 1)) return null;
  return { t: o.t.map(m => (o.t0 + m * 60) * 1000), c: o.c, base: field === 'day' ? (q.prevClose ?? (q.price - (q.change || 0))) : o.c[0] };
};
// Werte, die im Zeitraum im Depot waren (auch inzwischen verkaufte)
const depotSyms = () => Object.entries(state.stocks.holdings || {}).filter(([, h]) => h?.qty > 0 || h?.lots?.length).map(([k]) => k);
// Verlaufsdateien, die der Depot-Verlauf braucht
export const seriesNeeds = () => { const s = depotSyms(); return s.length ? [...new Set([...s, BENCH, ...(s.some(x => quoteCur(x) === 'USD') ? [FX] : [])])] : []; };

// lots → [{ d: Tag, n, e: Euro je Stück }], ohne echtes Kaufdatum: schon immer da
const movesOf = sym => lotsOf(sym).map(l => ({ d: !l.date || (l.src === 'screenshot' && l.qty > 0) ? -Infinity : localDay(new Date(l.date + 'T12:00').getTime()), n: l.qty, e: l.eur > 0 ? l.eur : null }));

// grid: Zeitpunkte, dayOf(t): Tag, items: [{ moves, px(t) in Euro }] → Index ab 1
export function twr(grid, dayOf, items) {
  const out = []; let idx = 1;
  const st = items.map(it => ({ ...it, p: it.px(grid[0]), n: Math.max(0, it.moves.reduce((a, m) => a + (m.d <= dayOf(grid[0]) ? m.n : 0), 0)) }));
  if (st.some(z => z.n > 0)) out.push({ t: grid[0], v: 1 });
  for (let i = 1; i < grid.length; i++) {
    const d0 = dayOf(grid[i - 1]), d1 = dayOf(grid[i]); let num = 0, den = 0;
    for (const z of st) {
      const p1 = z.px(grid[i]);
      // Kaufkurs nur nutzen, wenn er zum Tageskurs passt (sonst verfälscht ein Tippfehler den ganzen Verlauf)
      const fair = e => (e && Math.abs(e / p1 - 1) < 0.15 ? e : p1);
      den += z.n * z.p;
      if (d1 > d0) for (const m of z.moves) if (m.d > d0 && m.d <= d1) {
        if (m.n > 0) den += m.n * fair(m.e); else num += Math.min(-m.n, z.n) * fair(m.e);
        z.n = Math.max(0, z.n + m.n);
      }
      num += z.n * p1; z.p = p1;
    }
    if (!(den > 0)) continue; // noch nichts im Depot
    if (!out.length) out.push({ t: grid[i - 1], v: 1 });
    idx *= num / den; out.push({ t: grid[i], v: idx });
  }
  return out;
}
// letzter Punkt = heutiger Depotwert, der Rest im gleichen Verhältnis
function scaled(pts, total) {
  if (pts.length < 3) return null;
  const f = total / (pts[pts.length - 1].v || 1);
  return pts.map(p => ({ t: p.t, v: p.v * f }));
}

function daySeries() {
  const h = state.stocks.holdings || {}, syms = Object.keys(h).filter(k => h[k].qty > 0); if (!syms.length) return null;
  const today = quoteDay(syms), d = depot();
  const ser = syms.map(x => {
    const q = Q()[x], o = q?.t && dkey(new Date(q.t)) === today ? intraOf(q, 'day') : null, f = (toEur(1, quoteCur(x)) ?? 1) * h[x].qty;
    return o ? { o, f } : { c: (q?.price ?? h[x].price) * f };
  });
  if (!ser.some(z => z.o)) return null;
  let times = [...new Set(ser.flatMap(z => (z.o ? z.o.t : [])))].sort((a, b) => a - b);
  if (times.length > 140) { const st = times.length / 140, end = times[times.length - 1]; times = Array.from({ length: 140 }, (_, i) => times[Math.floor(i * st)]).concat(end); }
  const at = ser.map(z => (z.o ? stepper([-Infinity, ...z.o.t], [z.o.base, ...z.o.c]) : null));
  const pts = [{ t: times[0] - 60e3, v: d.total - d.day }, ...times.map(t => ({ t, v: ser.reduce((a, z, i) => a + (at[i] ? at[i](t) * z.f : z.c), 0) }))];
  pts[pts.length - 1].v = d.total;
  return pts.length > 2 ? pts : null;
}
function weekSeries() {
  const fxq = Q()[FX], fx = intraOf(fxq, 'week'), syms = depotSyms();
  const ser = syms.map(x => ({ x, o: intraOf(Q()[x], 'week') }));
  if (!ser.some(z => z.o)) return null;
  let grid = [...new Set(ser.flatMap(z => (z.o ? z.o.t : [])))].sort((a, b) => a - b);
  const items = ser.filter(z => z.o || Q()[z.x]).map(z => {
    const usd = quoteCur(z.x) === 'USD', r = usd && fx ? stepper(fx.t, fx.c) : null, now = toEur(1, quoteCur(z.x)) ?? 1, end = grid[grid.length - 1];
    const c = z.o ? stepper(z.o.t, z.o.c) : () => Q()[z.x].price;
    return { moves: movesOf(z.x), px: t => (t === end ? Q()[z.x].price * now : c(t) * (r ? 1 / r(t) : now)) };
  });
  return scaled(twr(grid, localDay, items), depot().total);
}
function longSeries(days) {
  const need = seriesNeeds(); if (!need.length) return null;
  if (need.some(x => !historyTried(x) && !historyNow(x))) return undefined; // lädt noch
  const syms = depotSyms().filter(x => historyNow(x)?.y1?.c?.length || Q()[x]);
  const H = syms.map(x => historyNow(x)?.y1).filter(o => o?.t?.length);
  if (!H.length) return null;
  const last = Math.max(...H.map(o => o.t[o.t.length - 1])), fx = historyNow(FX)?.y1;
  const grid = [...new Set(H.flatMap(o => o.t))].filter(d => d >= last - days).sort((a, b) => a - b);
  // Verlaufsdateien sind bis zu einen Tag alt: den heutigen Kurs als eigenen Punkt anhängen
  const now0 = Math.max(...syms.map(x => (Q()[x]?.t ? localDay(Q()[x].t) : 0))); if (now0 > last) grid.push(now0);
  const end = grid[grid.length - 1];
  const items = syms.map(x => {
    const o = historyNow(x)?.y1, usd = quoteCur(x) === 'USD', now = toEur(1, quoteCur(x)) ?? 1, price = Q()[x]?.price;
    const c = o?.t?.length ? stepper(o.t, o.c) : () => price, r = usd && fx?.t?.length ? stepper(fx.t, fx.c) : null;
    return { moves: movesOf(x), px: d => (d >= end && price ? price * now : c(d) * (r ? 1 / r(d) : now)) };
  });
  const pts = scaled(twr(grid, d => d, items), depot().total);
  return pts && pts.map(p => ({ t: p.t * 864e5, v: p.v }));
}
// range: 'day' | 'week' | Anzahl Tage → [{ t: ms, v: € }], null = keine Daten, undefined = lädt noch
export const depotSeries = range => (range === 'day' ? daySeries() : range === 'week' ? weekSeries() : longSeries(range));

// MSCI World auf denselben Startwert gesetzt
export function benchSeries(ser, range) {
  const q = Q()[BENCH]; if (!ser?.length) return null;
  let px, b0;
  if (typeof range === 'string') {
    const o = intraOf(q, range); if (!o) return null;
    if (range === 'day' && dkey(new Date(q.t)) !== dkey(new Date(ser[ser.length - 1].t))) return null; // Vergleichswert von einem anderen Tag
    px = stepper([-Infinity, ...o.t], [o.base, ...o.c]); b0 = range === 'day' ? o.base : px(ser[0].t);
  } else {
    const o = historyNow(BENCH)?.y1; if (!o?.t?.length) return null;
    const s = stepper(o.t, o.c); px = ms => s(Math.floor(ms / 864e5)); b0 = px(ser[0].t);
  }
  if (!b0) return null;
  const out = ser.map((p, i) => (i ? px(p.t) : b0) / b0 * ser[0].v);
  if (q?.price) out[out.length - 1] = q.price / b0 * ser[0].v;
  return out;
}
