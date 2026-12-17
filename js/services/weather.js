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

export async function getWeather() {
  const s = state.settings;
  if (s.lat == null) return null;
  if (cache && cache.lat === s.lat && Date.now() - cache.at < 30 * 60 * 1000) return cache.data;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&current=temperature_2m,weather_code,apparent_temperature&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('Wetter nicht erreichbar');
  const data = await r.json();
  cache = { lat: s.lat, at: Date.now(), data };
  return data;
}

export async function setCity(name) {
  const g = await geocode(name);
  Object.assign(state.settings, g);
  cache = null;
  save();
  return g;
}
