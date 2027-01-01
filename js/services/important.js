// „Wichtig für dich“: höchstens eine Handvoll Dinge, die deine Werte gerade wirklich betreffen.
// Jede Regel hat eine Schwelle. Wird keine erreicht, bleibt die Liste leer, statt sie mit Belanglosem zu füllen.
import { state } from '../store.js';
import { fmtNum, dkey, addDays, relDay } from '../util.js';
import { depot, privacyOn, myEarnings, earnTimeTxt, historyNow, stockNewsNow, dividendInfo, nextPlanDate, taxYear, taxKind, curSym, quoteCur, quoteDay, dayWord, universeNow } from './stocks.js';
import { usHoliday, usShort, xetraHoliday } from './markethours.js';
import { newsEvent } from './newsrank.js';

const sign = (n, d = 2) => `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n), d)}`;
const pct = n => `${sign(n)}\u00a0%`;
const px = (v, sym) => `${fmtNum(v, Math.abs(v) < 2 ? 4 : 2)}\u00a0${curSym(quoteCur(sym))}`;
const isUs = sym => !/[.^=]|-USD$/.test(sym);
const isCrypto = sym => /-USD$/.test(sym);
const cap = t => t[0].toUpperCase() + t.slice(1);
const when = k => { const t = relDay(k); return /^(Heute|Morgen)$/.test(t) ? t.toLowerCase() : /tag$|Mittwoch$/.test(t) ? `am ${t}` : `am ${new Date(k + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`; };

// übliche Tagesschwankung in Prozent (Standardabweichung des letzten Jahres), null = kein Verlauf geladen
export function usualMove(sym) {
  const c = historyNow(sym)?.y1?.c; if (!c || c.length < 60) return null;
  const r = []; for (let i = 1; i < c.length; i++) if (c[i - 1] > 0 && c[i] > 0) r.push((c[i] / c[i - 1] - 1) * 100);
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1));
}
// ab hier gilt eine Tagesbewegung als auffällig: das Doppelte des Üblichen, bei Aktien aber spätestens ab 4 %
export const bigMove = sym => { const u = usualMove(sym), top = isCrypto(sym) ? 8 : 4; return u == null ? (isCrypto(sym) ? 6 : 4) : Math.min(top, Math.max(2.5, u * 2)); };

