// Öffnet die App im Browser mit erfundenen Daten und sucht Fehler, die reine Rechentests nicht sehen.
//   node scripts/browser-test.mjs                     alle Bereiche, hell und dunkel: Abstürze, „undefined“/„NaN“, seitlicher Überlauf, Tasten ohne Namen, zu blasse Schrift
//   node scripts/browser-test.mjs --klick todos,notes in diesen Bereichen zusätzlich jede Art von Taste einmal antippen
// Dazu frei kombinierbar: --leer (ganz neue App) --alt (Einträge haben nur Name und Datum, wie aus einer sehr alten Version) --zeit 2028-02-29T23:50 --breite 320 --schrift xl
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
let offline = false; // der Service Worker umgeht setOffline teilweise: dann antwortet auch der Server nicht mehr
const server = createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  const p = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  try { const b = await readFile(join(ROOT, p === '/' ? 'index.html' : p)); res.writeHead(200, { 'Content-Type': TYPES[extname(p === '/' ? '.html' : p)] || 'text/html' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

const opt = n => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1] || ''; };
const EMPTY = process.argv.includes('--leer'), OLD = process.argv.includes('--alt'), WIDTH = Number(opt('breite')) || 390, TIME = opt('zeit');
const NOW = TIME ? new Date(TIME).getTime() : Date.now();
const app = readFileSync(join(ROOT, 'js/app.js'), 'utf8');
const VERSION = app.match(/APP_VERSION = '([^']+)'/)[1];
const ROUTES = [...app.match(/const ROUTES = \{([\s\S]*?)\n\};/)[1].matchAll(/^\s+(?:'(\w*)'|(\w+)): \{ mod/gm)].map(m => m[1] ?? m[2]);

// Alles weglassen, was ältere Versionen der App noch nicht gespeichert haben
const strip = d => { for (const [k, v] of Object.entries(d)) for (const list of k === 'settings' ? [] : Array.isArray(v) ? [v] : Object.values(v).filter(Array.isArray)) list.forEach((x, i) => { if (x && typeof x === 'object') list[i] = Object.fromEntries(Object.entries(x).filter(([f]) => ['id', 'title', 'name', 'date', 'day', 'month', 'amount', 'qty'].includes(f))); }); return d; };
function sample(mode) {
  const settings = { mode, design: { motion: false, textSize: opt('schrift') || 'm' }, onboarded: true, seenVersion: VERSION, name: 'Test' };
  if (EMPTY) return { settings };
  const day = n => { const d = new Date(NOW + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let i = 0; const id = () => `t${++i}`, many = (n, f) => Array.from({ length: n }, (_, k) => ({ id: id(), ...f(k) }));
  const LONG = 'mit einem wirklich langen Namen, der auf dem Handy umbrechen muss';
  const hold = (qty, price, date) => ({ qty, price, lots: [{ id: id(), qty, price, date }] });
  return {
    events: many(40, k => ({ title: `Termin ${k} ${k % 5 ? '' : LONG}`, date: day(k * 3 - 30), time: k % 3 ? `${String(8 + k % 12).padStart(2, '0')}:15` : '', endTime: '', allDay: k % 3 === 0, repeat: k % 9 ? 'none' : 'weekly', remind: '', color: '', note: '', place: k % 4 ? '' : 'Hauptstraße 1' })),
    todos: many(45, k => ({ title: `Aufgabe ${k} ${k % 5 ? '' : LONG}`, done: k % 4 === 0, doneAt: k % 4 ? null : NOW - k * 36e5, due: k % 3 ? day(k % 20 - 8) : null, priority: k % 4, category: ['Uni', 'Haushalt', ''][k % 3], repeat: k % 11 ? 'none' : 'weekly', subtasks: k % 6 ? [] : [{ id: id(), title: 'Teil', done: false }], createdAt: NOW - k * 36e5 })),
    shopping: many(14, k => ({ name: ['Milch', 'Brot', 'Äpfel', 'Reis'][k % 4] + k, qty: k % 3 ? k : null, unit: k % 2 ? 'kg' : '', category: ['Milchprodukte', 'Vorrat', 'Unbekannt'][k % 3], done: k % 4 === 0 })),
    notes: many(8, k => ({ title: `Notiz ${k}`, body: k % 2 ? '- [ ] eins\n- [x] zwei' : 'Text '.repeat(60), pinned: k === 0, updatedAt: NOW - k * 864e5 })),
    habits: many(3, k => ({ name: `Gewohnheit ${k}`, icon: 'target', perWeek: k ? 7 : 3, log: Object.fromEntries(Array.from({ length: 40 }, (_, d) => [day(-d), true]).filter((_, d) => d % 4)) })),
    money: { budget: 600, expenses: many(60, k => ({ amount: 3 + k * 1.37, note: `Einkauf ${k % 8}`, cat: ['food', 'fun', 'home', 'other'][k % 4], date: day(-k * 2) })), subs: many(2, k => ({ name: `Abo ${k}`, amount: 9.99, cycle: k ? 'yearly' : 'monthly', start: day(-400) })) },
    birthdays: many(6, k => ({ name: `Person ${k}`, day: 1 + k * 4, month: 1 + k * 2, year: k % 2 ? 1990 : null, note: '' })),
    goals: many(3, k => ({ title: `Ziel ${k}`, year: new Date(NOW).getFullYear(), kind: k ? 'count' : 'check', target: k ? 10 : null, unit: 'Bücher', progress: k * 3, done: false, log: [] })),
    pantry: many(6, k => ({ name: `Vorrat ${k}`, qty: k % 3, min: 1, unit: '', category: 'Vorrat', expiry: k % 2 ? day(k) : '' })),
    study: { links: [], subjects: [{ id: id(), name: 'Mathe', examDate: day(12), examTime: '09:00', room: 'A1', ects: 5 }, { id: id(), name: 'Recht', examDate: day(-30), ects: 5, grade: 1.7 }], log: {} },
    journal: { e: Object.fromEntries(Array.from({ length: 12 }, (_, k) => [day(-k), { m: 1 + k % 5, t: ['Sport'], x: k % 2 ? 'Ein guter Tag' : '' }])) },
    stocks: { watchlist: ['AAPL', 'MSFT', 'SAP.DE', 'EUNL.DE'], holdings: { AAPL: hold(5, 250, day(-200)), 'EUNL.DE': hold(20, 95, day(-300)) } },
    fitness: { workouts: [], plan: {}, body: many(4, k => ({ date: day(-k * 20), weight: 80 - k })), goalWeight: null, sessions: many(8, k => ({ date: day(-3 - k * 4), name: 'Oberkörper', weights: { Bankdrücken: 60 - k * 1.25, 'Rudern mit Langhantel': 50 } })) },
    settings,
  };
}

const data = mode => (OLD ? strip : x => x)(sample(mode));

// Läuft in der Seite: was stimmt hier nicht?
function inspect(contrast) {
  const v = document.querySelector('#view'), sheet = document.querySelector('.sheet'), out = [], root = sheet || v;
  const vis = e => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true });
  if (!v.children.length) out.push('Seite ist leer');
  const hd = v.querySelector('.page-head > div'), inner = hd && [...hd.children].reduce((a, x) => Math.max(a, x.getBoundingClientRect().bottom), 0); if (hd && hd.getBoundingClientRect().bottom - inner > 40) out.push('Lücke unter der Überschrift');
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
async function open(mode, route = '', now = TIME && NOW) {
  const c = await browser.newContext({ viewport: { width: WIDTH, height: 844 }, locale: 'de-DE', timezoneId: 'Europe/Berlin', isMobile: WIDTH < 700, hasTouch: WIDTH < 700 });
  if (now) await c.clock.install({ time: now });
  await c.route(u => !u.href.startsWith(URL0), r => r.abort());
  await c.addInitScript(s => { if (location.protocol === 'about:') return; window.open = () => null; navigator.share = async () => {}; if (!localStorage.getItem('hub.v1')) localStorage.setItem('hub.v1', s); }, JSON.stringify(data(mode)));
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

// Typische Handgriffe von Anfang bis Ende: eingeben, abhaken, neu laden, noch da?
async function flows() {
  const p = await open('light', 'todos'); p.where = 'Ablauf'; p.setDefaultTimeout(5000);
  const want = (ok, what) => { if (!ok) found.add(`Ablauf: ${what}`); };
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('hub.v1')));
  const type = async (sel, text) => { await p.fill(sel, text); await p.press(sel, 'Enter'); await p.waitForTimeout(400); };
  const text = () => p.evaluate(() => document.querySelector('#view').innerText);
  try {
    await type('#todo-quick', 'Probe jeden Tag !!!'); want((await text()).includes('Probe'), 'neue Aufgabe erscheint nicht');
    let t = (await saved()).todos.find(x => x.title === 'Probe'); want(t?.priority === 3 && t.repeat === 'daily', 'Aufgabe falsch gespeichert');
    await p.check(`[data-toggle="${t.id}"]`); await p.waitForTimeout(500);
    let all = (await saved()).todos.filter(x => x.title === 'Probe'); want(all.length === 2 && all.filter(x => !x.done).length === 1, 'wiederholte Aufgabe legt nicht genau eine neue an');
    await p.click('#toast button'); await p.waitForTimeout(500); all = (await saved()).todos.filter(x => x.title === 'Probe'); want(all.length === 1 && !all[0].done, '„Rückgängig“ nach dem Abhaken');
    // gelöscht, dann etwas Neues eingetippt, dann erst „Rückgängig“: beides muss da sein
    await p.click(`[data-edit="${all[0].id}"]`); await p.click('.sheet [data-del]'); await p.waitForTimeout(400); const undo = await p.$('#toast button'); await p.evaluate(async () => { const m = await import('/js/store.js'); m.state.todos.push({ id: 'spaeter', title: 'Später', done: false }); m.save(); });
    await undo.click(); await p.waitForTimeout(500); all = (await saved()).todos; want(all.some(x => x.title === 'Probe') && all.some(x => x.id === 'spaeter'), '„Rückgängig“ wirft Neues weg');
    await go(p, 'shopping'); await type('#shop-quick', '1,5 l Apfelsaft, Vorrat 1'); let s = await saved(); const juice = s.shopping.find(x => x.name === 'Apfelsaft'), stock = s.shopping.find(x => x.name === 'Vorrat 1');
    want(juice?.qty === 1.5 && juice.unit === 'l' && juice.category === 'Getränke', 'Einkauf falsch gelesen');
    if (!EMPTY) { const had = s.pantry.find(x => x.name === 'Vorrat 1').qty; await p.check(`[data-toggle="${stock.id}"]`); await p.waitForTimeout(500); want((await saved()).pantry.find(x => x.name === 'Vorrat 1').qty === had + 1, 'Abhaken füllt den Vorrat nicht auf'); }
    await go(p, 'money'); await type('#exp-quick', '12,50 Döner'); s = await saved(); want(s.money.expenses.some(x => x.amount === 12.5 && x.cat === 'eat'), 'Ausgabe falsch gespeichert');
    await go(p, 'calendar'); await type('#ev-quick', 'Probetermin morgen 15 Uhr'); s = await saved(); want(s.events.some(x => x.title === 'Probetermin' && x.time === '15:00'), 'Termin falsch gespeichert');
    await go(p, 'journal'); await p.click('[data-jm="4"]'); await p.fill('[data-jx]', 'Probetext'); await go(p, 'notes'); // sofort wegwechseln: darf nichts verlieren
    await p.click('[data-new]'); await p.fill('.sheet [name=title]', 'Probenotiz'); await p.focus('.sheet textarea'); await p.keyboard.type('Eier'); await p.click('[data-mkcheck]'); await p.keyboard.press('Enter'); await p.keyboard.type('Mehl'); want(await p.inputValue('.sheet textarea') === '- [ ] Eier\n- [ ] Mehl', 'Checkliste in der Notiz läuft nicht weiter'); await p.click('.sheet [type=submit]'); await p.waitForTimeout(400);
    await p.reload(); await p.waitForSelector('#view h1'); await p.waitForTimeout(400); want((await text()).includes('Probenotiz'), 'Notiz ist nach dem Neuladen weg');
    want(Object.values((await saved()).journal.e).some(e => e.x === 'Probetext' && e.m === 4), 'Tagebuch verliert Text beim Wegwechseln');
    await go(p, 'fitness'); await p.click('[data-preset]'); await p.waitForTimeout(400); if (await p.$('[data-start]')) await p.click('[data-start]');
    await p.fill('[data-session] input', '82.5'); await go(p, 'todos'); await p.reload(); await p.waitForSelector('#view h1'); await go(p, 'fitness');
    want(await p.inputValue('[data-session] input') === '82.5', 'getipptes Trainingsgewicht geht beim Wechseln verloren');
    await p.click('[data-session] button:not([type=button])'); await p.waitForTimeout(400); want((await saved()).fitness.sessions.some(x => x.weights.Kniebeugen === 82.5 || Object.values(x.weights).includes(82.5)) && (await text()).includes('erledigt'), 'Training wird nicht gespeichert');
    await go(p, `review?y=${new Date(NOW).getFullYear()}`); await p.waitForTimeout(300); want(/Dein Jahr/.test(await text()) && (await text()).match(/\d+ Training/), 'Jahresrückblick fehlt oder zählt falsch'); for (const x of await p.evaluate(inspect, true)) found.add(`Jahresrückblick: ${x}`); await p.click('[data-rmode=week]');
    await go(p, 'fitness'); await p.click('[data-undo]'); await p.waitForTimeout(300); want(await p.inputValue('[data-session] input') === '82.5', 'Rückgängig im Training verliert die Gewichte');
    await go(p, 'money'); await p.click('[data-catf=eat]'); await p.waitForTimeout(400); const only = await p.evaluate(() => document.querySelector('#bookings').innerText); want(only.includes('Döner') && !only.includes('Lebensmittel'), 'Finanzen: Filter nach Kategorie');
    if (!EMPTY && !OLD) { await go(p, 'todos'); await p.click('[data-lateall]'); await p.waitForTimeout(400); want(!(await text()).includes('Überfällig'), '„Alle auf heute“ lässt Überfälliges stehen'); await p.click('#toast button'); await p.waitForTimeout(400); want((await text()).includes('Überfällig'), '„Alle auf heute“ lässt sich nicht zurücknehmen');
      await p.evaluate(() => scrollTo(0, 500)); await p.waitForTimeout(400); want(await p.$('.fab.away'), 'Plus-Knopf weicht beim Scrollen nicht aus'); await p.evaluate(() => scrollTo(0, 300)); await p.waitForTimeout(400); want(!await p.$('.fab.away'), 'Plus-Knopf kommt nicht zurück'); }
    await go(p, 'search'); await p.fill('#search-q', 'probe termin'); await p.waitForTimeout(500); want((await text()).includes('Probetermin'), 'Suche findet den Termin nicht');
  } catch (e) { found.add(`Ablauf: bricht ab, ${e.message.split('\n').slice(0, 2).join(' ')}`); }
  await p.context().close();
}

// Die App bleibt über Mitternacht offen (hier Silvester): alles muss auf dem neuen Tag stehen
async function midnight() {
  const p = await open('light', 'calendar', new Date('2026-12-31T23:57:00+01:00')); p.where = 'Mitternacht';
  const sel = () => p.evaluate(() => document.querySelector('.cal-day.sel')?.dataset.day);
  if (await sel() !== '2026-12-31') found.add('Mitternacht: falscher Starttag');
  await p.clock.fastForward('10:00'); await p.waitForTimeout(500);
  if (await sel() !== '2027-01-01') found.add(`Mitternacht: Kalender bleibt auf ${await sel()}`);
  await p.context().close();
}

// Zwei Geräte über einen nachgebauten Sync-Speicher, Sicherung zurückholen, Backup hin und zurück, ohne Netz starten
async function devices() {
  const want = (ok, what) => { if (!ok) found.add(`Geräte: ${what}`); };
  let gist = null, writes = 0;
  const mock = async p => p.context().route('https://api.github.com/**', async r => {
    const req = r.request(), json = b => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, contentType: 'application/json', body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return json({});
    if (req.method() === 'GET') return json(new URL(req.url()).pathname === '/gists' ? (gist ? [gist] : []) : gist);
    writes++; gist = { id: 'g1', description: 'Hub Sync (verschlüsselt)', files: JSON.parse(req.postData()).files }; return json(gist);
  });
  const call = (p, f, ...a) => p.evaluate(async ([f, a]) => { const s = await import('/js/services/sync.js'); await s[f](...a); await new Promise(r => setTimeout(r, 200)); return s.syncStatus(); }, [f, a]);
  const edit = (p, code) => p.evaluate(async c => { const { state, save } = await import('/js/store.js'); new Function('s', c)(state); save(); }, code);
  const get = (p, code) => p.evaluate(async c => { const { state } = await import('/js/store.js'); return new Function('s', `return ${c}`)(state); }, code);
  try {
    const a = await open('light'), b = await open('light', 'todos'); a.where = 'Gerät A'; b.where = 'Gerät B'; await mock(a); await mock(b);
    await edit(a, "s.todos.push({id:'nurA',title:'Nur auf A',done:false})"); await edit(b, "s.notes.push({id:'nurB',title:'Nur auf B',body:'',updatedAt:1})");
    await call(a, 'setup', 'ghp_test', 'geheim'); want(gist && !JSON.stringify(gist).includes('Nur auf A'), 'Daten liegen unverschlüsselt im Speicher');
    await call(b, 'setup', 'ghp_test', 'geheim'); await call(a, 'syncNow');
    want(await get(b, "s.todos.some(t=>t.id==='nurA')") && await get(a, "s.notes.some(t=>t.id==='nurB')"), 'Einträge kommen nicht auf beiden Geräten an');
    want((await b.evaluate(() => document.querySelector('#view').innerText)).includes('Nur auf A'), 'offene Seite zeigt den neuen Eintrag nicht');
    await edit(a, "s.todos=s.todos.filter(t=>t.id!=='nurA')"); await edit(b, "s.notes.find(t=>t.id==='nurB').title='Neu'"); await call(b, 'syncNow'); await call(a, 'syncNow'); await call(b, 'syncNow');
    want(!await get(b, "s.todos.some(t=>t.id==='nurA')"), 'Gelöschtes kommt wieder'); want(await get(a, "s.notes.find(t=>t.id==='nurB').title") === 'Neu', 'Änderung kommt nicht an');
    const w = writes; await call(a, 'syncNow'); await call(b, 'syncNow'); want(writes === w, 'schreibt, obwohl sich nichts geändert hat');
    const bad = await a.evaluate(async () => { const s = await import('/js/services/sync.js'); const c = JSON.parse(localStorage.getItem('hub.sync')); localStorage.setItem('hub.sync', JSON.stringify({ ...c, pass: 'falsch' })); await s.syncNow(); return s.syncStatus(); });
    want(bad.state === 'error' && /Passwort/.test(bad.error), 'falsches Passwort wird nicht gemeldet');
    // Sicherung: heutigen Stand merken, alles löschen, zurückholen
    const back = await b.evaluate(async () => { const { state, resetAll, exportData, importData } = await import('/js/store.js'), n = await import('/js/services/snapshots.js');
      await n.takeSnapshot('Test'); const before = state.todos.length, file = exportData(); resetAll(); const empty = state.todos.length; const [s] = await n.listSnapshots(); await n.restoreSnapshot(s.key); const snap = state.todos.length; resetAll(); importData(file); return [before, empty, snap, state.todos.length]; });
    want(back[1] === 0 && back[2] === back[0] && back[3] === back[0], `Sicherung oder Backup unvollständig (${back})`);
    await a.context().close(); await b.context().close();
    // Ohne Netz: einmal mit Service Worker laden, dann offline neu starten
    const o = await open('light'); o.where = 'Offline';
    await o.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100)); });
    await o.context().setOffline(true); offline = true;
    await o.reload(); await o.waitForSelector('#view h1', { timeout: 8000 });
    for (const k of ROUTES) { await go(o, k); if (!await o.$('#view h1')) found.add(`Offline: ${k} bleibt leer`); }
    await o.context().close(); offline = false;
  } catch (e) { found.add(`Geräte: bricht ab, ${e.message.split('\n').slice(0, 2).join(' ')}`); }
}

