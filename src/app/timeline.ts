// The history strip across the top of the 3D view: every part, group and change in the order it was made. Drag the
// marker (or pick "Roll back to here") to see and edit the design as it was; anything added then goes in at the
// marker, and rolling to the end replays every later feature on top. Features can be edited, switched off, moved
// and deleted from here.
import { docStore, fmt } from './store';
import { icon } from './icons';
import { toast } from './tools';
import { sketcher } from './sketchmode';
import {
  features,
  moveFeature,
  removeFeature,
  rollBack,
  rollForward,
  toggleFeature,
  topOf,
  mapNode,
  type Feature,
} from '../shared/history';
import { evalExpr } from '../shared/expr';
import { unitFactor } from './store';
import { menu } from './ui/topbar';
import { pickJoint, jointUi } from './joints';

const ICONS: Record<string, string> = {
  round: 'round',
  bevel: 'bevel',
  push: 'push',
  hollow: 'hollow',
  thin: 'hollow',
  flip: 'flip',
  slice: 'slice',
  grid: 'grid',
  ring: 'ring',
};
let el: HTMLElement;
let drawn = '';
let shown = true;

/** Puts the history strip in the 3D view. Called once. */
export function timeline() {
  el = document.createElement('div');
  el.id = 'history';
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', 'Design history');
  document.getElementById('stage')!.append(el);
  try {
    shown = localStorage.getItem('kk.history') !== 'off';
  } catch {}
  docStore.on(draw);
  el.addEventListener('click', onClick);
  el.addEventListener('dblclick', e => {
    const f = featureAt(e.target as HTMLElement);
    if (f) edit(f);
  });
  el.addEventListener('contextmenu', e => {
    const f = featureAt(e.target as HTMLElement);
    if (!f) return;
    e.preventDefault();
    menuFor(f, e.target as HTMLElement);
  });
  el.addEventListener('pointerdown', dragMarker);
  draw();
}

/** The features as listed now, with the one each chip stands for. */
let list: Feature[] = [];
const featureAt = (t: HTMLElement) => {
  const c = t.closest<HTMLElement>('[data-seq]');
  return c ? list.find(f => f.seq === +c.dataset.seq!) : undefined;
};

