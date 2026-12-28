// Diodes (and small axial inductors, which look the same), LEDs and selenium rectifiers in 3D.
import { revolve } from '../../tube3d';
import { TIN, LED, pinXY } from '../kit';
import { axial, addPlaced, box } from '../mesh';
import type { PartBuild } from './context';

/** Built when k === 'diode' || (k === 'ind' && !(v >= 0.05)). */
export function buildAxialDiode(ctx: PartBuild): void {
  const { k, piece, twoEnd } = ctx;

  const ind = k === 'ind',
    zc = ind ? 2.6 : 1.8,
    L = ind ? 9 : 5,
    r = ind ? 2.2 : 1.35;
  axial(
    piece('body', ind ? '#4f8f5a' : '#1d1d1d').m,
    [
      [0, -L / 2],
      [r, -L / 2],
      [r, L / 2],
      [0, L / 2],
    ],
    0,
    zc,
  );
  if (!ind)
    axial(
      piece('band', TIN).m,
      [
        [0, 1.2],
        [r + 0.05, 1.2],
        [r + 0.05, 1.8],
        [0, 1.8],
      ],
      0,
      zc,
    );
  twoEnd(L, zc);
}

/** Built when k === 'led'. */
export function buildLed(ctx: PartBuild): void {
  const { lead, p, piece, pins, terminal, th } = ctx;

  const c = LED[p.value.toLowerCase()] ?? '#ff3b30';
  addPlaced(piece('lens', c, { see: 0.3 }).m, 0, 0, 0, mesh =>
    revolve(
      mesh,
      [
        [0, 4],
        [2.9, 4],
        [2.9, 5],
        [2.5, 5],
        [2.5, 8],
        [1.8, 9.5],
        [0.9, 10.1],
        [0, 10.3],
      ],
      28,
    ),
  );
  for (const kk of ['a', 'k']) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [s * 1.27, 0, 4.2],
      [s * 1.27, 0, 3],
      [q[0], 0, th + 0.5],
      [q[0], 0, th],
    ]);
  }
}

/** Built when k === 'selen'. */
export function buildSelenium(ctx: PartBuild): void {
  const { piece, twoEnd } = ctx;

  const zc = 15;
  for (let i = 0; i < 5; i++) {
    const x = -8 + i * 4;
    box(piece('plates', '#b5452a').m, x - 0.6, -13, zc - 13, x + 0.6, 13, zc + 13);
  }
  axial(
    piece('rod', '#c9ccd1', { shine: true }).m,
    [
      [0, -12],
      [1.8, -12],
      [1.8, 12],
      [0, 12],
    ],
    0,
    zc,
  );
  for (const x of [-11, 11]) box(piece('tags', TIN, { shine: true }).m, x - 0.5, -3, 1, x + 0.5, 3, zc - 2);
  twoEnd(22, 3);
}
