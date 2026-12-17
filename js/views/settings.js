import { state, save, exportData, importData, resetAll } from '../store.js';
import { esc, on, dkey } from '../util.js';
import { toast } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { SEASONS, detectSeason, applySeason } from '../seasons.js';
import { setCity, locateMe } from '../services/weather.js';
import { requestNotifications } from '../services/reminders.js';

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

export function render(el) {
  const s = state.settings;
  const auto = SEASONS[detectSeason()].label;
  el.innerHTML = `
    <div class="page-head"><div><h1>Einstellungen</h1></div></div>
    <div class="grid cols-2">
      <section class="card">
        <h2 style="margin-bottom:14px">${badge('settings')}Allgemein</h2>
        <label class="field"><span>Dein Name</span><input type="text" id="set-name" value="${esc(s.name)}"></label>
        <label class="field"><span>Erscheinungsbild</span><div class="seg">${[['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button data-mode="${k}" class="${s.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div></label>
        <label class="field row nowrap"><input type="checkbox" id="set-seasonal" ${s.seasonal ? 'checked' : ''}> <span style="margin:0">Saison- und Feiertags-Designs</span></label>
        <label class="field"><span>Design</span><select id="set-season" ${s.seasonal ? '' : 'disabled'}>
          <option value="auto" ${s.seasonOverride === 'auto' ? 'selected' : ''}>Automatisch (gerade: ${esc(auto)})</option>
          ${Object.entries(SEASONS).map(([k, v]) => `<option value="${k}" ${s.seasonOverride === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
        </select></label>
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
        <h2 style="margin-bottom:14px">${badge('dumbbell')}Ernährung</h2>
        <div class="row nowrap" style="gap:10px">
          <label class="field" style="flex:1"><span>Proteinziel pro Tag (g)</span><input type="number" id="set-protein" value="${state.meals.goalProtein}" min="40" max="400"></label>
          <label class="field" style="flex:1"><span>Portionen</span><input type="number" id="set-servings" value="${state.meals.servings}" min="1" max="8"></label>
        </div>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('external')}Verbindungen</h2>
        <label class="field"><span>Finnhub API-Schlüssel (Aktien)</span><input type="password" id="set-fh" value="${esc(state.stocks.apiKey)}" autocomplete="off"></label>
        <label class="field"><span>Google OAuth Client-ID (Gmail)</span><input type="text" id="set-gid" value="${esc(state.mail.clientId)}" autocomplete="off"></label>
        <p class="small muted">Schlüssel bleiben nur auf diesem Gerät gespeichert.</p>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('download')}Backup</h2>
        <p class="small muted">Alle Daten liegen lokal auf diesem Gerät. Mit Export/Import kannst du sie sichern oder auf ein anderes Gerät übertragen.</p>
        <div class="row">
          <button class="btn ghost sm" data-export>${icon('download', 15)} Exportieren</button>
          <label class="btn ghost sm" style="cursor:pointer">${icon('upload', 15)} Importieren<input type="file" accept="application/json,.json" data-import hidden></label>
          <button class="btn danger sm" data-reset>Alles zurücksetzen</button>
        </div>
      </section>

      <section class="card">
        <h2 style="margin-bottom:14px">${badge('grid')}Als App installieren</h2>
        ${standalone ? '<p class="small">Läuft bereits als App.</p>' : `
        <p class="small"><b>iPhone/iPad:</b> In Safari auf <b>Teilen</b> tippen → <b>Zum Home-Bildschirm</b>.</p>
        <p class="small"><b>Mac:</b> Safari → Ablage → <b>Zum Dock hinzufügen</b>. In Chrome: Adressleiste → Installieren-Symbol.</p>
        <p class="small"><b>Windows:</b> In Edge oder Chrome auf das Installieren-Symbol in der Adressleiste klicken.</p>`}
      </section>
    </div>`;
  bind(el);
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const s = state.settings;
  on(el, 'change', '#set-name', (e, t) => { s.name = t.value.trim(); save(); });
  on(el, 'click', '[data-mode]', (e, t) => { s.mode = t.dataset.mode; save(); refresh(); });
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
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  on(el, 'change', '[data-import]', async (e, t) => {
    const f = t.files[0]; if (!f) return;
    try { importData(await f.text()); toast('Backup importiert'); refresh(); } catch { toast('Datei konnte nicht gelesen werden'); }
  });
  on(el, 'click', '[data-reset]', () => { if (confirm('Wirklich ALLE Daten auf diesem Gerät löschen?')) { resetAll(); refresh(); } });
}
