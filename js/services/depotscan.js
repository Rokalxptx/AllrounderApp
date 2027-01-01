// Depot aus einem Screenshot (z. B. aus der Trade-Republic-App) erkennen.
// Die Texterkennung (Tesseract) läuft komplett auf dem Gerät: das Bild wird nirgendwohin hochgeladen.
import { state } from '../store.js';
import { toEur, quoteCur, universeNow, roundPx } from './stocks.js';

const BASE = new URL('vendor/tesseract/', location.href).href;
let tessP = null;
function loadTesseract() {
  return tessP ||= new Promise((res, rej) => {
    if (window.Tesseract) { res(window.Tesseract); return; }
    const s = document.createElement('script');
    s.src = BASE + 'tesseract.min.js';
    s.onload = () => res(window.Tesseract);
    s.onerror = () => { tessP = null; rej(new Error('Texterkennung konnte nicht geladen werden. Bitte Internetverbindung prüfen.')); };
    document.head.append(s);
  });
}

// Bild vorbereiten: Graustufen, dunkle Screenshots umkehren (Schrift dunkel auf hell erkennt Tesseract besser).
// Das Original bleibt erhalten, damit wir später die Farbe (grün/rot) der Prozentzahlen prüfen können.
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const scale = bmp.width < 900 ? 2 : bmp.width > 2400 ? 2400 / bmp.width : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const orig = g.getImageData(0, 0, c.width, c.height);
  const img = new ImageData(new Uint8ClampedArray(orig.data), c.width, c.height), d = img.data;
  // Hintergrundfarbe aus den Rändern schätzen; jeder Bildpunkt wird umso dunkler, je weiter er davon entfernt ist.
  // So wird auch farbige Schrift (grüne/rote Prozente) auf hellem wie dunklem Grund zu kräftigem Schwarz auf Weiß.
  const W = c.width, H = c.height, samp = [];
  for (let k = 0; k < 400; k++) { const x = k % 2 ? W - 1 - (k * 7) % 12 : (k * 7) % 12, y = Math.floor(k / 400 * H); const i = (y * W + x) * 4; samp.push([d[i], d[i + 1], d[i + 2]]); }
  const med = j => samp.map(v => v[j]).sort((a, b) => a - b)[samp.length >> 1];
  const br = med(0), bgc = med(1), bb = med(2);
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.sqrt((d[i] - br) ** 2 + (d[i + 1] - bgc) ** 2 + (d[i + 2] - bb) ** 2);
    d[i] = d[i + 1] = d[i + 2] = 255 - Math.min(255, dist * 1.8);
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, orig };
}
// Farbe eines Textstücks: überwiegend rot → negativ, grün → positiv
function toneAt(orig, b) {
  let red = 0, green = 0;
  const { width, data } = orig;
  for (let y = Math.max(0, b.y0); y < Math.min(orig.height, b.y1); y += 2) for (let x = Math.max(0, b.x0); x < Math.min(width, b.x1); x += 2) {
    const i = (y * width + x) * 4, r = data[i], gg = data[i + 1], bl = data[i + 2];
    if (r > gg + 50 && r > bl + 30) red++; else if (gg > r + 40 && gg > bl + 10) green++;
  }
  return red > 8 && red > green * 2 ? -1 : green > 8 && green > red * 2 ? 1 : 0;
}

export async function recognize(file, onProgress) { return (await recognizeAll([file], onProgress))[0]; }

// Mehrere Screenshots nacheinander lesen (lange Depots: einfach zweimal scrollen und knipsen)
export async function recognizeAll(files, onProgress) {
  const T = await loadTesseract();
  let idx = 0;
  const part = files.length > 1 ? () => ` (Bild ${idx + 1} von ${files.length})` : () => '';
  onProgress?.({ status: 'Texterkennung wird geladen', progress: 0 });
  const worker = await T.createWorker('deu', 1, {
    workerPath: BASE + 'worker.min.js', corePath: BASE, langPath: BASE + 'lang', gzip: true,
    logger: m => onProgress?.({ status: m.status === 'recognizing text' ? 'Text wird erkannt' + part() : 'Texterkennung wird geladen', progress: m.status === 'recognizing text' ? (idx + (m.progress || 0)) / files.length : m.progress || 0 }),
  });
  const out = [];
  try {
    for (idx = 0; idx < files.length; idx++) out.push(await readOne(worker, files[idx]));
  } finally { worker.terminate(); }
  return out;
}