// Jede Art von Taste einmal antippen. Was erst nach einem anderen Tipp erscheint, wird über denselben Weg wieder erreicht
const CLICK = () => { // Hilfen in der Seite
  const all = () => [...document.querySelectorAll('.sheet-backdrop button, .sheet-backdrop summary')].concat(document.querySelector('.sheet-backdrop') ? [] : [...document.querySelectorAll('#view button, #view a[href^="#"], #view [role=button], #view [role=link], #view summary, #view input[type=checkbox], #view [data-edit], #view [data-ev], #view [data-open], #view [data-recipe]')]).filter(e => e.getClientRects().length && !e.disabled);
  const key = e => `${e.className.replace(/\b(on|sel|active|busy)\b/g, '').trim()} ${Object.entries(e.dataset).map(([k, v]) => (v.length < 12 && !/\d|^[A-Z.^=-]{2,}$/.test(v) ? `${k}=${v}` : k)).join(' ')} ${e.getAttribute('href') || ''}`.trim();
  window.__keys = () => [...new Set(all().map(key))];
  window.__tap = k => { const e = all().find(x => key(x) === k); if (!e) return false; e.click(); return true; };
};
async function clicks(route) {
  const p = await open('light', route), fresh = JSON.stringify(data('light')); await p.evaluate(CLICK);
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
if (arg < 0) await Promise.all([crawl('light'), crawl('dark'), flows(), midnight()]);
if (arg < 0) await devices();
else { const list = (process.argv[arg + 1] || '').split(',').map(x => (x === 'start' ? '' : x)); await Promise.all(list.map(clicks)); }
await browser.close(); server.close();
console.log(found.size ? [...found].sort().slice(0, 60).join('\n') + (found.size > 60 ? `\n… und ${found.size - 60} weitere` : '') : `Alles in Ordnung (${arg < 0 ? `${ROUTES.length} Bereiche, hell und dunkel, dazu typische Abläufe, Sync, Sicherung und Offline-Start` : 'Klicktest'})`);
process.exit(found.size ? 1 : 0);
