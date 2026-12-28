// Changing the circuit: placing parts on the sheet or in 3D, wiring pins, turning, copying and deleting, and starting
// from an example or a ready-made block.
import { KIND, nextRef, MM_PER_GRID, type End, type Circuit, emptyCircuit } from '../../shared/circuit';
import { TEMPLATES, insertTpl } from '../../shared/templates';
import type { V3 } from '../../shared/types';
import { twin } from '../circuit3d/catalog';
import { esc, XY } from '../schem';
import type { CPart } from '../servicemanual';
import { uid } from '../store';
import { toast } from '../tools';
import { currentCircuit, put, follow, cur } from './common';
import { draw, hint, drawLive, fitSheet } from './sheet';
import { editor } from './state';

export function addPart(kind: string, at: XY, r: number) {
  const circuit = currentCircuit(),
    d = KIND[kind];
  let part: CPart = {
    id: uid(),
    kind,
    ref: nextRef(circuit, kind),
    value: d.val,
    x: at[0],
    y: at[1],
    r,
    p3: [at[0] * MM_PER_GRID, -at[1] * MM_PER_GRID, 0],
    r3: (360 - r) % 360,
  };
  if (kind === 'triode' && twin(part)) {
    const open = circuit.parts
      .filter(q => q.kind === 'triode' && twin(q) && q.value === part.value)
      .map(part => part.ref)
      .find(ref => circuit.parts.filter(part => part.ref === ref).length === 1);
    part = open ? { ...part, ref: open, unit: 'B' } : { ...part, unit: 'A' };
  }
  put({ ...circuit, parts: [...circuit.parts, follow(circuit, part)] });
  editor.sel = { t: 'part', id: part.id };
  draw();
}
export function placeAt3d(kind: string, at: V3, r: number) {
  const circuit = currentCircuit();
  if (circuit.follow)
    return addPart(
      kind,
      [Math.round((at[0] - circuit.at[0]) / MM_PER_GRID), Math.round(-(at[1] - circuit.at[1]) / MM_PER_GRID)],
      r,
    );
  const d = KIND[kind];
  const part: CPart = {
    id: uid(),
    kind,
    ref: nextRef(circuit, kind),
    value: d.val,
    x: 0,
    y: 0,
    r,
    p3: [Math.round(at[0] - circuit.at[0]), Math.round(at[1] - circuit.at[1]), 0],
    r3: (360 - r) % 360,
  };
  const xs = circuit.parts.map(part => part.x),
    ys = circuit.parts.map(part => part.y);
  part.x = xs.length ? Math.max(...xs) + 8 : 0;
  part.y = ys.length ? Math.min(...ys) : 0;
  put({ ...circuit, parts: [...circuit.parts, part] });
  editor.sel = { t: 'part', id: part.id };
  draw();
}
export function clickPin(end: End) {
  if (editor.probing) {
    const circuit = currentCircuit(),
      ch = editor.probing;
    editor.probing = null;
    put({ ...circuit, bench: { ...circuit.bench, [ch]: end } });
    toast(`${ch === 'ch1' ? 'Channel 1' : 'Channel 2'} clipped on.`);
    hint();
    return;
  }
  if (!editor.wiring) {
    editor.wiring = end;
    drawLive();
    hint();
    return;
  }
  const a = editor.wiring;
  editor.wiring = null;
  drawLive();
  hint();
  if (a.part === end.part && a.pin === end.pin) return;
  addWire(a, end);
}
export function addWire(end: End, b: End) {
  const circuit = currentCircuit(),
    same = (end: End, y: End) => end.part === y.part && end.pin === y.pin;
  if (circuit.wires.some(wire => (same(wire.a, end) && same(wire.b, b)) || (same(wire.a, b) && same(wire.b, end))))
    return toast('Those two pins are already wired.');
  put({ ...circuit, wires: [...circuit.wires, { id: uid(), a: end, b }] });
}
export function turnSel() {
  const part = cur();
  if (!part) return;
  const circuit = currentCircuit(),
    in3d = editor.view === '3d' && !circuit.follow;
  put({
    ...circuit,
    parts: circuit.parts.map(q =>
      q.id === part.id ? (in3d ? { ...q, r3: (q.r3 + 90) % 360 } : follow(circuit, { ...q, r: (q.r + 90) % 360 })) : q,
    ),
  });
}
export function dupSel() {
  const part = cur();
  if (!part) return;
  const circuit = currentCircuit(),
    n: CPart = {
      ...part,
      id: uid(),
      ref: part.kind === 'gnd' ? 'GND' : nextRef(circuit, part.kind),
      unit: twin(part) ? 'A' : part.unit,
      x: part.x + 4,
      y: part.y + 4,
      p3: [part.p3[0] + 12, part.p3[1] - 12, part.p3[2]],
    };
  put({ ...circuit, parts: [...circuit.parts, follow(circuit, n)] });
  editor.sel = { t: 'part', id: n.id };
  draw();
}
export function delSel() {
  if (!editor.sel) return;
  const circuit = currentCircuit(),
    id = editor.sel.id;
  if (editor.sel.t === 'part')
    put({
      ...circuit,
      parts: circuit.parts.filter(part => part.id !== id),
      wires: circuit.wires.filter(wire => wire.a.part !== id && wire.b.part !== id),
    });
  else put({ ...circuit, wires: circuit.wires.filter(wire => wire.id !== id) });
  editor.sel = null;
  draw();
}
// ---------- extras ----------
export function example() {
  const circuit = currentCircuit();
  if (circuit.parts.length && !confirm('Replace this circuit with the example preamp stage?')) return;
  const P = (kind: string, ref: string, value: string, x: number, y: number, r = 0, unit?: string): CPart => ({
    id: uid(),
    kind,
    ref,
    value,
    x,
    y,
    r,
    unit,
    p3: [0, 0, 0],
    r3: 0,
  });
  const parts = [
    P('sig', 'IN1', '100mV 1kHz', -16, 3),
    P('gnd', 'GND', '', -16, 7),
    P('res', 'R1', '68k', -9, 0),
    P('res', 'R2', '1M', -5, 6, 90),
    P('gnd', 'GND', '', -5, 10),
    P('triode', 'V1', '12AX7', 0, 0, 0, 'A'),
    P('res', 'R3', '1.5k', -1, 8, 90),
    P('gnd', 'GND', '', -1, 12),
    P('ecap', 'C1', '22u', 3, 8, 90),
    P('gnd', 'GND', '', 3, 12),
    P('res', 'R4', '100k', 0, -8, 90),
    P('dc', 'B1', '250V', 10, -8),
    P('gnd', 'GND', '', 10, -4),
    P('cap', 'C2', '22n', 6, -4),
    P('res', 'R5', '1M', 10, 1, 90),
    P('gnd', 'GND', '', 10, 5),
  ];
  const [IN, g0, R1, R2, g1, V1, R3, g2, C1, g3, R4, B1, g4, C2, R5, g5] = parts,
    W = (part: CPart, ap: string, b: CPart, bp: string) => ({
      id: uid(),
      a: { part: part.id, pin: ap },
      b: { part: b.id, pin: bp },
    });
  const c: Circuit = {
    ...emptyCircuit(),
    board: circuit.board,
    follow: true,
    parts: [],
    wires: [
      W(IN, '+', R1, 'a'),
      W(IN, '−', g0, 'g'),
      W(R1, 'b', V1, 'g'),
      W(R2, 'a', V1, 'g'),
      W(R2, 'b', g1, 'g'),
      W(V1, 'k', R3, 'a'),
      W(R3, 'b', g2, 'g'),
      W(C1, '+', V1, 'k'),
      W(C1, '−', g3, 'g'),
      W(R4, 'b', V1, 'a'),
      W(B1, '+', R4, 'a'),
      W(B1, '−', g4, 'g'),
      W(V1, 'a', C2, 'a'),
      W(C2, 'b', R5, 'a'),
      W(R5, 'b', g5, 'g'),
    ],
  };
  c.parts = parts.map(part => follow(c, part));
  put(c);
  editor.sel = null;
  requestAnimationFrame(() => {
    fitSheet();
    editor.bench?.fit();
  });
  toast('A 12AX7 preamp stage: 68k grid stopper, 1.5k cathode resistor with bypass cap, 100k plate load on 250 V.');
}
export function templatesPick() {
  void import('../cdialog').then(({ cdlg }) => {
    const groups = [...new Set(TEMPLATES.map(t => t.group))];
    const dialog = cdlg(
      'Circuit templates',
      'tpls',
      `<p class="note">Each one is a small working circuit with its own supply and test signal, placed beside what's already on the sheet. Delete the parts you don't need and wire it in.</p>${groups
        .map(
          g =>
            `<h4>${esc(g)}</h4><div class="tgrid">${TEMPLATES.filter(t => t.group === g)
              .map(t => `<button data-t="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.note)}</span></button>`)
              .join('')}</div>`,
        )
        .join('')}`,
    );
    dialog.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]');
      if (!b) return;
      const t = TEMPLATES.find(x => x.id === b.dataset.t)!,
        r = insertTpl(currentCircuit(), t, uid);
      put({ ...r.c, parts: r.c.parts.map(part => (r.ids.includes(part.id) ? follow(r.c, part) : part)) });
      dialog.close();
      editor.sel = null;
      requestAnimationFrame(() => {
        fitSheet();
        editor.bench?.fit();
      });
      toast(`${t.name} added.`);
    });
  });
}
