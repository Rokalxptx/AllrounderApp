// Zum Aktualisieren nach unten ziehen (wichtig in der iPhone-App ohne Browser-Leiste)
import { icon } from './icons.js';

export function initPullToRefresh(onRefresh) {
  if (!('ontouchstart' in window)) return;
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.innerHTML = icon('refresh', 20);
  document.body.appendChild(ind);
  let y0 = null, dy = 0, busy = false;
  const TH = 72;
  addEventListener('touchstart', e => {
    if (busy || window.scrollY > 0 || document.querySelector('.sheet-backdrop') || e.touches.length > 1) { y0 = null; return; }
    if (e.target.closest('[data-swipe], input, textarea, select, .chips, .preset-row')) { y0 = null; return; }
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (window.scrollY > 0) { dy = 0; }
    const p = Math.min(1, dy / TH);
    ind.style.transform = `translate(-50%, ${Math.min(dy * .6, 70) - 50}px) rotate(${p * 270}deg)`;
    ind.style.opacity = p;
    ind.classList.toggle('ready', dy >= TH);
  }, { passive: true });
  addEventListener('touchend', async () => {
    if (y0 == null) return;
    y0 = null;
    if (dy >= TH) {
      busy = true;
      ind.classList.add('spin');
      ind.style.transform = 'translate(-50%, 10px)';
      try { await onRefresh(); } catch { /* */ }
      ind.classList.remove('spin', 'ready');
      busy = false;
    }
    ind.style.transform = 'translate(-50%, -50px)'; ind.style.opacity = 0;
    dy = 0;
  });
}
