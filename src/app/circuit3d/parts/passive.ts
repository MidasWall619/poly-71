// Resistors, capacitors (film, electrolytic, can and variable), potentiometers, crystals and fuses in 3D.
import { bands } from '../../../shared/circuit';
import { cyl, revolve, wire } from '../../tube3d';
import { BRASS, pinXY, BAKE, TIN } from '../kit';
import { axial, box, addPlaced } from '../mesh';
import type { PartBuild } from './context';

/** Built when k === 'res'. */
export function buildResistor(ctx: PartBuild): void {
  const { piece, twoEnd, v } = ctx;

  const zc = 1.65;
  axial(
    piece('body', '#d8c49a').m,
    [
      [0, -3.2],
      [1.0, -3.2],
      [1.25, -2.6],
      [1.15, -1.7],
      [1.15, 1.7],
      [1.25, 2.6],
      [1.0, 3.2],
      [0, 3.2],
    ],
    0,
    zc,
  );
  const b = bands(v);
  [-2.25, -1.45, -0.65, 1.95].forEach((x, i) =>
    axial(
      piece('band' + i, b[i]).m,
      [
        [0, x],
        [1.3, x],
        [1.3, x + 0.5],
        [0, x + 0.5],
      ],
      0,
      zc,
    ),
  );
  twoEnd(6.4, zc);
}

/** Built when k === 'cap'. */
export function buildCapacitor(ctx: PartBuild): void {
  const { piece, twoEnd } = ctx;

  const zc = 3;
  axial(
    piece('body', '#e3b23c').m,
    [
      [0, -4.5],
      [2.2, -4.5],
      [2.6, -3.9],
      [2.6, 3.9],
      [2.2, 4.5],
      [0, 4.5],
    ],
    0,
    zc,
  );
  twoEnd(9, zc);
}

/** Built when k === 'ecap'. */
export function buildElectrolytic(ctx: PartBuild): void {
  const { P, piece, twoEnd } = ctx;

  const zc = 4.4;
  axial(
    piece('sleeve', '#22396f').m,
    [
      [0, -6.6],
      [4, -6.6],
      [4, 6.6],
      [0, 6.6],
    ],
    0,
    zc,
  );
  axial(
    piece('ends', '#c4c8cc', { shine: true }).m,
    [
      [0, -7.1],
      [3.7, -7.1],
      [3.7, -6.6],
      [0, -6.6],
    ],
    0,
    zc,
  );
  axial(
    P.ends.m,
    [
      [0, 6.6],
      [3.7, 6.6],
      [3.7, 7.1],
      [0, 7.1],
    ],
    0,
    zc,
  );
  axial(
    piece('stripe', '#e8e8e8').m,
    [
      [0, 4.8],
      [4.05, 4.8],
      [4.05, 6],
      [0, 6],
    ],
    0,
    zc,
  );
  twoEnd(14.2, zc);
}

/** Built when k === 'pot'. */
export function buildPotentiometer(ctx: PartBuild): void {
  const { lead, p, piece, pins, terminal, th } = ctx;

  cyl(piece('can', '#9aa0a6', { shine: true }).m, 0, 0, 0.5, 8, 7.6, 32);
  cyl(piece('bushing', BRASS, { shine: true }).m, 0, 0, 8, 14, 3.6, 20);
  cyl(piece('shaft', '#d4d8dc', { shine: true }).m, 0, 0, 14, 28, 3, 20);
  for (const kk of ['a', 'w', 'b']) {
    const q = pinXY(p, kk),
      l = Math.hypot(q[0], q[1]) || 1;
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [(q[0] / l) * 7, (q[1] / l) * 7, 2.5],
      [(q[0] / l) * 8.3, (q[1] / l) * 8.3, 2.5],
      [q[0], q[1], th],
    ]);
  }
}