async function readOne(worker, file) {
  const { canvas, orig } = await prepare(file);
  // „verstreuter Text“: findet Name links und Wert rechts als getrennte Stücke mit Position
  await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '11' });
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
  const segs = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ text: l.text.replace(/\s+/g, ' ').trim(), ...l.bbox }))
    .filter(x => x.text).map(x => ({ ...x, tone: PCT.test(x.text) || MONEY_RE().test(x.text) ? toneAt(orig, x) : 0 }));
  // Zweiter Blick: Zeilen mit Euro-Wert rechts, aber ohne lesbaren Namen links
  // (passiert, wenn das runde Logo mit dem Namen verschmilzt) – nur den Namensbereich neu lesen
  const W = canvas.width, letters = t => t.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length;
  const isName = x => x.x0 < W * 0.45 && letters(x.text) >= 2 && !MONEY_RE().test(x.text) && !PCT.test(x.text);
  const orphans = segs.filter(m => m.x0 > W * 0.45 && MONEY_RE().test(m.text) && !PCT.test(m.text) && !/^[+\-−–]/.test(m.text) && !m.tone).filter(m => {
    const h = m.y1 - m.y0, cy = (m.y0 + m.y1) / 2;
    return !segs.some(x => isName(x) && (x.y0 + x.y1) / 2 > cy - h * 1.3 && (x.y0 + x.y1) / 2 < cy + h * 1.3);
  }).slice(0, 12);
  if (orphans.length) {
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    for (const m of orphans) {
      const h = m.y1 - m.y0, cy = (m.y0 + m.y1) / 2;
      for (const fx of [0.17, 0.12, 0.22]) {
        const rect = { left: Math.round(W * fx), top: Math.max(0, Math.round(cy - h * 0.9)), width: Math.round(W * (0.62 - fx)), height: Math.round(h * 2.4) };
        const r = await worker.recognize(canvas, { rectangle: rect });
        const t = (r.data.text || '').replace(/\s+/g, ' ').trim().replace(/^[^A-Za-zÄÖÜäöüß0-9]+/, '');
        if (letters(t) >= 2 && !MONEY_RE().test(t)) { segs.push({ text: t, x0: rect.left, y0: cy - h * 0.2, x1: rect.left + rect.width, y1: cy + h * 0.8, tone: 0, second: true }); break; }
      }
    }
  }
  return { text: data.text || '', segs, width: W };
}

