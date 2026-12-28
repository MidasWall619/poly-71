// The circuit, built to scale in the 3D workspace and kept in step with the schematic both ways.
// Schematic edits rebuild the 3D parts; moving, turning, copying or deleting circuit parts in 3D writes back to the circuit.
import { tidy } from './store';
import { newMesh, wire, type M } from './tube3d';
import { KIND, netNames, parseVal, nextRef, type Circuit, type CPart, type End } from '../shared/circuit';
import type { Node, V3 } from '../shared/types';
import { sockPin, twin } from './circuit3d/catalog';
import { box } from './circuit3d/mesh';
import { TOP, TIN } from './circuit3d/kit';
import { geo } from './circuit3d/geometry';
import { pcbItems, stems } from './circuit3d/wiring';

// ---------- what the 3D should hold for a circuit ----------
export interface Item {
  circ: string;
  piece: string;
  key: string;
  origin: V3;
  name: string;
  color: string;
  see?: number;
  shine?: boolean;
  tie?: string;
  mesh: () => M;
}
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Physical parts: a twin triode's two sections share one tube. */
export function physical(circuit: Circuit) {
  const by = new Map<string, CPart[]>(),
    of = new Map<string, string>();
  for (const part of circuit.parts) {
    const key = twin(part) && part.unit ? 'tw:' + part.ref : part.id;
    const l = by.get(key) ?? [];
    l.push(part);
    by.set(key, l);
  }
  const out: { id: string; base: CPart; units: CPart[] }[] = [];
  for (const l of by.values()) {
    l.sort((part, b) => (part.unit ?? '').localeCompare(b.unit ?? ''));
    out.push({ id: l[0].id, base: l[0], units: l });
    for (const p of l) of.set(p.id, l[0].id);
  }
  return { list: out, of };
}
export const origin = (circuit: Circuit, part: CPart): V3 => [
  circuit.at[0] + part.p3[0],
  circuit.at[1] + part.p3[1],
  circuit.at[2] + TOP[circuit.board] + part.p3[2],
];
/** Where every pin sits in the workspace, for wires and for clicking in 3D. */
export function pinsWorld(circuit: Circuit) {
  const ph = physical(circuit),
    out = new Map<string, V3>();
  for (const x of ph.list) {
    const { g } = geo(x.base, circuit);
    for (const part of x.units)
      for (const pin of Object.keys(KIND[part.kind].pins)) {
        const key =
            part.kind === 'triode' || part.kind === 'pentode' || part.kind === 'tdiode'
              ? 's' + sockPin(part, pin)
              : pin,
          l = g.pins[key];
        if (l) out.set(`${part.id}.${pin}`, add3(origin(circuit, x.base), l));
      }
  }
  return out;
}
const NETC = ['#f2c230', '#3d7bd9', '#e9e9e9', '#9b59d0', '#e67e22', '#1abc9c', '#e84393', '#7f8c8d'];
/** A routed board to show: from the same router as the etching artwork. */
export interface PcbShow {
  r: import('../shared/pcbroute').RouteOut;
  offPads: import('../shared/pcbroute').Pad[];
  box: [number, number, number, number];
  /** the circuit net of each board net, for colouring by net */ roots?: (string | null)[];
}
const OFFB = /^(ptx|xfmr|ppxfmr|spk|jack|meter|crt|dc|sig|sw|hgsw|pot|vcap|lamp|fuse|canecap|bias|gnd|tag)$/;
/** One colour per net, the same in the schematic's wiring, the board's copper and the tube stems: ground dark, the B+ rails red, the rest from a palette in wiring order. */
export function netColours(circuit: Circuit) {
  const names = netNames(circuit),
    byRoot = new Map<string, string>(),
    order = new Map<string, number>();
  for (const w of circuit.wires)
    for (const end of [w.a, w.b]) {
      const rt = names.root(end);
      if (!rt || byRoot.has(rt)) continue;
      const nm = names.of(end);
      byRoot.set(
        rt,
        nm === 'GND'
          ? '#262626'
          : nm.startsWith('B+')
            ? '#d23a2a'
            : NETC[(order.get(rt) ?? order.set(rt, order.size).get(rt)!) % NETC.length],
      );
    }
  return (root: string | null | undefined) => (root && byRoot.get(root)) || null;
}
/** Every 3D item of the circuit build (parts, leads, wires, board), placed. byNet colours everything by net. */
export function plan(circuit: Circuit, pcb?: PcbShow | null, byNet = false): Item[] {
  const out: Item[] = [],
    ph = physical(circuit),
    top = TOP[circuit.board];
  let lo = [1e9, 1e9],
    hi = [-1e9, -1e9];
  for (const x of ph.list) {
    const { g, k } = geo(x.base, circuit),
      o = origin(circuit, x.base),
      name =
        x.units.length > 1 || twin(x.base)
          ? `${x.base.ref} ${x.base.value}`
          : `${x.base.ref}${x.base.value ? ' ' + x.base.value : ''}`;
    if (x.base.kind !== 'spk') {
      lo = [Math.min(lo[0], o[0] + g.lo[0]), Math.min(lo[1], o[1] + g.lo[1])];
      hi = [Math.max(hi[0], o[0] + g.hi[0]), Math.max(hi[1], o[1] + g.hi[1])];
    }
    for (const piece of g.pieces)
      out.push({
        circ: x.id,
        piece: piece.name,
        key: k + '#' + piece.name,
        origin: o,
        name: `${name}: ${piece.name}`,
        color: piece.color,
        see: piece.see,
        shine: piece.shine,
        tie: 'c:' + x.id,
        mesh: () => piece.m,
      });
  }
  const pw = pinsWorld(circuit),
    names = netNames(circuit),
    colOf = netColours(circuit);
  const kindOf = new Map(circuit.parts.map(part => [part.id, part.kind])),
    onBoard = (id: string) => {
      const k = kindOf.get(id) ?? '';
      return (
        !OFFB.test(k) && !(k === 'ind' && parseVal(circuit.parts.find(part => part.id === id)?.value ?? '') >= 0.05)
      );
    };
  out.push(...stems(circuit, ph, byNet ? colOf : null));
  if (circuit.board === 'pcb') {
    out.push(...pcbItems(circuit, pcb, pw, byNet ? colOf : null));
  } else
    circuit.wires.forEach((w, i) => {
      const A = pw.get(`${w.a.part}.${w.a.pin}`),
        B = pw.get(`${w.b.part}.${w.b.pin}`);
      if (!A || !B || Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) < 0.05) return;
      const net = names.of(w.a),
        col = colOf(names.root(w.a)) ?? NETC[0];
      const rel = (p: V3): V3 => [tidy(p[0] - A[0]), tidy(p[1] - A[1]), tidy(p[2] - A[2])],
        b = rel(B),
        trace = circuit.board === 'pcb' && A[2] - circuit.at[2] < top + 0.5 && B[2] - circuit.at[2] < top + 0.5,
        h = 3 + (i % 4) * 1.6;
      const path: V3[] = trace
        ? [
            [0, 0, 0.06],
            [b[0], 0, 0.06],
            [b[0], b[1], b[2] + 0.06],
          ]
        : [[0, 0, 0], [0, 0, h], [b[0], b[1], b[2] + h], b];
      out.push({
        circ: 'w:' + w.id,
        piece: 'wire',
        key: `w|${trace ? 't' : col}|${path.flat().join(',')}`,
        origin: A,
        name: `Wire ${net}`,
        color: trace ? '#d9a65a' : col,
        shine: trace,
        mesh: () => {
          const mesh = newMesh(),
            p2 = path.filter(
              (q, j) => !j || Math.hypot(q[0] - path[j - 1][0], q[1] - path[j - 1][1], q[2] - path[j - 1][2]) > 1e-3,
            );
          if (p2.length < 2) return mesh;
          wire(mesh, p2, trace ? 0.6 : 0.65, trace ? 4 : 8);
          if (trace) for (let j = 2; j < mesh.v.length; j += 3) mesh.v[j] = 0.1 + (mesh.v[j] - 0.06) * 0.12;
          return mesh;
        },
      });
    });
  void onBoard;
  const gp =
    circuit.board === 'pcb'
      ? []
      : circuit.parts
          .filter(part => part.kind === 'gnd')
          .map(part => pw.get(part.id + '.g')!)
          .filter(Boolean);
  if (gp.length > 1) {
    const left = [...gp],
      chain: V3[] = [left.sort((a, b) => a[0] - b[0]).shift()!];
    while (left.length) {
      const l = chain[chain.length - 1];
      left.sort((a, b) => Math.hypot(a[0] - l[0], a[1] - l[1]) - Math.hypot(b[0] - l[0], b[1] - l[1]));
      chain.push(left.shift()!);
    }
    const A = chain[0],
      path = chain.map(
        p => [tidy(p[0] - A[0]), tidy(p[1] - A[1]), tidy(p[2] - A[2] + (circuit.board === 'pcb' ? 0.06 : 0.5))] as V3,
      );
    out.push({
      circ: 'bus',
      piece: 'ground bus',
      key: `bus|${circuit.board}|${path.flat().join(',')}`,
      origin: A,
      name: 'Ground bus',
      color: circuit.board === 'pcb' ? '#d9a65a' : TIN,
      shine: true,
      mesh: () => {
        const mesh = newMesh();
        wire(mesh, path, circuit.board === 'pcb' ? 1.1 : 0.55, circuit.board === 'pcb' ? 4 : 8);
        if (circuit.board === 'pcb')
          for (let j = 2; j < mesh.v.length; j += 3) mesh.v[j] = 0.12 + (mesh.v[j] - 0.06) * 0.12;
        return mesh;
      },
    });
  }
  if (hi[0] > lo[0]) {
    let x0 = Math.floor((lo[0] - 8) / 5) * 5,
      y0 = Math.floor((lo[1] - 8) / 5) * 5,
      x1 = Math.ceil((hi[0] + 8) / 5) * 5,
      y1 = Math.ceil((hi[1] + 8) / 5) * 5;
    if (circuit.board === 'pcb' && pcb) [x0, y0, x1, y1] = pcb.box;
    const w = x1 - x0,
      d = y1 - y0;
    out.push({
      circ: 'board',
      piece: 'board',
      key: `board|${circuit.board}|${w}|${d}`,
      origin: [(x0 + x1) / 2, (y0 + y1) / 2, circuit.at[2]],
      name:
        circuit.board === 'pcb' ? 'Circuit board' : circuit.board === 'chassis' ? 'Aluminium chassis' : 'Turret board',
      see: circuit.board === 'pcb' ? 0.35 : undefined,
      color: circuit.board === 'pcb' ? '#a8743a' : circuit.board === 'chassis' ? '#c4c8cc' : '#6b4a2b',
      shine: circuit.board === 'chassis',
      mesh: () => {
        const mesh = newMesh();
        if (circuit.board === 'chassis') {
          box(mesh, -w / 2, -d / 2, top - 1.5, w / 2, d / 2, top);
          for (const sx of [-1, 1])
            box(mesh, sx > 0 ? w / 2 - 1.5 : -w / 2, -d / 2, 0, sx > 0 ? w / 2 : -w / 2 + 1.5, d / 2, top - 1.5);
          for (const sy of [-1, 1])
            box(
              mesh,
              -w / 2 + 1.5,
              sy > 0 ? d / 2 - 1.5 : -d / 2,
              0,
              w / 2 - 1.5,
              sy > 0 ? d / 2 : -d / 2 + 1.5,
              top - 1.5,
            );
        } else box(mesh, -w / 2, -d / 2, 0, w / 2, d / 2, top);
        return mesh;
      },
    });
  }
  return out;
}

