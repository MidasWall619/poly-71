// The Circuit section's 3D view: building the circuit to scale on its own engine, keeping it in step with the
// schematic, the routed board for a printed-circuit build, and the heat and net colourings.
import { kindsUsed, MM_PER_GRID, netNames, type Circuit } from '../../shared/circuit';
import { physical, plan, pinsWorld, endOf } from '../circuit3d';
import { twin } from '../circuit3d/catalog';
import { type Sel, circuitStore } from '../cstore';
import { TOP } from '../circuit3d/kit';
import { type Shape, type Pin, Bench } from '../cview';
import { pinName } from '../schem';
import { refresh } from '../schematic';
import { clickPin, placeAt3d } from './edit';
import { hint } from './sheet';
import { type Ch, PROBE_COLOR } from '../workbench';
import { $, currentCircuit, cur, follow } from './common';
import { editor } from './state';

// ---------- the circuit's own 3D engine ----------
export const NETC = ['#f2c230', '#3d7bd9', '#e9e9e9', '#9b59d0', '#e67e22', '#1abc9c', '#e84393'];
export function refresh3d() {
  if (!editor.bench || editor.view === '2d') return;
  const circuit = currentCircuit(),
    ph = physical(circuit);
  const hot = editor.heat3d && editor.opNow ? heatMap(circuit) : null;
  const vt = editor.spec3d && editor.vis ? editor.vis.tints(editor.emRep) : null;
  if (circuit.board === 'pcb') wantPcb(circuit);
  editor.bench.show(
    plan(circuit, circuit.board === 'pcb' ? editor.pcbShow : null, editor.byNet).map(item => {
      const t = vt?.get(item.circ),
        wireish = /^w:|^bus$|^board$/.test(item.circ);
      return {
        id: item.circ + '#' + item.piece,
        group: item.circ,
        key: item.key,
        origin: item.origin,
        color: vt
          ? t && !wireish
            ? '#151515'
            : wireish
              ? '#0c0e0c'
              : '#121412'
          : hot
            ? tint(item, hot.get(item.circ))
            : item.color,
        see: item.see,
        shine: vt ? false : item.shine,
        name: item.name,
        mesh: item.mesh,
        emit: vt && t && !wireish ? t.hex : undefined,
        glow: t?.k,
      };
    }) as Shape[],
  );
  const names = netNames(circuit),
    roots = new Map<string, number>(),
    pins: Pin[] = [];
  for (const [k, at] of pinsWorld(circuit)) {
    const end = endOf(k),
      part = circuit.parts.find(part => part.id === end.part);
    if (!part) continue;
    const net = names.of(end),
      r = names.root(end),
      used =
        circuit.wires.some(
          wire =>
            (wire.a.part === end.part && wire.a.pin === end.pin) ||
            (wire.b.part === end.part && wire.b.pin === end.pin),
        ) || part.kind === 'gnd';
    if (!roots.has(r)) roots.set(r, roots.size);
    pins.push({
      key: k,
      at,
      color: !used
        ? '#bfc4c9'
        : net === 'GND'
          ? '#2e9e4a'
          : net.startsWith('B+')
            ? '#d23a2a'
            : NETC[roots.get(r)! % NETC.length],
      label: `${part.ref}${part.unit && twin(part) ? part.unit : ''}, ${pinName(part, end.pin)}: ${used ? net : 'not connected'}`,
    });
  }
  editor.bench.setPins(pins);
  editor.bench.setProbes(
    (['ch1', 'ch2'] as Ch[]).flatMap(ch => {
      const end = circuit.bench?.[ch],
        at = end && pinsWorld(circuit).get(`${end.part}.${end.pin}`);
      return at ? [{ at, color: PROBE_COLOR[ch] }] : [];
    }),
  );
  editor.bench.select(
    editor.sel?.t === 'part'
      ? (ph.of.get(editor.sel.id) ?? null)
      : editor.sel?.t === 'wire'
        ? 'w:' + editor.sel.id
        : null,
  );
  if (!editor.fitted3d && editor.bench.count) {
    editor.fitted3d = true;
    editor.bench.fit();
  }
}
export function focus3d() {
  const part = cur();
  if (!editor.bench || !part) return;
  refresh3d();
  const g = physical(currentCircuit()).of.get(part.id);
  if (g) editor.bench.fit(editor.bench.groupBox(g));
}
export function ensureBench() {
  if (editor.bench) return;
  const host = $('.v3'),
    tip = $('.v3 .tip');
  const b = (editor.bench = new Bench(host));
  const top = () => {
    const circuit = currentCircuit();
    return circuit.at[2] + TOP[circuit.board];
  };
  // a drag turns the view unless it starts on the part that's already selected; a click (no drag) selects, or on empty space deselects
  let down: [number, number] | null = null,
    downSel: Sel = null,
    downPin: string | null = null;
  host.addEventListener(
    'pointerdown',
    e => {
      if (e.button !== 0 || e.target !== b.canvas) return;
      const circuit = currentCircuit();
      down = null;
      if (editor.place) {
        const at = b.onPlane(e.clientX, e.clientY, top());
        if (at) placeAt3d(editor.place.kind, at, editor.place.r);
        e.stopPropagation();
        return;
      }
      const pin = b.nearPin(e.clientX, e.clientY);
      if (pin) {
        down = [e.clientX, e.clientY];
        downPin = pin.key;
        downSel = editor.sel;
        return;
      } // a pin acts on a click; a drag from it still turns the view
      if (editor.wiring) {
        editor.wiring = null;
        b.rubber(null);
        hint();
      }
      const h = b.pick(e.clientX, e.clientY);
      if (h?.group.startsWith('w:')) {
        down = [e.clientX, e.clientY];
        downSel = { t: 'wire', id: h.group.slice(2) };
        return;
      }
      const g = h && !/^(board|bus)$/.test(h.group) ? h.group : b.nearGroup(e.clientX, e.clientY, /^(w:|board|bus)/),
        part = g ? circuit.parts.find(part => part.id === g) : undefined;
      if (!part || !(editor.sel?.t === 'part' && editor.sel.id === part.id)) {
        down = [e.clientX, e.clientY];
        downSel = part ? { t: 'part', id: part.id } : null;
        return;
      }
      e.stopPropagation();
      b.controls.enabled = false;
      const z = top(),
        start = b.onPlane(e.clientX, e.clientY, z),
        p0 = part.p3,
        x0 = part.x,
        y0 = part.y;
      let moved = false;
      host.setPointerCapture(e.pointerId);
      const mv = (ev: PointerEvent) => {
        const q = b.onPlane(ev.clientX, ev.clientY, z);
        if (!q || !start) return;
        let dx = q[0] - start[0],
          dy = q[1] - start[1];
        if (!moved && Math.hypot(dx, dy) < 1) return;
        moved = true;
        const circuit = currentCircuit();
        if (circuit.follow) {
          const gx = Math.round(dx / MM_PER_GRID),
            gy = Math.round(-dy / MM_PER_GRID);
          circuitStore.live({
            ...circuit,
            parts: circuit.parts.map(o => (o.id === part.id ? follow(circuit, { ...o, x: x0 + gx, y: y0 + gy }) : o)),
          });
        } else {
          dx = Math.round(dx * 2) / 2;
          dy = Math.round(dy * 2) / 2;
          circuitStore.live({
            ...circuit,
            parts: circuit.parts.map(o => (o.id === part.id ? { ...o, p3: [p0[0] + dx, p0[1] + dy, p0[2]] } : o)),
          });
        }
      };
      const up = () => {
        host.removeEventListener('pointermove', mv);
        host.removeEventListener('pointerup', up);
        host.removeEventListener('pointercancel', up);
        b.controls.enabled = true;
        if (moved) circuitStore.commit();
      };
      host.addEventListener('pointermove', mv);
      host.addEventListener('pointerup', up);
      host.addEventListener('pointercancel', up);
    },
    true,
  );
  host.addEventListener('pointerup', e => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4) {
      if (downPin) {
        clickPin(endOf(downPin));
        if (!editor.wiring) b.rubber(null);
      } else if (downSel?.id !== editor.sel?.id) {
        editor.sel = downSel;
        refresh();
      }
    }
    down = null;
    downSel = null;
    downPin = null;
  });
  let raf = 0;
  host.addEventListener('pointermove', e => {
    if (raf || e.buttons) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const pin = b.nearPin(e.clientX, e.clientY),
        r = host.getBoundingClientRect();
      b.hotPin(pin?.key ?? null);
      let text = pin?.label ?? '';
      if (!pin) {
        const h = b.pick(e.clientX, e.clientY);
        if (h && !/^(board|bus)$/.test(h.group)) text = h.group.startsWith('w:') ? h.name : h.name.replace(/: /, ' · ');
      }
      tip.hidden = !text;
      tip.textContent = text;
      tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
      if (editor.wiring) {
        const a = pinsWorld(currentCircuit()).get(`${editor.wiring.part}.${editor.wiring.pin}`),
          q = b.onPlane(e.clientX, e.clientY, top() + 6);
        if (a && q) b.rubber(a, pin?.at ?? q);
      }
    });
  });
  host.addEventListener('pointerleave', () => {
    tip.hidden = true;
    b.hotPin(null);
  });
}
// ---------- simulation, workbench and tools ----------
// ---------- the routed board, for a circuit-board build ----------

