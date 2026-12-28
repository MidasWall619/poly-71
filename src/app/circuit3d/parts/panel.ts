// Things on the panel or the board edge: bias cells, supplies and signal sources, jacks, switches, pilot lamps, meters,
// tag strips, ground points, cathode ray tubes and the user's own parts.
import { MYK, KIND } from '../../../shared/circuit';
import { cyl, wire, revolve } from '../../tube3d';
import { crtGeo } from '../crt';
import { pinXY, TIN, BRASS } from '../kit';
import { box, addPlaced } from '../mesh';
import type { PartBuild } from './context';

/** Built when k === 'bias'. */
export function buildBiasCell(ctx: PartBuild): void {
  const { p, piece, pins } = ctx;

  box(piece('block', '#2a2a2a').m, -6, -14, 0, 6, 14, 9);
  cyl(piece('trimmer', '#3d7bd9').m, 0, 0, 9, 12, 3.4, 20);
  for (const [kk, col] of [
    ['com', '#1a1a1a'],
    ['out', '#3d7bd9'],
  ] as const) {
    const q = pinXY(p, kk);
    cyl(piece('post ' + kk, col).m, q[0], q[1], 9, 16, 2.6, 20);
    cyl(piece('studs', TIN, { shine: true }).m, q[0], q[1], 16, 19, 1, 12);
    pins[kk] = [q[0], q[1], 19];
  }
}

/** Built when k === 'dc' || k === 'sig'. */
export function buildSource(ctx: PartBuild): void {
  const { k, p, piece, pins } = ctx;

  box(piece('block', '#2a2a2a').m, -6, -14, 0, 6, 14, 9);
  for (const [kk, col] of [
    ['+', k === 'dc' ? '#d23a2a' : '#eeeeee'],
    ['−', '#1a1a1a'],
  ] as const) {
    const q = pinXY(p, kk);
    cyl(piece('post ' + kk, col).m, q[0], q[1], 9, 16, 2.6, 20);
    cyl(piece('studs', TIN, { shine: true }).m, q[0], q[1], 16, 19, 1, 12);
    pins[kk] = [q[0], q[1], 19];
  }
}

/** Built when k === 'jack'. */
export function buildJack(ctx: PartBuild): void {
  const { lead, p, piece, pins, terminal, th } = ctx;

  box(piece('frame', '#c4c8cc', { shine: true }).m, -4.5, -5.5, 0, 4.5, 5.5, 11);
  cyl(piece('bushing', '#d4d8dc', { shine: true }).m, 0, 0, 11, 19, 4.6, 6);
  for (const kk of ['tip', 'sleeve']) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [s * 4.5, 0, 4],
      [q[0] - s * 0.8, 0, 4],
      [q[0], 0, th],
    ]);
  }
}

/** Built when k === 'sw'. */
export function buildSwitch(ctx: PartBuild): void {
  const { lead, p, piece, pins, terminal, th } = ctx;

  box(piece('body', '#c4c8cc', { shine: true }).m, -4, -6.5, 0, 4, 6.5, 9);
  cyl(piece('bushing', BRASS, { shine: true }).m, 0, 0, 9, 16, 3, 18);
  wire(
    piece('bat', '#e3e6e9', { shine: true }).m,
    [
      [0, 0, 15],
      [0, 3, 26],
    ],
    1.2,
    10,
  );
  for (const kk of ['a', 'b']) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [s * 4, 0, 3],
      [q[0] - s * 0.8, 0, 3],
      [q[0], 0, th],
    ]);
  }
}