/** Built when k === 'vcap'. */
export function buildVariableCapacitor(ctx: PartBuild): void {
  const { P, piece, twoEnd } = ctx;

  const L = 34,
    Wd = 30;
  for (const x of [-L / 2, L / 2])
    box(piece('frame', '#c9ccd1', { shine: true }).m, x - 0.8, -Wd / 2, 0, x + 0.8, Wd / 2, 30);
  for (const z of [3, 27]) box(P.frame.m, -L / 2, Wd / 2 - 3, z - 1, L / 2, Wd / 2 - 1, z + 1);
  for (let i = 0; i < 9; i++) {
    const x = -L / 2 + 3 + i * 3.4;
    addPlaced(piece('stator plates', '#d9dce0', { shine: true }).m, x, -2, 15, mesh => {
      box(mesh, -0.25, -12, -9, 0.25, 2, 9);
    });
    addPlaced(piece('rotor plates', '#c0c4c8', { shine: true }).m, x + 1.7, 0, 15, mesh => {
      revolve(
        mesh,
        [
          [0, -0.25],
          [11, -0.25],
          [11, 0.25],
          [0, 0.25],
        ],
        24,
      );
      for (let j = 0; j < mesh.v.length; j += 3) {
        const a = mesh.v[j],
          b = mesh.v[j + 1],
          c = mesh.v[j + 2];
        mesh.v[j] = c;
        mesh.v[j + 1] = a;
        mesh.v[j + 2] = b;
      }
    });
  }
  axial(
    piece('shaft', '#d4d8dc', { shine: true }).m,
    [
      [0, -L / 2 - 14],
      [3.2, -L / 2 - 14],
      [3.2, L / 2],
      [0, L / 2],
    ],
    0,
    15,
  );
  twoEnd(0, 2);
}

/** Built when k === 'fuse'. */
export function buildFuse(ctx: PartBuild): void {
  const { piece, twoEnd } = ctx;

  box(piece('block', '#2a2a2a').m, -18, -5, 0, 18, 5, 4);
  for (const x of [-14, 14]) box(piece('clips', '#c9a54a', { shine: true }).m, x - 2, -4, 4, x + 2, 4, 9);
  axial(
    piece('cartridge', '#e6f2f5', { see: 0.65 }).m,
    [
      [0, -12],
      [3.15, -12],
      [3.15, 12],
      [0, 12],
    ],
    0,
    8,
  );
  for (const x of [-16, 12])
    axial(
      piece('caps', '#c9ccd1', { shine: true }).m,
      [
        [0, x],
        [3.3, x],
        [3.3, x + 4],
        [0, x + 4],
      ],
      0,
      8,
    );
  axial(
    piece('element', '#e0e0e0').m,
    [
      [0, -12],
      [0.2, -12],
      [0.2, 12],
      [0, 12],
    ],
    0,
    8,
  );
  twoEnd(36, 2);
}

/** Built when k === 'xtal'. */
export function buildCrystal(ctx: PartBuild): void {
  const { piece, twoEnd } = ctx;

  box(piece('holder', '#2a2420').m, -9.5, -4, 4, 9.5, 4, 30);
  box(piece('label', '#e8e0c8').m, -7, -4.1, 12, 7, -4, 24);
  box(piece('socket', BAKE).m, -11, -5, 0, 11, 5, 4);
  twoEnd(22, 2);
}

/** Built when k === 'canecap'. */
export function buildCanCapacitor(ctx: PartBuild): void {
  const { piece, pins } = ctx;

  cyl(piece('can', '#c4c8cc', { shine: true }).m, 0, 0, 3, 78, 17.5, 40);
  cyl(piece('wafer', '#2b2623').m, 0, 0, 0, 3, 19.5, 40);
  cyl(piece('sleeve', '#22396f').m, 0, 0, 14, 64, 17.8, 40);
  const ks = ['+1', '+2', '+3', '−'];
  ks.forEach((kk, i) => {
    const a = ((135 + i * 90) * Math.PI) / 180,
      x = Math.cos(a) * 23,
      y = Math.sin(a) * 23;
    wire(
      piece('lugs', TIN, { shine: true }).m,
      [
        [Math.cos(a) * 18, Math.sin(a) * 18, 1.5],
        [x, y, 1.5],
        [x, y, 4],
      ],
      0.5,
      6,
    );
    pins[kk] = [x, y, 4];
  });
}
