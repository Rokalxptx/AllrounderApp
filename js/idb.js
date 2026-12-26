// Kleiner Schlüssel-Wert-Speicher in IndexedDB: für alles, was für localStorage zu groß ist (Sicherungen, Sync-Stand)
let dbP = null;
function db() {
  return dbP ||= new Promise((res, rej) => {
    const r = indexedDB.open('hub', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { r.result.onclose = () => { dbP = null; }; res(r.result); };
    r.onerror = () => { dbP = null; rej(r.error); };
  });
}
// Das iPhone kappt die Verbindung manchmal, während die App im Hintergrund liegt: dann einmal neu öffnen
async function tx(mode, fn) {
  try { return await run(mode, fn); }
  catch (e) { if (!/InvalidState|Unknown/.test(e?.name)) throw e; dbP = null; return run(mode, fn); }
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => res(q.result);
    t.onerror = t.onabort = () => rej(t.error || q.error);
  });
}
export const idbGet = k => tx('readonly', s => s.get(k));
export const idbSet = (k, v) => tx('readwrite', s => s.put(v, k));
export const idbDel = k => tx('readwrite', s => s.delete(k));
export const idbKeys = () => tx('readonly', s => s.getAllKeys());