// ---------- Text → Positionen ----------
const EXTRA = {
  META: ['Meta Platforms', 'Facebook'], 'MBG.DE': ['Mercedes'], 'MUV2.DE': ['Münchener Rück', 'Munich Re', 'Muenchener'],
  // ETFs: Trade Republic zeigt meist nur den Indexnamen, z. B. „Core MSCI World USD (Acc)“ oder „FTSE All-World USD (Acc)“
  'EUNL.DE': ['MSCI World', 'Core MSCI World', 'Core MSCI World USD Acc'], 'XDWD.DE': ['Xtrackers MSCI World', 'MSCI World 1C'], 'H4ZJ.DE': ['HSBC MSCI World'],
  'IUSQ.DE': ['MSCI ACWI', 'MSCI ACWI USD Acc'], 'SPYI.DE': ['MSCI ACWI IMI', 'ACWI IMI', 'SPDR MSCI ACWI IMI'],
  'VWCE.DE': ['FTSE All-World', 'FTSE All World', 'All-World USD Acc', 'FTSE All-World USD Acc', 'Vanguard FTSE All-World Acc'],
  'VGWL.DE': ['FTSE All-World USD Dist', 'All-World USD Dist', 'Vanguard FTSE All-World Dist'], 'VWRL.AS': ['Vanguard FTSE All-World UCITS'],
  'SXR8.DE': ['Core S&P 500', 'Core S&P 500 USD Acc', 'iShares Core S&P 500'], 'VUAA.DE': ['Vanguard S&P 500', 'S&P 500 USD Acc'], 'VUSA.DE': ['S&P 500 USD Dist', 'Vanguard S&P 500 Dist'],
  'SC0J.DE': ['Invesco MSCI World'], 'SXRV.DE': ['Nasdaq 100 USD Acc', 'iShares Nasdaq 100 USD Acc', 'NASDAQ100 USD Acc'], 'EQQQ.DE': ['EQQQ', 'Invesco Nasdaq-100', 'Nasdaq-100 USD Dist', 'EQQQ NASDAQ-100'],
  'EXXT.DE': ['Nasdaq 100 UCITS', 'NASDAQ-100', 'NASDAQ-100 DE'], 'EXS1.DE': ['Core DAX', 'Core DAX EUR Acc'],
  'EUNK.DE': ['Core MSCI Europe', 'MSCI Europe'], 'EXSA.DE': ['STOXX Europe 600', 'Europe 600'], 'SXRT.DE': ['EURO STOXX 50', 'Core EURO STOXX 50'],
  'IS3N.DE': ['MSCI EM IMI', 'Core MSCI EM', 'Core MSCI EM IMI', 'Emerging Markets', 'Core MSCI Emerging Markets'], 'EUNM.DE': ['MSCI EM USD Acc', 'MSCI Emerging Markets', 'iShares MSCI EM'],
  'VFEM.DE': ['FTSE Emerging Markets', 'Vanguard FTSE Emerging'], 'IUSN.DE': ['MSCI World Small Cap', 'World Small Cap'], 'ZPRV.DE': ['US Small Cap Value', 'Small Cap Value'],
  'IS3Q.DE': ['MSCI World Quality', 'World Quality Factor', 'Edge MSCI World Quality'], 'ISPA.DE': ['Global Select Dividend', 'Select Dividend 100', 'STOXX Global Select Dividend'],
  'VGWD.DE': ['All-World High Dividend', 'High Dividend Yield', 'FTSE All-World High Dividend'], 'QDV5.DE': ['MSCI India'],
  'XDWT.DE': ['MSCI World Information Technology', 'MSCI World IT', 'World Information Technology'], 'QDVE.DE': ['S&P 500 Information Technology', 'S&P 500 IT Sector', 'S&P 500 IT'],
  'XAIX.DE': ['Artificial Intelligence & Big Data', 'Artificial Intelligence Big Data', 'AI & Big Data'], 'VVSM.DE': ['VanEck Semiconductor', 'Semiconductor UCITS'],
  'DFEN.DE': ['VanEck Defense', 'Defense UCITS', 'Defense ETF'], 'IQQH.DE': ['Global Clean Energy', 'Clean Energy'], 'URNU.DE': ['Uranium', 'Global X Uranium'],
  '4GLD.DE': ['Xetra-Gold', 'Xetra Gold'], 'XEON.DE': ['EUR Overnight', 'Overnight Rate', 'EUR Overnight Rate Swap'],
  RKLB: ['Rocket Lab'], CRWD: ['CrowdStrike', 'Crowdstrike Holdings'], SMCI: ['Super Micro', 'Supermicro'], HIMS: ['Hims & Hers', 'Hims'],
  TSM: ['Taiwan Semiconductor'], 'BRK-B': ['Berkshire'], 'VOW3.DE': ['Volkswagen', 'VW Vz'], 'P911.DE': ['Porsche AG'], 'PAH3.DE': ['Porsche Automobil', 'Porsche SE'],
  'DTE.DE': ['Telekom'], 'DBK.DE': ['Deutsche Bank'], 'DB1.DE': ['Deutsche Börse', 'Deutsche Boerse'], 'HEN3.DE': ['Henkel'], 'SHL.DE': ['Healthineers'],
  'ENR.DE': ['Siemens Energy'], 'SIE.DE': ['Siemens AG'], 'MTX.DE': ['MTU Aero', 'MTU'], 'R3NK.DE': ['RENK'], 'HAG.DE': ['Hensoldt'], 'HEI.DE': ['Heidelberg Materials', 'HeidelbergCement'],
  'BTC-USD': ['Bitcoin', 'BTC'], 'ETH-USD': ['Ethereum', 'ETH'], 'SOL-USD': ['Solana'], 'XRP-USD': ['XRP', 'Ripple'], 'DOGE-USD': ['Dogecoin'],
  NVO: ['Novo Nordisk', 'Novo-Nordisk'], NVDA: ['Nvidia Corp'], GOOGL: ['Alphabet A', 'Alphabet C', 'Alphabet', 'Google'], ASML: ['ASML'], MSTR: ['MicroStrategy', 'Strategy'], 'GC=F': ['Gold'], 'SI=F': ['Silber'],
};
const SKIP = new Set(['SAP', 'SPY', 'QQQ', 'EURUSD=X', 'BZ=F', '^GDAXI', '^GSPC', '^NDX', '^STOXX50E']);
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9&]+/g, ' ').trim();
const cleanName = n => n.replace(/\(.*?\)/g, '').replace(/\b(Inc|Corp|Corporation|AG|SE|N\.?V|plc|Holdings?|Group|Co|KGaA|Aktiengesellschaft|ETF|UCITS)\b\.?/gi, ' ').trim();

