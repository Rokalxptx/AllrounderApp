// Einmalig: Flaggen (flag-icons, MIT) nach flags/ kopieren und js/data/flags.js mit Kontinent + Farben erzeugen.
// Aufruf: node scripts/build-flags.mjs <pfad zu node_modules/flag-icons>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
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
function bucket(hex) {
  let h = hex.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
  if (l > 0.88) return 1; if (l < 0.15) return 5; if (s < 0.2) return l > 0.5 ? 1 : 5;
  let hue = 0; const d = mx - mn;
  hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hue = (hue * 60 + 360) % 360;
  if (hue < 18 || hue >= 330) return 0; if (hue < 40) return 6; if (hue < 70) return 4; if (hue < 170) return 3; if (hue < 205) return 7; if (hue < 270) return 2; return 0;
}
mkdirSync('flags', { recursive: true });
const out = [];
for (const [terr, set] of [[0, C], [1, T]]) for (const [cont, list] of Object.entries(set)) for (const code of list.split(' ')) {
  const f = code.toLowerCase(), svg = readFileSync(src + f + '.svg', 'utf8');
  // Farbanteile grob über die Häufigkeit der fill-Angaben gewichtet; nur deutliche Farben zählen
  const cnt = new Map();
  for (const m of svg.matchAll(/fill(?:=|:)\s*"?(#[0-9a-fA-F]{3,6})\b/g)) { const k = bucket(m[1]); cnt.set(k, (cnt.get(k) || 0) + 1); }
  let mask = 0; for (const [k] of [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 4)) mask |= 1 << k;
  copyFileSync(src + f + '.svg', 'flags/' + f + '.svg');
  out.push([code, cont, terr, mask]);
}
copyFileSync(process.argv[2] + '/LICENSE', 'flags/LICENSE');
writeFileSync('js/data/flags.js', `// Länder und Gebiete für das Flaggen-Quiz (erzeugt von scripts/build-flags.mjs)
// [Code, Kontinent, Gebiet (1) oder Staat (0), Farben als Bitmaske: ${BUCKETS.join(', ')}]
export const FLAGS = ${JSON.stringify(out)};
export const COLORS = ${JSON.stringify(BUCKETS)};
`);
console.log(out.length, 'Flaggen', out.filter(x => !x[2]).length, 'Staaten');