export function wantPcb(circuit: Circuit) {
  const key = JSON.stringify([
    circuit.parts.map(part => [part.id, part.kind, part.value, part.p3, part.r3, part.unit, part.data]),
    circuit.wires.map(wire => [wire.a, wire.b]),
    circuit.at,
    localStorage.getItem('kk.etch'),
    localStorage.getItem('kk.partdata'),
  ]);
  if (key === editor.pcbKey || key === editor.pcbBusy) return;
  editor.pcbBusy = key;
  editor.pcbNote = 'Laying out the circuit board…';
  hint();
  void import('../etch')
    .then(m => m.routedBoard({ ...circuit, kinds: kindsUsed(circuit) }, circuitStore.name))
    .then(res => {
      if (editor.pcbBusy !== key) return;
      editor.pcbBusy = '';
      editor.pcbKey = key;
      if ('error' in res) {
        editor.pcbShow = null;
        editor.pcbNote = res.error ?? '';
      } else {
        editor.pcbShow = res;
        editor.pcbNote = res.r.unrouted.length
          ? `${res.r.unrouted.length} connection${res.r.unrouted.length > 1 ? 's' : ''} to wire by hand (orange).`
          : '';
      }
      refresh3d();
      hint();
    })
    .catch(e => {
      if (editor.pcbBusy !== key) return;
      editor.pcbBusy = '';
      editor.pcbKey = key;
      editor.pcbShow = null;
      editor.pcbNote = `The board can't be laid out yet: ${(e as Error).message}`;
      refresh3d();
      hint();
    });
}
/** How hard each part works, as a fraction of its rating, for the 3D heat view. */