// Zuordnungen, die du im Prüf-Fenster von Hand gewählt hast, merkt sich die App fürs nächste Mal
export function learnAlias(label, sym) {
  const a = norm(label || ''); if (a.length < 3 || !sym) return;
  (state.stocks.scanAliases ||= {})[a] = sym;
}
export function aliasList() {
  const Q = state.stocks.quotes || {}, out = [];
  const held = new Set(Object.keys(state.stocks.holdings || {}));
  for (const [a, sym] of Object.entries(state.stocks.scanAliases || {})) out.push({ a, sym, learned: true });
  for (const u of universeNow()) {
    if (SKIP.has(u.sym)) continue;
    const names = [u.name, cleanName(u.name), Q[u.sym]?.longName && cleanName(Q[u.sym].longName), ...(EXTRA[u.sym] || [])];
    if (u.kind === 'US' || /\.DE$/.test(u.sym)) names.push(u.sym.replace(/\..*$/, ''));
    for (const n of new Set(names.filter(Boolean))) { const a = norm(n); if (a.length >= 3) out.push({ a, sym: u.sym, held: held.has(u.sym) }); }
  }
  return out.sort((x, y) => (y.learned ? 1 : 0) - (x.learned ? 1 : 0) || y.a.length - x.a.length);
}
// Kleine Lesefehler der Texterkennung verzeihen („Annle“ → Apple, „Rheinmetal1“ → Rheinmetall)
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
const fixOcr = t => t.replace(/([a-z])([01])(?=[a-z]|$)/g, (_, a, m) => a + (m === '0' ? 'o' : 'l')).replace(/([a-z])\|/g, '$1l');
export function matchSym(line, aliases = aliasList()) {
  const t = ` ${norm(line)} `;
  for (const { a, sym } of aliases) {
    if (t.includes(` ${a} `)) return sym;
  }
  // unscharf: gleich viele Wörter vergleichen, je nach Länge 1–2 Buchstaben Abweichung erlaubt
  const words = norm(fixOcr(line.toLowerCase())).split(' ').filter(Boolean);
  if (!words.length) return null;
  let best = null;
  for (const { a, sym, held } of aliases) {
    if (a.length < 5) continue;
    const n = a.split(' ').length;
    for (let k = 0; k + n <= words.length && k < 3; k++) {
      const w = words.slice(k, k + n).join(' ');
      // gleich lang mit gleichem Anfangs- und Endbuchstaben: 2 Fehler erlaubt (z. B. „Annle“), sonst 1 (ab 9 Zeichen 2)
      // Werte, die schon in deinem Depot sind, dürfen einen Lesefehler mehr haben
      const max = (a.length >= 9 || (w.length === a.length && w[0] === a[0] && w.at(-1) === a.at(-1)) ? 2 : 1) + (held && a.length >= 6 ? 1 : 0);
      const d = lev(w, a, max);
      if (d <= max && (!best || d < best.d)) best = { d, sym };
    }
    if (best?.d === 0) break;
  }
  return best?.sym || null;
}
const num = s => parseFloat(s.replace(/\s/g, '').replace(/\./g, '').replace(',', '.').replace(/[−–]/, '-'));
// Geldbetrag: das letzte Trennzeichen vor genau 2 Ziffern ist das Komma (auch wenn es als Punkt gelesen wurde)
const mnum = s => { const t = s.replace(/\s/g, '').replace(/[−–]/, '-'), m = t.match(/^(.*?)[.,](\d{2})$/); return m ? parseFloat(m[1].replace(/[.,]/g, '') + '.' + m[2]) : num(t); };
// Euro-Betrag; verzeiht typische Lesefehler: Punkt statt Komma („1.643.65 €“), € als „E“ oder „C“ gelesen
// Das Zeichen davor gehört mit zum Treffer (kein Lookbehind wegen älterer iPhones), der Betrag steht in Gruppe 1
const MONEY = /(?:^|[^\d.,])([+\-−–]?\s?(?:\d{1,3}(?:[.\s]\d{3})+|\d+)[,.]\d{2})\s*(?=€|EUR|[EC](?:\s|$))/g;
const noMoney = t => { for (;;) { const n = t.replace(new RegExp(MONEY.source + '(?:€|EUR|[EC])'), (m, sum) => m.slice(0, m.indexOf(sum))); if (n === t) return t; t = n; } };
const MONEY_RE = () => new RegExp(MONEY.source);
const PCT = /([+\-−–]?\s?\d{1,4}(?:\.\d{3})*,\d{1,2})\s*%/;
const QTY = /(\d+(?:[.,]\d+)?)\s*(?:Stk\.?|Stck\.?|5tk\.?|Sik\.?|Stück|Stiick|Anteile|Aktien|x\b)/i;
const NOISE = /^(depot|portfolio|gesamt|investiert|bargeld|verfugbar|verfügbar|rendite|seit kauf|heute|tag|woche|monat|jahr|max|sparplan|sparplane|watchlist|aktien|etfs?|kryptos?|derivate|positionen|sortieren|wert|gewinn|performance|ubersicht|übersicht)$/i;

