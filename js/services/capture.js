// Schnell erfassen: Text → Aufgabe oder Termin
import { state, save, uid } from '../store.js';
import { relDay, esc, today } from '../util.js';
import { parseNatural, describe } from './natural.js';

export function guessKind(p) { return p.time ? 'event' : 'todo'; }

export function addFromText(text, kind) {
  const p = parseNatural(text);
  if (!p.title) return null;
  kind ||= guessKind(p);
  if (kind === 'event') {
    const ev = { id: uid(), title: p.title, date: p.date || today(), time: p.time || '', endTime: p.endTime || '', allDay: !p.time, repeat: p.repeat, remind: p.time ? '15' : '', color: '', note: '' };
    state.events.push(ev);
    save();
    return { kind, item: ev, p };
  }
  const td = { id: uid(), title: p.title, done: false, due: p.date, priority: p.priority, category: p.category, repeat: p.repeat, subtasks: [], createdAt: Date.now() };
  state.todos.push(td);
  save();
  return { kind, item: td, p };
}

export function previewHtml(text, kind) {
  if (!text.trim()) return '';
  const p = parseNatural(text);
  const k = kind || guessKind(p);
  const bits = describe(p, relDay);
  return `<span class="nl-kind">${k === 'event' ? 'Termin' : 'Aufgabe'}</span> <b>${esc(p.title || '…')}</b>${bits.map(b => ` <span class="nl-chip">${esc(b)}</span>`).join('')}`;
}

