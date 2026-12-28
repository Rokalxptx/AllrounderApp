// Übungen aus dem Katalog aussuchen
import { esc } from '../util.js';
import { openSheet } from '../ui.js';
import { icon } from '../icons.js';
import { parseExercises } from '../services/fitness.js';
import { EXERCISES, GROUPS, findExercise, sameExercise, groupsFor, MUSCLES, musclesOf, muscleCount } from '../data/exercises.js';

const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ß]+/g, ' ').trim();

// Farbiges Schild für eine Muskelgruppe, z. B. „Brust“ oder „Brust 2“
const tag = (g, n) => `<span class="mus" data-m="${g}">${esc(MUSCLES[g])}${n > 1 ? ` <b>${n}</b>` : ''}</span>`;
// Schild einer Übung und was sonst noch mitarbeitet
export function muscleLine(name) {
  const { main, also } = musclesOf(name);
  return main ? `<span class="mus-line">${tag(main)}${also ? `<span class="mus-also">auch ${esc(also)}</span>` : ''}</span>` : '';
}
// Alle Muskelgruppen eines Trainings
export const muscleTags = exercises => { const c = muscleCount(exercises); return c.length ? `<span class="mus-line">${c.map(([g, n]) => tag(g, n)).join('')}</span>` : ''; };

// workout: { name, exercises } ; onDone(neueListe) läuft beim Schließen, wenn sich etwas geändert hat
export function pickExercises(workout, onDone) {
  const start = workout.exercises.map(x => ({ ...x }));
  let list = [...start];
  const fit = groupsFor(workout.name, start);
  const own = start.filter(x => !findExercise(x.name));
  const has = name => list.some(x => sameExercise(x.name, name));
  let group = 'fit', q = '';
  // Training ohne Geräte: passende Übungen gleich vorfiltern
  let free = /zuhause|zu hause|home/i.test(workout.name) || (start.length > 0 && start.every(x => findExercise(x.name)?.free));

  const row = x => { const cur = list.find(y => sameExercise(y.name, x.name)) || x;
    return `<li><label class="ex-pick"><input type="checkbox" class="check" data-ex="${esc(x.name)}" ${has(x.name) ? 'checked' : ''}><span class="grow"><span class="title">${esc(x.name)}</span><span class="meta">${cur.sets} × ${esc(cur.reps)}${x.gear ? ` · ${esc(x.gear)}` : ''}</span>${muscleLine(x.name)}</span></label></li>`; };
  const section = (label, items) => items.length ? `<div class="group-label">${esc(label)}</div><ul class="list">${items.map(row).join('')}</ul>` : '';
  const chips = () => `<button type="button" class="chip ${free ? 'on' : ''}" data-free aria-pressed="${free}">${free ? icon('check', 13) : ''}Ohne Geräte</button>${[['fit', fit.length === Object.keys(GROUPS).length ? 'Alle' : 'Passend'], ...Object.entries(GROUPS)].map(([k, l]) => `<button type="button" class="chip ${group === k ? 'on' : ''}" data-g="${k}">${esc(l)}</button>`).join('')}`;
  function results() {
    const words = plain(q).split(' ').filter(Boolean);
    const wasIn = x => start.some(y => sameExercise(y.name, x.name));
    const pool = EXERCISES.filter(x => !free || x.free || wasIn(x));
    if (words.length) {
      const match = x => { const t = plain(`${x.name} ${x.words || ''} ${x.gear || ''} ${GROUPS[x.group] || ''}`), tight = t.replaceAll(' ', ''); return words.every(w => t.includes(w) || tight.includes(w)); }; // „pushup“ findet auch „push-ups“
      const extra = list.filter(x => !findExercise(x.name));
      const found = [...extra, ...pool].filter(match);
      return (found.length ? section(`${found.length} Treffer`, found) : '<div class="empty">Nichts gefunden.</div>')
        + (has(q) || findExercise(q) ? '' : `<button type="button" class="btn ghost sm" data-own style="margin-top:10px">${icon('plus', 15)} „${esc(q.trim())}“ als eigene Übung</button>`);
    }
    return (group === 'fit' ? section('Eigene Übungen', [...own, ...list.filter(x => !findExercise(x.name) && !own.some(o => sameExercise(o.name, x.name)))]) : '')
      + (group === 'fit' ? fit : [group]).map(g => section(GROUPS[g], pool.filter(x => x.group === g))).join('');
  }

  openSheet(`Übungen für ${workout.name || 'dein Training'}`, `<div class="searchbox">${icon('search', 18)}<input type="search" id="ex-q" placeholder="Übung suchen" aria-label="Übung suchen" autocomplete="off"></div>
    <div class="chips" data-chips></div><div data-results></div>
    <div class="ex-foot"><div data-sum></div><button type="button" class="btn" data-close></button></div>`, {
    onMount(el) {
      const $c = el.querySelector('[data-chips]'), $r = el.querySelector('[data-results]'), $b = el.querySelector('.ex-foot .btn'), $q = el.querySelector('#ex-q');
      const count = () => { $b.textContent = `Fertig · ${list.length} ${list.length === 1 ? 'Übung' : 'Übungen'}`; el.querySelector('[data-sum]').innerHTML = muscleTags(list); };
      const draw = () => { const left = $c.scrollLeft; $c.innerHTML = chips(); $c.scrollLeft = left; $r.innerHTML = results(); };
      draw(); count();
      $q.oninput = () => { q = $q.value; $r.innerHTML = results(); };
      $c.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.g) { group = b.dataset.g; q = $q.value = ''; } else free = !free;
        draw();
      };
      $r.onchange = e => {
        const name = e.target.dataset.ex; if (!name) return;
        // Wieder angehakt: eigene Sätze und Wiederholungen behalten
        if (e.target.checked) { if (!has(name)) { const x = start.find(y => sameExercise(y.name, name)) || findExercise(name) || { name, sets: 3, reps: '10' }; list.push({ name: x.name, sets: x.sets, reps: x.reps }); } }
        else list = list.filter(x => !sameExercise(x.name, name));
        count();
      };
      $r.onclick = e => { if (!e.target.closest('[data-own]')) return; const [x] = parseExercises(q); if (x && !has(x.name)) list.push(x); q = $q.value = ''; group = 'fit'; draw(); count(); };
    },
    onClose() { if (JSON.stringify(list) !== JSON.stringify(start)) onDone(list); },
  });
}