// Prozent reparieren: „+4803%“ → 48,03; Vorzeichen aus der Farbe, wenn das Minus nicht erkannt wurde
function pctOf(seg) {
  const m = seg.text.match(PCT) || seg.text.match(/([+\-−–]?\s?\d{3,5})\s*%/);
  if (!m) return null;
  let v = /,/.test(m[1]) ? num(m[1]) : num(m[1]) / 100;
  if (seg.tone < 0 && v > 0) v = -v;
  if (seg.tone > 0 && v < 0) v = -v;
  return v;
}

// Mit Positionen der Textstücke: Name links, Wert/Prozent rechts auf gleicher Höhe
export function parseLayout({ segs, width }, aliases = aliasList()) {
  const isMoney = t => new RegExp(MONEY.source).test(t);
  const isPct = t => PCT.test(t) || /\d{3,5}\s*%/.test(t);
  // Pfeile vor Gewinnbeträgen (▲/▼ bei Trade Republic) liest die Texterkennung oft als „4“, „A“ oder „v“: weg damit
  segs = segs.map(x => {
    if (!x.tone && !/^[▲▼△▽]/.test(x.text)) return x;
    const t = x.text.replace(/^\s*(?:[▲▼△▽]|4(?=\s+\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:€|EUR|[EC]\b))|[AaVvYy](?=\s*\d{1,3}(?:\.\d{3})*,\d{2}\s*(?:€|EUR|[EC]\b)))\s*/, '');
    return t === x.text ? x : { ...x, text: t };
  });
  const sorted = [...segs].sort((a, b) => a.y0 - b.y0);
  const left = [], right = [];
  for (const sg of sorted) {
    const letters = sg.text.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length;
    if (sg.x0 < width * 0.45 && letters >= 2 && !isMoney(sg.text) && !isPct(sg.text)) left.push(sg); else right.push(sg);
  }
  // typische Schrifthöhe (runde Logos, die mit dem Namen verschmelzen, machen einzelne Stücke viel höher)
  const hs = segs.map(x => x.y1 - x.y0).sort((x, y) => x - y), H = hs[hs.length >> 1] || 40;
  const cyOf = x => (x.y0 + x.y1) / 2;
  // Logo-Spalte: Text deutlich links der Namen (z. B. „Iphabet“ aus dem Alphabet-Logo) zählt nicht als Name,
  // wenn auf gleicher Höhe ein richtiger Name steht
  const xs = left.filter(x => x.text.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length >= 4).map(x => Math.round(x.x0 / 8));
  const modeX = xs.length >= 3 ? 8 * xs.sort((a, b) => xs.filter(v => Math.abs(v - b) <= 1).length - xs.filter(v => Math.abs(v - a) <= 1).length)[0] : null;
  if (modeX != null) {
    const main = left.filter(x => Math.abs(x.x0 - modeX) <= H);
    for (let i = left.length - 1; i >= 0; i--) {
      const x = left[i];
      if (x.x0 < modeX - H * 1.2 && main.some(m => Math.abs(cyOf(m) - cyOf(x)) < H * 2)) left.splice(i, 1);
    }
  }
  // Logo-Reste vor dem Namen entfernen („CO Allianz“, „@ Apple“)
  const tidy = t => t.replace(/^(?:[^A-Za-zÄÖÜäöü(]+|[A-Za-z]{1,2}\s+(?=[A-Za-zÄÖÜ][\wÄÖÜäöü-]{2,}))+/, '').trim();
  const symOf = t => matchSym(t, aliases) || matchSym(tidy(t), aliases);
  // mehrzeilige Namen zusammenfassen (z. B. „Core MSCI World USD“ / „(Acc)“)
  const names = [];
  for (const sg of left) {
    const prev = names[names.length - 1];
    const gap = prev ? sg.y0 - prev.y1 : Infinity;
    // liegt ein ganzer Euro-Betrag in der Lücke, beginnt eine neue Position
    const between = prev && right.some(r => isMoney(r.text) && r.y0 >= prev.y1 - H * 0.2 && r.y1 <= sg.y0 + H * 0.2);
    if (prev && !QTY.test(sg.text) && gap < H * 0.6 && Math.abs(sg.x0 - prev.x0) < H * 1.5 && !between && !NOISE.test(norm(prev.text))) {
      const text = prev.text + ' ' + sg.text, sym = symOf(text);
      prev.text = text; prev.y1 = sg.y1; prev.sym = sym || prev.sym; continue;
    }
    if (prev && QTY.test(sg.text) && gap < H * 1.2) { prev.qtyText = sg.text; continue; }
    names.push({ ...sg, sym: symOf(sg.text) });
  }
  const anchors = names.filter(n => !NOISE.test(norm(tidy(n.text))));
  // Jede Zahl rechts gehört zum nächstgelegenen Namen (höchstens gut zwei Zeilen entfernt)
  const near = anchors.map(() => []);
  for (const r of right) {
    if (!isMoney(r.text) && !isPct(r.text) && !QTY.test(r.text)) continue;
    let best = -1, bd = Infinity;
    anchors.forEach((a, k) => { const d = Math.abs(cyOf(r) - cyOf(a)); if (d < bd) { bd = d; best = k; } });
    const a = anchors[best];
    if (a && bd <= Math.max(H * 2.2, (a.y1 - a.y0) * 0.6 + H)) near[best].push(r);
  }
  const items = [];
  anchors.forEach((a, k) => {
    const nr = near[k].sort((x, y) => x.y0 - y.y0);
    // Wert = Euro-Betrag ohne Vorzeichen/Farbe; ein Betrag mit +/− oder grün/rot ist der Gewinn (Ansicht „Rendite in €“)
    const monies = nr.filter(r => isMoney(r.text) && !isPct(r.text));
    const signed = r => /^[+\-−–]/.test(r.text.trim()) || r.tone !== 0;
    const money = monies.find(r => !signed(r)) || monies[0], gainSeg = monies.find(r => r !== money && signed(r));
    const pct = nr.find(r => isPct(r.text));
    const qm = (a.qtyText || a.text).match(QTY) || nr.map(r => r.text.match(QTY)).find(Boolean);
    const it = { sym: a.sym, label: tidy(a.text) || a.text, value: money ? Math.abs(mnum([...money.text.matchAll(MONEY)][0][1])) : null, pct: pct ? pctOf(pct) : null, qty: qm ? num(qm[1]) : null, y0: a.y0 };
    if (it.pct == null && gainSeg && it.value) {
      let g = mnum([...gainSeg.text.matchAll(MONEY)][0][1]);
      if (gainSeg.tone === -1 && g > 0) g = -g;
      if (it.value - g > 0) { it.gain = g; it.pct = Math.round(g / (it.value - g) * 10000) / 100; it.pctFromGain = true; }
    }
    if (it.value != null || it.qty != null) items.push(it);
  });
  // Gesamtwert: größte Euro-Zahl oberhalb der ersten Position
  const firstY = items.length ? Math.min(...items.map(i => i.y0)) : Infinity;
  items.forEach(i => delete i.y0);
  const head = right.filter(r => r.y1 < firstY && isMoney(r.text)).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0))[0];
  return { total: head ? mnum([...head.text.matchAll(MONEY)][0][1]) : null, items };
}

