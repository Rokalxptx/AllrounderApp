// 2048: reine Spiellogik. Kacheln: { id, v, p } mit p = Feld 0–15 (Zeile × 4 + Spalte)
export const SIZE = 4;
const VEC = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };

const lineOf = (dir, k) => Array.from({ length: SIZE }, (_, i) => {
  const [dr, dc] = VEC[dir], j = dr + dc < 0 ? i : SIZE - 1 - i; // von der Zielkante aus gezählt
  return dr ? j * SIZE + k : k * SIZE + j;
});
// Schiebt alle Kacheln. gone = verschmolzene Kacheln (rutschen noch mit und verschwinden dann)
export function slide(tiles, dir) {
  const at = new Map(tiles.map(t => [t.p, t])), out = [], gone = [];
  let moved = false, gain = 0;
  for (let k = 0; k < SIZE; k++) {
    const cells = lineOf(dir, k); let n = 0, last = null;
    for (const p of cells) {
      const t = at.get(p); if (!t) continue;
      if (last && !last.merged && last.v === t.v) {
        last.v *= 2; last.merged = true; gain += last.v; moved = true;
        gone.push({ ...t, p: last.p }); continue;
      }
      last = { id: t.id, v: t.v, p: cells[n++] }; if (last.p !== p) moved = true;
      out.push(last);
    }
  }
  return { tiles: out, gone, moved, gain };
}
export function spawn(tiles, id, rnd = Math.random) {
  const used = new Set(tiles.map(t => t.p)), free = [];
  for (let p = 0; p < SIZE * SIZE; p++) if (!used.has(p)) free.push(p);
  return free.length ? { id, v: rnd() < .9 ? 2 : 4, p: free[Math.floor(rnd() * free.length)] } : null;
}
export const stuck = tiles => tiles.length === SIZE * SIZE && Object.keys(VEC).every(d => !slide(tiles, d).moved);
