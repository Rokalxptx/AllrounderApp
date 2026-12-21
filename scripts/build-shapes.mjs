import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const topo = require('./node_modules/world-atlas/countries-50m.json');
const tc = require('topojson-client'), ts = require('topojson-simplify'), d3 = require('d3-geo'), iso = require('i18n-iso-countries');
const { FLAGS } = await import('/home/user/allrounderapp/js/data/flags.js');
const want = new Set(FLAGS.filter(f => !f[2]).map(f => f[0]));
const pre = ts.presimplify(topo);
const outAll = [];
for (const q of [0.3, 0.75, 1]) {
const t = q < 1 ? ts.simplify(pre, ts.quantile(pre, q)) : topo;
const feats = tc.feature(t, t.objects.countries).features;
const out = {}; outAll.push(out);
for (const f of feats) {
  let a2 = f.id ? iso.numericToAlpha2(f.id) : f.properties.name === 'Kosovo' ? 'XK' : null;
  if (!a2 || !want.has(a2) || out[a2]) continue;
  let polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const area = p => d3.geoArea({ type: 'Polygon', coordinates: p });
  polys = polys.filter(p => area(p) < 2 * Math.PI); // kaputte Ringe weg
  const main = polys.reduce((m, p) => (area(p) > area(m) ? p : m), polys[0]);
  const c0 = d3.geoCentroid({ type: 'Polygon', coordinates: main }), amain = area(main);
  polys = polys.filter(p => p === main || (d3.geoDistance(c0, d3.geoCentroid({ type: 'Polygon', coordinates: p })) < 0.2 && area(p) > amain * 0.001));
  const g = { type: 'MultiPolygon', coordinates: polys };
  const c = d3.geoCentroid(g);
  const proj = d3.geoMercator().rotate([-c[0], 0]).fitExtent([[2, 2], [98, 98]], g);
  const path = d3.geoPath(proj).digits(1)(g);
  if (!path) continue;
  out[a2] = path.replace(/(\.\d)0+/g, '$1');
}
}
const out = {}, missing = [];
for (const c of want) { const v = outAll.map(o => o[c]).find(p => p && p.length >= 700) || outAll[2][c]; if (v && v.length >= 160) out[c] = v; }
for (const c of want) if (!out[c]) missing.push(c);
fs.writeFileSync('/tmp/gen/shapes.json', JSON.stringify(out));
console.log(Object.keys(out).length, 'missing', missing.join(' '), (fs.statSync('/tmp/gen/shapes.json').size / 1024).toFixed(0) + 'KB');
