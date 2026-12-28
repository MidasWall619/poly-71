// The command bar: typing commands with suggestions as you go, and stepping back through earlier ones.
import { suggest, run } from '../commands';
import { $, esc } from '../ui';

// ---------- command bar ----------
export const past: string[] = [];
export let back = -1;
/** Sets up the command bar: typing, suggestions and running a command. Called once. */

export function command() {
  const input = $<HTMLInputElement>('#line'),
    s = $('#sug');
  let at = 0,
    list = suggest('');
  const show = () => {
      list = suggest(input.value);
      at = 0;
      s.innerHTML = list
        .map(
          (c, k) =>
            `<button type="button" tabindex="-1" class="${k === 0 ? 'on' : ''}" data-i="${k}"><b>${esc(c.eg)}</b><span>${esc(c.d)}</span></button>`,
        )
        .join('');
      s.classList.toggle('on', document.activeElement === input && list.length > 0);
    },
    mark = () => s.querySelectorAll('button').forEach((button, k) => button.classList.toggle('on', k === at));
  const go = (t: string) => {
    input.blur();
    if (run(t)) {
      if (t.trim()) past.unshift(t);
      back = -1;
      input.value = '';
    } else {
      input.focus();
      show();
    }
  }; // let go first, so a window that opens hands focus back to the page
  input.oninput = show;
  input.onfocus = show;
  input.onblur = () => s.classList.remove('on');
  $('#cmd form').onsubmit = e => {
    e.preventDefault();
    const w = input.value.trim().split(/\s+/);
    if (at > 0 && w.length < 2) go(list[at].n);
    else go(input.value);
  };
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      input.value = '';
      input.blur();
    }
    if (e.key === 'Tab' && list[at]) {
      e.preventDefault();
      input.value = list[at].n + ' ';
      show();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!input.value || back >= 0) {
        back = Math.max(-1, Math.min(past.length - 1, back + (e.key === 'ArrowUp' ? 1 : -1)));
        input.value = past[back] || '';
        show();
      } else {
        at = (at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
        mark();
      }
    }
  };
  s.onpointerdown = e => {
    e.preventDefault();
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (!b) return;
    const c = list[+b.dataset.i!],
      typed = input.value.trim().split(/\s+/);
    if (typed.length > 1) go(input.value);
    else go(c.n);
  };
  return (k: string) => {
    input.value = k;
    input.focus();
    input.setSelectionRange(k.length, k.length);
    show();
  };
}
