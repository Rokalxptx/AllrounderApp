import { state, save, exportData, importData, resetAll } from '../store.js';
import { esc, on, dkey } from '../util.js';
import { toast, ask, openSheet } from '../ui.js';
import { refresh, showWhatsNew, tabList, TAB_CHOICES, routeInfo, DEFAULT_TABS, MAX_TABS, setTabs } from '../app.js';
import { icon, badge } from '../icons.js';
import { SEASONS, detectSeason, applySeason } from '../seasons.js';
import { hexToHsl, hslToHex, customVars, CUSTOM_L, THEMES, FONTS, SIZES, RADII, BGS, PATTERNS, DENSITY, CARDS, TABSTYLE, HEADS, PRESETS, designDefaults, applyDesign, GLASS_DEFAULTS, GLASS_STYLES, ICONW, ICONTILE, getPhoto, storePhoto, clearPhoto } from '../design.js';
import { setCity, locateMe } from '../services/weather.js';
import { requestNotifications } from '../services/reminders.js';
import { STATES } from '../services/holidays.js';
import { cfg as syncCfg, isSetup as syncOn, setup as syncSetup, disable as syncOff, syncNow, syncStatus, onSyncChange } from '../services/sync.js';
import { timeAgo } from '../util.js';
import { listSnapshots, restoreSnapshot, takeSnapshot } from '../services/snapshots.js';

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

