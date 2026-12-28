// The little value box that follows a change in progress, for typing an exact number.
import { evalExpr } from '../../shared/expr';
import { icon } from '../icons';
import { docStore, unitFactor, fmt } from '../store';
import { hud, vec } from '../tools';
import { viewport } from '../view';
import { setOp } from './ops';
import { pointer } from './state';

// the little value box that follows an operation
export function pill() {
  const o = docStore.op;
  if (!o) {
    pointer.pillEl?.remove();
    pointer.pillEl = null;
    pointer.pillKind = '';
    return;
  }
  const fam = o.kind === 'round' || o.kind === 'bevel' ? 'edge' : o.kind;
  if (!pointer.pillEl || pointer.pillKind !== fam + o.id) {
    pointer.pillEl?.remove();
    pointer.pillKind = fam + o.id;
    const e = (pointer.pillEl = document.createElement('div'));
    e.className = 'pill';
    e.setAttribute('role', 'group');
    e.innerHTML =
      (fam === 'edge'
        ? `<button data-m="round">Round</button><button data-m="bevel">Bevel</button>`
        : `<b>${{ push: 'Push or pull', hollow: 'Wall', height: 'Height' }[o.kind as 'push']}</b>`) +
      `<input type="text" inputmode="decimal" spellcheck="false" aria-label="Amount"><span class="u"></span><button data-m="ok" title="Keep it (Enter)" aria-label="Keep">${icon('ok')}</button><button data-m="no" title="Cancel (Esc)" aria-label="Cancel">${icon('x')}</button><p></p>`;
    hud().append(e);
    const input = e.querySelector('input')!;
    e.onclick = ev => {
      const m = (ev.target as HTMLElement).closest('button')?.dataset.m;
      if (m === 'ok') docStore.endOp(true);
      else if (m === 'no') docStore.endOp(false);
      else if (m) setOp(Math.abs(docStore.op!.v), m as any);
    };
    input.oninput = () => {
      try {
        setOp(evalExpr(input.value) * (/[a-z"']/i.test(input.value) ? 1 : unitFactor()));
      } catch {
        /* still typing */
      }
    };
    input.onkeydown = ev => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        void docStore.settled().then(() => docStore.endOp(true));
      }
      if (ev.key === 'Escape') docStore.endOp(false);
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setOp(docStore.op!.v + (ev.key === 'ArrowUp' ? 1 : -1) * (docStore.doc.snap || 0.1));
        input.value = fmt(docStore.op!.v);
        input.select();
      }
    };
    input.value = fmt(o.v);
    if (matchMedia('(hover:hover)').matches)
      setTimeout(() => {
        input.focus();
        input.select();
      });
  }
  const e = pointer.pillEl!,
    i = e.querySelector('input')!,
    s = viewport.screen(vec(o.at));
  e.style.transform = `translate(${Math.min(viewport.w - 280, Math.max(90, s.x + 34))}px,${Math.min(viewport.h - 170, Math.max(70, s.y + 22))}px)`;
  if (document.activeElement !== i || pointer.drag) i.value = fmt(o.v);
  e.querySelector('.u')!.textContent = docStore.doc.units;
  e.querySelectorAll('[data-m]').forEach(x =>
    (x as HTMLElement).classList.toggle('on', (x as HTMLElement).dataset.m === o.kind),
  );
  const bad =
    o.kind === 'height'
      ? o.v < 0 && o.target
        ? 'Cuts into the part'
        : ''
      : docStore.built.get(o.id)?.errors[o.stepIdx];
  const p = e.querySelector('p')!;
  p.textContent = bad || '';
  p.className = o.kind === 'height' ? '' : 'bad';
}