function draw() {
  if (!el) return;
  const doc = docStore.doc;
  list = features(doc, v => fmt(v));
  const sel = new Set(docStore.sel),
    rolled = !!doc.rolled,
    marker = rolled ? list.filter(f => !f.later).length : list.length,
    chip = (f: Feature) => {
      const node = topOf(doc.rolled ? rollForward(doc) : doc, f.id),
        ic =
          f.kind === 'change'
            ? (ICONS[f.name.split(' ')[0].toLowerCase()] ?? 'pick')
            : f.kind === 'group'
              ? (({ Loft: 'loft', Sweep: 'sweep' } as Record<string, string>)[f.name.split(' ')[0]] ?? 'group')
              : f.kind === 'joint'
                ? 'turn'
                : 'solid',
        on = f.kind === 'joint' ? jointUi.sel === f.id : !!node && sel.has(node);
      return `<button class="hf${f.later ? ' later' : ''}${f.off ? ' off' : ''}${on ? ' on' : ''}" data-seq="${f.seq}" title="${f.name}${f.off ? ' (switched off)' : ''}. Double-click to edit, right-click for more." aria-label="${f.name}">${icon(ic)}</button>`;
    },
    chips = list
      .map((f, i) => (i === marker ? '<i class="mark" title="Drag to roll back"></i>' : '') + chip(f))
      .join('');
  const html = !list.length
    ? ''
    : `<button class="hbtn" data-h="toggle" title="${shown ? 'Hide' : 'Show'} the history">${icon('undo')}<span>History</span></button>` +
      (shown
        ? `<div class="hchips">${chips}${marker === list.length ? '<i class="mark" title="Drag to roll back"></i>' : ''}</div>` +
          (rolled
            ? `<span class="hsay">Rolled back: new work goes in at the marker</span><button class="hbtn go" data-h="end">Roll to end</button>`
            : '')
        : '');
  if (html === drawn) return;
  drawn = html;
  el.innerHTML = html;
  el.hidden = !list.length;
  el.querySelector('.mark')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function onClick(e: MouseEvent) {
  const t = e.target as HTMLElement,
    h = t.closest<HTMLElement>('[data-h]')?.dataset.h;
  if (h === 'toggle') {
    shown = !shown;
    try {
      localStorage.setItem('kk.history', shown ? 'on' : 'off');
    } catch {}
    draw();
    return;
  }
  if (h === 'end') return rollTo(Infinity);
  const f = featureAt(t);
  if (!f) return;
  if (f.kind === 'joint') {
    if (f.later) toast('That comes after the marker. Roll forward to get to it.');
    else pickJoint(f.id);
    return;
  }
  const top = topOf(docStore.doc, f.id);
  if (top) docStore.select([top]);
  else if (f.later) toast('That comes after the marker. Roll forward to get to it.');
}

/** Rolls the design back to just after feature seq (Infinity: to the end). */
export function rollTo(seq: number) {
  if (sketcher.on) sketcher.close(false);
  if (docStore.op) docStore.endOp(true);
  const doc = docStore.doc,
    next = Number.isFinite(seq) ? rollBack(doc, seq) : rollForward(doc);
  if (next === doc) return;
  docStore.sel = [];
  docStore.sub = null;
  docStore.set(next);
}

/** Opens a feature for editing: a sketch reopens, a change asks for its new size, a part is picked. */
function edit(f: Feature, at?: HTMLElement) {
  if (f.later) return toast('Roll back past it first, or roll to the end.');
  if (f.kind === 'joint') return pickJoint(f.id);
  const doc = docStore.doc,
    top = topOf(doc, f.id);
  if (f.step !== undefined) {
    const st = findNode(f.id)?.steps[f.step] as any;
    if (!st || typeof st.v !== 'number')
      return toast('This change has no single size to edit. Delete it and make it again.');
    const box = at ?? el.querySelector<HTMLElement>(`[data-seq="${f.seq}"]`)!,
      m = menu(
        box,
        `<form class="hedit"><label>${f.name.split(' · ')[0].replace(/ [\d.]+$/, '')} size<input value="${fmt(st.v)}" aria-label="New size"></label><span>${doc.units}</span><button class="tb hot">Set</button></form>`,
        () => true,
      ),
      input = m.querySelector('input')!;
    input.focus();
    input.select();
    m.onkeydown = e => e.stopPropagation();
    m.querySelector('form')!.onsubmit = e => {
      e.preventDefault();
      try {
        const v = evalExpr(input.value) * (/[a-z"']/i.test(input.value) ? 1 : unitFactor());
        docStore.set(
          mapNode(docStore.doc, f.id, n => ({
            ...n,
            steps: n.steps.map((s, i) => (i === f.step ? ({ ...s, v } as any) : s)),
          })),
        );
        m.remove();
      } catch (x: any) {
        toast(x.message, 'bad');
      }
    };
    return;
  }
  if (top) docStore.select([top]);
  const node = findNode(f.id);
  if (node?.type === 'sketch' && top === f.id) sketcher.edit(f.id);
}

function findNode(id: string) {
  const walk = (l: typeof docStore.doc.nodes): any => {
    for (const n of l) {
      if (n.id === id) return n;
      const k = n.children && walk(n.children);
      if (k) return k;
    }
  };
  return walk(docStore.doc.nodes) as (typeof docStore.doc.nodes)[number] | undefined;
}

/** The menu for one feature. */
function menuFor(f: Feature, at: HTMLElement) {
  const b = (a: string, l: string, ok = true) => (ok ? `<button data-a="${a}" role="menuitem">${l}</button>` : '');
  menu(
    at,
    `<p class="htitle">${f.name}</p>` +
      b('edit', f.step !== undefined ? 'Edit size' : 'Edit', !f.later) +
      b('roll', 'Roll back to here') +
      b('off', f.off ? 'Switch on' : 'Switch off', !f.later) +
      b('earlier', 'Move earlier', !docStore.doc.rolled) +
      b('later', 'Move later', !docStore.doc.rolled) +
      b('del', f.kind === 'group' ? 'Delete (take the group apart)' : 'Delete', !f.later),
    a => {
      if (a === 'edit') {
        setTimeout(() => edit(f, at));
        return;
      }
      run(a, f);
    },
  );
}

/** Does one thing from a feature's menu. */
export function run(a: string, f: Feature) {
  const doc = docStore.doc;
  if (a === 'edit') return edit(f);
  if (a === 'roll') return rollTo(f.seq);
  if (a === 'off') return docStore.set(toggleFeature(doc, f));
  if (a === 'del') {
    docStore.sel = [];
    return docStore.set(removeFeature(doc, f));
  }
  if (a === 'earlier' || a === 'later') {
    const r = moveFeature(doc, f.seq, a === 'earlier' ? -1 : 1);
    if ('why' in r) return toast(r.why, 'bad');
    docStore.set(r.doc);
  }
}

/** Dragging the marker rolls back (or forward) to where it is let go. */
function dragMarker(e: PointerEvent) {
  const mark = (e.target as HTMLElement).closest('.mark');
  if (!mark || e.button) return;
  e.preventDefault();
  const strip = el.querySelector<HTMLElement>('.hchips')!;
  mark.classList.add('moving');
  const gapAt = (x: number) => {
    const chips = [...strip.querySelectorAll<HTMLElement>('[data-seq]')];
    let k = 0;
    for (const c of chips) {
      const r = c.getBoundingClientRect();
      if (x > r.left + r.width / 2) k++;
    }
    return k;
  };
  const move = (ev: PointerEvent) => {
    (mark as HTMLElement).style.transform = `translateX(${ev.clientX - e.clientX}px)`;
  };
  const up = (ev: PointerEvent) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    const k = gapAt(ev.clientX);
    drawn = '';
    if (k >= list.length) rollTo(Infinity);
    else rollTo(k === 0 ? 0 : list[k - 1].seq);
    draw();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
}