// Liefert { total, items: [{ sym, label, value, pct, qty }] }
export function parseDepot(input, aliases = aliasList()) {
  if (input?.segs?.length) { const r = parseLayout(input, aliases); if (r.items.length) return r; }
  const text = typeof input === 'string' ? input : input?.text || '';
  const lines = text.split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const items = []; let cur = null, total = null, pending = null;
  for (const line of lines) {
    const sym = matchSym(line, aliases);
    const monies = [...line.matchAll(MONEY)].map(m => mnum(m[1]));
    const pm = line.match(PCT), qm = line.match(QTY);
    const letters = line.replace(/[^A-Za-zÄÖÜäöüß]/g, '');
    if (sym) {
      const dup = items.find(i => i.sym === sym && i.value == null);
      cur = dup || { sym, label: noMoney(line).replace(PCT, '').replace(/[+\-−–]?\d[\d.,]*\s*(Stk\.?|Stück)?/g, '').trim(), value: null, pct: null, qty: null };
      if (!dup) items.push(cur);
      pending = null;
    } else if (!cur && monies.length && total == null && !pm) {
      total = monies[0]; continue;
    } else if (letters.length >= 3 && !monies.length && !pm && !qm && !NOISE.test(norm(line))) {
      pending = line; // vielleicht ein Name, den wir nicht kennen
      if (cur && cur.value != null) cur = null;
      continue;
    }
    if (!sym && monies.length && (!cur || cur.value != null) && pending) {
      cur = { sym: null, label: pending, value: null, pct: null, qty: null }; items.push(cur); pending = null;
    }
    if (!cur) continue;
    if (monies.length && cur.value == null) cur.value = Math.abs(monies[0]);
    if (pm && cur.pct == null) cur.pct = num(pm[1]);
    if (qm && cur.qty == null) cur.qty = num(qm[1]);
  }
  return { total, items: items.filter(i => i.value != null || i.qty != null) };
}

