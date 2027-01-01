// Zeichnet die kleinen Planeten der Bereiche nach img/worlds/*.svg
//   node scripts/build-worlds.mjs   (danach node scripts/build-sw.mjs)
// Alle 160×160, Licht kommt immer von links oben.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(dirname(dirname(fileURLToPath(import.meta.url))));

let n = 0;
const r1 = v => Math.round(v * 10) / 10;
const pol = (cx, cy, r, deg) => [r1(cx + r * Math.cos(deg * Math.PI / 180)), r1(cy + r * Math.sin(deg * Math.PI / 180))];
const P = (d, fill, x = '') => `<path d="${d}" fill="${fill}" ${x}/>`;
const S = (d, c, w = 3, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const C = (x, y, r, f, a = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${a}/>`;
const E = (x, y, rx, ry, f, a = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" ${a}/>`;
const R = (x, y, w, h, r, f, a = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${a}/>`;
const T = (t, s) => `<g transform="${t}">${s}</g>`;
const lin = (c1, c2, v = true) => { const i = 'l' + n++; return [`url(#${i})`, `<linearGradient id="${i}" x2="${v ? 0 : 1}" y2="${v ? 1 : 0}"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`]; };
// Kugel: Grundfarbe mit Lichtseite, Oberfläche (inner) und weichem Schatten rechts unten
function ball(cx, cy, r, [hi, mid, lo], inner = '') {
  const i = n++;
  return `<defs><radialGradient id="g${i}" cx=".34" cy=".28" r=".8"><stop stop-color="${hi}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></radialGradient>
<radialGradient id="s${i}" cx=".34" cy=".3" r=".78"><stop offset=".55" stop-color="#05061a" stop-opacity="0"/><stop offset="1" stop-color="#05061a" stop-opacity=".55"/></radialGradient><clipPath id="c${i}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath></defs>
${C(cx, cy, r, `url(#g${i})`)}<g clip-path="url(#c${i})">${inner}</g>${C(cx, cy, r, `url(#s${i})`)}
<path d="M${pol(cx, cy, r - 2.5, 172)}A${r - 2.5} ${r - 2.5} 0 0 1 ${pol(cx, cy, r - 2.5, 262)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>`;
}
// Ring in zwei Hälften: [hinten, vorne]
function ring(cx, cy, rx, ry, rot, c, w, x = '') {
  const a = sw => `<path d="M${cx - rx} ${cy}A${rx} ${ry} 0 0 ${sw} ${cx + rx} ${cy}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${c}" stroke-width="${w}" ${x}/>`;
  return [a(1), a(0)];
}
const crater = (x, y, r, c) => E(x, y, r, r * .72, c, 'fill-opacity=".55"') + E(x - r * .08, y + r * .16, r * .8, r * .5, c, 'fill-opacity=".6"');
const star = (x, y, r, c = '#fff', o = .9) => P(`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`, c, `fill-opacity="${o}"`);
const moon = (x, y, r, c = ['#fff', '#cdd3e6', '#7f88a8']) => ball(x, y, r, c);

const W = {};
// Kalender: Planet als Kalenderblatt-Mond mit umlaufenden Tagen
W.calendar = () => { const [b, f] = ring(80, 86, 68, 19, -16, '#ffd9d2', 2, 'stroke-opacity=".55"');
  const d = [200, 232, 264, 296, 328].map((a, i) => { const [x, y] = [80 + 68 * Math.cos(a * Math.PI / 180), 86 + 19 * Math.sin(a * Math.PI / 180)]; return C(r1(x), r1(y), 3.4, '#ffe9e4', 'fill-opacity=".8"'); }).join('');
  return T('rotate(-16 80 86)', '') + b + T('rotate(-16 80 86)', d) + ball(80, 86, 44, ['#fff', '#f4ece9', '#c9b4b4'], R(30, 38, 100, 31, 0, '#f0525a') + [0, 1, 2].flatMap(y => [0, 1, 2, 3].map(x => R(51 + x * 16, 78 + y * 14, 10, 9, 3, x === 2 && y === 1 ? '#f0525a' : '#d9cccc'))).join('')) +
    R(61, 36, 6, 17, 3, '#ffe1dc') + R(93, 36, 6, 17, 3, '#ffe1dc') + f + T('rotate(-16 80 86)', ball(128, 99.5, 7, ['#ffe9a8', '#ffb938', '#c97a08'])); };
// Aufgaben: erledigter Planet mit Häkchen
W.todos = () => { const [b, f] = ring(80, 84, 66, 18, 18, '#a7f3c9', 5, 'stroke-opacity=".75"');
  return b + ball(80, 84, 46, ['#9ff7bf', '#2fc878', '#0a6a47'], E(50, 62, 26, 12, '#fff', 'fill-opacity=".14"') + E(112, 112, 30, 13, '#043d2b', 'fill-opacity=".25"')) + S('M59 85l15 15 29-32', '#fff', 10) + f + star(132, 40, 9) + star(26, 46, 5, '#fff', .7); };
// Einkauf: Tasche, aus der ein Planet und Obst schauen
W.shopping = () => { const [g, d] = lin('#ffd25e', '#f08a24');
  return `<defs>${d}</defs>` + S('M46 70C46 20 114 20 114 70', '#ffe7ab', 6) + ball(64, 62, 24, ['#a8e6ff', '#3c9bf2', '#1a4fb5'], P('M44 56q12-8 20 2t22 0v-30H40z', '#8ff0c0', 'fill-opacity=".8"')) + ball(99, 60, 19, ['#ffb2a6', '#f0483e', '#a01a2a']) + S('M99 44q2-8 9-10', '#6b3a1c', 3) + P('M102 38q10-10 17-3-7 9-17 3z', '#5fd07a') +
    P('M36 68h88l7 62q1 12-11 12H40q-12 0-11-12z', g) + P('M36 68h88l1 9H35z', '#fff', 'fill-opacity=".28"') + S('M60 92q20 22 40 0', '#9a4a0c', 5, 'stroke-opacity=".75"') + C(60, 92, 4, '#9a4a0c') + C(100, 92, 4, '#9a4a0c') + star(138, 40, 7); };
// Essen: Schüssel-Planet
W.meals = () => { const [g, d] = lin('#fff', '#d4c0b2');
  return `<defs>${d}</defs>` + S('M66 30q-8-9 0-17M84 27q-8-9 0-17M102 31q-8-9 0-17', '#fff', 3.5, 'stroke-opacity=".5"') + E(80, 72, 55, 23, '#8f3a12') + E(80, 71, 49, 19, '#ffb04d') +
    S('M40 72q10-12 20 0t20 0 20 0 20 0M46 80q9-9 18 0t18 0 18 0', '#ffe0a0', 4) + C(60, 62, 12, '#fff') + C(60, 62, 6.5, '#ffb01f') + ball(97, 61, 10, ['#ff9d8c', '#ea4338', '#9c1a22']) + P('M110 68q4-24 20-27 1 20-20 27z', '#5cc96b') + P('M76 57q6-16 18-16-2 16-18 16z', '#3fae5c') +
    P('M25 72a55 23 0 0 0 110 0c0 38-22 66-55 66S25 110 25 72z', g) + P('M29 92q51 30 102 0-3 9-6 15-45 24-90 0z', '#f0762c', 'fill-opacity=".85"') + S('M120 26l26 22M110 30l28 24', '#ffd9a8', 4); };
// Aktien: Stadt aus Balken auf einem Planeten, Kurslinie als Ring
W.stocks = () => { const [g, d] = lin('#8ffbe6', '#12a594'); const [b, f] = ring(80, 92, 67, 16, -12, '#ffd66b', 4);
  const bars = [[46, 34], [60, 50], [74, 42], [88, 66], [102, 80]].map(([x, h]) => R(x, 88 - h, 11, h, 3, g) + R(x + 2, 90 - h, 2.5, h - 12, 1, '#fff', 'fill-opacity=".45"')).join('');
  return `<defs>${d}</defs>` + b + bars + ball(80, 100, 40, ['#7cf0dc', '#14a596', '#064a55'], S('M36 104h90M40 118h80M62 60q-16 40 0 80M98 60q16 40 0 80', '#d6fff6', 1.3, 'stroke-opacity=".3"')) + f + S('M40 46l16-14 13 7 26-27M84 10l12 1-1 12', '#ffd66b', 4.5); };
// Mail: Brief im Orbit
W.mail = () => { const [b, f] = ring(80, 88, 67, 20, -18, '#bfe0ff', 3, 'stroke-opacity=".7" stroke-dasharray="7 7"');
  return b + ball(80, 88, 42, ['#a9d8ff', '#3d8cf5', '#1a3fa8'], E(64, 74, 34, 7, '#fff', 'fill-opacity=".2"') + E(96, 96, 40, 8, '#fff', 'fill-opacity=".14"') + E(70, 114, 30, 6, '#0d2b80', 'fill-opacity=".3"')) + f + T('rotate(10 108 52)', R(78, 30, 58, 41, 7, '#fff') + P('M78 64l24-18h10l24 18q0 7-7 7H85q-7 0-7-7z', '#dbe8ff') + P('M79 33q3-3 6-3h44q3 0 6 3L111 53q-4 3-8 0z', '#eef5ff') + S('M80 34l23 19q4 3 8 0l23-19', '#7fa8ea', 2.5) + C(134, 31, 8, '#ff5f64')); };
// Notizen: Zettelstapel-Planet
W.notes = () => { const [g, d] = lin('#fff2ad', '#ffc83d');
  return `<defs>${d}</defs>` + ball(80, 92, 46, ['#ffd98a', '#ea9a1e', '#8a4a08'], crater(56, 110, 9, '#7a3f06') + crater(104, 116, 12, '#7a3f06')) + T('rotate(9 92 64)', R(58, 24, 62, 68, 7, '#f7a928')) + T('rotate(-5 76 62)', P('M46 26h54q7 0 7 7v42L90 94H46q-7 0-7-7V33q0-7 7-7z', g) + P('M107 75H95q-5 0-5 5v14z', '#e0981c') + S('M50 44h44M50 56h44M50 68h26', '#b5760d', 4, 'stroke-opacity=".7"')) + T('rotate(38 122 84)', R(117, 42, 11, 58, 2, '#4f7df2') + P('M117 100h11l-5.5 13z', '#ffe2b8') + R(117, 36, 11, 10, 3, '#ff8a94')); };
// Gewohnheiten: Ringe wie Jahresringe um einen Wasserplaneten
W.habits = () => { const arc = (r, a, c) => { const [x, y] = pol(80, 82, r, -90), [q, w] = pol(80, 82, r, -90 + a); return C(80, 82, r, 'none', `stroke="${c}" stroke-opacity=".22" stroke-width="7"`) + `<path d="M${x} ${y}A${r} ${r} 0 ${a > 180 ? 1 : 0} 1 ${q} ${w}" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round"/>`; };
  return arc(66, 285, '#5ff0d2') + arc(54, 220, '#ffd15c') + ball(80, 82, 42, ['#b6f5ff', '#2bb7d6', '#0a5a86'], P('M30 86q12-9 25 0t25 0 25 0 25 0v50H30z', '#0c7fb0', 'fill-opacity=".75"') + P('M30 98q12-8 25 0t25 0 25 0 25 0v40H30z', '#075a8c', 'fill-opacity=".7"')) + C(66, 104, 3, '#fff', 'fill-opacity=".5"') + C(90, 110, 2.2, '#fff', 'fill-opacity=".5"') + P('M80 46q13 16 13 25a13 13 0 0 1-26 0q0-9 13-25z', '#fff', 'fill-opacity=".92"'); };
// Fitness: zwei Planeten als Hantel
W.fitness = () => { const [g, d] = lin('#fff', '#8e96c9'); const c = ['#b9bdff', '#6469ee', '#282a90'];
  const disc = (x, y) => ball(x, y, 30, c, E(x - 6, y - 10, 30, 5, '#fff', 'fill-opacity=".22"') + E(x + 4, y + 8, 34, 6, '#1d1e78', 'fill-opacity=".35"'));
  return `<defs>${d}</defs>` + T('rotate(-24 80 84)', R(4, 78, 152, 12, 6, g) + disc(38, 84) + disc(122, 84) + R(66, 72, 7, 24, 3, '#ffd15c') + R(87, 72, 7, 24, 3, '#ffd15c')) + star(44, 36, 9, '#ffe08a') + star(128, 126, 7, '#fff', .8) + star(64, 20, 4, '#fff', .7); };
// News: Planet mit Satellit und Funkwellen
W.news = () => ball(74, 94, 46, ['#ffb0a4', '#e84a50', '#7a1430'], P('M34 82q16-14 30-4t16 18-20 12-30-4zM84 60q18-4 28 8t-4 18-22-8zM78 122q12-10 24-2l-8 20H76z', '#ffe0cf', 'fill-opacity=".8"')) + S('M98 64q8 2 11 10M103 52q15 4 20 19', '#ffd7cd', 3.5, 'stroke-opacity=".8"') + T('rotate(40 122 40)', R(112, 30, 20, 20, 5, '#f5f7ff') + R(88, 33, 20, 14, 2, '#5b9dff') + R(136, 33, 20, 14, 2, '#5b9dff') + S('M108 40h4M132 40h4M98 33v14M146 33v14', '#dfe9ff', 2) + P('M115 50h14l-7 9z', '#c9cfe2')) + star(30, 34, 7);
// Studium: Planet mit Doktorhut
W.study = () => { const [b, f] = ring(80, 98, 66, 15, 12, '#c7caff', 4, 'stroke-opacity=".6"');
  return b + ball(80, 96, 42, ['#c4c8ff', '#6a70f0', '#2b2d94'], E(62, 102, 46, 7, '#fff', 'fill-opacity=".16"') + E(96, 122, 40, 7, '#171868', 'fill-opacity=".35"')) + f + P('M52 52v18q28 16 56 0V52z', '#1d2156') + P('M80 20L140 46 80 72 20 46z', '#343a8c') + P('M80 20L140 46l-60 4-60-4z', '#4a51b4') + S('M80 46l42 9v24', '#ffcf4f', 3.5) + P('M117 78h10l3 18h-16z', '#ffcf4f'); };
// Finanzen: Münz-Planet mit Ring aus Münzen
W.money = () => { const [b, f] = ring(80, 86, 66, 18, -14, '#ffe08a', 2.5, 'stroke-opacity=".6"'); const coin = (x, y, s) => E(x, y + 2.5, s, s * .62, '#a8690a') + E(x, y, s, s * .62, '#ffd24a') + E(x, y, s * .6, s * .36, '#f0aa1c');
  return b + coin(28, 74, 7) + coin(122, 62, 7) + ball(80, 86, 45, ['#fff0a8', '#ffc12e', '#a8600a'], C(80, 86, 35, 'none', 'stroke="#fff3c0" stroke-opacity=".6" stroke-width="3"')) + S('M96 70q-7-8-17-7-15 2-16 23t16 23q10 1 17-7M55 81h28M55 91h26', '#8a4c04', 6.5) + f + coin(36, 110, 10) + coin(74, 108, 11) + coin(116, 91, 10); };
// Ziele: Bergplanet mit Fahne
W.goals = () => ball(80, 98, 45, ['#a8f2c6', '#2fb573', '#0b5740'], E(60, 116, 30, 10, '#0a6a47', 'fill-opacity=".45"') + E(108, 104, 22, 7, '#d4ffe4', 'fill-opacity=".22"')) + P('M30 84L62 42l16 22 14-16 36 40q-16 14-48 12t-50-16z', '#4b6a8c') + P('M78 64L50 99q-12-4-20-15L62 42z', '#7292b4') + P('M62 42l11 15-7 5-5-4-6 6-5-5z', '#fff') + P('M92 48l11 12-7 5-5-4-6 2z', '#f1f6ff') + S('M62 42V12', '#fff', 3.5) + P('M63 12q12-6 20 0t18 0v17q-10 6-18 0t-20 0z', '#ff5c62') + star(128, 38, 8) + star(30, 40, 5, '#fff', .7);
// Geburtstage: Torten-Planet
W.birthdays = () => { const cd = (x, y, c) => R(x - 3.5, y, 7, 26, 2.5, c) + S(`M${x - 3} ${y + 9}l6-4M${x - 3} ${y + 18}l6-4`, '#fff', 2, 'stroke-opacity=".7"') + P(`M${x} ${y - 16}q7 8 0 14-7-6 0-14z`, '#ffc02e') + C(x, y - 6, 9, '#ffc02e', 'fill-opacity=".25"');
  return cd(56, 34, '#6ec6ff') + cd(80, 26, '#ffe07a') + cd(104, 34, '#8cf0b4') + ball(80, 96, 47, ['#ffc4e2', '#ee5ea4', '#8d1a62'], P('M24 40h112v50q-7 12-14 0t-14 0-14 2-14 4-14-4-14-2-14 0-14 0z', '#fff6fb') + [[50, 108, '#ffe07a'], [72, 118, '#8cf0b4'], [96, 110, '#6ec6ff'], [112, 120, '#ffe07a'], [60, 128, '#fff'], [88, 131, '#ffe07a']].map(([x, y, c]) => C(x, y, 3.2, c)).join('')) + star(136, 52, 7, '#ffe9a8') + star(24, 60, 6); };
// Vorrat: Planet im Einmachglas
W.pantry = () => { const [g, d] = lin('#ffe2bd', '#d0722a');
  return `<defs>${d}</defs>` + R(34, 38, 92, 104, 24, '#ffe9d2', 'fill-opacity=".2"') + P('M38 104h84v14q0 20-20 20H58q-20 0-20-20z', '#ff9a4a', 'fill-opacity=".55"') + ball(80, 92, 31, ['#ffd7a0', '#f08332', '#983a0e'], E(66, 84, 34, 5, '#fff', 'fill-opacity=".3"') + E(92, 100, 34, 5, '#7a2c08', 'fill-opacity=".35"')) + ball(52, 122, 9, ['#c9f7b0', '#6cc04a', '#2e6b1e']) + ball(106, 124, 11, ['#ffb0a6', '#e5483e', '#8a1822']) +
    R(34, 38, 92, 104, 24, 'none', 'stroke="#fff3e4" stroke-opacity=".75" stroke-width="3.5"') + S('M45 62v46', '#fff', 5, 'stroke-opacity=".6"') + R(38, 18, 84, 24, 8, g) + S('M52 24v12M66 24v12M80 24v12M94 24v12M108 24v12', '#8f430e', 2.5, 'stroke-opacity=".45"'); };
// Fokus: Tomaten-Planet als Uhr
W.focus = () => { const t = Array.from({ length: 12 }, (_, i) => { const a = i * 30, [x, y] = pol(80, 92, 37, a), [q, w] = pol(80, 92, i % 3 ? 33 : 29, a); return `M${x} ${y}L${q} ${w}`; }).join('');
  return ball(80, 92, 48, ['#ffa494', '#ec4238', '#8a1024'], '') + S(t, '#fff', 3, 'stroke-opacity=".75"') + S('M80 92V66M80 92l16 10', '#fff', 5.5) + C(80, 92, 5, '#fff') + P('M80 48q-20-16-36-4 14 2 20 12 8-8 16-6 8-2 16 6 6-10 20-12-16-12-36 4z', '#3fb866') + S('M80 47q-1-14 8-22', '#2f8f4d', 6) + star(136, 52, 7) + star(22, 72, 5, '#fff', .7); };
// Anime & Serien: Planet als Fernseher mit Filmstreifen-Ring
W.media = () => { const [b, f] = ring(80, 90, 67, 18, -14, '#2a1038', 13); const [b2, f2] = ring(80, 90, 67, 18, -14, '#ffd6ef', 4, 'stroke-dasharray="4 6"');
  return S('M80 46L60 16M80 46l24-28', '#ffd6ef', 4) + C(60, 15, 5, '#ffe07a') + C(105, 17, 5, '#6ee7ff') + b + b2 + ball(80, 88, 45, ['#ffc0e6', '#e84da6', '#7a1670'], E(60, 70, 34, 8, '#fff', 'fill-opacity=".15"')) + R(54, 64, 52, 38, 11, '#2a1038') + R(58, 68, 44, 30, 8, '#7ae4ff') + P('M74 74v18l16-9z', '#fff', 'stroke="#fff" stroke-width="3" stroke-linejoin="round"') + f + f2; };
// Spiele: Gamepad-Planet
W.games = () => { const [b, f] = ring(80, 84, 68, 17, 16, '#ffd76a', 6, 'stroke-opacity=".9"');
  return b + ball(80, 84, 46, ['#d9bcff', '#9152f0', '#3c128c'], E(64, 60, 40, 8, '#fff', 'fill-opacity=".15"')) + R(51, 74, 11, 31, 4, '#fff') + R(41, 84, 31, 11, 4, '#fff') + C(97, 96, 7, '#ffd76a') + C(111, 82, 7, '#ff6f91') + C(97, 70, 7, '#6ee7ff') + f + star(132, 30, 8) + star(28, 34, 5, '#fff', .7); };
// Tagebuch: Mond über Buch
W.journal = () => { const [g, d] = lin('#fff7e0', '#eccf96');
  return `<defs>${d}</defs>` + ball(80, 62, 40, ['#fff6d6', '#ffcf66', '#b87414'], crater(66, 48, 8, '#a8690f') + crater(98, 62, 10, '#a8690f') + crater(74, 80, 6, '#a8690f')) + P('M14 98q34-14 66 4 32-18 66-4v38q-34-12-66 4-32-16-66-4z', '#8a4d12') + P('M20 92q32-12 60 6v38q-28-14-60-6z', g) + P('M140 92q-32-12-60 6v38q28-14 60-6z', g) + S('M31 102q20-5 38 4M31 113q20-5 38 4M91 106q18-9 38-4', '#b98a42', 3, 'stroke-opacity=".65"') + P('M110 127l-9-9a5.6 5.6 0 0 1 9-7 5.6 5.6 0 0 1 9 7z', '#f0525a') + star(132, 30, 8) + star(28, 42, 6); };
// Flaggen: Erde mit Fähnchen
W.flags = () => { const fl = (x, y, a, cs) => T(`rotate(${a} ${x} ${y})`, S(`M${x} ${y}v-36`, '#fff', 3) + cs.map((c, i) => R(x + 1, y - 36 + i * 7, 26, 7, 0, c)).join(''));
  return fl(54, 60, -26, ['#1c1c22', '#e0323c', '#ffce2e']) + fl(82, 50, 2, ['#2b62d9', '#fff', '#e0323c']) + fl(108, 62, 30, ['#1f9d58', '#fff', '#f08a24']) + ball(80, 94, 47, ['#a6ecff', '#2f8df0', '#123a9a'], P('M34 78q14-20 34-22 12 4 6 14t-16 12-4 16-14 6-10-12zM88 62q18-8 30 6t10 26-14 8-10-16-18-8zM64 112q14-8 24 0t4 20-16 12-16-16zM104 122q10-4 14 2l-10 10z', '#56d08a')); };
// Quiz: Planet mit Fragezeichen
W.quiz = () => { const [b, f] = ring(80, 86, 67, 18, -16, '#ffe2b8', 4, 'stroke-opacity=".7"');
  return b + ball(80, 86, 46, ['#ffd0a0', '#f27a26', '#8c300c'], E(60, 62, 36, 8, '#fff', 'fill-opacity=".18"') + E(104, 112, 34, 9, '#6e2206', 'fill-opacity=".3"')) + S('M65 73q1-16 16-16 15 1 15 15 0 8-9 13-7 4-7 11', '#fff', 9) + C(80, 111, 5.8, '#fff') + f + T('rotate(-16 80 86)', ball(20, 96, 8, ['#fff', '#7fe0ff', '#1c7ab8'])) + star(132, 34, 8) + star(34, 32, 5, '#fff', .7); };
// Rückblick: Planet aus Kreisdiagramm
W.review = () => { const seg = (a, e, c) => { const [x, y] = pol(80, 84, 70, a), [q, w] = pol(80, 84, 70, e); return P(`M80 84L${x} ${y}A70 70 0 ${e - a > 180 ? 1 : 0} 1 ${q} ${w}z`, c); };
  return T('translate(7 -7)', ball(80, 84, 47, ['#ffe7a0', '#ffc02e', '#b87008'])).replace(/<circle cx="80" cy="84" r="47"/g, '<path d="M80 84V37A47 47 0 0 1 127 84z"').replace(/<path d="M[^"]*" fill="none" stroke="#fff" stroke-opacity="\.5"[^>]*>/, '') + ball(80, 84, 47, ['#a9d4ff', '#3f86f0', '#1b3a9c'], seg(0, 110, '#4fdcc8') + seg(110, 190, '#a07bff')).replace(/<circle cx="80" cy="84" r="47"/g, '<path d="M80 84V37A47 47 0 1 0 127 84z"') + S('M22 128q20-16 40-4t40-6 36-22', '#fff', 4, 'stroke-opacity=".85"') + C(138, 96, 6, '#fff') + star(30, 34, 6); };
// Suche: Lupe über Planet
W.search = () => ball(70, 74, 44, ['#dbe2f5', '#8995b8', '#39415f'], crater(54, 60, 9, '#333b58') + crater(86, 92, 11, '#333b58') + crater(50, 94, 6, '#333b58')) + S('M116 116l24 24', '#ffcf5c', 13) + C(94, 92, 31, '#8fe3ff', 'fill-opacity=".35"') + star(94, 92, 15, '#fff', .95) + C(94, 92, 31, 'none', 'stroke="#fff" stroke-width="7"') + S('M74 86q4-12 14-15', '#fff', 4, 'stroke-opacity=".8"') + star(130, 30, 7);
// Einstellungen: Zahnrad-Planet
W.settings = () => { const teeth = Array.from({ length: 10 }, (_, i) => T(`rotate(${i * 36} 80 84)`, R(71, 24, 18, 22, 5, i < 2 || i > 7 ? '#cdd6ea' : '#8b96b4'))).join('');
  return teeth + ball(80, 84, 48, ['#eef2fc', '#9ba7c6', '#454f70'], '') + C(80, 84, 27, '#1d2236') + ball(80, 84, 21, ['#bff0ff', '#4b9bf5', '#1f3f9e'], E(70, 80, 24, 4, '#fff', 'fill-opacity=".3"')) + star(138, 38, 7) + star(22, 44, 5, '#fff', .7); };
// Start: bewohnter Planet
W.home = () => ball(80, 104, 44, ['#a5e9ff', '#3c8cf0', '#173d9c'], E(66, 76, 60, 18, '#57cf8c') + P('M40 118q20-12 34 0t40-2v34H40z', '#57cf8c', 'fill-opacity=".7"')) + P('M54 48h50v28q-25 8-50 0z', '#fff4e2') + P('M46 52L79 22l33 30q-4 4-8 2L79 33 54 54q-5 2-8-2z', '#f0605a') + R(71, 56, 16, 23, 4, '#7a4a2a') + R(58, 56, 9, 9, 2, '#ffd25e') + R(91, 56, 9, 9, 2, '#ffd25e') + P('M118 50l12 32h-24z', '#2f9d62') + star(34, 40, 7);
// Mehr: das schwarze Loch aus dem App-Symbol, umkreist von kleinen Welten
W.more = () => { const i = 'bh'; const [b, f] = ring(80, 84, 66, 20, -18, `url(#${i})`, 12); const [b2, f2] = ring(80, 84, 50, 13, -18, '#fff3cf', 3.5, 'stroke-opacity=".9"');
  return `<defs><linearGradient id="${i}"><stop stop-color="#ffdf8a"/><stop offset=".5" stop-color="#ff8a3c"/><stop offset="1" stop-color="#b04bff"/></linearGradient></defs>` + C(80, 84, 46, 'none', 'stroke="#ff9d4d" stroke-opacity=".14" stroke-width="12"') + b + b2 + C(80, 84, 33, '#05050c') + C(80, 84, 34, 'none', 'stroke="#ffe3a6" stroke-width="3"') + f2 + f + ball(36, 32, 10, ['#b9f5d0', '#33b877', '#0b5740']) + ball(128, 128, 12, ['#a9d8ff', '#3d8cf5', '#1a3fa8']) + ball(124, 28, 7, ['#ffc4e2', '#ee5ea4', '#8d1a62']) + star(70, 16, 5) + star(28, 126, 6); };

mkdirSync('img/worlds', { recursive: true });
for (const [k, fn] of Object.entries(W)) { n = 0; writeFileSync(`img/worlds/${k}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">${fn().replace(/\n/g, '').replace(/ +\/>/g, '/>')}</svg>\n`); }
console.log(Object.keys(W).length + ' Welten');
