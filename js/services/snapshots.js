// Automatische Sicherungen auf dem Gerät: einmal am Tag, dazu vor Import, Zurücksetzen und Verbinden. Die letzten 10 bleiben.
import { state, replaceState } from '../store.js';
import { idbGet, idbSet, idbDel, idbKeys } from '../idb.js';
import { shared, withLocal, same } from './syncmerge.js';
import { dkey } from '../util.js';

const PRE = 'snap:', KEEP = 10;
const count = d => (d.todos?.length || 0) + (d.events?.length || 0) + (d.notes?.length || 0) + (d.shopping?.length || 0) + (d.habits?.length || 0)
  + (d.money?.expenses?.length || 0) + Object.keys(d.stocks?.holdings || {}).length + Object.keys(d.journal?.e || {}).length;

export async function listSnapshots() {
  const keys = (await idbKeys()).filter(k => String(k).startsWith(PRE)).sort().reverse();
  return (await Promise.all(keys.map(async k => ({ key: k, ...(await idbGet(k)) })))).filter(s => s.data).map(({ data, ...s }) => ({ ...s, n: count(data) }));
}
export async function takeSnapshot(why = 'Automatisch') {
  try {
    const data = shared(state), now = new Date();
    if (!count(data)) return false; // leere App nicht über gute Sicherungen legen
    const keys = (await idbKeys()).filter(k => String(k).startsWith(PRE)).sort();
    if (keys.length && same((await idbGet(keys.at(-1)))?.data, data)) return false;
    await idbSet(PRE + now.toISOString(), { at: now.getTime(), why, data });
    for (const k of keys.slice(0, Math.max(0, keys.length + 1 - KEEP))) await idbDel(k);
    return true;
  } catch { return false; } // z. B. privates Fenster ohne Datenbank
}
export async function restoreSnapshot(key) {
  const s = await idbGet(key); if (!s) throw new Error('Sicherung nicht gefunden');
  await takeSnapshot('Vor dem Wiederherstellen');
  replaceState(withLocal(s.data, state), { touch: true });
}
const LAST = 'hub.snapDay';
export async function dailySnapshot() {
  const k = dkey(); if (localStorage.getItem(LAST) === k) return;
  if (await takeSnapshot()) localStorage.setItem(LAST, k);
}