/** Each physical part's place on the board: its pins (tube sockets by pin number, s1, s2…) and its footprint, in workspace millimetres. */
export function layoutOf(circuit: Circuit) {
  return physical(circuit).list.map(x => {
    const { g } = geo(x.base, circuit),
      o = origin(circuit, x.base);
    return {
      id: x.id,
      base: x.base,
      units: x.units,
      origin: o,
      pins: Object.fromEntries(Object.entries(g.pins).map(([k, v]) => [k, add3(o, v)])) as Record<string, V3>,
      lo: [o[0] + g.lo[0], o[1] + g.lo[1]] as [number, number],
      hi: [o[0] + g.hi[0], o[1] + g.hi[1]] as [number, number],
    };
  });
}
/** A pin key ("partId.pin") back into a wire end. */
export const endOf = (key: string): End => {
  const i = key.lastIndexOf('.');
  return { part: key.slice(0, i), pin: key.slice(i + 1) };
};

/** The build's conductors, for the fields it gives off: every pin's position, and every wire, trace, link and lead as a path
 *  between two nodes (a pin key such as "id.a", or a board point), with its conductor radius. Millimetres, workspace coordinates.
 *  Point-to-point wiring follows the same paths the 3D view draws; a routed board follows its copper. */
export interface Geom {
  pins: Record<string, V3>;
  edges: {
    a: string;
    b: string;
    pts: V3[];
    /** null: round hook-up wire, whose diameter is part of the room data */ rad: number | null;
  }[];
  notes: string[];
}
/** The circuit's real wiring geometry (pin positions and wire paths, mm), for spectrum vision's field sums. */
export function geomOf(circuit: Circuit, pcb?: PcbShow | null): Geom {
  const pw = pinsWorld(circuit),
    pins: Record<string, V3> = Object.fromEntries(pw),
    edges: Geom['edges'] = [],
    notes: string[] = [],
    top = TOP[circuit.board];
  if (circuit.board !== 'pcb') {
    circuit.wires.forEach((w, i) => {
      const a = `${w.a.part}.${w.a.pin}`,
        b = `${w.b.part}.${w.b.pin}`,
        A = pw.get(a),
        B = pw.get(b);
      if (!A || !B) return;
      const h = 3 + (i % 4) * 1.6;
      edges.push({ a, b, pts: [A, [A[0], A[1], A[2] + h], [B[0], B[1], B[2] + h], B], rad: null });
    });
    // the ground bus joins the ground points in the order the 3D view lays it
    const gp = circuit.parts
      .filter(part => part.kind === 'gnd')
      .map(part => [part.id + '.g', pw.get(part.id + '.g')] as const)
      .filter((x): x is readonly [string, V3] => !!x[1]);
    if (gp.length > 1) {
      const left = [...gp].sort((a, b) => a[1][0] - b[1][0]),
        chain = [left.shift()!];
      while (left.length) {
        const l = chain[chain.length - 1][1];
        left.sort((a, b) => Math.hypot(a[1][0] - l[0], a[1][1] - l[1]) - Math.hypot(b[1][0] - l[0], b[1][1] - l[1]));
        chain.push(left.shift()!);
      }
      for (let i = 1; i < chain.length; i++) {
        const A = chain[i - 1][1],
          B = chain[i][1];
        edges.push({
          a: chain[i - 1][0],
          b: chain[i][0],
          pts: [
            [A[0], A[1], A[2] + 0.5],
            [B[0], B[1], B[2] + 0.5],
          ],
          rad: null,
        });
      }
    }
    return { pins, edges, notes };
  }
  if (!pcb) {
    notes.push("The board isn't routed yet, so its copper isn't in the fields.");
    return { pins, edges, notes };
  }
  const z = circuit.at[2],
    r = pcb.r,
    q = (x: number, y: number) => `b:${Math.round(x * 100)},${Math.round(y * 100)}`;
  // which pins each pad serves: a socket pad serves every tube section on that socket pin
  const padPins = new Map<string, string[]>();
  for (const x of layoutOf(circuit))
    for (const u of x.units)
      for (const pin of Object.keys(KIND[u.kind]?.pins ?? {})) {
        const key = /^(triode|pentode|tdiode)$/.test(u.kind) ? `${x.id}.s${sockPin(u, pin)}` : `${u.id}.${pin}`;
        padPins.set(key, [...(padPins.get(key) ?? []), `${u.id}.${pin}`]);
      }
  const padNode = (pad: import('../shared/pcbroute').Pad) => q(pad.x, pad.y);
  for (const p of r.pads) {
    const at: V3 = [p.x, p.y, z];
    for (const pk of padPins.get(p.id) ?? []) {
      const P = pw.get(pk);
      edges.push({ a: pk, b: padNode(p), pts: [P ?? at, at], rad: null });
    }
  }
  for (const trace of r.traces)
    for (let i = 1; i < trace.pts.length; i++) {
      const [x0, y0] = trace.pts[i - 1],
        [x1, y1] = trace.pts[i];
      edges.push({
        a: q(x0, y0),
        b: q(x1, y1),
        pts: [
          [x0, y0, z],
          [x1, y1, z],
        ],
        rad: trace.w / 4,
      });
    } // a thin strip acts as a round wire of a quarter its width
  for (const jumper of r.jumpers) {
    const h = jumper.side !== 'copper' ? top + 2 : -1.8;
    edges.push({
      a: padNode(jumper.a),
      b: padNode(jumper.b),
      pts: [
        [jumper.a.x, jumper.a.y, z],
        [jumper.a.x, jumper.a.y, z + h],
        [jumper.b.x, jumper.b.y, z + h],
        [jumper.b.x, jumper.b.y, z],
      ],
      rad: null,
    });
  }
  for (const u of r.unrouted)
    edges.push({
      a: padNode(u.a),
      b: padNode(u.b),
      pts: [
        [u.a.x, u.a.y, z],
        [u.a.x, u.a.y, z - 2.5],
        [u.b.x, u.b.y, z - 2.5],
        [u.b.x, u.b.y, z],
      ],
      rad: null,
    });
  for (const p of pcb.offPads) {
    const B = pw.get(p.id);
    if (!B) continue;
    const h = Math.max(8, B[2] - z + 6);
    edges.push({ a: padNode(p), b: p.id, pts: [[p.x, p.y, z], [p.x, p.y, z + h], [B[0], B[1], z + h], B], rad: null });
  }
  if (r.pour.length)
    notes.push("Currents spreading through the ground pour aren't traced; the pour is left out of the magnetic field.");
  return { pins, edges, notes };
}
