// Erzeugt img/patterns/topo.svg: Höhenlinien, die an allen vier Rändern nahtlos weiterlaufen.
// Aufruf: node scripts/build-topo.mjs
import { writeFileSync } from 'node:fs';
const S = 1000, N = 125, H = S / N, LEVELS = 13;
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Nur ganze Schwingungen pro Kachel: Das Höhenfeld ist damit periodisch
const waves = [];
for (let a = -3; a <= 3; a++) for (let b = 0; b <= 3; b++) {
  const r = Math.hypot(a, b); if (!r || r > 3.2 || (b === 0 && a < 0)) continue;
  waves.push([a, b, rnd() * 2 * Math.PI, (0.6 + rnd() * 0.8) / r ** 1.35]);
}
const field = (i, j) => waves.reduce((s, [a, b, p, w]) => s + w * Math.sin(2 * Math.PI * (a * i + b * j) / N + p), 0);
const Z = Array.from({ length: N + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => field(i % N, j % N)));
const flat = Z.flat(), lo = Math.min(...flat), hi = Math.max(...flat);
const r1 = v => +v.toFixed(1);

const paths = [];
for (let l = 1; l <= LEVELS; l++) {
  const z = lo + (hi - lo) * l / (LEVELS + 1);
  // Marching Squares: Kanten-Schnittpunkte je Gitterzelle verbinden
  const pt = {}, link = {};
  const add = (a, b) => { (link[a] ||= []).push(b); (link[b] ||= []).push(a); };
  const cut = (i, j, di, dj) => {
    const a = Z[j][i], b = Z[j + dj][i + di];
    if ((a > z) === (b > z)) return null;
    const t = (z - a) / (b - a), k = `${i},${j},${di}`;
    pt[k] = [r1((i + di * t) * H), r1((j + dj * t) * H)];
    return k;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const e = [cut(i, j, 1, 0), cut(i + 1, j, 0, 1), cut(i, j + 1, 1, 0), cut(i, j, 0, 1)].filter(Boolean);
    if (e.length === 2) add(e[0], e[1]);
    else if (e.length === 4) {
      const mid = (Z[j][i] + Z[j][i + 1] + Z[j + 1][i] + Z[j + 1][i + 1]) / 4 > z;
      if (mid === (Z[j][i] > z)) { add(e[0], e[1]); add(e[2], e[3]); } else { add(e[0], e[3]); add(e[1], e[2]); }
    }
  }
  const used = new Set();
  const walk = start => {
    const line = [start]; used.add(start);
    for (let cur = start; ;) { const n = link[cur].find(x => !used.has(x)); if (!n) break; used.add(n); line.push(n); cur = n; }
    return line;
  };
  // zuerst offene Linien (enden am Kachelrand), dann geschlossene Ringe
  const ends = Object.keys(link).filter(k => link[k].length === 1);
  for (const k of [...ends, ...Object.keys(link)]) {
    if (used.has(k)) continue;
    const line = walk(k), ring = link[k].length === 2;
    const p = line.map(x => pt[x]).filter((_, i, a) => i % 2 === 0 || i === a.length - 1);
    // weiche Kurve durch die Mittelpunkte
    let d = `M${p[0]}`;
    for (let i = 1; i < p.length - 1; i++) d += `Q${p[i]} ${r1((p[i][0] + p[i + 1][0]) / 2)},${r1((p[i][1] + p[i + 1][1]) / 2)}`;
    paths.push(d + `L${p[p.length - 1]}${ring ? 'Z' : ''}`);
  }
}
writeFileSync(new URL('../img/patterns/topo.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}"><path d="${paths.join('')}" fill="none" stroke="#000" stroke-width="1.6"/></svg>`);
