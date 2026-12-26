// Gmail (nur lesen) über Google OAuth im Browser. Der Zugangsschlüssel bleibt nur im Arbeitsspeicher.
import { state, save } from '../store.js';

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
let token = null, tokenExp = 0, gisLoaded = null;

function loadGis() {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = res; s.onerror = () => { gisLoaded = null; rej(new Error('Google-Anmeldung nicht erreichbar')); };
    document.head.appendChild(s);
  });
  return gisLoaded;
}

export const isConnected = () => !!token && Date.now() < tokenExp;

export async function connect() {
  const clientId = state.mail.clientId;
  if (!clientId) throw new Error('Bitte zuerst die Google Client-ID in den Einstellungen eintragen');
  await loadGis();
  return new Promise((res, rej) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE, prompt: state.mail.connectedOnce ? '' : 'consent',
      callback: r => {
        if (r.error) return rej(new Error('Anmeldung abgebrochen'));
        token = r.access_token; tokenExp = Date.now() + (r.expires_in - 60) * 1000;
        state.mail.connectedOnce = true; save();
        res();
      },
      error_callback: () => rej(new Error('Anmeldung abgebrochen')),
    });
    client.requestAccessToken();
  });
}

export function disconnect() {
  if (token && window.google) google.accounts.oauth2.revoke(token, () => {});
  token = null; tokenExp = 0;
  state.mail.messages = []; state.mail.connectedOnce = false; save();
}

async function api(path) {
  const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => { throw new Error('Keine Verbindung zu Gmail'); });
  if (r.status === 401) { token = null; throw new Error('Anmeldung abgelaufen, bitte neu verbinden'); }
  if (!r.ok) throw new Error(`Gmail-Fehler ${r.status}`);
  return r.json();
}

const header = (m, name) => m.payload?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

export function score(msg) {
  const { vip, keywords, ignore } = state.mail.rules;
  const from = msg.from.toLowerCase(), text = `${msg.subject} ${msg.snippet}`.toLowerCase();
  if (ignore.some(x => x && from.includes(x.toLowerCase()))) return -10;
  let s = 0; const why = [];
  if (msg.labels.includes('STARRED')) { s += 3; why.push('Markiert'); }
  if (msg.labels.includes('IMPORTANT')) { s += 2; why.push('Gmail: wichtig'); }
  if (vip.some(x => x && from.includes(x.toLowerCase()))) { s += 5; why.push('VIP'); }
  const kw = keywords.filter(x => x && text.includes(x.toLowerCase()));
  if (kw.length) { s += 2; why.push(kw[0]); }
  if (msg.labels.some(l => l === 'CATEGORY_PROMOTIONS' || l === 'CATEGORY_SOCIAL')) s -= 3;
  msg.why = why;
  return s;
}

export async function fetchMail() {
  if (!isConnected()) await connect();
  const list = await api('messages?' + new URLSearchParams({ q: 'in:inbox newer_than:7d', maxResults: '40' }));
  const ids = (list.messages || []).map(m => m.id);
  const msgs = await Promise.all(ids.map(id => api(`messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)));
  state.mail.messages = msgs.map(m => {
    const msg = {
      id: m.id, threadId: m.threadId, from: header(m, 'From'), subject: header(m, 'Subject') || '(kein Betreff)',
      snippet: decode(m.snippet || ''), date: Number(m.internalDate), labels: m.labelIds || [], unread: (m.labelIds || []).includes('UNREAD'),
    };
    msg.score = score(msg);
    return msg;
  });
  state.mail.lastUpdate = Date.now();
  save();
}

function decode(s) { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; }

// Sucht ein Datum wie 24.12.2026 oder 24.12. im Text
export function findDate(text) {
  const m = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?(?!\d)/);
  if (!m) return null;
  const now = new Date();
  let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : now.getFullYear();
  const d = Number(m[1]), mo = Number(m[2]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  if (!m[3] && new Date(y, mo - 1, d) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) y++;
  if (new Date(y, mo - 1, d).getDate() !== d) return null; // z. B. 31.4.
  if (new Date(y, mo - 1, d) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) return null; // vorbei („Rechnung vom 03.01.“): kein Termin
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const gmailLink = id => `https://mail.google.com/mail/u/0/#inbox/${id}`;
export const senderName = from => (from.match(/^"?([^"<]+)"?\s*</)?.[1] || from).trim();
