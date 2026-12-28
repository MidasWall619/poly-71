// The wiring in 3D: copper traces and links for a printed board, and the stem leads inside each tube that join its
// electrodes to its base pins.
import { netNames, Circuit, type End } from '../../shared/circuit';
import type { V3 } from '../../shared/types';
import { PcbShow, Item, physical, origin } from '../circuit3d';
import { tidy } from '../store';
import { type M, wire, newMesh, cyl } from '../tube3d';
import { geo } from './geometry';
import { baseOf, twin, sockPin } from './catalog';
import { TOP, TIN } from './kit';

/** The routed board in 3D: copper on the underside, pads, wire links, and leads out to the chassis parts. Nothing until it's routed. */
export function pcbItems(
  circuit: Circuit,
  pcb: PcbShow | null | undefined,
  pw: Map<string, V3>,
  colOf: ((root: string | null | undefined) => string | null) | null,
): Item[] {
  if (!pcb) return [];
  const out: Item[] = [],
    z = circuit.at[2],
    CU = '#d9a65a',
    r = pcb.r,
    cu = (net: number) =>
      (colOf && (colOf(pcb.roots?.[net]) ?? (net >= 0 && !pcb.roots?.[net] ? '#e0a040' : null))) || CU;
  const flat = (mesh: M, path: V3[], rad: number) => {
    const b = mesh.v.length;
    wire(mesh, path, rad, 6);
    for (let j = b + 2; j < mesh.v.length; j += 3) mesh.v[j] = (mesh.v[j] - path[0][2]) * 0.08 + path[0][2];
  };
  r.traces.forEach((trace, i) => {
    const A = trace.pts[0],
      path = trace.pts.map(([x, y]) => [tidy(x - A[0]), tidy(y - A[1]), -0.06] as V3);
    out.push({
      circ: 'cu',
      piece: `trace ${i}`,
      key: `tr|${trace.w}|${cu(trace.net)}|${path.flat().join(',')}`,
      origin: [A[0], A[1], z],
      name: 'Copper trace',
      color: cu(trace.net),
      shine: true,
      mesh: () => {
        const mesh = newMesh();
        flat(mesh, path, trace.w / 2);
        return mesh;
      },
    });
  });
  for (const pad of r.pads)
    out.push({
      circ: 'cu',
      piece: `pad ${pad.id}`,
      key: `pad|${pad.d}|${pad.drill}|${cu(pad.net)}`,
      origin: [pad.x, pad.y, z],
      name: pad.jump ? 'Wire link pad' : 'Copper pad',
      color: pad.net >= 0 ? cu(pad.net) : CU,
      shine: true,
      mesh: () => {
        const mesh = newMesh();
        cyl(mesh, 0, 0, -0.1, -0.02, pad.d / 2, 20);
        return mesh;
      },
    });
  r.jumpers.forEach((jumper, i) => {
    const top = jumper.side !== 'copper',
      dx = jumper.b.x - jumper.a.x,
      dy = jumper.b.y - jumper.a.y,
      h = top ? TOP.pcb : -0.3,
      path: V3[] = top
        ? [
            [0, 0, h],
            [0, 0, h + 2],
            [dx, dy, h + 2],
            [dx, dy, h],
          ]
        : [
            [0, 0, h],
            [0, 0, h - 1.5],
            [dx, dy, h - 1.5],
            [dx, dy, h],
          ];
    out.push({
      circ: 'link',
      piece: `link ${i}`,
      key: `ln|${top}|${colOf ? cu(jumper.net) : ''}|${path.flat().join(',')}`,
      origin: [jumper.a.x, jumper.a.y, z],
      name: top ? 'Wire link (bare, parts side)' : 'Insulated wire (copper side)',
      color: colOf ? cu(jumper.net) : top ? TIN : '#c0392b',
      shine: top,
      mesh: () => {
        const mesh = newMesh();
        wire(mesh, path, top ? 0.35 : 0.6, 8);
        return mesh;
      },
    });
  });
  r.unrouted.forEach((u, i) => {
    const dx = u.b.x - u.a.x,
      dy = u.b.y - u.a.y,
      path: V3[] = [
        [0, 0, -0.3],
        [0, 0, -2.5],
        [dx, dy, -2.5],
        [dx, dy, -0.3],
      ];
    out.push({
      circ: 'link',
      piece: `hand ${i}`,
      key: `hw|${path.flat().join(',')}`,
      origin: [u.a.x, u.a.y, z],
      name: 'Hand wire (copper side)',
      color: '#e67e22',
      mesh: () => {
        const mesh = newMesh();
        wire(mesh, path, 0.6, 8);
        return mesh;
      },
    });
  });
  // chassis parts: a flying lead from each edge pad up to the part
  for (const p of pcb.offPads) {
    const B = p.id.includes('.') ? pw.get(p.id) : undefined;
    if (!B) continue;
    const b: V3 = [tidy(B[0] - p.x), tidy(B[1] - p.y), tidy(B[2] - z)],
      h = Math.max(8, b[2] + 6);
    out.push({
      circ: 'lead',
      piece: `lead ${p.id}`,
      key: `fl|${colOf ? cu(p.net) : ''}|${b.join(',')}`,
      origin: [p.x, p.y, z],
      name: `Lead to ${p.label ?? ''}`,
      color: colOf ? cu(p.net) : '#2f6fd0',
      mesh: () => {
        const mesh = newMesh();
        wire(mesh, [[0, 0, TOP.pcb], [0, 0, h], [b[0], b[1], h], b], 0.65, 8);
        return mesh;
      },
    });
  }
  return out;
}
/** Heater pins by base: [side A, centre tap or side B] for each section. */
export const HEAT: Record<string, number[]> = { noval: [4, 5, 9], octal: [2, 7], b7: [3, 4], ux4: [1, 4] };
/** The stem leads inside each tube, from every base pin up to its electrode, in the net's colour when shown by net. */
export function stems(
  circuit: Circuit,
  ph: ReturnType<typeof physical>,
  colOf: ((root: string | null | undefined) => string | null) | null,
): Item[] {
  const out: Item[] = [],
    names = netNames(circuit),
    NI = '#9aa0a6',
    HEATER = '#c98a3a';
  for (const x of ph.list) {
    if (!/^(triode|pentode|tdiode)$/.test(x.base.kind)) continue;
    const { g } = geo(x.base, circuit),
      t = g.tube;
    if (!t) continue;
    const o = origin(circuit, x.base),
      bs = baseOf(x.base),
      units = [...x.units].sort((part, b) => (part.unit ?? 'A').localeCompare(b.unit ?? 'A')),
      tw = twin(x.base);
    const lead = (n: number, to: V3, what: string, end?: End, heater = false) => {
      const P = t.pinIn[n];
      if (!P) return;
      const root = end ? names.root(end) : null,
        net = end ? names.of(end) : '',
        col = (colOf && (heater ? HEATER : colOf(root))) || NI,
        path: V3[] = [P, [P[0], P[1], t.zm - 2.5], [to[0], to[1], t.zm - 1], to];
      out.push({
        circ: x.id,
        piece: `stem ${n} ${what}`,
        key: `stem|${col}|${path
          .flat()
          .map(v => v.toFixed(2))
          .join(',')}`,
        origin: o,
        name: `${x.base.ref}: pin ${n} to the ${what}${net ? `, ${net}` : ''}`,
        color: col,
        shine: col === NI,
        tie: 'c:' + x.id,
        mesh: () => {
          const mesh = newMesh();
          wire(mesh, path, 0.22, 5);
          return mesh;
        },
      });
    };
    t.asm.forEach((q, i) => {
      const want = i === 0 ? 'A' : 'B',
        own = tw ? units.find(part => (part.unit ?? 'A') === want) : units[0],
        u = own ?? { ...units[0], unit: want },
        e = (pin: string): End | undefined => (own ? { part: u.id, pin } : undefined); // an unused section's stems are drawn bare
      if (x.base.kind === 'tdiode') {
        if (i === 0) {
          lead(sockPin(u, 'a'), q.plate, 'plate', e('a'));
          lead(sockPin(u, 'k'), q.cathode, 'cathode', e('k'));
        } else if (bs === 'octal') lead(6, q.plate, 'second plate', e('a'));
      } else {
        lead(sockPin(u, 'a'), q.plate, 'plate', e('a'));
        (x.base.kind === 'pentode' ? ['g1', 'g2'] : ['g']).forEach(
          (gp, gi) =>
            q.grids[gi] && lead(sockPin(u, gp), q.grids[gi], gp === 'g2' ? 'screen grid' : 'control grid', e(gp)),
        );
        lead(sockPin(u, 'k'), q.cathode, 'cathode', e('k'));
      }
      const hp = HEAT[bs] ?? HEAT.noval,
        legs = tw && hp.length > 2 ? [hp[i === 0 ? 0 : 1], hp[2]] : [hp[0], hp[1]];
      if (!(tw && i > 0 && hp.length <= 2)) {
        lead(legs[0], q.heater[0], 'heater', undefined, true);
        lead(legs[1], q.heater[1], 'heater', undefined, true);
      }
    });
  }
  return out;
}
