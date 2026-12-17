// Kochmodus: Schritt für Schritt, große Schrift, Bildschirm bleibt an
import { esc } from '../util.js';
import { icon } from '../icons.js';
import { fmtQty } from '../services/shopping.js';

let lock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) lock = await navigator.wakeLock.request('screen');
    else { await lock?.release(); lock = null; }
  } catch { lock = null; }
}

export function openCookMode(r, servings = 1) {
  let step = -1; // -1 = Zutaten
  const done = new Set();
  const wrap = document.createElement('div');
  wrap.className = 'cook';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', `Kochmodus: ${r.name}`);
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  keepAwake(true);
  const onVis = () => { if (!document.hidden && wrap.isConnected) keepAwake(true); };
  document.addEventListener('visibilitychange', onVis);
  const close = () => { keepAwake(false); document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; wrap.remove(); };
  const total = r.steps.length;
  const render = () => {
    const ing = step === -1;
    wrap.innerHTML = `
      <div class="cook-top"><button class="icon-btn" data-x aria-label="Schließen">${icon('x', 22)}</button><b>${esc(r.name)}</b><span class="muted small">${ing ? 'Zutaten' : `Schritt ${step + 1} von ${total}`}</span></div>
      <div class="cook-dots">${['', ...r.steps].map((_, i) => `<i class="${i - 1 === step ? 'on' : i - 1 < step ? 'past' : ''}"></i>`).join('')}</div>
      <div class="cook-body">${ing
        ? `<div class="cook-h">Zutaten für ${servings} Portion${servings > 1 ? 'en' : ''}</div><ul class="cook-ing">${r.ingredients.map((x, i) => `<li data-i="${i}" class="${done.has(i) ? 'done' : ''}"><span class="ck">${done.has(i) ? icon('check', 16) : ''}</span><span>${esc(x.name)}</span><b>${esc(fmtQty(Math.round(x.qty * servings * 100) / 100, x.unit))}</b></li>`).join('')}</ul><p class="muted small">Tippe an, was du schon bereitgelegt hast. Der Bildschirm bleibt an, solange der Kochmodus offen ist.</p>`
        : `<div class="cook-step">${esc(r.steps[step])}</div>`}</div>
      <div class="cook-nav"><button class="btn ghost" data-prev ${step === -1 ? 'disabled' : ''}>${icon('left', 18)} Zurück</button>
        ${step === total - 1 ? `<button class="btn" data-x>Fertig</button>` : `<button class="btn" data-next>${step === -1 ? 'Los geht’s' : 'Weiter'} ${icon('right', 18)}</button>`}</div>`;
  };
  wrap.addEventListener('click', e => {
    if (e.target.closest('[data-x]')) return close();
    if (e.target.closest('[data-next]')) { step = Math.min(total - 1, step + 1); return render(); }
    if (e.target.closest('[data-prev]')) { step = Math.max(-1, step - 1); return render(); }
    const li = e.target.closest('[data-i]');
    if (li) { const i = Number(li.dataset.i); done.has(i) ? done.delete(i) : done.add(i); render(); }
  });
  // Wischen zum Blättern
  let x0 = null;
  wrap.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  wrap.addEventListener('touchend', e => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) < 60) return;
    step = dx < 0 ? Math.min(total - 1, step + 1) : Math.max(-1, step - 1); render();
  });
  const onKey = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { step = Math.min(total - 1, step + 1); render(); } if (e.key === 'ArrowLeft') { step = Math.max(-1, step - 1); render(); } };
  document.addEventListener('keydown', onKey);
  render();
}
