// Wetter über Open-Meteo (kostenlos, ohne Schlüssel)
import { state, save } from '../store.js';

const CODES = {
  0: ['sun', 'Klar'], 1: ['sun', 'Überwiegend klar'], 2: ['cloudsun', 'Teilweise bewölkt'], 3: ['cloud', 'Bewölkt'],
  45: ['fog', 'Nebel'], 48: ['fog', 'Reifnebel'], 51: ['rain', 'Nieselregen'], 53: ['rain', 'Nieselregen'], 55: ['rain', 'Nieselregen'],
  61: ['rain', 'Leichter Regen'], 63: ['rain', 'Regen'], 65: ['rain', 'Starker Regen'], 66: ['rain', 'Eisregen'], 67: ['rain', 'Eisregen'],
  71: ['snowcloud', 'Leichter Schnee'], 73: ['snowcloud', 'Schnee'], 75: ['snowcloud', 'Starker Schnee'], 77: ['snowcloud', 'Schneegriesel'],
  80: ['rain', 'Schauer'], 81: ['rain', 'Schauer'], 82: ['storm', 'Starke Schauer'], 85: ['snowcloud', 'Schneeschauer'], 86: ['snowcloud', 'Schneeschauer'],
  95: ['storm', 'Gewitter'], 96: ['storm', 'Gewitter mit Hagel'], 99: ['storm', 'Gewitter mit Hagel'],
};
export const wxIcon = c => (CODES[c] || ['cloud', ''])[0];
export const wxText = c => (CODES[c] || ['', 'Wetter'])[1];

let cache = null;

export async function geocode(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=de`);
  const j = await r.json();
  const hit = j.results?.[0];
  if (!hit) throw new Error('Ort nicht gefunden');
  return { city: hit.name, lat: hit.latitude, lon: hit.longitude };
}

export function locateMe() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Standort nicht verfügbar'));
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => rej(new Error('Standort verweigert')), { timeout: 10000 });
  });
}

const DEFAULT = { city: 'Berlin', lat: 52.52, lon: 13.41 };
const LS = 'hub.wx';
export const usingDefault = () => state.settings.lat == null;

// Gibt immer etwas zurück: live → zuletzt geladen → mitgelieferter Stand
export const clearWeatherCache = () => { cache = null; };
// Ohne Netz-Anfrage: letzter bekannter Stand (oder null)
export function peekWeather() {
  const s = state.settings;
  const lat = s.lat == null ? DEFAULT.lat : s.lat;
  if (cache && cache.lat === lat) return cache;
  try { const last = JSON.parse(localStorage.getItem(LS)); if (last && last.lat === lat && last.data) return { ...last, stale: Date.now() - last.at > 30 * 60 * 1000 }; } catch { /* */ }
  return null;
}

export async function getWeather() {
  const s = state.settings;
  const loc = s.lat == null ? DEFAULT : { city: s.city || 'Mein Ort', lat: s.lat, lon: s.lon };
  if (cache && cache.lat === loc.lat && Date.now() - cache.at < 30 * 60 * 1000) return cache;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,apparent_temperature&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(url, { signal: ctrl.signal }); clearTimeout(to);
    if (!r.ok) throw new Error('Wetter nicht erreichbar');
    cache = { ...loc, at: Date.now(), data: await r.json(), stale: false };
    try { localStorage.setItem(LS, JSON.stringify(cache)); } catch { /* */ }
    return cache;
  } catch {
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LS)); } catch { /* */ }
    if (last && last.lat === loc.lat) return { ...last, stale: true };
    if (loc !== DEFAULT) return null; // der mitgelieferte Stand gilt nur für Berlin
    try {
      const snap = await (await fetch('data/weather.json')).json();
      return { ...snap, stale: true };
    } catch { return last ? { ...last, stale: true } : null; }
  }
}

// Ab heute: Tage aus einem älteren Stand herausfiltern
export function fromToday(w) {
  const t = new Date(); const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const d = w.data.daily; const i = d.time.findIndex(x => x >= k), i0 = i < 0 ? d.time.length : i; // liegt alles in der Vergangenheit, bleibt nichts übrig
  const pick = arr => (arr || []).slice(i0);
  return { time: pick(d.time), weather_code: pick(d.weather_code), temperature_2m_max: pick(d.temperature_2m_max), temperature_2m_min: pick(d.temperature_2m_min), precipitation_probability_max: pick(d.precipitation_probability_max) };
}

export async function setCity(name) {
  const g = await geocode(name);
  Object.assign(state.settings, g);
  cache = null;
  save();
  return g;
}
