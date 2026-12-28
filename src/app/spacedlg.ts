// The SpaceMouse window: connect one, choose what it moves and how fast, turn any axis round, and watch the cap's
// six motions live so you can see which way is which.
import { dialog } from './ui/topbar';
import { AXES, connect, onChange, save, settings, state } from './spacemouse';
import { esc } from './ui';

export function spaceMouseDialog() {
  const d = dialog('SpaceMouse', '<div class="smw"></div>'),
    body = d.querySelector<HTMLElement>('.smw')!;
  const draw = () => {
    const s = settings();
    body.innerHTML =
      `<p class="st">${
        !state.available
          ? "This browser can't read a SpaceMouse. Use Chrome or Edge, or the FurForm desktop app on a Mac, Windows or Linux computer."
          : state.connected
            ? `<b>${esc(state.name || 'SpaceMouse')}</b> is connected.`
            : 'No SpaceMouse connected yet.'
      }</p>` +
      (state.available
        ? `<button class="go" data-c>${state.connected ? 'Connect another' : 'Connect a SpaceMouse'}</button>`
        : '') +
      `<div class="row"><span>It moves</span><div class="seg"><button data-m="view" class="${s.mode === 'view' ? 'on' : ''}">The view</button><button data-m="part" class="${s.mode === 'part' ? 'on' : ''}">The picked part</button></div></div>` +
      `<label class="row"><span>Speed</span><input type="range" min="0.2" max="3" step="0.1" value="${s.speed}" data-s aria-label="Speed"><i>${s.speed.toFixed(1)}×</i></label>` +
      `<label class="row"><input type="checkbox" data-dom ${s.dominant ? 'checked' : ''}> <span>One motion at a time (the strongest)</span></label>` +
      `<label class="row"><input type="checkbox" data-roll ${s.rollSpins ? 'checked' : ''}> <span>Rolling the cap sideways spins too</span></label>` +
      `<table class="axes"><tr><th>Motion</th><th>Now</th><th>Turn round</th></tr>${AXES.map(
        (a, i) =>
          `<tr><td>${a}</td><td><span class="bar"><i data-a="${i}"></i></span></td><td><input type="checkbox" data-inv="${i}" ${s.invert[i] ? 'checked' : ''} aria-label="Turn ${a.toLowerCase()} round"></td></tr>`,
      ).join('')}</table>` +
      `<p class="hint">The left button fits the view to what's picked; the right button switches between moving the view and moving the part. Without a SpaceMouse, the mouse does the same: drag the empty ground or use the right button to orbit, the middle button or Shift with the right to pan, the wheel to zoom.</p>`;
    live();
  };
  const live = () =>
    body.querySelectorAll<HTMLElement>('[data-a]').forEach(e => {
      const v = state.axes[+e.dataset.a!];
      e.style.left = v < 0 ? `${50 + v * 50}%` : '50%';
      e.style.width = `${Math.abs(v) * 50}%`;
    });
  const off = onChange(() => (body.isConnected ? live() : off()));
  body.onclick = async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-c]')) {
      await connect();
      draw();
    }
    const m = t.closest<HTMLElement>('[data-m]');
    if (m) {
      save({ ...settings(), mode: m.dataset.m as 'view' | 'part' });
      draw();
    }
  };
  body.oninput = e => {
    const t = e.target as HTMLInputElement,
      s = settings();
    if (t.dataset.s !== undefined) {
      s.speed = +t.value;
      t.nextElementSibling!.textContent = `${s.speed.toFixed(1)}×`;
    }
    if (t.dataset.dom !== undefined) s.dominant = t.checked;
    if (t.dataset.roll !== undefined) s.rollSpins = t.checked;
    if (t.dataset.inv !== undefined) s.invert[+t.dataset.inv] = t.checked;
    save(s);
  };
  d.addEventListener('close', () => off());
  draw();
}
