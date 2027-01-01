// Geräte-Sync über ein privates (geheimes) GitHub Gist.
// Die Daten werden vorher im Browser mit deinem Passwort verschlüsselt (AES-GCM),
// GitHub sieht also nur unlesbaren Text.
import { state, subscribe, replaceState } from '../store.js';
import { idbGet, idbSet, idbDel } from '../idb.js';
import { shared, withLocal, merge3, same } from './syncmerge.js';
import { setLots } from './stocks.js';
import { takeSnapshot } from './snapshots.js';

const CFG_KEY = 'hub.sync';
const FILE = 'hub-sync.json';
const DESC = 'Hub Sync (verschlüsselt)';
const API = 'https://api.github.com';

export const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; } };
const setCfg = c => localStorage.setItem(CFG_KEY, JSON.stringify(c));
export const isSetup = () => { const c = cfg(); return !!(c.token && c.pass && c.gistId); };

let status = { state: 'off', at: null, error: '' };
export const syncStatus = () => status;
const listeners = new Set();
export const onSyncChange = fn => listeners.add(fn);
const setStatus = (st, error = '') => { status = { state: st, at: st === 'ok' ? Date.now() : status.at, error }; listeners.forEach(f => f(status)); };

// ---- Krypto ----
const enc = new TextEncoder(), dec = new TextDecoder();
// In Stücken: bei großen Daten sprengt ein einziger Aufruf mit allen Zeichen das Limit des Browsers
const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function key(pass, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), enc.encode(JSON.stringify(obj)));
  return { salt: b64(salt), iv: b64(iv), data: b64(data) };
}
async function decrypt(box, pass) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await key(pass, unb64(box.salt)), unb64(box.data));
  return JSON.parse(dec.decode(data));
}

// ---- GitHub ----
async function gh(path, opts = {}) {
  const r = await fetch(API + path, { ...opts, headers: { Authorization: `Bearer ${cfg().token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) throw new Error('GitHub-Token ungültig');
  if (r.status === 403 || r.status === 404) throw new Error('Kein Zugriff, braucht der Token die Berechtigung „gist“?');
  if (!r.ok) throw new Error(`GitHub-Fehler ${r.status}`);
  return r.json();
}

async function readRemote() {
  const g = await gh(`/gists/${cfg().gistId}`);
  const f = g.files?.[FILE];
  if (!f) return null;
  let content = f.content;
  if (f.truncated) content = await (await fetch(f.raw_url)).text();
  const box = JSON.parse(content);
  if (!box.data) return null;
  const data = await decrypt(box, cfg().pass).catch(() => { throw new Error('Falsches Sync-Passwort'); });
  return { updated: box.updated || 0, seen: box.seen || [], data: shared(data) };
}

async function writeRemote(data, updated, seen) {
  const c = cfg();
  const body = { files: { [FILE]: { content: JSON.stringify({ v: 2, updated, seen, ...(await encrypt(data, c.pass)) }) } } };
  await gh(`/gists/${c.gistId}`, { method: 'PATCH', body: JSON.stringify(body) });
}

// Abgleich: beide Stände zusammenführen statt den älteren zu überschreiben.
// Ein gemeinsamer früherer Stand zeigt, welche Seite was geändert oder gelöscht hat. Schreiben zwei Geräte fast
// gleichzeitig, überschreibt eins das andere, ohne dessen Stand zu kennen. Deshalb trägt jeder Stand die Kennungen
// seiner Vorgänger (seen), und verglichen wird mit dem neuesten Stand, den auch die andere Seite kannte.
const BASE = 'sync:bases', KEEP = 4;
const newRev = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16)).join('');
async function exchange({ join = false } = {}) {
  const remote = await readRemote();
  const bases = join ? [] : (await idbGet(BASE).catch(() => null)) || [];
  const base = bases.find(b => remote?.seen.includes(b.rev))?.data;
  if (join && remote) await takeSnapshot('Vor dem Verbinden');
  const mine = shared(state), at = state._updated || Date.now(); // ab hier ohne Pause bis zum Übernehmen
  let next = mine;
  if (remote) {
    // Neues Gerät: bei Widersprüchen zählen die Einstellungen der schon verbundenen Geräte
    next = merge3(base, mine, remote.data, join || remote.updated > at ? 'r' : 'l');
    if (!same(next, mine)) {
      replaceState(withLocal(next, state));
      // Käufe von zwei Geräten: Anzahl und Einstand aus den Einzelkäufen neu rechnen
      for (const [sym, h] of Object.entries(state.stocks.holdings || {})) if (h?.lots && !same(h.lots, mine.stocks?.holdings?.[sym]?.lots)) setLots(sym, h.lots);
      state._updated = Math.max(at, remote.updated);
      next = shared(state);
      onRemoteApplied?.();
    }
  }
  let rev = remote?.seen[0];
  if (!remote || !rev || !same(next, remote.data)) {
    rev = newRev();
    await writeRemote(next, state._updated || at, [rev, ...(remote?.seen || [])].slice(0, 40));
  }
  await idbSet(BASE, [{ rev, data: next }, ...bases.filter(b => b.rev !== rev)].slice(0, KEEP)).catch(() => {});
}

// Einrichten: vorhandenes Sync-Gist suchen oder neu anlegen
export async function setup(token, pass) {
  setCfg({ token, pass });
  setStatus('busy');
  try {
    const list = await gh('/gists?per_page=100');
    let g = list.find(x => x.description === DESC && x.files?.[FILE]);
    if (!g) {
      g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: '{}' } } }) });
      setCfg({ token, pass, gistId: g.id });
      await exchange({ join: true });
      setStatus('ok');
      return 'created';
    }
    setCfg({ token, pass, gistId: g.id });
    await exchange({ join: true });
    setStatus('ok');
    return 'joined';
  } catch (e) {
    setCfg({ token }); // nicht halb eingerichtet lassen
    setStatus('error', e.message);
    throw e;
  }
}

export function disable() { localStorage.removeItem(CFG_KEY); idbDel(BASE).catch(() => {}); setStatus('off'); }

let pushTimer = null, busy = false, again = false;
export async function syncNow() {
  if (!isSetup()) return;
  if (busy) { again = true; return; } // während eines Abgleichs geändert: danach noch einmal
  if (navigator.onLine === false) return;
  busy = true; setStatus('busy');
  try { await exchange(); setStatus('ok'); }
  catch (e) { setStatus('error', e instanceof TypeError ? 'Keine Verbindung zu GitHub' : e.message); }
  busy = false;
  if (again) { again = false; syncNow(); }
}

let onRemoteApplied = null;
export function startSync(onApplied) {
  onRemoteApplied = onApplied;
  syncNow();
  subscribe(({ touch } = {}) => {
    if (!touch || !isSetup()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(syncNow, 4000);
  });
  setInterval(syncNow, 5 * 60 * 1000);
  addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); else if (pushTimer) { clearTimeout(pushTimer); syncNow(); } });
}
