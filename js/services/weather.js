// Wetter über Open-Meteo (kostenlos, ohne Schlüssel)
import { state, save } from '../store.js';

const CODES = {
  0: ['☀️', 'Klar'], 1: ['🌤️', 'Überwiegend klar'], 2: ['⛅', 'Teilweise bewölkt'], 3: ['☁️', 'Bewölkt'],
  45: ['🌫️', 'Nebel'], 48: ['🌫️', 'Reifnebel'], 51: ['🌦️', 'Nieselregen'], 53: ['🌦️', 'Nieselregen'], 55: ['🌧️', 'Nieselregen'],
  61: ['🌧️', 'Leichter Regen'], 63: ['🌧️', 'Regen'], 65: ['🌧️', 'Starker Regen'], 66: ['🌧️', 'Eisregen'], 67: ['🌧️', 'Eisregen'],
  71: ['🌨️', 'Leichter Schnee'], 73: ['🌨️', 'Schnee'], 75: ['❄️', 'Starker Schnee'], 77: ['🌨️', 'Schneegriesel'],
  80: ['🌦️', 'Schauer'], 81: ['🌧️', 'Schauer'], 82: ['⛈️', 'Starke Schauer'], 85: ['🌨️', 'Schneeschauer'], 86: ['🌨️', 'Schneeschauer'],
  95: ['⛈️', 'Gewitter'], 96: ['⛈️', 'Gewitter mit Hagel'], 99: ['⛈️', 'Gewitter mit Hagel'],
};
export const wxIcon = c => (CODES[c] || ['🌡️', ''])[0];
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
