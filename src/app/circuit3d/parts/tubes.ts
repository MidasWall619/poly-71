// Vacuum tubes in 3D: socket, bulb, plates, grids, cathode, heater, micas and getter, with the internal points the stem
// leads join, from the tube's type and base. Also neon lamps and mercury tilt switches, which are glass too.
import { tubeSize } from '../../../shared/circuit';
import { V3 } from '../../../shared/types';
import { cyl, wire, revolve, wall, stadium } from '../../tube3d';
import { baseOf, norm, twin } from '../catalog';
import { BAKE, PIN_CIRCLE, TIN, TubeAsm, pinXY } from '../kit';
import { addPlaced, axial, box } from '../mesh';
import type { PartBuild } from './context';

/** Built when k === 'triode' || k === 'pentode' || k === 'tdiode'. */
export function buildTube(ctx: PartBuild): void {
  const { P, board, body, k, p, piece, pins, setTube } = ctx;

  const bs = baseOf(p),
    oct = bs === 'octal',
    ux = bs === 'ux4',
    n = oct ? 8 : bs === 'b7' ? 7 : ux ? 4 : 9,
    rs = oct ? 15.5 : bs === 'b7' ? 9 : ux ? 19 : 10.5,
    rl = rs + 3.5,
    step = oct || bs === 'b7' ? 45 : ux ? 90 : 36,
    [Dm, Hm] = ux
      ? /^(300B)/i.test(norm(p.value))
        ? [60, 160]
        : /^2A3/i.test(norm(p.value))
          ? [52, 140]
          : [45, 120]
      : bs === 'b7'
        ? [19, 52]
        : tubeSize(k, p.value),
    R = Dm / 2;
  cyl(piece('socket', BAKE).m, 0, 0, 0, 5, rs, 36);
  // a board-mount socket's pins go straight down on the standard pin circle (noval 11.9 mm, octal 17.45 mm, 7-pin 9.53 mm, 4-pin 15.9 mm); a chassis socket has solder lugs
  const pc = PIN_CIRCLE[bs] ?? 5.95;
  for (let i = 1; i <= n; i++) {
    const a = ((90 + step / 2 + (i - 1) * step) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    if (board === 'pcb') {
      wire(
        piece('lugs', TIN, { shine: true }).m,
        [
          [c * pc, s * pc, 1],
          [c * pc, s * pc, -1.4],
        ],
        0.5,
        6,
      );
      pins['s' + i] = [c * pc, s * pc, 0];
    } else {
      wire(
        piece('lugs', TIN, { shine: true }).m,
        [
          [c * (rs - 2), s * (rs - 2), 2],
          [c * (rl - 0.5), s * (rl - 0.5), 2],
          [c * rl, s * rl, 4],
        ],
        0.45,
        6,
      );
      pins['s' + i] = [c * rl, s * rl, 4];
    }
  }
  if (body) {
    const z0 = 5 + (oct ? 15 : ux ? 28 : 0),
      z1 = 5 + Hm,
      gh = z1 - z0;
    if (oct || ux) cyl(piece('base', '#3a2a1e').m, 0, 0, 5, z0, ux ? 17 : R * 0.86, 32);
    addPlaced(piece('glass', '#cfe3ea', { see: 0.78 }).m, 0, 0, 0, mesh =>
      revolve(
        mesh,
        ux
          ? [
              [0, z0],
              [15, z0],
              [15.5, z0 + gh * 0.12],
              [R, z0 + gh * 0.5],
              [R * 0.93, z0 + gh * 0.72],
              [R * 0.55, z0 + gh * 0.92],
              [R * 0.2, z1],
              [0, z1],
            ]
          : [
              [0, z0],
              [R, z0],
              [R, z1 - R * 0.55],
              [R * 0.72, z1 - R * 0.12],
              [R * 0.25, z1],
              [0, z1],
            ],
        40,
      ),
    );
    addPlaced(piece('getter flash', '#a7abb1', { see: 0.45, shine: true }).m, 0, 0, 0, mesh =>
      revolve(
        mesh,
        [
          [0, z1 - R * 0.6],
          [R * 0.97, z1 - R * 0.6],
          [R * 0.97, z1 - R * 0.52],
          [R * 0.7, z1 - R * 0.09],
          [0, z1 - 0.05],
        ],
        40,
      ),
    );
    const pz0 = z0 + gh * 0.18,
      pz1 = z0 + gh * 0.66,
      plates: [number, number, number][] =
        k === 'pentode'
          ? [[0, R * 0.38, R * 0.32]]
          : twin(p) || k === 'tdiode'
            ? [
                [-R * 0.36, R * 0.12, R * 0.22],
                [R * 0.36, R * 0.12, R * 0.22],
              ]
            : [[0, R * 0.18, R * 0.25]];
    for (const [x, a, r] of plates) {
      addPlaced(piece('plates', '#3a3c40').m, x, 0, 0, mesh => wall(mesh, stadium(a, r), 0.25, pz0, pz1));
      cyl(piece('cathode glow', '#ff8a2a').m, x, 0, pz0 - 1, pz1 + 1, Math.min(0.9, r * 0.3), 10);
    }
    // the electrode structure: plate supports, wound grids on their side rods, the heater legs out of the cathode. Each ends at the lower mica, where the stem leads from the pins meet it
    const zm = pz0 - 1.2,
      asm: TubeAsm[] = [],
      NI = '#8d9299';
    for (const [x, a, r] of plates) {
      const cr = Math.min(0.9, r * 0.3),
        gs: [number, number][] =
          k === 'pentode'
            ? [
                [a * 0.55 + r * 0.22, r * 0.48],
                [a * 0.75 + r * 0.32, r * 0.72],
              ]
            : k === 'tdiode'
              ? []
              : [[a * 0.6 + r * 0.3, r * 0.6]],
        grids: V3[] = [];
      wire(
        piece('plate supports', '#3a3c40').m,
        [
          [x + a * 0.5, -r, zm],
          [x + a * 0.5, -r, pz0 + 2],
        ],
        0.3,
        5,
      );
      gs.forEach(([gx, gy], gi) => {
        for (const sx of [-1, 1])
          wire(
            piece('grids', NI, { shine: true }).m,
            [
              [x + sx * gx, 0, zm],
              [x + sx * gx, 0, pz1 + 0.6],
            ],
            0.18,
            5,
          );
        const turns = Math.max(6, Math.round((pz1 - pz0) / 2.2));
        for (let t = 0; t < turns; t++) {
          const z = pz0 + ((pz1 - pz0) * (t + 0.5)) / turns,
            ring: V3[] = [];
          for (let j = 0; j <= 20; j++) {
            const an = (j / 20) * 2 * Math.PI;
            ring.push([x + gx * Math.cos(an), gy * Math.sin(an), z]);
          }
          wire(P.grids.m, ring, 0.07, 4);
        }
        grids.push([x + (gi ? 1 : -1) * gx, 0, zm]);
      });
      wire(
        piece('heater legs', NI, { shine: true }).m,
        [
          [x - 0.35, 0.3, pz0 - 1],
          [x - 0.35, 0.3, zm],
        ],
        0.12,
        4,
      );
      wire(
        P['heater legs'].m,
        [
          [x + 0.35, -0.3, pz0 - 1],
          [x + 0.35, -0.3, zm],
        ],
        0.12,
        4,
      );
      asm.push({
        plate: [x + a * 0.5, -r, zm],
        grids,
        cathode: [x, cr, zm],
        heater: [
          [x - 0.35, 0.3, zm],
          [x + 0.35, -0.3, zm],
        ],
      });
    }
    const pinIn: Record<number, V3> = {};
    for (let i = 1; i <= n; i++) {
      const a = ((90 + step / 2 + (i - 1) * step) * Math.PI) / 180;
      pinIn[i] = [Math.cos(a) * pc, Math.sin(a) * pc, z0 + 0.4];
    }
    setTube({ zm, pinIn, asm });
    for (const z of [pz0 - 1.2, pz1 + 0.8])
      cyl(piece('micas', '#ece6d6', { see: 0.35 }).m, 0, 0, z, z + 0.4, R * 0.88, 32);
  }
}

/** Built when k === 'hgsw'. */
export function buildMercurySwitch(ctx: PartBuild): void {
  const { piece, twoEnd } = ctx;

  const zc = 6;
  axial(
    piece('capsule', '#d7ecf2', { see: 0.75 }).m,
    [
      [0, -7],
      [2, -7.6],
      [3.2, -6],
      [3.2, 6],
      [2, 7.6],
      [0, 7],
    ],
    0,
    zc,
  );
  addPlaced(piece('mercury', '#c8ccd0', { shine: true }).m, -3.5, 0, zc - 1.6, mesh =>
    revolve(
      mesh,
      [
        [0, -1.4],
        [1.6, -1.2],
        [2, 0],
        [1.6, 1.2],
        [0, 1.4],
      ],
      20,
    ),
  );
  axial(
    piece('electrodes', TIN, { shine: true }).m,
    [
      [0, -7],
      [0.4, -7],
      [0.4, -2.5],
      [0, -2.5],
    ],
    0,
    zc - 0.8,
  );
  twoEnd(15, zc);
}

/** Built when k === 'neon'. */
export function buildNeon(ctx: PartBuild): void {
  const { P, lead, p, piece, pins, terminal, th } = ctx;

  addPlaced(piece('glass', '#f3e9da', { see: 0.6 }).m, 0, 0, 0, mesh =>
    revolve(
      mesh,
      [
        [0, 3],
        [3, 3],
        [3, 14],
        [2, 16],
        [0, 16.5],
      ],
      24,
    ),
  );
  box(piece('electrodes', '#9aa0a6', { shine: true }).m, -1.4, -0.4, 7, -0.6, 0.4, 13);
  box(P.electrodes.m, 0.6, -0.4, 7, 1.4, 0.4, 13);
  box(piece('glow', '#ff7a28').m, -1.5, -0.5, 9, -0.5, 0.5, 13);
  for (const kk of ['a', 'b']) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [s * 1, 0, 3.5],
      [s * 1, 0, 2.5],
      [q[0], 0, th + 0.4],
      [q[0], 0, th],
    ]);
  }
}
