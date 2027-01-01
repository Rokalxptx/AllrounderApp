// Schreibt Version und Dateiliste in sw.js und die Vorlade-Liste in index.html.
//   node scripts/build-sw.mjs          nach jeder Änderung an js/, styles.css, look.css, index.html, icons/, img/ oder fonts/
//   node scripts/build-sw.mjs --check  nur prüfen, ob alles aktuell ist
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(dirname(dirname(fileURLToPath(import.meta.url))));
const check = process.argv.includes('--check');
const read = f => readFileSync(f, 'utf8');
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]).sort();

// Alles, was app.js direkt oder indirekt fest importiert: der Browser lädt es gleichzeitig statt Stufe für Stufe
const graph = new Set();
(function visit(f) {
  if (graph.has(f)) return; graph.add(f);
  for (const m of read(f).matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'(\.[^']+)'|^\s*import\s+'(\.[^']+)'/gm)) visit(posix.join(posix.dirname(f), m[1] || m[2]));
})('js/app.js');
// Eine kaputte Datei würde die ganze App leer lassen: vorher prüfen
for (const f of walk('js')) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: read(f), encoding: 'utf8' });
  if (r.status) { console.error(`Fehler in ${f}\n${r.stderr}`); process.exit(1); }
}
const preload = [...graph].filter(f => f !== 'js/app.js').sort().map(f => `  <link rel="modulepreload" href="${f}">`).join('\n');
const html = read('index.html').replace(/<!-- preload:start -->[\s\S]*?<!-- preload:end -->/, `<!-- preload:start -->\n${preload}\n  <!-- preload:end -->`);

const files = ['index.html', 'styles.css', 'look.css', 'manifest.webmanifest', ...walk('js'), ...walk('fonts').filter(f => f.endsWith('.woff2')), ...walk('icons'), ...walk('img')];
const hash = createHash('sha256');
const sw = read('sw.js');
hash.update(sw.replace(/\/\* build:start \*\/[\s\S]*?\/\* build:end \*\//, ''));
for (const f of files) hash.update(f).update(f === 'index.html' ? html : readFileSync(f));
const assets = ['./', ...files, 'data/markets.json', 'data/weather.json', 'data/universe.json', 'data/news.json'];
const block = `/* build:start */\nconst VERSION = 'hub-${hash.digest('hex').slice(0, 12)}';\nconst ASSETS = [\n${assets.map(a => `  '${a}',`).join('\n')}\n];\n/* build:end */`;
const next = sw.replace(/\/\* build:start \*\/[\s\S]*?\/\* build:end \*\//, block);

const stale = next !== sw || html !== read('index.html');
if (check) { console.log(stale ? 'Veraltet: node scripts/build-sw.mjs ausführen' : 'Aktuell'); process.exit(stale ? 1 : 0); }
writeFileSync('index.html', html); writeFileSync('sw.js', next);
console.log(`${files.length} Dateien, ${graph.size} Module, ${next.match(/hub-[0-9a-f]{12}/)[0]}`);
