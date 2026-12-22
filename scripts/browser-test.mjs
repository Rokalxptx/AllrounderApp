// Öffnet die App im Browser mit erfundenen Daten und sucht Fehler, die reine Rechentests nicht sehen.
//   node scripts/browser-test.mjs                     alle Bereiche, hell und dunkel: Abstürze, „undefined“/„NaN“, seitlicher Überlauf, Tasten ohne Namen, zu blasse Schrift
//   node scripts/browser-test.mjs --klick todos,notes in diesen Bereichen zusätzlich jede Art von Taste einmal antippen
// Braucht Playwright (npm i -g playwright). Es gehen keine Anfragen nach außen.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(join(execSync('npm root -g').toString().trim(), 'playwright'))); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p === '/' ? 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p === '/' ? '.html' : p)] || 'text/html' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

const app = readFileSync(join(ROOT, 'js/app.js'), 'utf8');
const VERSION = app.match(/APP_VERSION = '([^']+)'/)[1];
const ROUTES = [...app.match(/const ROUTES = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s+(?:'(\w*)'|(\w+)): \{ mod/gm)].map(m => m[1] ?? m[2]);

function sample(mode) {
  const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let i = 0; const id = () => `t${++i}`, many = (n, f) => Array.from({ length: n }, (_, k) => ({ id: id(), ...f(k) }));
  const LONG = 'mit einem wirklich langen Namen, der auf dem Handy umbrechen muss';
  const hold = (qty, price, date) => ({ qty, price, lots: [{ id: id(), qty, price, date }] });
  return {
    events: many(40, k => ({ title: `Termin ${k} ${k % 5 ? '' : LONG}`, date: day(k * 3 - 30), time: k % 3 ? `${String(8 + k % 12).padStart(2, '0')}:15` : '', endTime: '', allDay: k % 3 === 0, repeat: k % 9 ? 'none' : 'weekly', remind: '', color: '', note: '', place: k % 4 ? '' : 'Hauptstraße 1' })),
    todos: many(45, k => ({ title: `Aufgabe ${k} ${k % 5 ? '' : LONG}`, done: k % 4 === 0, doneAt: k % 4 ? null : Date.now() - k * 36e5, due: k % 3 ? day(k % 20 - 8) : null, priority: k % 4, category: ['Uni', 'Haushalt', ''][k % 3], repeat: k % 11 ? 'none' : 'weekly', subtasks: k % 6 ? [] : [{ id: id(), title: 'Teil', done: false }], createdAt: Date.now() - k * 36e5 })),
    shopping: many(14, k => ({ name: ['Milch', 'Brot', 'Äpfel', 'Reis'][k % 4] + k, qty: k % 3 ? k : null, unit: k % 2 ? 'kg' : '', category: ['Milchprodukte', 'Vorrat', 'Unbekannt'][k % 3], done: k % 4 === 0 })),
    notes: many(8, k => ({ title: `Notiz ${k}`, body: k % 2 ? '- [ ] eins\n- [x] zwei' : 'Text '.repeat(60), pinned: k === 0, updatedAt: Date.now() - k * 864e5 })),
    habits: many(3, k => ({ name: `Gewohnheit ${k}`, icon: 'target', perWeek: k ? 7 : 3, log: Object.fromEntries(Array.from({ length: 40 }, (_, d) => [day(-d), true]).filter((_, d) => d % 4)) })),
    money: { budget: 600, expenses: many(60, k => ({ amount: 3 + k * 1.37, note: `Einkauf ${k % 8}`, cat: ['food', 'fun', 'home', 'other'][k % 4], date: day(-k * 2) })), subs: many(2, k => ({ name: `Abo ${k}`, amount: 9.99, cycle: k ? 'yearly' : 'monthly', start: day(-400) })) },
    birthdays: many(6, k => ({ name: `Person ${k}`, day: 1 + k * 4, month: 1 + k * 2, year: k % 2 ? 1990 : null, note: '' })),
    goals: many(3, k => ({ title: `Ziel ${k}`, year: new Date().getFullYear(), kind: k ? 'count' : 'check', target: k ? 10 : null, unit: 'Bücher', progress: k * 3, done: false, log: [] })),
    pantry: many(6, k => ({ name: `Vorrat ${k}`, qty: k % 3, min: 1, unit: '', category: 'Vorrat', expiry: k % 2 ? day(k) : '' })),
    study: { links: [], subjects: [{ id: id(), name: 'Mathe', examDate: day(12), examTime: '09:00', room: 'A1', ects: 5 }, { id: id(), name: 'Recht', examDate: day(-30), ects: 5, grade: 1.7 }], log: {} },
    journal: { e: Object.fromEntries(Array.from({ length: 12 }, (_, k) => [day(-k), { m: 1 + k % 5, t: ['Sport'], x: k % 2 ? 'Ein guter Tag' : '' }])) },
    stocks: { watchlist: ['AAPL', 'MSFT', 'SAP.DE', 'EUNL.DE'], holdings: { AAPL: hold(5, 250, day(-200)), 'EUNL.DE': hold(20, 95, day(-300)) } },
    settings: { mode, design: { motion: false }, onboarded: true, seenVersion: VERSION, name: 'Test' },
  };
}

// Läuft in der Seite: was stimmt hier nicht?
function inspect(contrast) {
  const v = document.querySelector('#view'), sheet = document.querySelector('.sheet'), out = [], root = sheet || v;
  const vis = e => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true });
  if (!v.children.length) out.push('Seite ist leer');
  const bad = root.innerText.match(/.{0,30}(undefined|\bNaN\b|\[object|Invalid Date).{0,20}/); if (bad) out.push(`Text „${bad[0]}“`);
  const over = document.documentElement.scrollWidth - innerWidth; if (over > 0) out.push(`läuft ${over} px seitlich über`);
  if (sheet && sheet.scrollWidth > sheet.clientWidth + 1) out.push(`Fenster läuft ${sheet.scrollWidth - sheet.clientWidth} px seitlich über`);
  for (const e of root.querySelectorAll('button, a[href], [role=button], input:not([type=hidden]), select, textarea')) {
    if (!vis(e) || e.textContent.trim() || e.getAttribute('aria-label') || e.title || e.placeholder || e.labels?.length || e.querySelector?.('[aria-label], img[alt]:not([alt=""])')) continue;
    out.push(`ohne Namen: ${e.outerHTML.slice(0, 90)}`);
  }
  if (!contrast) return [...new Set(out)];
  // Kontrast nach WCAG AA. Verläufe und Bilder als Hintergrund lassen sich so nicht messen und bleiben außen vor
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), memo = {};
  const px = c => { if (memo[c]) return memo[c]; ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return memo[c] = [d[0], d[1], d[2], d[3] / 255]; };
  const over2 = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = c => { const f = c.slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = walk.nextNode())) {
    const e = n.parentElement; if (!n.data.trim() || !vis(e) || e.closest('.hero, :disabled, .dis, .out, .slogo')) continue;
    let op = 1, image = false; const layers = [], cs = getComputedStyle(e);
    for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); op *= Number(s.opacity); if (s.backgroundImage !== 'none') { image = true; break; } const b = px(s.backgroundColor); if (b[3] > 0) layers.push(b); if (b[3] > .99) break; }
    if (image) continue;
    let bg = [...px(getComputedStyle(document.body).backgroundColor).slice(0, 3), 1]; for (const b of layers.reverse()) bg = over2(b, bg);
    const fg = px(cs.color), a = lum(over2([fg[0], fg[1], fg[2], fg[3] * op], bg)), b = lum(bg), c = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), size = parseFloat(cs.fontSize);
    if (c < (size >= 24 || size >= 18.6 && Number(cs.fontWeight) >= 700 ? 3 : 4.5) - .3) out.push(`zu blass (${c.toFixed(1)}): „${n.data.trim().slice(0, 24)}“ .${e.className || e.tagName}`);
  }
  return [...new Set(out)];
}

