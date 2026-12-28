// The drawing sheet, with dimensions you place yourself (as in Fusion's drawings).
// Tools: Size (between two corners, middles or centres: level, upright, or along the line with Shift), Diameter,
// Radius and Angle. Click a dimension to pick it, drag to move it, Delete to remove it. They are kept with the
// design, fixed to the geometry they were placed on, and go into the SVG and DXF.
import { docStore, uid } from './store';
import { toast } from './tools';
import { dialog } from './ui/topbar';
import { Files } from './actions';
import { drawSheet, toSheet, toView, type Placed } from './sheet';
import {
  anchors,
  circles,
  crossing,
  lines,
  reattach,
  type Anchor,
  type DimView,
  type SheetDim,
} from '../shared/drawdims';
import type { Node, V2 } from '../shared/types';

type Tool = 'lin' | 'dia' | 'rad' | 'ang' | null;
const REACH = 2.5; // sheet millimetres: how close the pointer has to be to snap
const TIPS: Record<string, string[]> = {
  lin: [
    'Click a corner, middle or centre',
    'Click the second point',
    'Move to place it, then click. Shift for along the line',
  ],
  dia: ['Click a circle or arc', 'Move to place the number, then click'],
  rad: ['Click an arc or circle', 'Move to place the number, then click'],
  ang: ['Click the first straight line', 'Click the second line', 'Move into the angle you want, then click'],
};