/** Built when k === 'lamp'. */
export function buildLamp(ctx: PartBuild): void {
  const { lead, p, piece, pins, terminal, th } = ctx;

  box(piece('bracket', '#9aa0a6', { shine: true }).m, -4, -4, 0, 4, 4, 8);
  cyl(piece('socket', '#c9a54a', { shine: true }).m, 0, 0, 8, 16, 4.2, 20);
  addPlaced(piece('bulb', '#fff4d6', { see: 0.55 }).m, 0, 0, 0, mesh =>
    revolve(
      mesh,
      [
        [0, 16],
        [3.9, 16],
        [5, 22],
        [5, 27],
        [3, 31],
        [0, 32],
      ],
      24,
    ),
  );
  box(piece('filament', '#ffcf6a').m, -1.8, -0.3, 23, 1.8, 0.3, 24);
  for (const kk of ['a', 'b']) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [s * 4, 0, 4],
      [q[0], 0, th],
    ]);
  }
}

/** Built when k === 'meter'. */
export function buildMeter(ctx: PartBuild): void {
  const { p, piece, pins, terminal, th } = ctx;

  cyl(piece('case', '#1e1e1e').m, 0, 0, 0, 22, 32, 48);
  cyl(piece('dial', '#f3f0e6').m, 0, 0, 22, 22.6, 29, 48);
  box(piece('needle', '#b3261e').m, -0.4, -2, 22.6, 0.4, 22, 23.2);
  addPlaced(piece('window', '#dfeef5', { see: 0.8 }).m, 0, 0, 0, mesh =>
    revolve(
      mesh,
      [
        [0, 22.6],
        [30, 22.6],
        [30, 25],
        [0, 25],
      ],
      48,
    ),
  );
  box(piece('scale', '#1e1e1e').m, -16, 14, 22.6, 16, 15, 22.8);
  for (const kk of ['+', '−']) {
    const q = pinXY(p, kk);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
  }
}

/** Built when k === 'tag'. */
export function buildTagStrip(ctx: PartBuild): void {
  const { p, piece, pins } = ctx;

  box(piece('strip', '#7a4a24').m, -11, -2.5, 0, 11, 2.5, 3);
  box(piece('foot', '#c9ccd1', { shine: true }).m, -2, -2.5, 0, 2, 2.5, 1);
  for (const kk of Object.keys(KIND.tag.pins)) {
    const q = pinXY(p, kk);
    box(piece('lugs', TIN, { shine: true }).m, q[0] - 1, -0.3, 3, q[0] + 1, 0.3, 9);
    pins[kk] = [q[0], 0, 9];
  }
}

/** Built when k === 'crt'. */
export function buildCrt(ctx: PartBuild): void {
  const { p, piece, pins } = ctx;

  crtGeo(p, piece, pins);
}

/** Built when k.startsWith('my-'). */
export function buildMyPart(ctx: PartBuild): void {
  const { k, lead, p, piece, pins, terminal, th } = ctx;

  const kind = MYK[k],
    [w, dd, h] = kind?.size ?? [10, 6, 8],
    col = kind?.color ?? '#5b6b8a';
  if (kind?.shape === 'cyl' || kind?.shape === 'can' || kind?.shape === 'disc') {
    cyl(
      piece('body', col, { shine: kind.shape === 'can' }).m,
      0,
      0,
      1,
      1 + (kind.shape === 'disc' ? Math.min(h, 4) : h),
      w / 2,
      36,
    );
    if (kind.shape === 'can') cyl(piece('top', '#d6d9dd', { shine: true }).m, 0, 0, 1 + h, 1.6 + h, w / 2 - 0.6, 36);
  } else box(piece('body', col).m, -w / 2, -dd / 2, 1, w / 2, dd / 2, 1 + h);
  for (const kk of Object.keys(KIND[k].pins)) {
    const q = pinXY(p, kk),
      s = Math.sign(q[0]) || 1;
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [((s * w) / 2) * 0.8, q[1] * 0.5, 2],
      [q[0], q[1], 2],
      [q[0], q[1], th],
    ]);
  }
}

/** Built when k === 'gnd'. */
export function buildGround(ctx: PartBuild): void {
  const { p, pins, terminal, th } = ctx;

  const q = pinXY(p, 'g');
  terminal(q[0], q[1], '#2e9e4a');
  pins.g = [q[0], q[1], th];
}
