// Tagesreihe aus den Yahoo-Antworten bauen: [[unixSek, Schlusskurs], ...]
//
// Yahoo liefert den Schlusskurs des letzten Handelstags nachts und am frühen Morgen oft stundenlang als null.
// Lässt man ihn einfach weg, rechnet „heute“ gegen den vorletzten Tag (z. B. +3,7 % statt +1,6 %).
const DAY = 86400;

// Handelstag (Tage seit 1970) in Ortszeit der Börse. Gerundet wären US-Kurse (Start 14:30 Uhr UTC) einen Tag zu spät.
export const tradeDay = (t, res) => Math.floor((t + (res?.meta?.gmtoffset || 0)) / DAY);

export function series(res) {
  const t = res?.timestamp || [], c = res?.indicators?.quote?.[0]?.close || [];
  const out = [];
  for (let i = 0; i < t.length; i++) if (c[i] != null && Number.isFinite(c[i])) out.push([t[i], c[i]]);
  return out;
}

// intra: 15-Minuten-Kurse der letzten Tage, last: letzter gespeicherter Stand des Werts ({ price, t in ms })
export function dailySeries(res, intra = [], last = null) {
  const m = res?.meta || {}, dayOf = t => tradeDay(t, res);
  const ts = res?.timestamp || [], cs = res?.indicators?.quote?.[0]?.close || [];
  const nowT = m.regularMarketTime || null, nowDay = nowT ? dayOf(nowT) : null;
  const pts = [];
  for (let i = 0; i < ts.length; i++) {
    let c = cs[i];
    if (c == null || !Number.isFinite(c)) {
      const d = dayOf(ts[i]);
      if (i < ts.length - 6 || d === nowDay) continue; // alte Lücken bleiben Lücken, der heutige Tag kommt unten
      let v = null, vt = 0;
      for (const [t, x] of intra) if (dayOf(t) === d) { v = x; vt = t; }
      // der zuletzt gespeicherte Kurs enthält die Schlussauktion und ist genauer als die letzte Viertelstunde
      if (last?.price > 0 && last.t && dayOf(last.t / 1000) === d && last.t / 1000 >= vt) v = last.price;
      if (v == null) continue;
      c = v;
    }
    pts.push([ts[i], c]);
  }
  const price = m.regularMarketPrice;
  if (price > 0) {
    const end = pts[pts.length - 1];
    if (!end || (nowDay != null && dayOf(end[0]) < nowDay)) pts.push([nowT ?? Math.floor(Date.now() / 1000), price]);
    else end[1] = price; // letzter Tagespunkt = aktueller Kurs
  }
  return pts;
}

// Aktiensplits der letzten 12 Monate: [Tag (seit 1970), Faktor], z. B. 10 bei 10:1
export function splitsOf(res) {
  return Object.values(res?.events?.splits || {})
    .filter(s => s?.date && s.numerator > 0 && s.denominator > 0 && s.numerator !== s.denominator)
    .map(s => [tradeDay(s.date, res), +(s.numerator / s.denominator).toFixed(6)]).sort((a, b) => a[0] - b[0]);
}