/** Opens the drawing of these parts. */
export async function openDrawing(nodes: Node[], name: string) {
  const views = (await docStore.call<any[]>('sheet', { nodes })) as DimView[];
  const kept = docStore.doc.sheet ?? { dims: [], auto: true },
    state = {
      dims: kept.dims.map(d => reattach(d, views)),
      auto: kept.auto !== false,
      tool: null as Tool,
      step: 0,
      a: null as Anchor | null,
      b: null as Anchor | null,
      circle: null as { c: V2; r: number } | null,
      l1: null as [V2, V2] | null,
      l2: null as [V2, V2] | null,
      view: '',
      preview: null as SheetDim | null,
      picked: null as string | null,
      snap: null as V2 | null,
      drag: null as { id: string; moved: boolean } | null,
    };
  const lost = state.dims.filter(d => d.lost).length;
  const d = dialog(
    'Drawing',
    `<div class="paper draw" tabindex="0"></div><p class="dtip"></p>`,
    `<div class="dtools"><button class="tb" data-k="lin" title="A length between two points">Size</button><button class="tb" data-k="dia" title="A circle's diameter">Diameter</button><button class="tb" data-k="rad" title="An arc's radius">Radius</button><button class="tb" data-k="ang" title="The angle between two lines">Angle</button><button class="tb" data-k="del" title="Remove the picked dimension (Delete)">Delete</button><button class="tb" data-k="auto" title="The overall sizes drawn for you">Overall sizes</button></div><button class="tb" data-k="svg">Save SVG</button><button class="tb" data-k="dxf">Save DXF</button>`,
  );
  d.classList.add('drawing');
  const paper = d.querySelector<HTMLElement>('.paper')!,
    tip = d.querySelector<HTMLElement>('.dtip')!;
  let sheet = drawSheet(views, name, state.dims, { auto: state.auto }),
    place: Record<string, Placed> = sheet.place;

  const save = () => {
    docStore.set({
      ...docStore.doc,
      sheet: { dims: state.dims.map(({ lost: _, ...x }) => x as SheetDim), auto: state.auto },
    });
  };
  const render = () => {
    sheet = drawSheet(views, name, state.preview ? [...state.dims, state.preview] : state.dims, {
      auto: state.auto,
      picked: state.picked,
    });
    place = sheet.place;
    const mark = state.snap
      ? `<circle cx="${state.snap[0]}" cy="${state.snap[1]}" r="1.1" stroke="#2e8a3a" stroke-width=".35" fill="none"/>`
      : '';
    paper.innerHTML = sheet.svg.replace('</svg>', mark + '</svg>');
    d.querySelectorAll<HTMLElement>('.dtools [data-k]').forEach(b => {
      const k = b.dataset.k!;
      b.classList.toggle('on', k === state.tool || (k === 'auto' && state.auto));
      if (k === 'del') (b as HTMLButtonElement).disabled = !state.picked;
    });
    const n = state.dims.filter(x => x.lost).length;
    tip.textContent = state.tool
      ? TIPS[state.tool][state.step]
      : n
        ? `${n} dimension${n > 1 ? 's' : ''} lost ${n > 1 ? 'their' : 'its'} place when the design changed (red). Delete or place again.`
        : state.dims.length
          ? 'Click a dimension to pick it; drag to move it.'
          : 'Pick a tool to add dimensions. They are kept with the design.';
  };
  const reset = () => {
    Object.assign(state, {
      step: 0,
      a: null,
      b: null,
      circle: null,
      l1: null,
      l2: null,
      view: '',
      preview: null,
      snap: null,
    });
  };
  const use = (t: Tool) => {
    state.tool = state.tool === t ? null : t;
    state.picked = null;
    reset();
    render();
  };

  // ---------- where the pointer is ----------
  const sheetPt = (e: PointerEvent | MouseEvent): V2 | null => {
    const svg = paper.querySelector('svg') as SVGSVGElement | null,
      m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const views3 = () => views.filter(v => place[v.name]);
  /** The nearest corner, middle or centre to a sheet point, in any view. */
  const nearAnchor = (P: V2, only?: string) => {
    let best: { v: string; a: Anchor; s: V2 } | null = null,
      bd = REACH;
    for (const v of views3()) {
      if (only && v.name !== only) continue;
      for (const a of anchors(v)) {
        const s = toSheet(place[v.name], a.p),
          dd = Math.hypot(s[0] - P[0], s[1] - P[1]);
        if (dd < bd) [bd, best] = [dd, { v: v.name, a, s }];
      }
    }
    return best;
  };
  const nearCircle = (P: V2) => {
    let best: { v: string; c: { c: V2; r: number } } | null = null,
      bd = REACH;
    for (const v of views3()) {
      const q = toView(place[v.name], P),
        k = place[v.name].k;
      for (const c of circles(v)) {
        const dd = Math.abs(Math.hypot(q[0] - c.c[0], q[1] - c.c[1]) - c.r) * k;
        if (dd < bd) [bd, best] = [dd, { v: v.name, c }];
      }
    }
    return best;
  };
  const nearLine = (P: V2, only?: string) => {
    let best: { v: string; l: [V2, V2] } | null = null,
      bd = REACH;
    for (const v of views3()) {
      if (only && v.name !== only) continue;
      const pl = place[v.name];
      for (const l of lines(v)) {
        const a = toSheet(pl, l.a),
          b = toSheet(pl, l.b),
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          L = dx * dx + dy * dy,
          t = L ? Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / L)) : 0,
          dd = Math.hypot(a[0] + dx * t - P[0], a[1] + dy * t - P[1]);
        if (dd < bd) [bd, best] = [dd, { v: v.name, l: [l.a, l.b] }];
      }
    }
    return best;
  };
  /** A length dimension's direction and where its line sits, from where the pointer is. */
  const linFrom = (a: Anchor, b: Anchor, M: V2, shift: boolean): { dir: 'h' | 'v' | 'a'; at: number } => {
    if (shift) {
      const L = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) || 1,
        nx = -(b.p[1] - a.p[1]) / L,
        ny = (b.p[0] - a.p[0]) / L;
      return { dir: 'a', at: (M[0] - a.p[0]) * nx + (M[1] - a.p[1]) * ny };
    }
    const outX = Math.max(0, Math.min(a.p[0], b.p[0]) - M[0], M[0] - Math.max(a.p[0], b.p[0])),
      outY = Math.max(0, Math.min(a.p[1], b.p[1]) - M[1], M[1] - Math.max(a.p[1], b.p[1])),
      flatX = Math.abs(b.p[0] - a.p[0]) < 1e-9,
      flatY = Math.abs(b.p[1] - a.p[1]) < 1e-9;
    const dir = flatX ? 'v' : flatY ? 'h' : outX > outY ? 'v' : 'h';
    return { dir, at: dir === 'h' ? M[1] : M[0] };
  };

  // ---------- placing ----------
  paper.onpointermove = e => {
    const P = sheetPt(e);
    if (!P) return;
    if (state.drag) return dragTo(P, e.shiftKey);
    state.snap = null;
    const t = state.tool;
    if (t === 'lin' && state.step < 2) {
      const h = nearAnchor(P, state.step ? state.view : undefined);
      state.snap = h?.s ?? null;
    } else if (t === 'lin' && state.step === 2) {
      const M = toView(place[state.view], P);
      state.preview = {
        id: 'new',
        view: state.view,
        t: 'lin',
        a: state.a!,
        b: state.b!,
        ...linFrom(state.a!, state.b!, M, e.shiftKey),
      };
    } else if ((t === 'dia' || t === 'rad') && state.step === 1) {
      const at = toView(place[state.view], P);
      state.preview = { id: 'new', view: state.view, t, c: state.circle!.c, r: state.circle!.r, at };
    } else if (t === 'ang' && state.step === 2) {
      state.preview = {
        id: 'new',
        view: state.view,
        t: 'ang',
        l1: state.l1!,
        l2: state.l2!,
        at: toView(place[state.view], P),
      };
    }
    render();
  };
  paper.onpointerdown = e => {
    const P = sheetPt(e);
    if (!P || e.button) return;
    const t = state.tool;
    if (!t) {
      const g = (e.target as Element).closest('[data-dim]');
      state.picked = g?.getAttribute('data-dim') ?? null;
      if (state.picked) {
        state.drag = { id: state.picked, moved: false };
        paper.setPointerCapture(e.pointerId);
      }
      render();
      return;
    }
    if (t === 'lin') {
      if (state.step < 2) {
        const h = nearAnchor(P, state.step ? state.view : undefined);
        if (!h) return void toast('Click right on a corner, the middle of a line or a centre.', 'bad');
        if (state.step === 0) Object.assign(state, { a: h.a, view: h.v, step: 1 });
        else if (Math.hypot(h.a.p[0] - state.a!.p[0], h.a.p[1] - state.a!.p[1]) < 1e-9)
          return void toast('Pick a different point for the other end.', 'bad');
        else Object.assign(state, { b: h.a, step: 2 });
      } else finish();
    } else if (t === 'dia' || t === 'rad') {
      if (state.step === 0) {
        const h = nearCircle(P);
        if (!h) return void toast('Click right on the edge of a circle or arc.', 'bad');
        Object.assign(state, { circle: h.c, view: h.v, step: 1 });
      } else finish();
    } else if (t === 'ang') {
      if (state.step < 2) {
        const h = nearLine(P, state.step ? state.view : undefined);
        if (!h) return void toast('Click right on a straight line.', 'bad');
        if (state.step === 0) Object.assign(state, { l1: h.l, view: h.v, step: 1 });
        else if (!crossing(state.l1!, h.l))
          return void toast('Those two lines are parallel, so there is no angle between them.', 'bad');
        else {
          state.step = 2;
          state.l2 = h.l;
          state.preview = {
            id: 'new',
            view: state.view,
            t: 'ang',
            l1: state.l1!,
            l2: h.l,
            at: toView(place[state.view], P),
          };
        }
      } else finish();
    }
    state.snap = null;
    render();
  };
  paper.onpointerup = () => {
    if (state.drag) {
      if (state.drag.moved) save();
      state.drag = null;
    }
  };
  const finish = () => {
    if (!state.preview) return;
    const v = views.find(x => x.name === state.view)!,
      n = { ...state.preview, id: uid(), box: [v.min, v.max] } as SheetDim;
    state.dims = [...state.dims, n];
    state.picked = n.id;
    const keep = state.tool;
    reset();
    state.tool = keep;
    save();
  };
  /** Drags the picked dimension: its line (lengths), its number (circles) or its arc (angles) follow the pointer. */
  const dragTo = (P: V2, shift: boolean) => {
    const i = state.dims.findIndex(x => x.id === state.drag!.id),
      x = state.dims[i],
      pl = place[x?.view];
    if (!x || !pl) return;
    const M = toView(pl, P);
    let y: SheetDim;
    if (x.t === 'lin') {
      const f = linFrom(x.a, x.b, M, shift || x.dir === 'a');
      y = { ...x, at: x.dir === 'a' ? f.at : x.dir === 'h' ? M[1] : M[0] };
    } else y = { ...x, at: M };
    state.dims = state.dims.map((q, k) => (k === i ? y : q));
    state.drag!.moved = true;
    render();
  };
  const del = () => {
    if (!state.picked) return;
    state.dims = state.dims.filter(x => x.id !== state.picked);
    state.picked = null;
    save();
    render();
  };

  d.addEventListener('click', async e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (!k) return;
    if (k === 'lin' || k === 'dia' || k === 'rad' || k === 'ang') use(k);
    else if (k === 'del') del();
    else if (k === 'auto') {
      state.auto = !state.auto;
      save();
      render();
    } else if (k === 'svg') void Files.raw(' drawing.svg', sheet.svg);
    else if (k === 'dxf') void Files.raw(' drawing.dxf', await docStore.call('dxf', { layers: sheet.layers }));
  });
  // Escape steps back out of a tool before it closes the drawing
  d.addEventListener('cancel', e => {
    if (state.tool) {
      e.preventDefault();
      if (state.step) reset();
      else state.tool = null;
      render();
    }
  });
  d.addEventListener('keydown', e => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.picked && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      del();
    }
  });
  render();
  // for the tests: where each view sits, and the views themselves
  const w = window as any;
  if (w.cub) w.cub.drawing = { place: () => place, views, dims: () => state.dims, layers: () => sheet.layers };
  if (lost)
    toast(
      `${lost} dimension${lost > 1 ? 's' : ''} couldn't find ${lost > 1 ? 'their' : 'its'} place on the changed design. They are shown in red.`,
    );
  return d;
}
