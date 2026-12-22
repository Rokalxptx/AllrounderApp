// Sudoku: Rätsel erzeugen, logisch lösen und Tipps mit Begründung.
// Ein Rätsel gilt nur, wenn der Löser unten es ohne Raten schafft. Damit ist die Lösung auch immer eindeutig.
const ALL = 0x1ff;
const bits = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const digit = m => 32 - Math.clz32(m); // Maske mit einem Bit → Ziffer 1–9

export const rowOf = i => Math.floor(i / 9);
export const colOf = i => i % 9;
export const boxOf = i => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
// 27 Einheiten: 9 Zeilen, 9 Spalten, 9 Blöcke
const UNITS = [rowOf, colOf, boxOf].flatMap(of => Array.from({ length: 9 }, (_, u) => Array.from({ length: 81 }, (_, i) => i).filter(i => of(i) === u)));
export const PEERS = Array.from({ length: 81 }, (_, i) => [...new Set(UNITS.filter(u => u.includes(i)).flat())].filter(j => j !== i));

function candidates(g) {
  const c = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if (!g[i]) { let m = ALL; for (const j of PEERS[i]) if (g[j]) m &= ~(1 << (g[j] - 1)); c[i] = m; }
  return c;
}
// Nächster Schritt, der ohne Raten sicher ist: { i, v, unit } (unit = Einheit, in der die Ziffer nur hier passt)
function nextSingle(g, c) {
  for (let u = 0; u < 27; u++) for (let v = 1; v <= 9; v++) {
    const b = 1 << (v - 1); let at = -1, n = 0;
    for (const i of UNITS[u]) if (c[i] & b) { at = i; if (++n > 1) break; }
    if (n === 1) return { i: at, v, unit: u };
  }
  for (let i = 0; i < 81; i++) if (c[i] && bits(c[i]) === 1) return { i, v: digit(c[i]), unit: -1 };
  return null;
}
// Schwerere Schritte: Kandidaten streichen (Block-Linie und nackte Paare). true, wenn etwas gestrichen wurde
function eliminate(c) {
  let hit = false;
  const drop = (i, m) => { if (c[i] & m) { c[i] &= ~m; hit = true; } };
  for (let u = 0; u < 27; u++) for (let v = 0; v < 9; v++) {
    const at = UNITS[u].filter(i => c[i] & (1 << v));
    if (at.length < 2 || at.length > 3) continue;
    for (let w = 0; w < 27; w++) if (w !== u && at.every(i => UNITS[w].includes(i))) for (const i of UNITS[w]) if (!at.includes(i)) drop(i, 1 << v);
  }
  for (const U of UNITS) for (let a = 0; a < 9; a++) {
    const m = c[U[a]]; if (bits(m) !== 2) continue;
    for (let b = a + 1; b < 9; b++) if (c[U[b]] === m) for (const i of U) if (i !== U[a] && i !== U[b]) drop(i, m);
  }
  return hit;
}
// Löst logisch. level 1: nur sichere Einzelschritte, level 2: auch Streichen. null, wenn das nicht reicht
export function solve(grid, level = 2) {
  const g = grid.slice(), c = candidates(g);
  let left = c.filter((m, i) => !g[i]).length;
  while (left) {
    const s = nextSingle(g, c);
    if (!s) { if (level > 1 && eliminate(c)) continue; return null; }
    g[s.i] = s.v; c[s.i] = 0; left--;
    for (const j of PEERS[s.i]) c[j] &= ~(1 << (s.v - 1));
  }
  return g;
}

export const LEVELS = ['Leicht', 'Mittel', 'Schwer'];
const CLUES = [40, 32, 25]; // so viele Zahlen bleiben mindestens stehen
export function generate(level, rnd = Math.random) {
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Gültiges volles Gitter: Grundmuster mit vertauschten Ziffern, Zeilen und Spalten
  const lines = () => shuffle([0, 1, 2]).flatMap(b => shuffle([0, 1, 2]).map(x => b * 3 + x));
  let best = null;
  for (let t = 0; t < 12; t++) {
    const d = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]), R = lines(), C = lines(), flip = rnd() < .5;
    const sol = Array.from({ length: 81 }, (_, i) => { const r = R[rowOf(i)], c = C[colOf(i)], [a, b] = flip ? [c, r] : [r, c]; return d[(a * 3 + Math.floor(a / 3) + b) % 9]; });
    const puz = sol.slice(); let n = 81;
    for (const i of shuffle([...sol.keys()])) {
      if (n <= CLUES[level - 1]) break;
      const v = puz[i]; puz[i] = 0;
      if (solve(puz, level > 2 ? 2 : 1)) n--; else puz[i] = v;
    }
    best = { puz, sol };
    // „Schwer“ soll wirklich mehr verlangen als Einzelschritte
    if (level < 3 || !solve(puz, 1)) break;
  }
  return best;
}

const UNIT_NAME = u => (u < 9 ? `Zeile ${u + 1}` : u < 18 ? `Spalte ${u - 8}` : 'diesem Block');
// Tipp mit Begründung für den aktuellen Stand (nur richtige Zahlen im Gitter)
export function hint(grid, sol) {
  const c = candidates(grid);
  let s = nextSingle(grid, c), more = false;
  while (!s && eliminate(c)) { more = true; s = nextSingle(grid, c); }
  if (!s) { const i = grid.indexOf(0); return i < 0 ? null : { i, v: sol[i], why: `Hier kommt die ${sol[i]} hin.` }; }
  const why = s.unit < 0 ? `Hier passt nur noch die ${s.v}.` : `In ${UNIT_NAME(s.unit)} passt die ${s.v} nur hier.`;
  return { i: s.i, v: s.v, why: more ? `${why} Dafür musst du erst andere Zahlen ausschließen.` : why };
}