export function editTabs() {
  let sel = tabList();
  const lbl = k => routeInfo(k).label;
  const preview = () => `<div class="tab-preview" aria-hidden="true">${[...sel, 'more'].map(k => `<span>${icon(routeInfo(k).ico, 19)}<i>${esc(lbl(k))}</i></span>`).join('')}</div>`;
  const body = () => {
    const rest = TAB_CHOICES().filter(k => !sel.includes(k)), full = sel.length >= MAX_TABS;
    return `${preview()}
    <p class="small muted" style="margin:10px 0 6px">Bis zu ${MAX_TABS} Bereiche, „Mehr“ ist immer ganz rechts. Zum Sortieren am Griff ziehen. Tipp: Langes Drücken auf die Leiste geht auch.</p>
    <div class="group-label">In der Leiste (${sel.length}/${MAX_TABS})</div>
    <ul class="list tab-sort">${sel.map((k, i) => `<li data-k="${esc(k)}"><span class="drag-h" data-drag aria-hidden="true">${icon('grip', 18)}</span>
      <span class="grow row nowrap" style="gap:10px">${icon(routeInfo(k).ico, 18)} ${esc(lbl(k))}</span>
      <button type="button" class="icon-btn" data-tmv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Nach vorne">${icon('left', 16)}</button><button type="button" class="icon-btn" data-tmv="${i}:1" ${i === sel.length - 1 ? 'disabled' : ''} aria-label="Nach hinten">${icon('right', 16)}</button>
      <button type="button" class="icon-btn danger" data-trm="${esc(k)}" ${sel.length <= 1 ? 'disabled' : ''} aria-label="${esc(lbl(k))} entfernen">${icon('minus', 16)}</button></li>`).join('')}</ul>
    <div class="group-label">Weitere Bereiche${full ? ' · Leiste ist voll' : ''}</div>
    <ul class="list">${rest.map(k => `<li><span class="grow row nowrap" style="gap:10px">${icon(routeInfo(k).ico, 18)} ${esc(lbl(k))}</span>
      <button type="button" class="icon-btn" data-tadd="${esc(k)}" ${full ? 'disabled' : ''} aria-label="${esc(lbl(k))} hinzufügen">${icon('plus', 16)}</button></li>`).join('')}</ul>
    <div class="actions"><button type="button" class="btn plain" data-treset>Standard</button><span class="spacer"></span><button type="button" class="btn" data-tdone>Fertig</button></div>`;
  };
  openSheet('Untere Leiste', '<div id="tabsel"></div>', {
    onMount(sh, close) {
      const box = sh.querySelector('#tabsel');
      const draw = () => { box.innerHTML = body(); };
      draw();
      let drag = null;
      box.addEventListener('pointerdown', e => {
        const h = e.target.closest('[data-drag]'); if (!h) return;
        e.preventDefault(); drag = h.closest('li'); drag.classList.add('dragging'); h.setPointerCapture?.(e.pointerId);
      });
      box.addEventListener('pointermove', e => {
        if (!drag) return;
        const ul = drag.parentElement, items = [...ul.children].filter(x => x !== drag);
        const after = items.find(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
        if (after) { if (drag.nextElementSibling !== after) ul.insertBefore(drag, after); } else if (ul.lastElementChild !== drag) ul.appendChild(drag);
      });
      const drop = () => { if (!drag) return; drag.classList.remove('dragging'); drag = null; sel = [...box.querySelectorAll('.tab-sort li[data-k]')].map(x => x.dataset.k); draw(); navigator.vibrate?.(6); };
      box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
      box.addEventListener('click', e => {
        const mv = e.target.closest('[data-tmv]');
        if (mv) { const [i, d] = mv.dataset.tmv.split(':').map(Number); [sel[i], sel[i + d]] = [sel[i + d], sel[i]]; draw(); }
        const rm = e.target.closest('[data-trm]');
        if (rm && sel.length > 1) { sel = sel.filter(k => k !== rm.dataset.trm); draw(); }
        const ad = e.target.closest('[data-tadd]');
        if (ad && sel.length < MAX_TABS) { sel.push(ad.dataset.tadd); draw(); }
        if (e.target.closest('[data-treset]')) { sel = ['', ...DEFAULT_TABS]; draw(); }
        if (e.target.closest('[data-tdone]')) close();
      });
    },
    onClose: () => { if (!sel.length) sel = ['', ...DEFAULT_TABS]; setTabs(sel); refresh(); toast('Leiste gespeichert'); },
  });
}

// Sprungmarken oben auf der langen Seite. openSection('Sync') öffnet die Einstellungen direkt an der Stelle
const SECTIONS = ['Design', 'Allgemein', 'Wetter', 'Mitteilungen', 'Ernährung', 'Kalender', 'Sync', 'Backup'];
let jumpTo = null;
function jump(el, name) {
  const h = [...el.querySelectorAll('h2')].find(x => x.textContent.trim().startsWith(name));
  if (h) window.scrollTo({ top: h.getBoundingClientRect().top + window.scrollY - 70, behavior: document.documentElement.dataset.motion === 'off' ? 'auto' : 'smooth' });
}
export function openSection(name) { jumpTo = name; location.hash = '#/settings'; }

export function render(el) {
  const s = state.settings;
  const auto = SEASONS[detectSeason()].label;
  el.innerHTML = `
    <div class="page-head"><div><h1>Einstellungen</h1></div></div>
    <div class="chips" aria-label="Direkt zu">${SECTIONS.map(n => `<button type="button" class="chip" data-jump="${n}">${n}</button>`).join('')}</div>
    <section class="card" id="design-card" style="margin-bottom:14px">${designHtml()}</section>
    <div class="grid cols-2">
      <section class="card">
        <h2 style="margin-bottom:14px">${badge('settings')}Allgemein</h2>
        <label class="field"><span>Dein Name</span><input type="text" id="set-name" value="${esc(s.name)}"></label>
        <label class="field row nowrap"><input type="checkbox" id="set-tips" ${s.tipsOff ? '' : 'checked'}> <span style="margin:0">Tipps anzeigen</span></label>
        <button class="btn ghost sm" data-whatsnew style="margin-bottom:10px">${icon('sparkle', 15)} Was ist neu?</button>
        <div class="field"><span>Untere Leiste</span><button type="button" class="btn ghost tabs-btn" data-tabs>${icon('grid', 16)}<span>${esc(tabList().map(k => routeInfo(k).label).join(', '))}</span></button></div>
        <label class="field row nowrap"><input type="checkbox" data-tabbadges ${state.settings.tabBadges !== false ? 'checked' : ''}> <span style="margin:0">Zähler an der Leiste (fällige Aufgaben, offene Einkäufe)</span></label>
        <label class="field"><span>Startseite beim Öffnen</span><select id="set-start">${[['', 'Start'], ...TAB_CHOICES().map(k => [k, routeInfo(k).label]), ['last', 'Zuletzt geöffnete Seite']].map(([k, l]) => `<option value="${k}" ${(s.startPage || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('cloudsun')}Wetter</h2>
        <form class="quick-add" data-city><input id="set-city" type="text" placeholder="Stadt, z. B. Berlin" value="${esc(s.city || '')}"><button class="btn ghost">Speichern</button></form>
        <button class="btn ghost sm" data-locate>${icon('pin', 15)} Aktuellen Standort verwenden</button>
        <hr class="sep">
        <h2 style="margin-bottom:14px">${badge('bell')}Mitteilungen</h2>
        <p class="small muted">Erinnerungen für Termine und Wasser. ${isIOS ? 'Auf dem iPhone funktioniert das nur, wenn die App über den Home-Bildschirm geöffnet ist.' : ''}</p>
        <button class="btn ghost sm" data-notify>${icon('bell', 15)} ${s.notifications ? 'Aktiviert' : 'Mitteilungen erlauben'}</button>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('utensils', 'orange')}Ernährung</h2>
        <div class="row nowrap" style="gap:10px">
          <label class="field" style="flex:1"><span>Proteinziel pro Tag (g)</span><input type="number" id="set-protein" value="${state.meals.goalProtein}" min="40" max="400"></label>
          <label class="field" style="flex:1"><span>Kalorienziel</span><input type="number" id="set-kcal" value="${state.meals.goalKcal}" min="800" max="6000"></label>
        </div>
        <label class="field"><span>Portionen pro Rezept</span><input type="number" id="set-servings" value="${state.meals.servings}" min="1" max="8"></label>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('external')}Verbindungen</h2>
        <label class="field"><span>Finnhub API-Schlüssel (Aktien)</span><input type="password" id="set-fh" value="${esc(state.stocks.apiKey)}" autocomplete="off"></label>
        <label class="field"><span>Google OAuth Client-ID (Gmail)</span><input type="text" id="set-gid" value="${esc(state.mail.clientId)}" autocomplete="off"></label>
        <p class="small muted">Schlüssel bleiben auf deinen Geräten. Mit eingeschaltetem Sync gehen sie verschlüsselt mit, im exportierten Backup stehen sie lesbar.</p>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('calendar')}Kalender</h2>
        <label class="field"><span>Bundesland (für Feiertage)</span><select id="set-region">${Object.entries(STATES).map(([k, v]) => `<option value="${k}" ${(s.region || '') === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="field row nowrap"><input type="checkbox" id="set-hol" ${s.showHolidays !== false ? 'checked' : ''}> <span style="margin:0">Feiertage im Kalender anzeigen</span></label>
      </section>

      <section class="card" id="sync-card">${syncHtml()}</section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('download')}Backup</h2>
        <p class="small muted">Alle Daten liegen lokal auf diesem Gerät. Mit Export/Import kannst du sie sichern oder auf ein anderes Gerät übertragen.</p>
        <div class="row">
          <button class="btn ghost sm" data-export>${icon('download', 15)} Exportieren</button>
          <label class="btn ghost sm" style="cursor:pointer">${icon('upload', 15)} Importieren<input type="file" accept="application/json,.json" data-import hidden></label>
          <button class="btn danger sm" data-reset>Alles zurücksetzen</button>
        </div>
        <div class="group-label" style="margin-top:16px">Automatische Sicherungen</div>
        <p class="small muted" style="margin:0 0 6px">Einmal am Tag merkt sich die App deinen Stand auf diesem Gerät. Wenn etwas verloren geht, holst du ihn hier zurück.</p>
        <div id="snap-list"></div>
      </section>

      <section class="card" id="set-install">
        <h2 style="margin-bottom:14px">${badge('grid')}Als App installieren</h2>
        ${standalone ? '<p class="small">Läuft bereits als App.</p>' : `
        <p class="small"><b>iPhone/iPad:</b> In Safari auf <b>Teilen</b> tippen → <b>Zum Home-Bildschirm</b>.</p>
        <p class="small"><b>Mac:</b> Safari → Ablage → <b>Zum Dock hinzufügen</b>. In Chrome: Adressleiste → Installieren-Symbol.</p>
        <p class="small"><b>Windows:</b> In Edge oder Chrome auf das Installieren-Symbol in der Adressleiste klicken.</p>`}
      </section>
    </div>`;
  paintSnaps(el);
  bind(el);
  if (jumpTo) { const n = jumpTo; jumpTo = null; setTimeout(() => jump(el, n), 60); }
}

async function paintSnaps(el) {
  const list = await listSnapshots().catch(() => []);
  const box = el.querySelector('#snap-list'); if (!box) return;
  box.innerHTML = list.length ? `<ul class="list">${list.map(s => `<li><div class="grow"><div class="title">${esc(new Date(s.at).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} Uhr</div><div class="meta">${esc(s.why)} · ${s.n} Einträge</div></div><button type="button" class="btn ghost sm" data-snap="${esc(s.key)}">Zurückholen</button></li>`).join('')}</ul>` : '<p class="small muted" style="margin:0">Noch keine Sicherung. Die erste entsteht, sobald du etwas eingetragen hast.</p>';
}

function designHtml() {
  const s = state.settings, d = { ...designDefaults, ...(s.design || {}) };
  const auto = SEASONS[detectSeason()].label;
  const seg = (key, opts) => `<div class="seg wrap">${Object.entries(opts).map(([k, l]) => `<button data-dz="${key}" data-v="${k}" class="${d[key] === k ? 'on' : ''}" ${key === 'font' ? `style="font-family:${FONTS[k][1].replace(/"/g, "'")}"` : ''}>${esc(Array.isArray(l) ? l[0] : l)}</button>`).join('')}</div>`;
  return `<div class="card-head"><h2>${badge('sparkle', 'violet')}Design</h2><button class="btn plain sm" data-dreset>Zurücksetzen</button></div>
    <div class="design-preview"><span class="small" style="opacity:.75">Vorschau</span><b>Hallo ${esc(s.name || '')}</b><div class="row"><span class="chip">3 Termine</span><span class="chip">5 Aufgaben</span></div></div>
    <div class="grid cols-2" style="gap:6px 20px">
      <div>
        <div class="meta" style="margin-bottom:6px">Schnellauswahl</div>
        <div class="preset-row">${Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}" style="font-family:${FONTS[p.font][1].replace(/"/g, "'")}"><span class="sws">${THEMES[p.theme].c.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${esc(p.label)}</b><span class="small muted">${esc(FONTS[p.font][0])} · ${esc(p.cards ? CARDS[p.cards] : RADII[p.radius])}</span></button>`).join('')}</div>
        <div class="meta" style="margin-bottom:6px">Farbe</div>
        <div class="theme-grid">${Object.entries(THEMES).map(([k, t]) => `<button data-dz="theme" data-v="${k}" class="${d.theme === k ? 'on' : ''}"><span class="sw" style="background:linear-gradient(135deg, ${t.c[0]}, ${t.c[1]})"></span>${esc(t.label)}</button>`).join('')}</div>
        <button class="custom-color ${d.theme === 'custom' ? 'on' : ''}" data-cpick><i class="cc-dot" style="background:${esc(d.customColor || '#4f5bd5')}"></i><span><b>Eigene Farbe</b><span class="small muted">${d.theme === 'custom' ? 'Aktiv. Tippen zum Ändern.' : 'Jede Farbe, die du magst.'}</span></span>${icon('right')}</button>
        <div class="field"><span>Hell oder dunkel</span><div class="seg wrap">${[['auto', 'Automatisch'], ['time', 'Nach Uhrzeit'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button data-mode="${k}" class="${s.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        ${s.mode === 'time' ? `<div class="row nowrap" style="gap:10px;margin:-4px 0 12px"><label class="field" style="flex:1;margin:0"><span>Dunkel ab</span><select data-darkh="darkFrom">${[...Array(24).keys()].map(h => `<option value="${h}" ${(s.darkFrom ?? 20) === h ? 'selected' : ''}>${h}:00 Uhr</option>`).join('')}</select></label><label class="field" style="flex:1;margin:0"><span>Hell ab</span><select data-darkh="darkTo">${[...Array(24).keys()].map(h => `<option value="${h}" ${(s.darkTo ?? 7) === h ? 'selected' : ''}>${h}:00 Uhr</option>`).join('')}</select></label></div>` : ''}
      </div>
      <div>
        <div class="field"><span>Schrift</span>${seg('font', FONTS)}</div>
        <div class="field"><span>Textgröße</span>${seg('textSize', SIZES)}</div>
        <div class="field"><span>Ecken</span>${seg('radius', RADII)}</div>
        <div class="field"><span>Hintergrund</span>${seg('bg', BGS)}</div>
        ${d.bg === 'photo' ? `<div class="ph-ctl">${getPhoto() ? `<div class="ph-prev" style="background-image:url('${getPhoto()}')"></div>` : ''}
          <div class="row" style="gap:8px;margin-bottom:8px"><label class="btn sm">${icon('upload', 15)} ${getPhoto() ? 'Anderes Foto' : 'Foto wählen'}<input type="file" accept="image/*" data-photo hidden></label>${getPhoto() ? '<button type="button" class="btn ghost sm" data-photodel>Entfernen</button>' : ''}</div>
          ${getPhoto() ? [['photoDim', 'Abdunkeln', 0, 85, '%'], ['photoBlur', 'Unschärfe', 0, 20, ' px']].map(([k, l, lo, hi, u]) => `<label class="rng"><span>${l}</span><output data-gout="${k}">${d[k]}${u}</output><input type="range" aria-label="${l}" min="${lo}" max="${hi}" step="1" value="${d[k]}" data-gr="${k}" data-unit="${u}" aria-label="${l}"></label>`).join('') : '<p class="small muted" style="margin:0">Wähle ein Foto aus deiner Mediathek. Es bleibt nur auf diesem Gerät und ist nicht im Backup.</p>'}</div>` : ''}
        <div class="field"><span>Muster</span>${seg('pattern', PATTERNS)}</div>
        <div class="field"><span>Abstände</span>${seg('density', DENSITY)}</div>
        <div class="field"><span>Karten</span>${seg('cards', CARDS)}</div>
        <div class="field"><span>Leiste unten</span>${seg('tabStyle', TABSTYLE)}</div>
        <div class="field"><span>Überschriften</span>${seg('head', HEADS)}</div>
        <div class="field"><span>Symbole</span>${seg('iconW', ICONW)}</div>
        <div class="field"><span>Symbol-Kacheln</span>${seg('iconTile', ICONTILE)}</div>
      </div>
    </div>
    <hr class="sep">
    <div class="grid cols-2" style="gap:0 20px">
      <div>
        <label class="field row nowrap"><input type="checkbox" id="set-seasonal" ${s.seasonal ? 'checked' : ''}> <span style="margin:0">Saison- und Feiertags-Designs</span></label>
        <label class="field"><span>Saison</span><select id="set-season" ${s.seasonal ? '' : 'disabled'}>
          <option value="auto" ${s.seasonOverride === 'auto' ? 'selected' : ''}>Automatisch (gerade: ${esc(auto)})</option>
          ${Object.entries(SEASONS).map(([k, v]) => `<option value="${k}" ${s.seasonOverride === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
        </select></label>
        <p class="small muted" style="margin-top:-4px">Saisonfarben gelten nur bei der Farbe „Standard“. Mit einer anderen Farbe bleibt deine Wahl, die Deko bleibt trotzdem.</p>
      </div>
      <div>
        <label class="field row nowrap"><input type="checkbox" data-dzc="particles" ${d.particles ? 'checked' : ''}> <span style="margin:0">Schneeflocken und Saison-Deko im Hintergrund</span></label>
        ${(d.cards || 'glass') === 'glass' && d.glass !== false ? `<div class="meta" style="margin:4px 0 8px">Glas-Optik</div><div class="glass-ctl">
          <div class="chips" style="margin-bottom:12px">${Object.entries(GLASS_STYLES).map(([k, g]) => `<button type="button" class="chip ${d.glassT === g.glassT && d.glassBlur === g.glassBlur && d.glassGlow === g.glassGlow ? 'on' : ''}" data-gstyle="${k}">${g.label}</button>`).join('')}</div>
          ${[['glassT', 'Durchsichtigkeit', 0, 85, '%'], ['glassBlur', 'Unschärfe', 0, 40, ' px'], ['glassGlow', 'Farbschimmer im Hintergrund', 0, 200, '%']].map(([k, l, lo, hi, u]) => `<label class="rng"><span>${l}</span><output data-gout="${k}">${d[k]}${u}</output><input type="range" aria-label="${l}" min="${lo}" max="${hi}" step="1" value="${d[k]}" data-gr="${k}" data-unit="${u}" aria-label="${l}"></label>`).join('')}
        </div>` : ''}
        <label class="field row nowrap"><input type="checkbox" data-dzc="motion" ${d.motion ? 'checked' : ''}> <span style="margin:0">Animationen</span></label>
      </div>
    </div>`;
}

function setDesign(patch) {
  const s = state.settings;
  s.design = { ...designDefaults, ...(s.design || {}), ...patch };
  save(); applyDesign(); applySeason();
  const c = document.getElementById('design-card'); if (c) c.innerHTML = designHtml();
}

function syncHtml() {
  const st = syncStatus();
  if (syncOn()) return `<h2 style="margin-bottom:14px">${badge('refresh', 'green')}Sync zwischen Geräten</h2>
    <p class="small">${st.state === 'busy' ? 'Synchronisiere …' : st.state === 'error' ? `<span style="color:var(--bad-t)">${esc(st.error)}</span>` : `Aktiv. Zuletzt synchronisiert ${timeAgo(st.at)}.`}</p>
    <p class="small muted">Änderungen werden automatisch verschlüsselt übertragen. Auf jedem Gerät denselben Token und dasselbe Passwort eintragen.</p>
    <div class="row"><button class="btn ghost sm" data-syncnow>${icon('refresh', 15)} Jetzt synchronisieren</button><button class="btn plain sm" data-syncoff>Ausschalten</button></div>`;
  return `<h2 style="margin-bottom:14px">${badge('refresh')}Sync zwischen Geräten</h2>
    <p class="small muted" style="margin-top:0">Hält iPhone, iPad, Mac und PC auf demselben Stand. Deine Daten werden mit deinem Passwort verschlüsselt und in einem privaten GitHub-Gist gespeichert.</p>
    <ol class="small muted" style="padding-left:18px;margin:0 0 10px">
      <li><a href="https://github.com/settings/tokens/new?scopes=gist&description=Hub%20Sync" target="_blank" rel="noopener">GitHub-Token erstellen</a> (nur Haken bei „gist“, Ablauf z. B. „No expiration“).</li>
      <li>Token und ein eigenes Sync-Passwort hier eintragen. Auf den anderen Geräten genauso.</li>
    </ol>
    <form data-syncform>
      <label class="field"><span>GitHub-Token</span><input type="password" id="sync-token" value="${esc(syncCfg().token || '')}" autocomplete="off" placeholder="ghp_…"></label>
      <label class="field"><span>Sync-Passwort</span><input type="password" id="sync-pass" autocomplete="new-password" placeholder="Auf allen Geräten gleich"></label>
      <button class="btn">Sync einrichten</button>
    </form>`;
}

onSyncChange(() => { const c = document.getElementById('sync-card'); if (c && !c.querySelector('form')?.contains(document.activeElement)) c.innerHTML = syncHtml(); });
function bind(el) {
  if (el.dataset.bound) return;
  on(el, 'click', '[data-jump]', (e, t) => jump(el, t.dataset.jump));
  on(el, 'submit', '[data-syncform]', async e => {
    e.preventDefault();
    const token = el.querySelector('#sync-token').value.trim(), pass = el.querySelector('#sync-pass').value;
    if (!token || pass.length < 6) { toast('Token und ein Passwort mit mindestens 6 Zeichen eintragen'); return; }
    try { const r = await syncSetup(token, pass); toast(r === 'created' ? 'Sync eingerichtet' : 'Mit deinen anderen Geräten verbunden'); refresh(); }
    catch (err) { toast(err.message); }
  });
  on(el, 'click', '[data-syncnow]', () => syncNow());
  on(el, 'click', '[data-syncoff]', async () => { if (await ask('Dieses Gerät synchronisiert dann nicht mehr. Deine Daten bleiben erhalten.', { ok: 'Ausschalten', title: 'Sync ausschalten?' })) { syncOff(); refresh(); } });
  on(el, 'change', '#set-region', (e, t) => { state.settings.region = t.value; save(); });
  on(el, 'change', '#set-hol', (e, t) => { state.settings.showHolidays = t.checked; save(); });
  on(el, 'change', '#set-kcal', (e, t) => { state.meals.goalKcal = Math.max(800, Number(t.value) || 2400); save(); });
  el.dataset.bound = '1';
  const s = state.settings;
  on(el, 'change', '#set-tips', (e, t) => { state.settings.tipsOff = !t.checked; if (t.checked) state.settings.tipsSeen = []; save(); });
  on(el, 'change', '#set-name', (e, t) => { s.name = t.value.trim(); save(); });
  on(el, 'change', '[data-tabbadges]', (e, t) => { state.settings.tabBadges = t.checked; save(); refresh(); });
  on(el, 'change', '[data-darkh]', (e, t) => { s[t.dataset.darkh] = Number(t.value); save(); refresh(); });
  on(el, 'click', '[data-mode]', (e, t) => { s.mode = t.dataset.mode; save(); refresh(); });
  on(el, 'click', '[data-cpick]', () => openColorPicker());
  on(el, 'click', '[data-dz]', (e, t) => { e.preventDefault(); const k = t.dataset.dz, v = t.dataset.v; setDesign(k === 'cards' ? { cards: v, glass: v === 'glass' } : { [k]: v }); });
  // Glas-Regler: beim Ziehen live, beim Loslassen speichern
  on(el, 'input', '[data-gr]', (e, t) => {
    const s = state.settings; s.design = { ...designDefaults, ...(s.design || {}), [t.dataset.gr]: Number(t.value) };
    applyDesign(); const o = el.querySelector(`[data-gout="${t.dataset.gr}"]`); if (o) o.textContent = t.value + t.dataset.unit;
    el.querySelectorAll('[data-gstyle]').forEach(b => b.classList.remove('on'));
  });
  on(el, 'change', '[data-gr]', () => save({ touch: false }));
  on(el, 'click', '[data-gstyle]', (e, t) => { const { label, ...g } = GLASS_STYLES[t.dataset.gstyle]; setDesign(g); });
  on(el, 'change', '[data-photo]', async (e, t) => {
    const f = t.files && t.files[0]; if (!f) return;
    try { await storePhoto(f); setDesign({ bg: 'photo' }); toast('Hintergrundfoto gesetzt'); } catch (err) { toast(err.message); }
  });
  on(el, 'click', '[data-photodel]', () => { clearPhoto(); setDesign({}); toast('Foto entfernt'); });
  on(el, 'change', '[data-dzc]', (e, t) => setDesign({ [t.dataset.dzc]: t.checked }));
  on(el, 'click', '[data-preset]', (e, t) => { const { label, ...p } = PRESETS[t.dataset.preset]; setDesign({ cards: 'glass', tabStyle: 'float', particles: true, pattern: 'none', ...p, glass: (p.cards || 'glass') === 'glass' }); toast(`Stil „${label}“ übernommen`); });
  on(el, 'click', '[data-dreset]', () => { setDesign({ ...designDefaults }); toast('Design zurückgesetzt'); });
  on(el, 'click', '[data-whatsnew]', () => showWhatsNew());
  on(el, 'click', '[data-tabs]', editTabs);
  on(el, 'change', '#set-start', (e, t) => { s.startPage = t.value; save(); });
  on(el, 'change', '#set-seasonal', (e, t) => { s.seasonal = t.checked; save(); applySeason(); refresh(); });
  on(el, 'change', '#set-season', (e, t) => { s.seasonOverride = t.value; save(); applySeason(); });
  on(el, 'submit', '[data-city]', async e => {
    e.preventDefault();
    try { const g = await setCity(el.querySelector('#set-city').value.trim()); toast(`Wetter für ${g.city}`); } catch (err) { toast(err.message); }
  });
  on(el, 'click', '[data-locate]', async () => {
    try { const p = await locateMe(); Object.assign(s, p, { city: 'Mein Standort' }); save(); toast('Standort gespeichert'); refresh(); } catch (err) { toast(err.message); }
  });
  on(el, 'click', '[data-notify]', async () => {
    try { await requestNotifications(); save(); toast('Mitteilungen aktiviert'); refresh(); } catch (err) { toast(err.message); }
  });
  on(el, 'change', '#set-protein', (e, t) => { state.meals.goalProtein = Math.max(40, Number(t.value) || 140); save(); });
  on(el, 'change', '#set-servings', (e, t) => { state.meals.servings = Math.max(1, Math.min(8, Number(t.value) || 1)); save(); });
  on(el, 'change', '#set-fh', (e, t) => { state.stocks.apiKey = t.value.trim(); state.stocks.lastUpdate = null; save(); });
  on(el, 'change', '#set-gid', (e, t) => { state.mail.clientId = t.value.trim(); save(); });
  on(el, 'click', '[data-export]', () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hub-backup-${dkey()}.json`;
    a.click();
    state.settings.lastBackup = Date.now(); save({ touch: false });
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // das iPhone liest die Datei erst nach der Rückfrage
  });
  on(el, 'change', '[data-import]', async (e, t) => {
    const f = t.files[0]; if (!f) return;
    try { const text = await f.text(); await takeSnapshot('Vor dem Import'); importData(text); toast('Backup importiert'); refresh(); } catch (e) { toast(e instanceof SyntaxError || !e?.message ? 'Datei konnte nicht gelesen werden' : e.message); }
  });
  on(el, 'click', '[data-reset]', async () => { if (await ask(`Alle Daten auf diesem Gerät werden gelöscht. ${syncOn() ? 'Der Sync wird dabei ausgeschaltet, deine anderen Geräte behalten alles.' : 'Mach vorher am besten ein Backup.'}`, { ok: 'Alles löschen', danger: true })) { await takeSnapshot('Vor dem Zurücksetzen'); syncOff(); resetAll(); refresh(); } });
  on(el, 'click', '[data-snap]', async (e, t) => {
    if (!await ask('Aufgaben, Termine, Notizen, Depot und alles andere werden auf diesen Stand gesetzt. Dein jetziger Stand wird vorher gesichert.', { ok: 'Zurückholen', title: 'Diesen Stand zurückholen?' })) return;
    try { await restoreSnapshot(t.dataset.snap); applyDesign(); applySeason(); refresh(); toast('Stand zurückgeholt'); } catch (err) { toast(err.message); }
  });
}

// Eigene Farbe: eigener Farbwähler (statt des System-Pickers, der auf dem iPhone hakt)
const CC_SWATCHES = ['#e11d48', '#f97316', '#f59e0b', '#84cc16', '#16a34a', '#0d9488', '#0891b2', '#2563eb', '#4f46e5', '#7c3aed', '#c026d3', '#db2777', '#78716c', '#475569'];
function openColorPicker() {
  const st = state.settings, before = { ...designDefaults, ...(st.design || {}) };
  let [h, sat, l] = hexToHsl(/^#[0-9a-f]{6}$/i.test(before.customColor) ? before.customColor : '#4f5bd5');
  l = Math.min(CUSTOM_L[1], Math.max(CUSTOM_L[0], l)); sat = Math.max(15, sat);
  let done = false, exact = null; // exakter Farbcode, solange kein Regler bewegt wurde
  const curHex = () => exact || hslToHex(h, sat, l);
  const fromHex = v => { const [a, b, c] = hexToHsl(v); h = a; sat = Math.max(15, b); l = Math.min(CUSTOM_L[1], Math.max(CUSTOM_L[0], c)); exact = (sat === b && l === c) ? v.toLowerCase() : null; };
  if (/^#[0-9a-f]{6}$/i.test(before.customColor)) fromHex(before.customColor);
  const rng = (k, lbl, min, max, v) => `<label class="rng"><span>${lbl}</span><output data-o="${k}"></output><input type="range" aria-label="${lbl}" data-cc="${k}" min="${min}" max="${max}" value="${v}"></label>`;
  openSheet('Eigene Farbe', `
    <div class="cc-prev"><b>Vorschau</b><div class="row"><span class="cc-btn">Knopf</span><span class="chip">Chip</span><span class="cc-ring"></span></div></div>
    <div class="cc-sw">${CC_SWATCHES.map(c => `<button data-csw="${c}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join('')}</div>
    <div class="glass-ctl cc-ctl">
      ${rng('h', 'Farbton', 0, 359, h)}${rng('s', 'Kräftigkeit', 15, 100, sat)}${rng('l', 'Helligkeit', CUSTOM_L[0], CUSTOM_L[1], l)}
      <label class="field" style="margin:0"><span>Farbcode</span><input data-chex maxlength="7" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    </div>
    <div class="row nowrap" style="gap:10px"><button class="btn plain" data-ccancel style="flex:1">Abbrechen</button><button class="btn" data-cok style="flex:1">Übernehmen</button></div>`, {
    onMount(sh, close) {
      const $ = q => sh.querySelector(q);
      const paint = (fromHex) => {
        const hex = curHex();
        $('[data-cc="h"]').style.background = `linear-gradient(90deg, ${[0, 60, 120, 180, 240, 300, 360].map(x => `hsl(${x} ${sat}% ${l}%)`).join(',')})`;
        $('[data-cc="s"]').style.background = `linear-gradient(90deg, hsl(${h} 15% ${l}%), hsl(${h} 100% ${l}%))`;
        $('[data-cc="l"]').style.background = `linear-gradient(90deg, hsl(${h} ${sat}% ${CUSTOM_L[0]}%), hsl(${h} ${sat}% ${CUSTOM_L[1]}%))`;
        $('[data-o="h"]').textContent = h + '°'; $('[data-o="s"]').textContent = sat + ' %'; $('[data-o="l"]').textContent = l + ' %';
        if (!fromHex) $('[data-chex]').value = hex.toUpperCase();
        sh.querySelectorAll('[data-csw]').forEach(b => b.classList.toggle('on', b.dataset.csw === hex));
        // live anwenden, ohne die Einstellungen neu aufzubauen
        const r = document.documentElement; r.dataset.theme = 'custom';
        for (const [k, v] of Object.entries(customVars(hex))) r.style.setProperty(k, v);
      };
      const sync = () => { $('[data-cc="h"]').value = h; $('[data-cc="s"]').value = sat; $('[data-cc="l"]').value = l; };
      sh.addEventListener('input', e => {
        const k = e.target.dataset.cc;
        if (k) { const v = Number(e.target.value); if (k === 'h') h = v; else if (k === 's') sat = v; else l = v; exact = null; paint(); return; }
        if (e.target.matches('[data-chex]')) {
          let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v;
          if (/^#[0-9a-f]{6}$/i.test(v)) { fromHex(v); sync(); paint(true); }
        }
      });
      sh.addEventListener('click', e => {
        const sw = e.target.closest('[data-csw]');
        if (sw) { fromHex(sw.dataset.csw); sync(); paint(); return; }
        if (e.target.closest('[data-cok]')) { done = true; close(); setDesign({ theme: 'custom', customColor: curHex() }); toast('Eigene Farbe übernommen'); }
        else if (e.target.closest('[data-ccancel]')) close();
      });
      paint();
    },
    // Ohne „Übernehmen“ zurück zur vorherigen Farbe
    onClose() { if (!done) applyDesign({ force: true }); },
  });
}
