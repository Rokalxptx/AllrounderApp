// Zwei Stände zusammenführen (Drei-Wege-Vergleich): base = letzter gemeinsamer Stand, l = dieses Gerät, r = das andere.
// Was nur auf einer Seite geändert wurde, gewinnt. Bei echten Konflikten zählt die Seite „prefer“.

// Gehört nicht in Sync und Sicherung: lässt sich neu laden oder gilt nur für dieses Gerät
const LOCAL = { stocks: ['quotes', 'news', 'lastUpdate', 'feedUpdated'], mail: ['messages', 'lastUpdate', 'connectedOnce'], settings: ['seenVersion', 'onboarded', 'lastBackup', 'backupHintSnooze', 'notifications'] };
export function shared(state) {
  const out = {};
  for (const [k, v] of Object.entries(state)) {
    if (k === '_updated' || v === undefined) continue;
    if (!LOCAL[k] || !v) { out[k] = v; continue; }
    out[k] = Object.fromEntries(Object.entries(v).filter(([x]) => !LOCAL[k].includes(x)));
  }
  return JSON.parse(JSON.stringify(out));
}
// Gemeinsame Daten wieder mit den Geräte-Daten von hier ergänzen
export function withLocal(data, state) {
  const out = { ...data, _updated: state._updated };
  for (const [k, keys] of Object.entries(LOCAL)) {
    out[k] = { ...(data[k] || {}) };
    for (const x of keys) { delete out[k][x]; if (state[k]?.[x] !== undefined) out[k][x] = state[k][x]; }
  }
  return out;
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
}
const byId = a => Array.isArray(a) && a.every(x => isObj(x) && x.id != null);
// Spielstände, Quiz und Timer gehören jeweils als Ganzes zusammen und dürfen nicht gemischt werden
const WHOLE = new Set(['games', 'flags', 'quiz', 'focus']);

export function merge3(base, l, r, prefer = 'l', path = []) {
  if (same(l, r)) return l;
  if (base !== undefined) {
    if (same(base, l)) return r;
    if (same(base, r)) return l;
  }
  // Hier gelöscht, dort geändert: lieber behalten
  if (l === undefined) return r;
  if (r === undefined) return l;
  const first = prefer === 'l' ? l : r, second = prefer === 'l' ? r : l;
  if (path.at(-1) === 'xp') return Math.max(Number(l) || 0, Number(r) || 0);
  if (WHOLE.has(path[0]) && path.length >= 2) return first;
  if (isObj(l) && isObj(r)) {
    const out = {};
    for (const k of new Set([...Object.keys(first), ...Object.keys(second)])) {
      const v = merge3(isObj(base) ? base[k] : undefined, l[k], r[k], prefer, [...path, k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    if (path[0] === 'settings') return first; // Reihenfolgen (Leiste, Startseite) nicht mischen
    const key = byId(l) && byId(r) ? x => x.id : x => JSON.stringify(x);
    const maps = [base, l, r].map(a => new Map((Array.isArray(a) ? a : []).map(x => [key(x), x])));
    if (maps[1].size !== l.length || maps[2].size !== r.length) return first; // Doppelte: nicht eindeutig zuzuordnen
    const out = [];
    for (const k of new Set([...first, ...second].map(key))) {
      const v = merge3(maps[0].get(k), maps[1].get(k), maps[2].get(k), prefer, [...path, k]);
      if (v !== undefined) out.push(v);
    }
    return out;
  }
  return first;
}

// Rückgängig: nur die eine Aktion (before → after) zurücknehmen. Was seitdem dazukam, etwa ein neuer Eintrag
// oder Änderungen vom anderen Gerät, bleibt erhalten.
export const undoTo = (before, after, now) => merge3(after, before, now, 'l');