const found = new Set();
const browser = await chromium.launch();
async function open(mode, route = '') {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', isMobile: true, hasTouch: true });
  await c.route(u => !u.href.startsWith(URL0), r => r.abort());
  await c.addInitScript(s => { if (location.protocol === 'about:') return; window.open = () => null; navigator.share = async () => {}; if (!localStorage.getItem('hub.v1')) localStorage.setItem('hub.v1', s); }, JSON.stringify(sample(mode)));
  const p = await c.newPage(); p.where = `${mode} ${route || 'start'}`;
  p.on('pageerror', e => found.add(`${p.where}: ABSTURZ ${e.stack.split('\n').slice(0, 2).join(' ')}`));
  p.on('dialog', d => { found.add(`${p.where}: Browser-Dialog „${d.message()}“`); d.dismiss(); });
  await p.goto(`${URL0}#/${route}`); await p.waitForSelector('#view h1'); await p.waitForTimeout(900);
  return p;
}
const go = async (p, r) => { await p.evaluate(x => { location.hash = `#/${x}`; }, r); await p.waitForTimeout(r === 'media' || r === 'stocks' ? 900 : 550); };

async function crawl(mode) {
  const p = await open(mode);
  for (const r of ROUTES) { p.where = `${mode} ${r || 'start'}`; await go(p, r); for (const x of await p.evaluate(inspect, true)) found.add(`${p.where}: ${x}`); }
  await p.context().close();
}

