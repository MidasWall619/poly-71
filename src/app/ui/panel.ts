// The details panel for what's picked: name, size, position, turn, colour, fluff and each shape's own settings, all
// typed in with units and sums.
import { repick } from '../repick';
import * as THREE from 'three';
import { evalExpr } from '../../shared/expr';
import { fmt, docStore, boundsAll, unitFactor, tidy3, tidy, euler, UNIT_WORD } from '../store';
import { setSize } from '../tools/overlay';
import { cap, $, esc, SWATCH } from '../ui';
import type { Step, V3 } from '../../shared/types';
import { SHAPES, scaleAllOf } from '../../kernel/shapes';
/** Catalogue parts made to a published size: scaled, they no longer match it. */
const STANDARD = 'bolt nut tap rod screwhole insert bearing nuttrap nemamount servopocket boardmount cellholder mgn12 gt2pulley idler sprocket vslot tnut extbracket panelcut fanmount bayonet pk2e goprotab lensspacer tieanchor cableclip dragchain'.split(' ');
import { actions } from '../actions';
import { icon } from '../icons';
import { sketcher } from '../sketchmode';
import { toast } from '../tools';
import { run } from '../commands';
import { BODY_USES, type BodyPiece } from '../../shared/pattern/bodyform';

// ---------- details panel ----------
export const num = (s: string, len = true) => evalExpr(s) * (len && !/[a-z"']/i.test(s) ? unitFactor() : 1);
export let panelKey = '';
export const getters = new Map<string, () => string>(),
  setters = new Map<string, (s: string) => void>();
/** A box to type a value in. A length's box shows its unit inside, at the right: "40 mm". */
export const inp = (id: string, label: string, get: () => string, set: (s: string) => void, text = false, unit = '') => {
  getters.set(id, get);
  setters.set(id, set);
  const box = `<input type="text" data-f="${id}" ${text ? '' : 'inputmode="decimal"'} aria-label="${esc(label)}${unit ? ` in ${UNIT_WORD[unit as 'mm'] ?? unit}` : ''}" spellcheck="false">`;
  return unit ? `<span class="uw">${box}<i class="u" aria-hidden="true">${unit}</i></span>` : box;
};
export const field = (id: string, label: string, get: () => string, set: (s: string) => void, text = false, unit = '') =>
  `<label class="f${text ? ' w' : ''}"><span>${label}</span>${inp(id, label, get, set, text, unit)}</label>`;
/** The design's unit, for the boxes that take lengths. */
const U = () => docStore.doc.units;
export const sizes = () =>
  [0, 1, 2]
    .map(i =>
      inp(
        'sz.' + i,
        ['Width', 'Depth', 'Height'][i],
        () => fmt(boundsAll(docStore.picked).getSize(new THREE.Vector3()).toArray()[i], 3),
        s => setSize(i, num(s)),
        false,
        U(),
      ),
    )
    .join('');
export const STEP: Record<Step['type'], string> = {
  round: 'Round edges',
  bevel: 'Bevel edges',
  push: 'Push or pull',
  hollow: 'Hollow',
  flip: 'Flip',
  slice: 'Cut flat',
  thin: 'Simplify',
  grid: 'Repeat in rows',
  ring: 'Repeat in a ring',
};
export const SF: Record<string, [string, string, 'len' | 'int' | 'deg'][]> = {
  round: [['v', 'Radius', 'len']],
  bevel: [['v', 'Size', 'len']],
  push: [['v', 'Distance', 'len']],
  hollow: [['v', 'Wall', 'len']],
  flip: [],
  slice: [['v', 'Distance in', 'len']],
  thin: [['v', 'Allowed error', 'len']],
  grid: [
    ['nx', 'Across', 'int'],
    ['ny', 'Back', 'int'],
    ['nz', 'Up', 'int'],
    ['dx', 'Spacing across', 'len'],
    ['dy', 'Spacing back', 'len'],
    ['dz', 'Spacing up', 'len'],
  ],
  ring: [
    ['n', 'Copies', 'int'],
    ['r', 'Radius', 'len'],
    ['angle', 'Angle', 'deg'],
  ],
};
/** Draws the side panel for what's picked: name, size, position, colour and the rest. */

export function panel() {
  const p = $('#panel'),
    l = docStore.picked;
  if (!l.length || sketcher.on || docStore.tool === 'measure') {
    if (panelKey) {
      p.innerHTML = '';
      panelKey = '';
    }
    return;
  }
  const node = l[0],
    cur = () => docStore.node(node.id)!,
    built = docStore.built.get(node.id),
    one = l.length === 1,
    key = [
      l.map(node => node.id),
      l.map(node => [
        node.hole,
        node.color,
        node.hidden,
        node.locked,
        node.fur?.mark,
        node.fur?.c2,
        !node.fur,
        node.tie,
      ]),
      one && [
        node.steps.map(s => s.type),
        node.params.head,
        node.params.style,
        node.params.size,
        built?.mesh,
        built?.open,
        built?.errors,
        built?.fatal,
        node.params.op,
        scaleAllOf(node), // the overall-scale box and its note come and go with it
      ],
      docStore.doc.units,
    ].join('|');
  if (key !== panelKey) {
    panelKey = key;
    getters.clear();
    setters.clear();
    const d = SHAPES[node.type],
      col = l.every(x => x.color === node.color) ? node.color : '';
    const sty = `<div class="seg"><button data-a="solid" class="${l.every(node => !node.hole) ? 'on' : ''}">${icon('solid')}Solid</button><button data-a="hole" class="${l.every(node => node.hole) ? 'on' : ''}">${icon('hole')}Hole</button></div><div class="sw">${SWATCH.map(c => `<button data-c="${c}" style="background:${c}" class="${c === col && !node.hole ? 'on' : ''}" aria-label="Colour ${c}"></button>`).join('')}<label title="Any colour"><input type="color" value="${col || '#e5483d'}" aria-label="Any colour"></label></div>${
      l.every(node => node.hole)
        ? ''
        : `<button class="tb wide fl${node.fur ? ' on' : ''}" data-a="fluff">${icon('fluff')}${node.fur ? 'Fluffy' : 'Make it fluffy'}</button>${
            node.fur
              ? field(
                  'fur',
                  'Fluff length',
                  () => fmt(docStore.picked[0]?.fur?.len ?? 0),
                  s => actions.fluff(Math.max(0, num(s))),
                  false,
                  U(),
                ) +
                `<div class="seg mk">${(['plain', 'spots', 'stripes', 'tips'] as const).map(m => `<button data-m="${m}" class="${(node.fur!.mark || 'plain') === m ? 'on' : ''}">${cap(m)}</button>`).join('')}</div>${(node.fur.mark || 'plain') !== 'plain' ? `<label class="f"><span>Marking colour</span><input type="color" class="mc" value="${/^#[0-9a-f]{6}$/i.test(node.fur.c2 || '') ? node.fur.c2 : '#ffffff'}"></label>` : ''}<p class="note">Fluff is for looks. Exports come out smooth.</p>`
              : ''
          }`
    }`;
    if (!one)
      p.innerHTML = `<div class="head"><b style="flex:1;padding:4px 8px;font-size:16px">${l.length} parts</b><button class="ib" data-a="hide" title="Hide" aria-label="Hide">${icon('eye')}</button></div>${sty}<div class="grp"><div class="tri"><span>Size</span>${sizes()}</div><div class="tri units"><span>Units</span><div class="seg" role="radiogroup" aria-label="Units">${(['mm', 'cm', 'in'] as const).map(u => `<button role="radio" aria-checked="${docStore.doc.units === u}" data-a="units:${u}" class="${docStore.doc.units === u ? 'on' : ''}" title="${UNIT_WORD[u]}">${u}</button>`).join('')}</div></div></div><p class="note" data-t="size"></p>`;
    else {
      const set =
          (k: string, kind = 'len') =>
          (s: string) => {
            if (kind === 'text') return docStore.set(docStore.patch(node.id, { params: { ...cur().params, [k]: s } }));
            let v = num(s, kind === 'len');
            const f = d.fields.find(x => x[0] === k);
            if (kind === 'int') v = Math.round(v);
            if (f?.[2] !== undefined && v < f[2])
              throw new Error(`${f[1]} can't go below ${kind === 'len' ? fmt(f[2]) : f[2]}.`);
            if (f?.[3] !== undefined && v > f[3]) throw new Error(`${f[1]} can't go above ${f[3]}.`);
            docStore.set(docStore.patch(node.id, { params: { ...cur().params, [k]: tidy(v) } }));
          },
        get =
          (k: string, kind = 'len') =>
          () => {
            const v = cur().params[k] ?? d.params[k];
            return kind === 'text' ? String(v) : kind === 'len' ? fmt(+v, 3) : String(+(+v).toFixed(4));
          };
      let fs =
        node.params.op === 'lines'
          ? []
          : node.params.op === 'revolve'
            ? [['angle', 'Angle', 1, 360, 'deg'] as any]
            : node.type === 'loft'
              ? d.fields.filter((f: any) => loftField(node, f[0]))
              : node.type === 'bodyform'
                ? d.fields.filter(
                    (f: any) => f[0] === 'piece' || BODY_USES[node.params.piece as BodyPiece]?.includes(f[0]),
                  )
                : d.fields;
      const k = scaleAllOf(node);
      if (k !== 1) fs = [...fs, ['scaleAll', 'Overall scale', 0.001, 1000, 'ratio'] as any]; // only once it has been resized
      p.innerHTML = `<div class="head">${inp(
        'name',
        'Name',
        () => cur().name,
        s => docStore.set(docStore.patch(node.id, { name: s.trim() || d.label })),
        true,
      )}<button class="ib" data-a="hide" title="Hide" aria-label="Hide">${icon('eye')}</button><button class="ib${node.locked ? ' on' : ''}" data-a="lock" title="Lock in place" aria-label="Lock">${icon('lock')}</button></div>${sty}
<div class="grp">${fs
        .map((f: any) =>
          String(f[4] || '').startsWith('choice:')
            ? `<label class="f"><span>${f[1]}</span><select data-ch="${f[0]}">${f[4]
                .slice(7)
                .split(',')
                .map((o: string) => {
                  const [v, t] = o.split('=');
                  return `<option value="${v}"${String(node.params[f[0]] ?? d.params[f[0]]) === v ? ' selected' : ''}>${t}</option>`;
                })
                .join('')}</select></label>`
            : field('p.' + f[0], f[1], get(f[0], f[4] || 'len'), set(f[0], f[4] || 'len'), f[4] === 'text', (f[4] || 'len') === 'len' ? U() : f[4] === 'deg' ? '°' : ''),
        )
        .join(
          '',
        )}${node.type === 'sketch' ? `<button class="tb wide" data-a="edit">${icon('sketch')}Edit sketch</button>` : ''}</div>
${k !== 1 ? `<p class="note">Scaled evenly to ${+(k * 100).toFixed(1)}%. The sizes above are its own, before scaling${STANDARD.includes(node.type) ? ', so it is no longer the standard size they name' : ''}.</p>` : ''}${built?.mesh && (node.type === 'mesh' || node.type === 'group') ? `<p class="note">${built.mesh.toLocaleString()} triangles${built.open ? ". The surface has gaps, so it can't be cut or joined" : ''}.</p>` : ''}${node.credit ? `<p class="note">Made by ${node.credit.url && /^https?:/.test(node.credit.url) ? `<a href="${esc(node.credit.url)}" target="_blank" rel="noopener">${esc(node.credit.by)}</a>` : esc(node.credit.by)}${node.credit.lic ? `, ${esc(node.credit.lic)}` : ''}.</p>` : ''}${built?.fatal ? `<p class="note bad">${esc(built.fatal)}</p>` : ''}
${
  node.steps.length
    ? `<div class="grp"><h3>Steps</h3>${node.steps
        .map(
          (s, i) =>
            `<div class="step${built?.errors[i] ? ' bad' : ''}"><header>${STEP[s.type]}${s.type === 'flip' ? ' ' + (s as any).axis.toUpperCase() : ''}<button class="ib" data-d="${i}" title="Remove this step" aria-label="Remove this step">${icon('x')}</button></header>${SF[
              s.type
            ]
              .map(([k, t, kd]) =>
                field(
                  `s.${i}.${k}`,
                  t,
                  () => {
                    const v = (cur().steps[i] as any)?.[k];
                    return kd === 'len' ? fmt(v, 3) : String(v);
                  },
                  str => {
                    let v = num(str, kd === 'len');
                    if (kd === 'int') v = Math.max(1, Math.round(v));
                    if (k === 'v' && s.type !== 'push' && !(v > 0)) throw new Error('This needs to be more than zero.');
                    docStore.set(
                      docStore.patch(node.id, {
                        steps: cur().steps.map((q, j) => (j === i ? ({ ...q, [k]: tidy(v) } as Step) : q)),
                      }),
                    );
                  },
                  false,
                  kd === 'len' ? U() : '',
                ),
              )
              .join(
                '',
              )}${built?.errors[i] ? `<p>${esc(built.errors[i])}</p>` : built?.notes?.[i] ? `<p class="note">${esc(built.notes[i]!)}</p>` : ''}${(built?.errors[i] || built?.notes?.[i]) && 'refs' in s ? `<button class="tb" data-repick="${i}">Pick again</button>` : ''}</div>`,
        )
        .join('')}</div>`
    : ''
}
<div class="grp">${SHAPES[node.type].x && SHAPES[node.type].y !== SHAPES[node.type].x ? '' : `<div class="tri"><span>Size</span>${sizes()}</div>`}<div class="tri"><span>Place</span>${[
        0, 1, 2,
      ]
        .map(i =>
          inp(
            'pos.' + i,
            'Position ' + 'XYZ'[i],
            () => fmt(cur().pos[i], 3),
            s => {
              const q = [...cur().pos] as V3;
              q[i] = num(s);
              docStore.set(docStore.patch(node.id, { pos: tidy3(q) }));
            },
            false,
            U(),
          ),
        )
        .join('')}</div><div class="tri"><span>Turn</span>${[0, 1, 2]
        .map(i =>
          inp(
            'rot.' + i,
            'Turn ' + 'XYZ'[i],
            () => euler(cur().q)[i].toFixed(1).replace('.0', '') + '°',
            s => {
              const e = euler(cur().q);
              e[i] = num(s, false);
              actions.angles(e);
            },
          ),
        )
        .join('')}</div><div class="tri units"><span>Units</span><div class="seg" role="radiogroup" aria-label="Units">${(['mm', 'cm', 'in'] as const).map(u => `<button role="radio" aria-checked="${docStore.doc.units === u}" data-a="units:${u}" class="${docStore.doc.units === u ? 'on' : ''}" title="${UNIT_WORD[u]}">${u}</button>`).join('')}</div></div></div><p class="note" data-t="size"></p>`;
    }
  }
  p.querySelectorAll<HTMLInputElement>('[data-f]').forEach(input => {
    if (document.activeElement !== input) {
      const v = getters.get(input.dataset.f!)!();
      if (input.value !== v) input.value = v;
      input.dataset.v = v;
    }
  });
  const t = $('[data-t=size]', p);
  if (t) {
    const s = boundsAll(l).getSize(new THREE.Vector3()),
      vol = l.filter(node => !node.hole).reduce((a, node) => a + (docStore.built.get(node.id)?.volume || 0), 0);
    t.textContent = `${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} ${docStore.doc.units} overall${vol ? `. ${+(vol / 1000).toFixed(vol < 1e4 ? 2 : 1)} cm³, about ${+((vol / 1000) * 1.24).toFixed(vol < 1e4 ? 1 : 0)} g in solid PLA` : ''}`;
  }
}
/** Handles typing and clicks in the side panel. Called once. */

export function panelEvents() {
  const p = $('#panel'),
    put = (input: HTMLInputElement) => {
      if (input.value === input.dataset.v) return;
      try {
        setters.get(input.dataset.f!)?.(input.value.replace('°', ''));
      } catch (e: any) {
        toast(e.message, 'bad');
      }
      input.dataset.v = '';
      const g = getters.get(input.dataset.f!);
      if (g) input.value = input.dataset.v = g();
    };
  p.addEventListener('focusin', e => {
    const input = e.target as HTMLInputElement;
    if (input.dataset?.f) input.select();
  });
  p.addEventListener('focusout', e => {
    const input = e.target as HTMLInputElement;
    if (input.dataset?.f) put(input);
  });
  p.addEventListener('keydown', e => {
    const input = e.target as HTMLInputElement;
    if (!input.dataset?.f) return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      put(input);
      input.select();
    }
    if (e.key === 'Escape') {
      input.value = input.dataset.v!;
      input.blur();
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && input.inputMode === 'decimal') {
      e.preventDefault();
      try {
        input.value = String(
          tidy(evalExpr(input.value.replace('°', '')) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)),
        );
        put(input);
        input.select();
      } catch {
        /* not a number yet */
      }
    }
  });
  p.addEventListener('click', e => {
    const q = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-c],[data-d],[data-m],[data-repick]');
    if (!q) return;
    if (q.dataset.repick) return repick(docStore.picked[0].id, +q.dataset.repick);
    if (q.dataset.m) return actions.marks({ mark: q.dataset.m as any });
    if (q.dataset.a === 'fluff') return actions.fluff();
    if (q.dataset.c) return actions.color(q.dataset.c);
    if (q.dataset.d) {
      const node = docStore.picked[0];
      docStore.set(docStore.patch(node.id, { steps: node.steps.filter((_, i) => i !== +q.dataset.d!) }));
      return;
    }
    const a = q.dataset.a;
    if (a?.startsWith('units:')) return void run('units ' + a.slice(6));
    if (a === 'solid') actions.hole(false);
    if (a === 'hole') actions.hole(true);
    if (a === 'hide') {
      actions.hide();
      toast('Hidden. Type "show" to bring everything back.');
    }
    if (a === 'lock') actions.lock();
    if (a === 'edit') sketcher.edit(docStore.picked[0].id);
  });
  p.addEventListener('change', e => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.ch) {
      const node = docStore.picked[0];
      docStore.set(docStore.patch(node.id, { params: { ...node.params, [input.dataset.ch]: input.value } }));
      return;
    }
    if (input.type === 'color')
      input.classList.contains('mc') ? actions.marks({ c2: input.value }) : actions.color(input.value);
  });
}

/** Which of a loft's settings mean anything for it now: tilt and strength only once an end is set, and the lines
 * choice only when it has a lines sketch. */
function loftField(node: import('../../shared/types').Node, k: string): boolean {
  const p = node.params,
    lines = (node.children || []).filter(c => c.params.op === 'lines').length;
  if (k === 'lines') return lines === 1;
  if (k === 'startw') return (p.start || 'free') !== 'free';
  if (k === 'endw') return (p.end || 'free') !== 'free';
  if (k === 'starta') return p.start === 'out';
  if (k === 'enda') return p.end === 'out';
  if (k === 'ruled')
    return (p.start || 'free') === 'free' && (p.end || 'free') === 'free' && !(lines > 1 || p.lines === 'rails');
  return true;
}
