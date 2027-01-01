// Einmalig: Flaggen (flag-icons, MIT) nach flags/ kopieren und js/data/flags.js mit Kontinent + Farben erzeugen.
// Aufruf: node scripts/build-flags.mjs <pfad zu node_modules/flag-icons>   (braucht Playwright, um die Flaggen zu zeichnen)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = process.argv[2] + '/flags/4x3/';
const C = {
  EU: 'AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA',
  AS: 'AF AM AZ BH BD BT BN KH CN GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
  AF: 'DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW',
  NA: 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US',
  SA: 'AR BO BR CL CO EC GY PY PE SR UY VE',
  OC: 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU',
};
const T = {
  EU: 'FO GI GG JE IM AX GB-ENG GB-SCT GB-WLS',
  NA: 'GL PR VI VG AI BM KY TC MS AW CW SX GP MQ MF BL PM',
  SA: 'FK GF',
  AS: 'HK MO',
  AF: 'RE YT EH SH',
  OC: 'AS GU MP NC PF CK NU TK WF NF PN',
};
// Grundfarben einer Flagge (für „schwere“ Antworten mit ähnlichen Flaggen)
const BUCKETS = ['rot', 'weiß', 'blau', 'grün', 'gelb', 'schwarz', 'orange', 'hellblau'];
function bucket(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
  if (l > 0.88) return 1; if (l < 0.15) return 5; if (s < 0.2) return l > 0.5 ? 1 : 5;
  let hue = 0; const d = mx - mn;
  hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hue = (hue * 60 + 360) % 360;
  if (hue < 18 || hue >= 330) return 0; if (hue < 40) return 6; if (hue < 70) return 4; if (hue < 170) return 3; if (hue < 205) return 7; if (hue < 270) return 2; return 0;
}
// Unter „sh“ liegt in flag-icons nur die britische Flagge, die eigene von St. Helena heißt „sh-hl“ (siehe FILE in js/views/flags.js)
const FILE = { SH: 'sh-hl' };
mkdirSync('flags', { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage();
const pixels = svg => page.evaluate(async src => {
  const i = new Image(); i.src = src; await i.decode();
  const c = document.createElement('canvas'); c.width = 160; c.height = 120;
  const x = c.getContext('2d'); x.drawImage(i, 0, 0, 160, 120); return [...x.getImageData(0, 0, 160, 120).data];
}, 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
const out = [];
for (const [terr, set] of [[0, C], [1, T]]) for (const [cont, list] of Object.entries(set)) for (const code of list.split(' ')) {
  const f = FILE[code] || code.toLowerCase(), svg = readFileSync(src + f + '.svg', 'utf8');
  // Farben zählen nach sichtbarer Fläche, ab 1,5 % der Flagge
  const cnt = new Map(), px = await pixels(svg); let n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { n++; const k = bucket(px[i], px[i + 1], px[i + 2]); cnt.set(k, (cnt.get(k) || 0) + 1); }
  let mask = 0; for (const [k, v] of cnt) if (v / n >= 0.015) mask |= 1 << k;
  copyFileSync(src + f + '.svg', 'flags/' + f + '.svg');
  out.push([code, cont, terr, mask]);
}
await browser.close();
copyFileSync(process.argv[2] + '/LICENSE', 'flags/LICENSE');
writeFileSync('js/data/flags.js', `// Länder und Gebiete für das Flaggen-Quiz (erzeugt von scripts/build-flags.mjs)
// [Code, Kontinent, Gebiet (1) oder Staat (0), Farben als Bitmaske: ${BUCKETS.join(', ')}]
export const FLAGS = ${JSON.stringify(out)};
export const COLORS = ${JSON.stringify(BUCKETS)};
`);
console.log(out.length, 'Flaggen', out.filter(x => !x[2]).length, 'Staaten');