export function heatMap(circuit: Circuit) {
  const m = new Map<string, number>(),
    o = editor.opNow!;
  for (const part of circuit.parts) {
    const q = o.op.parts[part.id]?.q;
    if (!q) continue;
    let f = 0;
    if (part.kind === 'res') {
      const w = parseFloat((/(\d+(?:\.\d+)?)\s*W\b/i.exec(part.value) ?? [])[1] ?? '') || 0.5;
      f = Math.abs(q.p?.mean ?? 0) / w;
    } else if (part.kind === 'pot') f = Math.abs(q.p?.mean ?? 0) / 0.5;
    else if (part.kind === 'triode' || part.kind === 'pentode') {
      const PA = o.tubes[part.value.toUpperCase()]?.pa ?? 1;
      f = ((q.pa?.mean ?? 0) + (q.pg2?.mean ?? 0)) / PA;
    } else if (/^(diode|selen)$/.test(part.kind)) f = Math.abs(q.p?.mean ?? 0) / 1;
    else if (part.kind === 'led') f = Math.abs(q.p?.mean ?? 0) / 0.06;
    else if (part.kind === 'lamp') f = 0.7;
    const g = physical(circuit).of.get(part.id) ?? part.id;
    m.set(g, Math.max(m.get(g) ?? 0, f));
  }
  return m;
}
export const mixHex = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1, 7), 16),
    pb = parseInt(b.slice(1, 7), 16),
    ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0');
};
export function tint(it: { name: string; color: string }, f: number | undefined) {
  if (!f || f < 0.25 || /lead|turret|pad|tag|ring|stud|post|wire|bus|socket|base|pins/i.test(it.name)) return it.color;
  if (/: (glass|getter|mica|heater|cathode|grid)/i.test(it.name)) return it.color;
  const hot = f >= 1 ? '#ff2a1a' : f >= 0.85 ? '#ff6a00' : '#e8a400';
  return mixHex(it.color.length === 7 ? it.color : '#888888', hot, Math.min(0.85, (f - 0.25) / 0.6));
}