// Jede Art von Taste einmal antippen. Was erst nach einem anderen Tipp erscheint, wird über denselben Weg wieder erreicht
const CLICK = () => { // Hilfen in der Seite
  const all = () => [...document.querySelectorAll('.sheet-backdrop button, .sheet-backdrop summary')].concat(document.querySelector('.sheet-backdrop') ? [] : [...document.querySelectorAll('#view button, #view a[href^="#"], #view [role=button], #view [role=link], #view summary, #view input[type=checkbox], #view [data-edit], #view [data-ev], #view [data-open], #view [data-recipe]')]).filter(e => e.getClientRects().length && !e.disabled);
  const key = e => `${e.className.replace(/\b(on|sel|active|busy)\b/g, '').trim()} ${Object.entries(e.dataset).map(([k, v]) => (v.length < 12 && !/\d|^[A-Z.^=-]{2,}$/.test(v) ? `${k}=${v}` : k)).join(' ')} ${e.getAttribute('href') || ''}`.trim();
  window.__keys = () => [...new Set(all().map(key))];
  window.__tap = k => { const e = all().find(x => key(x) === k); if (!e) return false; e.click(); return true; };
};
async function clicks(route) {
  const p = await open('light', route), fresh = JSON.stringify(sample('light')); await p.evaluate(CLICK);
  const reset = async () => { await p.evaluate(async ([r, s]) => { document.querySelectorAll('.sheet-backdrop').forEach(x => x.click()); const m = await import('/js/store.js'); m.replaceState(JSON.parse(s)); location.hash = '#/more'; await new Promise(f => setTimeout(f, 40)); location.hash = `#/${r}`; }, [route, fresh]); await p.waitForTimeout(110); };
  const seen = new Set(), queue = [], add = (keys, path) => { for (const k of keys) if (!seen.has(k) && path.length < 3) { seen.add(k); queue.push([...path, k]); } };
  add(await p.evaluate(() => window.__keys()), []);
  let n = 0; const end = Date.now() + 85_000;
  while (queue.length && Date.now() < end) {
    const path = queue.shift(); p.where = `${route || 'start'} [${path.map(x => x.slice(0, 40)).join(' › ')}]`;
    const walk = async () => { for (const k of path) { if (!await p.evaluate(x => window.__tap(x), k).catch(() => false)) return false; await p.waitForTimeout(90); } return true; };
    await reset();
    if (!await walk()) { // ein anderer Reiter ist noch offen: Seite neu laden und den Weg noch einmal gehen
      await p.evaluate(() => localStorage.clear()); await p.goto('about:blank'); await p.goto(`${URL0}#/${route}`); await p.waitForSelector('#view h1'); await p.waitForTimeout(450); await p.evaluate(CLICK);
      if (!await walk()) continue;
    }
    n++;
    for (const x of await p.evaluate(inspect, false)) found.add(`${p.where}: ${x}`);
    if (await p.evaluate(r => location.hash.replace(/^#\/?/, '') === r, route)) add(await p.evaluate(() => window.__keys()), path);
  }
  console.log(`${route || 'start'}: ${n} Arten von Tasten angetippt${queue.length ? `, ${queue.length} aus Zeitgründen nicht` : ''}`);
  await p.context().close();
}

const arg = process.argv.indexOf('--klick');
if (arg < 0) await Promise.all([crawl('light'), crawl('dark')]);
else { const list = (process.argv[arg + 1] || '').split(',').map(x => (x === 'start' ? '' : x)); await Promise.all(list.map(clicks)); }
await browser.close(); server.close();
console.log(found.size ? [...found].sort().slice(0, 60).join('\n') + (found.size > 60 ? `\n… und ${found.size - 60} weitere` : '') : `Alles in Ordnung (${arg < 0 ? `${ROUTES.length} Bereiche, hell und dunkel` : 'Klicktest'})`);
process.exit(found.size ? 1 : 0);
