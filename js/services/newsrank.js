// Schlagzeilen zu Aktien einordnen: automatisch erzeugter Füllstoff raus, echte Ereignisse erkennen (feste Regeln, keine KI)
const NOISE = [
  /-Aktie bei [\d.,]+ (Euro|Dollar|EUR|USD)/i, /Aktie News:/i, /So viel (Gewinn|Verlust) h[äa]tte|h[äa]tte eine? (Investition|Investment)/i,
  /\d+-Tage-Linie/i, /\bCFDs?\b|Live-Kurs/i, /Market (Forecast|Size|Report|Analysis|to (Grow|Reach))|\bProfiling\b/i,
  /\| Analyse$/i, /zuschlagen\?|Schn[äa]ppchen|Gelegenheit zum Einstieg/i, /Own More Than|What Just Happened|Should You (Buy|Sell)|Better Buy|Stocks? to Buy/i,
  /^[^:]{2,40} Aktie$/i, /BOTSI|\bWarum ich\b/i,
];
export const isNoise = h => NOISE.some(re => re.test(h || ''));

// Reihenfolge = Gewicht: das erste passende Ereignis zählt
const EVENTS = [
  ['Gewinnwarnung', 10, /Gewinnwarnung|profit warning/i],
  ['Prognose', 9, /(senkt|kappt|hebt|erh[öo]ht|kassiert|best[äa]tigt)\b.{0,40}\b(Prognose|Ausblick)|(Prognose|Ausblick)\b.{0,25}(gesenkt|angehoben|erh[öo]ht|kassiert)|(raises|cuts|lowers|slashes|boosts)\b.{0,40}\b(guidance|outlook|forecast)/i],
  ['Übernahme', 9, /Übernahme(?!kandidat)|\bFusion\b|\bacqui(re|res|red|sition)\b|agrees to buy|to buy .{2,40} for \$|\bmerger\b/i],
  ['Aktiensplit', 8, /Aktiensplit|stock split/i],
  ['Quartalszahlen', 8, /Quartalszahlen|Quartalsbericht|(quarterly|Q[1-4]) (results|earnings|revenue)|earnings (beat|miss|top)|\b(earnings|profit|revenue|EPS)\b.{0,30}\b(beats?|misses|tops)\b|(beats?|misses|tops)\b.{0,20}\b(earnings|profit|revenue|EPS)\b/i],
  ['Recht', 7, /\bKlage|\bKl[äa]ger|verklagt|Kartell|\bErmittlung|Rekordstrafe|Milliardenstrafe|\blawsuit|\bsue[sd]\b|antitrust|\bfined\b/i],
  ['Rückruf', 7, /\bR[üu]ckruf(?!service)|\brecall(s|ed)?\b/i],
  ['Politik', 7, /Exportkontroll|Exportverbot|Exportgesetz|Strafz[öo]lle|\bZ[öo]lle\b|export (ban|controls|curbs)|\btariffs?\b/i],
  ['Abstufung', 7, /stuft\b.{0,60}\b(runter|herunter|ab|herab)\b|Abstufung|Herabstufung|\bdowngrade[sd]?\b/i],
  ['Hochstufung', 6, /stuft\b.{0,60}\b(hoch|herauf)\b|Hochstufung|\bupgrade[sd]? (to|by|at)\b/i],
  ['Führung', 6, /\b(CEO|Chef|Vorstandschef|Finanzchef|CFO)\b.{0,40}\b(tritt|geht|verl[äa]sst|zur[üu]ck|steps down|resigns|departs)|\b(steps down|resigns) as (CEO|CFO)|neue[rn]? (CEO|Vorstandschef|Finanzchef)/i],
  ['Dividende', 6, /Dividende\b.{0,30}(erh[öo]ht|gek[üu]rzt|gestrichen|angehoben)|(erh[öo]ht|k[üu]rzt|streicht)\b.{0,20}Dividende|(raises|cuts|suspends) (its )?dividend/i],
  ['Rückkauf', 5, /Aktienr[üu]ckkauf|share (buyback|repurchase)/i],
  ['Auftrag', 5, /Gro[ßs]+auftrag|Milliardenauftrag|Milliarden-Auftrag|wins .{0,30}contract/i],
];
// ganzes Wort, damit „Meta“ nicht in „Metall“ gefunden wird
// (ohne „Lookbehind“ (?<!…), das ältere iPhones vor iOS 16.4 nicht kennen: dort startete die App sonst gar nicht)
const reMemo = new Map();
const wordRe = n => { if (!reMemo.has(n)) reMemo.set(n, new RegExp(`(?:^|[^\\p{L}\\d])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'iu')); return reMemo.get(n); };
// { label, w } oder null. Fragen („Kommt die Übernahme?“) sind Meinung oder Spekulation und zählen nicht.
export function newsEvent(headline, names = []) {
  const h = String(headline || '').trim();
  if (!h || h.includes('?') || isNoise(h)) return null;
  // die Firma muss vorn stehen, sonst ist sie meist nur am Rande erwähnt
  if (names.length && !names.some(n => { const i = h.search(wordRe(n)); return i >= 0 && i <= 32; })) return null;
  const e = EVENTS.find(([, , re]) => re.test(h));
  return e ? { label: e[0], w: e[1] } : null;
}