// → [{ kind, sym?, url?, icon, tone, title, text, p }] nach Dringlichkeit p
export function important({ name = s => s, max = 5 } = {}) {
  const s = state.stocks, Q = s.quotes || {}, priv = privacyOn(), out = [];
  const held = Object.keys(s.holdings || {}).filter(x => s.holdings[x]?.qty > 0), own = new Set(held);
  const mine = [...new Set([...held, ...(s.watchlist || [])])].filter(x => Q[x]);
  if (!mine.length) return [];
  const add = o => out.push(o), today = dkey(), d = held.length ? depot() : null;
  const share = sym => { const p = d?.pos.find(x => x.sym === sym); return p && d.total ? p.value / d.total : 0; };

  // 1. Kursalarme: ausgelöst (2 Tage lang) oder fast erreicht
  const alarmed = new Set();
  for (const [sym, a] of Object.entries(s.alerts || {})) {
    const q = Q[sym]; if (!q) continue;
    for (const [k, fired, word] of [['above', a.firedAbove, 'über'], ['below', a.firedBelow, 'unter']]) {
      if (!a[k]) continue;
      const dist = Math.abs(a[k] / q.price - 1) * 100;
      if (fired && a.at && Date.now() - a.at < 2 * 864e5) { alarmed.add(sym); add({ kind: 'alarm', sym, icon: 'bell', tone: 'amber', title: `${name(sym)} ${word} ${px(a[k], sym)}`, text: `Dein Kursalarm hat ausgelöst. Aktuell ${px(q.price, sym)}.`, p: 95 }); }
      else if (!fired && dist <= 2) { alarmed.add(sym); add({ kind: 'alarm', sym, icon: 'bell', tone: 'amber', title: `${name(sym)} kurz vor deinem Alarm`, text: `Noch ${fmtNum(dist, 1)}\u00a0% bis ${px(a[k], sym)}.`, p: 60 }); }
    }
  }

  // 2. Quartalszahlen: Depot eine Woche vorher, Watchlist am Tag selbst und am Vortag
  for (const e of myEarnings(7)) {
    if (!Q[e.sym]) continue;
    const near = e.date <= dkey(addDays(new Date(), 1)), mineH = own.has(e.sym);
    if (!mineH && !near) continue;
    add({ kind: 'earn', sym: e.sym, icon: 'calendar', tone: 'violet', title: `${name(e.sym)}: Quartalszahlen ${when(e.date)}`, text: `${e.time ? `${cap(earnTimeTxt(e.time))}. ` : ''}Der Kurs kann danach stark springen.`, p: (near ? 82 : 58) + (mineH ? 8 : 0) });
  }

  // 3. Auffällige Kursbewegung, gemessen an dem, was für den Wert üblich ist
  const day = quoteDay(mine.filter(x => !isCrypto(x))) || today, moved = [];
  for (const sym of mine) {
    const q = Q[sym]; if (q.pct == null || !q.t || dkey(new Date(q.t)) < day) continue;
    const lim = bigMove(sym) * (own.has(sym) ? 1 : 1.3), a = Math.abs(q.pct);
    if (a >= lim) moved.push({ sym, q, r: a / lim });
  }
  moved.sort((a, b) => own.has(b.sym) - own.has(a.sym) || b.r - a.r);
  for (const { sym, q, r } of moved.slice(0, 3)) {
    const p = d?.pos.find(x => x.sym === sym), u = usualMove(sym), bits = [];
    if (p && p.day && !priv) bits.push(`${sign(p.day)}\u00a0${d.cur} in deinem Depot`);
    if (u) bits.push(`üblich sind etwa ${fmtNum(u, 1)}\u00a0% am Tag`);
    if (!bits.length) bits.push(own.has(sym) ? 'Wert aus deinem Depot' : 'Wert aus deiner Watchlist');
    add({ kind: 'move', sym, icon: 'trend', tone: q.pct >= 0 ? 'green' : 'red', title: `${name(sym)} ${dayWord(dkey(new Date(q.t)))} ${pct(q.pct)}`, text: `${cap(bits.join(', '))}.`, p: (own.has(sym) ? 72 : 48) + Math.min(10, r * 3) + share(sym) * 10 });
  }

  // 4. Depot insgesamt stark bewegt: wer war es?
  if (d?.pos.length > 1 && Math.abs(d.dayPct) >= 1.5) {
    const lead = [...d.pos].sort((a, b) => (d.day >= 0 ? b.day - a.day : a.day - b.day))[0];
    add({ kind: 'depot', icon: 'briefcase', tone: d.day >= 0 ? 'green' : 'red', title: `Dein Depot ${d.dayTxt} ${pct(d.dayPct)}`, text: `Am meisten bewegt hat ${name(lead.sym)}${priv ? '' : ` (${sign(lead.day)}\u00a0${d.cur})`}.`, p: 70 });
  }

  // 5. Echte Ereignisse aus den News der letzten 2 Tage, je Wert nur das wichtigste
  const per = stockNewsNow(), evs = [];
  for (const sym of (held.length ? held : mine)) {
    const base = name(sym), names = [...new Set([base.replace(/\s*\(.*\)$/, ''), base.match(/\((.+)\)/)?.[1]].filter(n => n && n.length >= 3))];
    let best = null;
    for (const n of [...(per[sym] || []), ...(s.news || []).filter(x => x.sym === sym)]) {
      const age = (Date.now() - n.datetime) / 36e5; if (!(age < 48) || (s.view?.nlang === 'de' && n.lang !== 'de')) continue;
      const e = newsEvent(n.headline, names); if (!e) continue;
      const w = e.w - age / 12 + (n.lang === 'de' ? 1 : 0);
      if (!best || w > best.w) best = { sym, n, e, w };
    }
    if (best) evs.push(best);
  }
  evs.sort((a, b) => b.w + share(b.sym) * 5 - a.w - share(a.sym) * 5);
  for (const { sym, n, e, w } of evs.slice(0, 2)) add({ kind: 'news', sym, url: n.url, id: n.id, icon: 'news', tone: 'blue', title: `${name(sym)}: ${e.label}`, text: n.headline, p: 55 + w });

  // 6. Geld: Ausschüttungen und Sparpläne der nächsten Tage
  const div = dividendInfo(7).next.filter(e => e.eur >= 1);
  if (div.length) { const sum = div.reduce((a, e) => a + e.eur, 0); add({ kind: 'div', sym: div[0].sym, icon: 'wallet', tone: 'green', title: `Ausschüttung um den ${Number(div[0].date.slice(8))}.${Number(div[0].date.slice(5, 7))}.`, text: `${[...new Set(div.map(e => name(e.sym)))].slice(0, 3).join(', ')}${priv ? '' : `, etwa ${fmtNum(sum)}\u00a0€`}. Termin geschätzt nach dem Vorjahr.`, p: 40 }); }
  const lim = dkey(addDays(new Date(), 2));
  const plans = (s.plans || []).filter(p => !p.paused).map(p => ({ p, k: nextPlanDate(p) })).filter(x => x.k && x.k <= lim);
  if (plans.length) add({ kind: 'plan', sym: plans[0].p.sym, icon: 'repeat', tone: 'teal', title: `Sparplan ${when(plans[0].k)}`, text: `${plans.map(x => `${name(x.p.sym)}${priv ? '' : ` ${fmtNum(x.p.amount, 0)}\u00a0€`}`).slice(0, 3).join(', ')}. Genug Geld auf dem Konto?`, p: 42 });

  // 7. Freibetrag verfällt zum Jahresende: nur im Dezember und nur, wenn es Gewinne gibt
  if (d && today.slice(5, 7) === '12' && today.slice(8) <= '30') {
    const left = (s.taxLimit || 1000) - taxYear().used;
    const gain = d.pos.filter(p => taxKind(p.sym) !== 'private').reduce((a, p) => a + Math.max(0, p.value - p.cost), 0);
    if (left >= 50 && gain >= 50) add({ kind: 'tax', icon: 'check', tone: 'blue', title: 'Freibetrag verfällt am 31.12.', text: `${priv ? 'Es ist noch etwas' : `Noch etwa ${fmtNum(left, 0)}\u00a0€ sind`} steuerfrei. Zählt nur, wenn du vorher mit Gewinn verkaufst.`, p: 46 });
  }

  // 8. Börse morgen zu oder verkürzt, wenn es deine Werte betrifft
  const k1 = dkey(addDays(new Date(), 1)), wd = addDays(new Date(), 1).getDay();
  if (held.length && wd % 6) {
    const parts = [];
    if (held.some(x => /\.DE$/.test(x)) && xetraHoliday(k1)) parts.push('Xetra bleibt zu');
    if (held.some(isUs)) { if (usHoliday(k1)) parts.push('New York bleibt zu'); else if (usShort(k1)) parts.push('New York schließt schon um 19 Uhr'); }
    if (parts.length) add({ kind: 'closed', icon: 'clock', tone: '', title: 'Morgen kein normaler Handel', text: `${parts.join(', ')}.`, p: 44 });
  }

  // 9. Neues 52-Wochen-Hoch oder -Tief im Depot
  const kindOf = sym => universeNow().find(u => u.sym === sym)?.kind;
  for (const [test, word, tone] of [[q => q.high52 && q.price >= q.high52 * 0.998, 'Hoch', 'green'], [q => q.low52 && q.price <= q.low52 * 1.002, 'Tief', 'red']]) {
    const l = held.filter(x => Q[x] && kindOf(x) !== 'FX' && test(Q[x])); if (!l.length) continue;
    add({ kind: 'range', sym: l[0], icon: 'target', tone, title: `${l.slice(0, 2).map(name).join(' und ')}${l.length > 2 ? ` und ${l.length - 2} weitere` : ''} am Jahres${word.toLowerCase()}`, text: `So ${word === 'Hoch' ? 'teuer' : 'günstig'} wie seit einem Jahr nicht.`, p: word === 'Tief' ? 50 : 38 });
  }

  return out.sort((a, b) => b.p - a.p).slice(0, max);
}

// Ein Satz zur Marktlage, wie bisher auf der Startseite
export function marketMood() {
  const Q = state.stocks.quotes || {}, idx = ['^GDAXI', 'SPY', 'QQQ'].map(k => Q[k]).filter(Boolean);
  if (!idx.length) return null;
  const avg = idx.reduce((a, q) => a + q.pct, 0) / idx.length;
  if (idx.some(q => q.pct > 0.1) && idx.some(q => q.pct < -0.1) && Math.abs(avg) < 1.5) return 'Gemischtes Bild an den Börsen';
  return avg >= 1.5 ? 'Starker Tag an den Börsen' : avg >= 0.3 ? 'Freundlicher Handel' : avg > -0.3 ? 'Börsen treten auf der Stelle' : avg > -1.5 ? 'Leichte Verluste an den Börsen' : 'Schwacher Tag an den Börsen';
}
