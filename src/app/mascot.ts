// The critter in the corner: watches your pointer, reacts to what happens, naps when you wander off.
import { sona, portrait, dressed, noise } from './critters';
import { moods } from './tools';
import { buzz } from './platform';
const still = matchMedia('(prefers-reduced-motion:reduce)');
/** Starts the critter in the corner. Called once. */
export function mascot() {
  const el = document.getElementById('pal')!,
    face = el.querySelector('button')!;
  let calm = 0,
    nap = 0,
    raf = 0;
  const draw = () => {
      face.innerHTML = portrait(sona(), true);
      face.setAttribute('aria-label', `${sona().name} the ${sona().kind.toLowerCase()}. Press to boop.`);
    },
    mood = (m: string, ms = 1500) => {
      el.dataset.m = m;
      clearTimeout(calm);
      calm = window.setTimeout(() => {
        el.dataset.m = '';
      }, ms);
    };
  const wake = () => {
    if (el.dataset.m === 'nap') el.dataset.m = '';
    clearTimeout(nap);
    nap = window.setTimeout(() => {
      el.dataset.m = 'nap';
    }, 90000);
  };
  draw();
  dressed.push(draw);
  wake();
  moods.push(k => {
    wake();
    mood(k, k === 'oops' ? 2600 : 1300);
    noise(k === 'oops' ? 'whine' : 'mrrp');
  });
  addEventListener(
    'pointermove',
    e => {
      wake();
      if (raf || still.matches) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = face.getBoundingClientRect(),
          x = e.clientX - r.left - r.width / 2,
          y = e.clientY - r.top - r.height / 2,
          l = Math.hypot(x, y) || 1,
          k = Math.min(1, l / 160);
        face.style.setProperty('--lx', ((x / l) * k * 2.4).toFixed(2) + 'px');
        face.style.setProperty('--ly', ((y / l) * k * 2.6).toFixed(2) + 'px');
      });
    },
    { passive: true },
  );
  addEventListener('keydown', wake);
  const blink = () => {
    if (!document.hidden && !still.matches && !el.dataset.m) {
      el.classList.add('blink');
      setTimeout(() => el.classList.remove('blink'), 130);
    }
    setTimeout(blink, 2600 + Math.random() * 3800);
  };
  blink();
  const boop = () => {
    wake();
    mood('happy', 1400);
    noise('boop', true);
    buzz(true);
    el.classList.remove('boop');
    void el.offsetWidth;
    el.classList.add('boop');
    for (let i = 0; i < 5; i++) {
      const h = document.createElement('i');
      h.className = 'heart';
      h.style.cssText = `--x:${(Math.random() * 90 - 45) | 0}px;--d:${i * 60}ms;--r:${(Math.random() * 50 - 25) | 0}deg`;
      el.append(h);
      setTimeout(() => h.remove(), 1500);
    }
  };
  face.onclick = boop;
  return boop;
}
