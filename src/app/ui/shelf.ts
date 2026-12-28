// The shelf of shapes on the left, with their pictures, and the view tools on the right.
import { SHAPES } from '../../kernel/shapes';
import type { V3 } from '../../shared/types';
import { addShape, actions } from '../actions';
import { commands, run } from '../commands';
import { icon } from '../icons';
import { sketcher } from '../sketchmode';
import { shelfDrag } from '../tools/shelf';
import { $ } from '../ui';
import { viewport } from '../view';
import { docStore, UNIT_WORD } from '../store';

// ---------- shelf ----------

export function shelf() {
  const s = $('#shelf');
  let hole = false;
  s.innerHTML =
    `<div class="kind" role="group" aria-label="Add shapes as"><button class="on" data-h="">Solid</button><button data-h="1">Hole</button></div>` +
    ['Critter bits', 'Shapes', 'Fursuit bits', 'Maker bits']
      .map(
        (gr, g) =>
          `<h2>${gr}</h2>` +
          (g === 2
            ? `<button class="s up big" data-mk="lib" title="Free heads, protogens, claws, fans and your own files">${icon('shelf')}Fursuit library</button><button class="s up big" data-mk="body" title="A body form from your measurements, for sewing patterns">${icon('paw')}Body form</button><button class="s up big" data-mk="patlib" title="Handpaws, tail, ears, feetpaws and more, sized to you; free makers' patterns; resize a pattern you have">${icon('paw')}Sewing patterns</button><button class="s up big" data-mk="emb" title="Embroidery: lettering, pictures and picked sketches, for any machine">${icon('needle')}Embroidery</button>`
            : '') +
          (g === 3
            ? `<button class="s up big" data-mk="mlib" title="Simple machines, gears, shafts, brackets, motor and board mounts, and kits">${icon('shelf')}Maker library</button><button class="s up big" data-mk="box" title="A box with a lid that screws on">${icon('badge')}Project box</button>`
            : '') +
          Object.entries(SHAPES)
            .filter(([, d]) => d.shelf !== false && (d.critter ? 0 : d.suit ? 2 : d.maker ? 3 : 1) === g)
            .map(
              ([k, d]) =>
                `<button class="s" data-t="${k}" title="Drag onto the rug or onto another part"><i></i>${d.label}</button>`,
            )
            .join(''),
      )
      .join('');
  s.onpointerdown = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.s[data-t]');
    if (b && !sketcher.on) shelfDrag(e, b.dataset.t!, hole);
  };
  s.onkeydown = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.s');
    if (b && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      addShape(b.dataset.t!);
      if (hole) actions.hole();
    }
  };
  s.addEventListener('click', e => {
    const mk = (e.target as HTMLElement).closest<HTMLElement>('[data-mk]');
    if (mk && !sketcher.on) {
      mk.dataset.mk === 'lib'
        ? commands.library()
        : mk.dataset.mk === 'body'
          ? run('bodyform')
          : mk.dataset.mk === 'patlib'
            ? run('patterns')
            : mk.dataset.mk === 'emb'
              ? run('embroider')
              : mk.dataset.mk === 'mlib'
                ? run('makerlib')
                : run('projectbox');
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-h]');
    if (!b) return;
    hole = !!b.dataset.h;
    s.classList.toggle('holes', hole);
    s.querySelectorAll('[data-h]').forEach(x => x.classList.toggle('on', x === b));
  });
}
/** Puts the rendered shape pictures on the shelf buttons. */

export const shelfPics = (p: Record<string, string>) =>
  document.querySelectorAll<HTMLElement>('#shelf .s').forEach(b => {
    if (p[b.dataset.t!]) {
      $('i', b).style.backgroundImage = `url(${p[b.dataset.t!]})`;
      b.classList.add('up');
    }
  });
// ---------- view tools ----------

export function viewTools() {
  const d = $('#viewtools'),
    f: [string, V3, string][] = [
      ['Top', [0, -0.0015, 1], 'rotateX(90deg)'],
      ['Front', [0, -1, 0], ''],
      ['Right', [1, 0, 0], 'rotateY(90deg)'],
      ['Back', [0, 1, 0], 'rotateY(180deg)'],
      ['Left', [-1, 0, 0], 'rotateY(-90deg)'],
      ['Base', [0, -0.0015, -1], 'rotateX(-90deg)'],
    ];
  d.innerHTML = `<button data-v="units" class="units" title="Measuring in millimetres. Click to change." aria-label="Units: millimetres. Click to change.">mm</button><div id="cube"><div>${f.map(([n, , t], i) => `<button data-i="${i}" style="transform:${t} translateZ(26px)" aria-label="Look from ${n.toLowerCase()}">${n}</button>`).join('')}</div></div><div class="col"><button data-v="fit" title="Zoom to fit" aria-label="Zoom to fit">${icon('fit')}</button><button data-v="flat" title="Flat view, without perspective" aria-label="Flat view">${icon('flat')}</button></div>`;
  d.onclick = e => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button) return;
    if (button.dataset.i) viewport.look(f[+button.dataset.i][1]);
    else if (button.dataset.v === 'fit') viewport.fit();
    else if (button.dataset.v === 'units')
      run('units ' + ({ mm: 'cm', cm: 'in', in: 'mm' } as const)[docStore.doc.units]);
    else {
      viewport.setFlat(!viewport.flat);
      button.classList.toggle('on', viewport.flat);
    }
  };
  const c = $('#cube > div'),
    units = d.querySelector<HTMLElement>('[data-v=units]')!;
  viewport.onFrame.push(() => {
    const u = docStore.doc.units;
    if (units.textContent !== u) {
      units.textContent = u;
      units.title = `Measuring in ${UNIT_WORD[u]}. Click to change.`;
      units.setAttribute('aria-label', `Units: ${UNIT_WORD[u]}. Click to change.`);
    }
  });
  viewport.onFrame.push(() => {
    const v = viewport.cam.position.clone().sub(viewport.orbit.target).normalize(),
      el = (Math.asin(Math.max(-1, Math.min(1, v.z))) * 180) / Math.PI,
      az = (Math.atan2(v.x, -v.y) * 180) / Math.PI;
    c.style.transform = `rotateX(${-el}deg) rotateY(${-az}deg)`;
  });
}
