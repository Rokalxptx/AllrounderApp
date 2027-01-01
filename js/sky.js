// Gezeichneter Himmel auf der Startseite: Sonnenstand, Mondphase, Wetter und Jahreszeit sind echt.
// Dazu die farbigen Wettersymbole. Alles einmal als SVG gezeichnet, damit beim Scrollen nichts neu berechnet wird.
const RAD = Math.PI / 180;

// Sonnenhöhe in Grad (auf etwa 1° genau, reicht für Farben)
export function sunAltitude(d, lat, lon) {
  const n = (d - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.53 + 0.98560028 * n) * RAD, L = 280.46 + 0.98564736 * n;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = 23.44 * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ha = (280.46062 + 360.98564737 * n + lon) * RAD - ra;
  const alt = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha));
  return { alt: alt / RAD, rising: Math.sin(ha) < 0 };
}
// Mondphase 0–1 (0 = Neumond, .5 = Vollmond)
export const moonPhase = d => (((d - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1 + 1) % 1;

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
// gleiche Landschaft bei jedem Zeichnen
const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Himmel oben / Mitte / Horizont je nach Sonnenhöhe
const SKY = [[-18, '#070a1e', '#10183d', '#232d63'], [-7, '#131a47', '#3d3270', '#a25a80'], [0, '#27417f', '#84558f', '#ee8f5f'], [8, '#1f5ba8', '#4a8fd0', '#f0c49a'], [24, '#1653a6', '#2f7cca', '#84bdea']];
export function skyColors(alt, grey = 0) {
  let i = SKY.findIndex(s => alt <= s[0]); if (i < 0) i = SKY.length;
  const a = SKY[Math.max(0, i - 1)], b = SKY[Math.min(SKY.length - 1, i)];
  const t = a === b ? 0 : clamp((alt - a[0]) / (b[0] - a[0]));
  const g = alt > 0 ? ['#3a4d66', '#5d738c', '#93a5b8'] : ['#0e1424', '#1b2338', '#343d57'];
  return [1, 2, 3].map(k => mix(mix(a[k], b[k], t), g[k - 1], grey));
}

// Wettercode → was am Himmel zu sehen ist
function wxScene(code) {
  if (code == null) return { clouds: 1, grey: 0 };
  if (code <= 1) return { clouds: code, grey: 0 };
  if (code === 2) return { clouds: 2, grey: .1 };
  if (code === 3) return { clouds: 4, grey: .4 };
  if (code <= 48) return { clouds: 2, grey: .5, fog: true };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { clouds: 4, grey: .45, fall: 'snow' };
  return { clouds: 4, grey: .6, fall: 'rain', bolt: code >= 95 };
}

const H = 460; // Zeichenhöhe, unten am Kopf verankert
// Hügelkette als weiche Kurve über die ganze Breite
function ridge(w, base, amp, step, seed, jag = false) {
  const r = rnd(seed), pts = [];
  for (let x = -step; x <= w + step * 2; x += step) pts.push([Math.round(x + (r() - .5) * step * .5), Math.round(H - base - r() * amp)]);
  let d = `M${pts[0]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2;
    d += jag ? `L${Math.round(m)} ${Math.round(Math.max(y0, y1) + amp * .35)}L${x1} ${y1}` : `C${m} ${y0} ${m} ${y1} ${x1} ${y1}`;
  }
  return { d: d + `V${H}H${-step}z`, pts };
}
const cloud = (x, y, s, c, o) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}" fill-opacity="${o}"><path d="M-46 14a15 15 0 0 1 3-30 24 24 0 0 1 45-9 18 18 0 0 1 27 13A14 14 0 0 1 40 14z"/></g>`;
const pine = (x, y, s, c, snow) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-2 0h4v5h-4z" fill="#3b2a20"/><path d="M0-34L9-18H5L12-8H7L14 0H-14L-7-8H-12L-5-18H-9z" fill="${c}"/>${snow ? '<path d="M0-34L6-23Q0-19-6-23zM-5-18L9-18 12-8Q4-12 0-9-5-7-9-10z" fill="#fff" fill-opacity=".85"/>' : ''}</g>`;
const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-2-14h4V4h-4z" fill="#4a3426"/><circle cy="-22" r="13" fill="${c}"/><circle cx="-4" cy="-26" r="6" fill="#fff" fill-opacity=".16"/></g>`;
function firework(x, y, r, c, i) {
  let s = '';
  for (let k = 0; k < 14; k++) { const a = k * 360 / 14 * RAD, q = k % 2 ? .72 : 1; s += `M${(Math.cos(a) * r * .3).toFixed(1)} ${(Math.sin(a) * r * .3).toFixed(1)}L${(Math.cos(a) * r * q).toFixed(1)} ${(Math.sin(a) * r * q + r * .08).toFixed(1)}`; }
  return `<g transform="translate(${x} ${y})"><g class="sky-fw" style="animation-delay:${.25 + i * .28}s"><circle r="${r * 1.1}" fill="${c}" fill-opacity=".1"/><path d="${s}" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 4"/><circle r="2.5" fill="#fff"/></g></g>`;
}

// Zeichnet die Szene in das Element (.sky); w = Breite in Pixeln
export function paintSky(el, { date = new Date(), lat = 52.5, lon = 13.4, code = null, season = 'none' } = {}) {
  if (!el) return;
  const w = Math.max(320, Math.round(el.clientWidth || 390));
  const { alt, rising } = sunAltitude(date, lat, lon), sc = wxScene(code), month = date.getMonth() + 1;
  const key = [w, Math.round(alt), code, season, date.getDate()].join('|');
  if (el.dataset.key === key) return;
  const first = !el.dataset.key; el.dataset.key = key;
  const [top, mid, low] = skyColors(alt, sc.grey), day = clamp((alt + 7) / 15), r = rnd(77);
  const winter = season === 'christmas' || sc.fall === 'snow', autumn = season === 'autumn' || season === 'halloween' || month === 10 || month === 11;
  const col = (n, d) => mix(mix(n, d, day), low, .12);
  // Sonne oder Mond: rechts vom Text, Höhe wie draußen, aber immer unter den Knöpfen
  const hi = clamp((alt + 3) / 42), sx = Math.round(w * (rising ? .6 + hi * .2 : .92 - hi * .12)), sy = Math.round(H - 116 - hi * 62);
  let sky = '';
  if (alt < 2) {
    const o = clamp((2 - alt) / 10) * (1 - sc.grey * 1.1);
    for (let i = 0; i < w / 7; i++) { const s = r(); sky += `<circle cx="${Math.round(r() * w)}" cy="${Math.round(r() * (H - 130))}" r="${(.5 + s * s * 1.3).toFixed(1)}" fill="#fff" fill-opacity="${((.25 + s * .7) * o).toFixed(2)}"/>`; }
  }
  if (alt > -5) {
    const c = mix('#ffb070', '#fff3c4', clamp(alt / 14)), o = 1 - sc.grey * 1.2;
    sky += `<g class="sky-orb"><circle cx="${sx}" cy="${sy}" r="96" fill="url(#skg)"/><circle cx="${sx}" cy="${sy}" r="23" fill="${c}" fill-opacity="${Math.max(.35, o)}"/></g>`;
  } else {
    const p = moonPhase(date), R = 19, mx = Math.round(w * .9), my = H - 176, lit = Math.cos(p * 2 * Math.PI), wax = p < .5;
    const limb = `M0 ${-R}A${R} ${R} 0 0 ${wax ? 1 : 0} 0 ${R}`, term = `A${(Math.abs(lit) * R).toFixed(1)} ${R} 0 0 ${(lit > 0) === wax ? 0 : 1} 0 ${-R}z`;
    sky += `<g class="sky-orb" opacity="${(1 - sc.grey * .8).toFixed(2)}"><g transform="translate(${mx} ${my}) rotate(-18)"><circle r="64" fill="url(#skm)"/><circle r="${R}" fill="#fff" fill-opacity=".1"/><path d="${limb}${term}" fill="#f6f3e4"/></g></g>`;
  }
  if (season === 'newyear' && alt < -4) sky += [[.68, 148, 24, '#ffd257'], [.53, 124, 14, '#7ee0ff'], [.82, 118, 17, '#ff7fb0']].map(([x, y, s, c], i) => firework(Math.round(w * x), H - y, s, c, i)).join('');
  const cc = mix(mix('#57628f', '#ffffff', day), low, alt < 10 ? .25 : .05);
  const spots = [[.84, 178, .75], [.6, 152, .55], [1, 146, .65], [.4, 140, .5]];
  for (let i = 0; i < sc.clouds; i++) { const [x, y, s] = spots[i]; sky += cloud(Math.round(w * x), H - y, s, cc, .5 + day * .3); }
  if (sc.bolt) sky += `<path d="M${w * .8} ${H - 178}l-11 21h9l-5 19 18-26h-10l7-14z" fill="#ffe27a"/>`;
  // Landschaft: Berge, Hügel, Wiese
  const far = ridge(w, 92, 52, 78, 31, true), hill = ridge(w, 50, 38, 120, 12), near = ridge(w, 16, 22, 150, 5);
  const cFar = mix(col('#2a3263', '#6f93bd'), low, .22), cHill = winter ? col('#3a4880', '#cfe0f2') : autumn ? col('#3a2b4c', '#c07b3a') : col('#1d2b58', '#4f9a72'), cNear = winter ? col('#56669f', '#f3f8fd') : autumn ? col('#2a1f3c', '#8c5a2b') : col('#121c40', '#2c7552');
  const caps = far.pts.map(([x, y], i) => i && i < far.pts.length - 1 ? `<path d="M${x} ${y}l9 10-5 3-4-3-5 5-5-4z" fill="#fff" fill-opacity="${(.35 + day * .5).toFixed(2)}"/>` : '').join('');
  const yAt = (pts, x) => { let i = pts.findIndex(p => p[0] >= x); if (i < 1) i = 1; const [a, b] = [pts[i - 1], pts[i]], t = clamp((x - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t)); };
  const pc = mix(col('#0e1a38', '#1f5f47'), cNear, winter ? 0 : .1), lc = col('#4b2b45', '#e08a32');
  let woods = '', front = '';
  for (let i = 0; i < w / 26; i++) { const x = Math.round(r() * w), s = .42 + r() * .3; if (Math.abs(x - w * .74) < 30) continue; woods += autumn && i % 2 ? tree(x, Math.round(yAt(hill.pts, x) + 4), s, lc) : pine(x, Math.round(yAt(hill.pts, x) + 3), s, pc, winter); }
  for (let i = 0; i < w / 90; i++) { const x = Math.round(w * .88 + (i % 2 ? -1 : 1) * i * 46 + r() * 16), s = .8 + r() * .35; if (x > w + 10 || x < 0 || Math.abs(x - w * .74) < 34) continue; front += pine(x, Math.round(yAt(near.pts, x) + 5), s, mix(pc, '#000000', .18), winter); }
  // kleines Haus, nachts brennt Licht
  const hx = Math.round(w * .74), hy = Math.round(yAt(near.pts, hx) + 3), lit = alt < 3 ? '#ffd66b' : '#8fb6d8';
  const house = `<g transform="translate(${hx} ${hy})">${alt < 3 ? '<circle cy="-8" r="40" fill="url(#skh)"/>' : ''}<path d="M9-30h5v11H9z" fill="${col('#2a2038', '#8a5a48')}"/><path d="M-15-17H15V2H-15z" fill="${col('#4a4066', '#fbeede')}"/><path d="M-20-15L0-32 20-15z" fill="${winter ? '#f2f7ff' : col('#6b3550', '#d8554a')}"/><path d="M-10-11h7v8h-7zM3-11h7v8H3z" fill="${lit}"/></g>`;
  let extra = '';
  if (season === 'halloween') extra = `<g transform="translate(${hx - 34} ${hy})"><ellipse rx="9" ry="7" cy="-4" fill="#f07c1b"/><path d="M-5-6l3-1-1 3zM5-6l-3-1 1 3zM-4-1h8l-2 2h-4z" fill="#ffe27a"/><path d="M0-11v-4" stroke="#3f7a35" stroke-width="2"/></g>`;
  if (season === 'easter') extra = [[-38, '#ff9cc0'], [-29, '#8fe3bd'], [-46, '#ffe08a']].map(([x, c]) => `<ellipse cx="${hx + x}" cy="${hy - 2}" rx="4" ry="5.5" fill="${c}"/>`).join('');
  if (season === 'christmas') extra = `<g transform="translate(${hx - 38} ${hy + 2})">${pine(0, 0, 1, mix(pc, '#1f7a4c', .4), true)}<g fill="#ffd66b"><circle cx="-5" cy="-5" r="1.7"/><circle cx="5" cy="-10" r="1.7" fill="#ff6b6b"/><circle cx="-2" cy="-16" r="1.7" fill="#7ee0ff"/><circle cx="1" cy="-24" r="1.5"/><circle cy="-36" r="3"/></g></g>`;
  const ground = (d, c, a) => `<path d="${d}" style="fill:color-mix(in srgb,var(--accent) ${a}%,${c})"/>`;
  el.style.background = `linear-gradient(180deg,${top} 0%,${mid} 58%,${low} 92%)`;
  el.innerHTML = `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" aria-hidden="true"><defs><radialGradient id="skg"><stop stop-color="#fff0c0" stop-opacity="${(.55 * (1 - sc.grey)).toFixed(2)}"/><stop offset="1" stop-color="#ffd08a" stop-opacity="0"/></radialGradient><radialGradient id="skm"><stop offset=".25" stop-color="#cdd8ff" stop-opacity=".26"/><stop offset="1" stop-color="#cdd8ff" stop-opacity="0"/></radialGradient><radialGradient id="skh"><stop stop-color="#ffc34d" stop-opacity=".42"/><stop offset="1" stop-color="#ffc34d" stop-opacity="0"/></radialGradient></defs>
    ${sky}${ground(far.d, cFar, 6)}${caps}${ground(hill.d, cHill, 12)}${woods}${sc.fog ? `<path d="M0 ${H - 96}H${w}V${H}H0z" fill="#dfe7f0" fill-opacity=".28"/>` : ''}${ground(near.d, cNear, 12)}${front}${house}${extra}</svg>${sc.fall ? `<i class="sky-fall ${sc.fall}"></i>` : ''}`;
  el.classList.toggle('born', first);
}

// Farbige Wettersymbole (48×48)
const SUN = (x, y, r) => `<g stroke="#ffb31f" stroke-width="3" stroke-linecap="round">${Array.from({ length: 8 }, (_, i) => { const a = i * 45 * RAD, c = Math.cos(a), s = Math.sin(a); return `<path d="M${(x + c * (r + 4)).toFixed(1)} ${(y + s * (r + 4)).toFixed(1)}L${(x + c * (r + 7)).toFixed(1)} ${(y + s * (r + 7)).toFixed(1)}"/>`; }).join('')}</g><circle cx="${x}" cy="${y}" r="${r}" fill="#ffc53a"/><circle cx="${x - r * .25}" cy="${y - r * .28}" r="${r * .55}" fill="#ffe38f"/>`;
const CL = (y, a = '#a9bddb', b = '#dbe6f6') => `<g transform="translate(0 ${y})"><path d="M14 34a8.5 8.5 0 0 1-1-17 12 12 0 0 1 23-3 10 10 0 0 1 .5 20z" fill="${a}"/><path d="M14 30a7 7 0 0 1 0-12 11 11 0 0 1 19-5 9 9 0 0 1 4 11q-3 6-8 6z" fill="${b}"/></g>`;
const DROP = (x, y) => `<path d="M${x} ${y}l-2.5 6" stroke="#3a97f5" stroke-width="3" stroke-linecap="round"/>`;
const ART = {
  sun: SUN(24, 24, 10.5),
  moon: '<path d="M33.5 29.5A15 15 0 0 1 20 9a15.5 15.5 0 1 0 19 19 15 15 0 0 1-5.5 1.5z" fill="#ffe08a"/><path d="M36 9q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4z" fill="#fff"/>',
  cloudsun: SUN(31, 17, 8) + CL(6),
  cloud: `<g transform="translate(9 -5) scale(.8)">${CL(0, '#8ea3c4', '#a9bddb')}</g>` + CL(5),
  fog: CL(-3) + '<path d="M11 36h26M15 42h18" stroke="#a9bddb" stroke-width="3" stroke-linecap="round"/>',
  rain: CL(-4, '#8fa5c8', '#c3d2e9') + DROP(17, 35) + DROP(25, 37) + DROP(33, 35),
  snowcloud: CL(-4) + [[16, 37], [24, 41], [32, 37]].map(([x, y]) => `<path d="M${x} ${y - 3.5}v7M${x - 3} ${y - 1.8}l6 3.600M${x + 3} ${y - 1.8}l-6 3.6" stroke="#5bb8f0" stroke-width="1.8" stroke-linecap="round"/>`).join(''),
  storm: CL(-4, '#6f82a8', '#a4b5d2') + '<path d="M26 27l-8 11h6l-3 8 10-12h-6l4-7z" fill="#ffb81f"/>',
};
export const wxArt = (k, size = 30) => `<svg class="wx-art" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">${ART[k] || ART.cloud}</svg>`;