// Ergebnisse mehrerer Screenshots zusammenführen (doppelte Positionen aus der Überlappung fallen weg)
export function mergeParsed(list) {
  const out = { total: null, items: [] }, seen = new Set();
  for (const p of list) {
    if (out.total == null && p?.total != null) out.total = p.total;
    for (const it of p?.items || []) {
      const k = it.sym || norm(it.label || '');
      if (seen.has(k)) continue;
      seen.add(k); out.items.push(it);
    }
  }
  return out;
}

// Sind die Prozente im Bild die heutige Veränderung statt „seit Kauf“? Dann passen sie fast genau zu den Tageskursen.
export function guessPctMode(parsed) {
  const Q = state.stocks.quotes || {};
  const xs = parsed.items.filter(i => i.sym && i.pct != null && !i.pctFromGain && Q[i.sym]?.pct != null);
  if (xs.length < 2) return 'buy';
  const close = xs.filter(i => Math.abs(i.pct - Q[i.sym].pct) < 0.6).length;
  const big = xs.filter(i => Math.abs(i.pct) > 12).length;
  return close >= Math.max(2, xs.length * 0.6) && big <= xs.length * 0.2 ? 'day' : 'buy';
}

// Stückzahl und Kaufkurs aus Wert (€) und Prozent berechnen
export function toPositions(parsed, { pctMeans = 'buy' } = {}) {
  const Q = state.stocks.quotes || {}, H = state.stocks.holdings || {};
  // Unbekannte Zeile, deren Wert fast genau zu einer Position in deinem Depot passt: die ist es vermutlich
  const taken = new Set(parsed.items.map(i => i.sym).filter(Boolean));
  const guess = it => {
    if (it.sym || !it.value) return null;
    const c = Object.entries(H).filter(([sym, h]) => h.qty > 0 && !taken.has(sym) && Q[sym]).map(([sym, h]) => {
      const v = toEur(Q[sym].price * h.qty, quoteCur(sym)); return { sym, d: v ? Math.abs(v - it.value) / it.value : 1 };
    }).filter(x => x.d < 0.03).sort((a, b) => a.d - b.d);
    return c.length === 1 || (c.length > 1 && c[1].d > c[0].d * 3) ? c[0].sym : null;
  };
  return parsed.items.map(it0 => {
    const g = guess(it0); if (g) taken.add(g);
    const it = g ? { ...it0, sym: g, guess: true } : it0;
    const q = it.sym ? Q[it.sym] : null, cur = it.sym ? quoteCur(it.sym) : 'EUR';
    const pxEur = q ? (toEur(q.price, cur) ?? null) : null;
    let qty = it.qty ?? (pxEur && it.value ? it.value / pxEur : null);
    if (qty != null) { const r = Math.round(qty); qty = r > 0 && Math.abs(qty - r) <= qty * 0.004 ? r : qty >= 1 ? Math.round(qty * 10000) / 10000 : Math.round(qty * 1e6) / 1e6; }
    let buy = q ? q.price : null;
    const sinceBuy = it.pct != null && (pctMeans === 'buy' || it.pctFromGain) && it.pct > -99;
    if (q && sinceBuy) buy = q.price / (1 + it.pct / 100);
    // Stückzahl steht im Bild: Kaufkurs direkt aus investiertem Betrag ÷ Stück (unabhängig vom aktuellen Kurs)
    const perUnit = q ? toEur(1, cur) : null;
    if (it.qty && it.value && perUnit && (it.gain != null || sinceBuy)) {
      const invested = it.gain != null ? it.value - it.gain : it.value / (1 + it.pct / 100);
      buy = invested / it.qty / perUnit;
    }
    return { ...it, qty, buy: buy != null ? roundPx(buy) : null, cur };
  });
}
