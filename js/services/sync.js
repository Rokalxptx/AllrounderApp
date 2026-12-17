// Geräte-Sync über ein privates (geheimes) GitHub Gist.
// Die Daten werden vorher im Browser mit deinem Passwort verschlüsselt (AES-GCM),
// GitHub sieht also nur unlesbaren Text.
import { state, subscribe, replaceState } from '../store.js';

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
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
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
  return JSON.parse(content);
}

async function writeRemote() {
  const c = cfg();
  const box = await encrypt(state, c.pass);
  const body = { files: { [FILE]: { content: JSON.stringify({ v: 1, updated: state._updated || Date.now(), ...box }) } } };
  await gh(`/gists/${c.gistId}`, { method: 'PATCH', body: JSON.stringify(body) });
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
      await writeRemote();
      setStatus('ok');
      return 'created';
    }
    setCfg({ token, pass, gistId: g.id });
    const remote = await readRemote();
    if (remote?.data) {
      const data = await decrypt(remote, pass).catch(() => { throw new Error('Falsches Sync-Passwort'); });
      // Beim Einrichten gewinnt der neuere Stand
      if ((remote.updated || 0) > (state._updated || 0)) replaceState(data);
      else await writeRemote();
    } else await writeRemote();
    setStatus('ok');
    return 'joined';
  } catch (e) {
    if (/Passwort/.test(e.message)) setCfg({ token });
    setStatus('error', e.message);
    throw e;
  }
}

export function disable() { localStorage.removeItem(CFG_KEY); setStatus('off'); }

let pushTimer = null, busy = false;
export async function syncNow() {
  if (!isSetup() || busy) return;
  busy = true; setStatus('busy');
  try {
    const remote = await readRemote();
    if (remote?.data && (remote.updated || 0) > (state._updated || 0)) {
      replaceState(await decrypt(remote, cfg().pass));
      onRemoteApplied?.();
    } else if (!remote || (remote.updated || 0) < (state._updated || 0)) {
      await writeRemote();
    }
    setStatus('ok');
  } catch (e) { setStatus('error', e.message); }
  busy = false;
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); else if (pushTimer) { clearTimeout(pushTimer); syncNow(); } });
}
