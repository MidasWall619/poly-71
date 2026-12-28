// Drawing the schematic sheet: fitting it, drawing parts and wires, the live wire while wiring, highlights, the
// palette and the hint line.
import { circuitStore } from '../cstore';
import { twin } from '../circuit3d/catalog';
import { nets, netNames, KIND, type CPart, PALETTE } from '../../shared/circuit';
import { esc, GRID_PX, symbol, route, pinName, pinAt, label, type XY, mini } from '../schem';
import { paintOps, insp } from './inspector';
import { $, currentCircuit, mouse, pan } from './common';
import { editor } from './state';

// ---------- drawing ----------
export function world() {
  $<SVGGElement>('.world').setAttribute('transform', `translate(${pan.x} ${pan.y}) scale(${pan.z})`);
}
export function fitSheet() {
  const circuit = currentCircuit(),
    svg = $<SVGSVGElement>('svg.board'),
    r = svg.getBoundingClientRect();
  if (!r.width) return;
  if (!circuit.parts.length) {
    pan.z = 2;
    pan.x = r.width / 2;
    pan.y = r.height / 2;
    world();
    return;
  }
  const xs = circuit.parts.flatMap(part => [part.x - 5, part.x + 5]),
    ys = circuit.parts.flatMap(part => [part.y - 5, part.y + 5]),
    w = (Math.max(...xs) - Math.min(...xs)) * GRID_PX,
    h = (Math.max(...ys) - Math.min(...ys)) * GRID_PX;
  pan.z = Math.min(4, Math.max(0.5, Math.min(r.width / w, r.height / h) * 0.9));
  pan.x = r.width / 2 - ((Math.min(...xs) + Math.max(...xs)) / 2) * GRID_PX * pan.z;
  pan.y = r.height / 2 - ((Math.min(...ys) + Math.max(...ys)) / 2) * GRID_PX * pan.z;
  world();
}
export function draw() {
  if (!editor.root) return;
  const circuit = currentCircuit(),
    n = nets(circuit),
    names = netNames(circuit),
    count = new Map<string, number>();
  for (const wire of circuit.wires)
    for (const end of [wire.a, wire.b])
      count.set(`${end.part}.${end.pin}`, (count.get(`${end.part}.${end.pin}`) ?? 0) + 1);
  if (
    editor.sel &&
    !(editor.sel.t === 'part'
      ? circuit.parts.some(part => part.id === editor.sel!.id)
      : circuit.wires.some(wire => wire.id === editor.sel!.id))
  )
    editor.sel = null;
  let h = '';
  for (const w of circuit.wires) {
    const part = circuit.parts.find(part => part.id === w.a.part),
      pb = circuit.parts.find(part => part.id === w.b.part);
    if (!part || !pb) continue;
    const d = route(part, w.a.pin, pinAt(part, w.a.pin), pinAt(pb, w.b.pin));
    h += `<g data-wire="${w.id}" data-net="${esc(n.get(`${w.a.part}.${w.a.pin}`) ?? '')}" class="w${editor.sel?.t === 'wire' && editor.sel.id === w.id ? ' sel' : ''}"><path class="whit" d="${d}"/><path class="wl" d="${d}"/><title>${esc(names.of(w.a))}</title></g>`;
  }
  for (const p of circuit.parts)
    h += symbol(p, editor.sel?.t === 'part' && editor.sel.id === p.id ? ' sel' : '') + label(p);
  for (const p of circuit.parts)
    for (const k of Object.keys(KIND[p.kind].pins)) {
      const [x, y] = pinAt(p, k),
        key = `${p.id}.${k}`,
        m = count.get(key) ?? 0;
      h += `<circle class="pin${m ? ' used' : ''}${m > 1 ? ' dot' : ''}" data-pin="${key}" data-net="${esc(n.get(key) ?? '')}" cx="${x * GRID_PX}" cy="${y * GRID_PX}" r="${m > 1 ? 2.6 : 3}"><title>${esc(`${p.ref}${p.unit && twin(p) ? p.unit : ''} ${pinName(p, k)}: ${names.of({ part: p.id, pin: k })}`)}</title></circle>`;
    }
  $('.ink').innerHTML = h;
  paintOps();
  paintHot();
  drawLive();
  insp();
  hint();
  paintPal();
  const select = editor.root.querySelector<HTMLSelectElement>('[data-board]')!;
  select.value = circuit.board;
  editor.root.querySelector<HTMLInputElement>('[data-follow]')!.checked = circuit.follow;
  const input = editor.root.querySelector<HTMLInputElement>('.cname')!;
  if (document.activeElement !== input) input.value = circuitStore.name;
  editor.root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled = !circuitStore.canUndo;
  editor.root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled = !circuitStore.canRedo;
  circuitStore.sel = editor.sel;
}
export function paintHot() {
  if (!editor.root) return;
  editor.root.querySelectorAll('.hot').forEach(e => e.classList.remove('hot'));
  if (editor.hot)
    editor.root.querySelectorAll(`[data-net="${CSS.escape(editor.hot)}"]`).forEach(e => e.classList.add('hot'));
}
export function drawLive() {
  if (!editor.root) return;
  let h = '';
  const at: XY = [Math.round(mouse[0]), Math.round(mouse[1])];
  if (editor.place) {
    const part = {
      id: 'ghost',
      kind: editor.place.kind,
      ref: '',
      value: KIND[editor.place.kind].val,
      x: at[0],
      y: at[1],
      r: editor.place.r,
      p3: [0, 0, 0],
      r3: 0,
    } as CPart;
    h = symbol(part, ' ghost');
  }
  if (editor.wiring) {
    const part = currentCircuit().parts.find(part => part.id === editor.wiring!.part);
    if (part) h = `<path class="rubber" d="${route(part, editor.wiring.pin, pinAt(part, editor.wiring.pin), at)}"/>`;
  }
  $('.live').innerHTML = h;
}
export function paintPal() {
  editor.root
    ?.querySelectorAll<HTMLElement>('.pal button')
    .forEach(b => b.classList.toggle('on', b.dataset.kind === editor.place?.kind));
}
export function hint() {
  if (!editor.root) return;
  const t = editor.probing
    ? `Click the pin to clip ${editor.probing === 'ch1' ? 'channel 1' : 'channel 2'} onto, on the sheet or in 3D. Esc stops.`
    : editor.movingUnder
      ? 'Drag the picture to line it up with the grid. Esc when it sits right.'
      : editor.place
        ? `Click to put down a ${KIND[editor.place.kind].name.toLowerCase()}. R turns it. Esc or right-click stops.`
        : editor.wiring
          ? 'Now click the pin to wire to. Esc stops.'
          : editor.opNeed && !editor.opNow
            ? `Voltages wait for ${editor.opNeed} part value${editor.opNeed > 1 ? "s that aren't" : " that isn't"} filled in. Select a part to see its Data, or use Fill in part data on the circuit panel.`
            : currentCircuit().board === 'pcb' && editor.pcbNote && editor.view !== '2d'
              ? `Circuit board: ${editor.pcbNote}`
              : currentCircuit().parts.length
                ? editor.view === '3d'
                  ? 'Drag to turn the view, right-drag to slide it, scroll to zoom. Click a part to select it, then drag it to move it. Click empty space or press Esc to deselect.'
                  : 'Click a pin, then another pin, to wire them. Drag parts to move them; in 3D, drag to turn the view and drag a selected part to move it. Esc deselects. R turns, Ctrl+D copies, Delete removes, F fits.'
                : 'Pick a part on the left, or start from an example.';
  editor.root.querySelectorAll<HTMLElement>('.hint').forEach(e => (e.textContent = t));
}
export function palHtml() {
  return PALETTE.map(
    k =>
      `<button data-kind="${k}" title="${esc(KIND[k].name)}"${k.startsWith('my-') ? ' class="my"' : ''}>${mini(k)}<span>${esc(KIND[k].name)}</span></button>`,
  ).join('');
}
export function paintPalette() {
  const n = editor.root?.querySelector('.pal');
  if (n) n.innerHTML = palHtml();
  paintPal();
}
