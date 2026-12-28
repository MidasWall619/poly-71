// Chokes, output and power transformers, speakers and relays in 3D.
import { cyl, revolve } from '../../tube3d';
import { KIND } from '../../../shared/circuit';
import { pinXY, TIN } from '../kit';
import { box, addPlaced } from '../mesh';
import type { PartBuild } from './context';

/** Built when k === 'ind' || k === 'xfmr' || k === 'ppxfmr'. */
export function buildTransformer(ctx: PartBuild): void {
  const { k, p, piece, pins, v } = ctx;

  const big = k !== 'ind' || v >= 1,
    W = big ? 40 : 30,
    D = big ? 34 : 24,
    H = big ? 34 : 26;
  box(piece('core', '#4d5157').m, -W / 2, -D / 2, 0, W / 2, D / 2, H);
  box(piece('coil', '#b8894a').m, -W * 0.28, -D / 2 - 3, 3, W * 0.28, D / 2 + 3, H - 3);
  box(piece('frame', '#2d3035', { shine: true }).m, -W / 2 - 1, -D / 2 - 1, H, W / 2 + 1, D / 2 + 1, H + 1.5);
  for (const kk of Object.keys(KIND[k].pins)) {
    const q = pinXY(p, kk);
    cyl(piece('tags', TIN, { shine: true }).m, q[0], q[1], H + 1.5, H + 5, 0.9, 10);
    pins[kk] = [q[0], q[1], H + 5];
  }
}

/** Built when k === 'spk'. */
export function buildSpeaker(ctx: PartBuild): void {
  const { p, piece, pins } = ctx;

  const d = parseFloat(p.value.match(/(\d+(?:\.\d+)?)\s*(?:in|")/i)?.[1] ?? '10') * 25.4,
    R = d / 2,
    dp = d * 0.38;
  addPlaced(piece('cone', '#3a3530').m, 0, 0, 0, mesh =>
    revolve(
      mesh,
      [
        [0, 0],
        [R, 0],
        [R, 2],
        [R * 0.2, dp * 0.62],
        [0, dp * 0.62],
      ],
      48,
    ),
  );
  cyl(piece('basket', '#2a2d31', { shine: true }).m, 0, 0, 0, 2.5, R + 1, 48);
  cyl(piece('magnet', '#5a5f66', { shine: true }).m, 0, 0, dp * 0.6, dp, R * 0.2, 32);
  for (const [kk, col] of [
    ['+', '#d23a2a'],
    ['−', '#1a1a1a'],
  ] as const) {
    const q = pinXY(p, kk);
    cyl(piece('post ' + kk, col).m, q[0], q[1], dp, dp + 4, 1.5, 12);
    pins[kk] = [q[0], q[1], dp + 4];
  }
}

/** Built when k === 'ptx'. */
export function buildPowerTransformer(ctx: PartBuild): void {
  const { p, piece, pins } = ctx;

  const W = 76,
    D = 64,
    H = 66;
  box(piece('core', '#4d5157').m, -W / 2, -D / 2, 0, W / 2, D / 2, H);
  box(piece('coil', '#b8894a').m, -W * 0.27, -D / 2 - 4, 4, W * 0.27, D / 2 + 4, H - 4);
  for (const s of [-1, 1])
    box(
      piece('bell ends', '#2d3035', { shine: true }).m,
      -W / 2 - 1,
      s > 0 ? D / 2 + 4 : -D / 2 - 14,
      2,
      W / 2 + 1,
      s > 0 ? D / 2 + 14 : -D / 2 - 4,
      H - 2,
    );
  box(piece('frame', '#2d3035', { shine: true }).m, -W / 2 - 2, -D / 2 - 2, H, W / 2 + 2, D / 2 + 2, H + 2);
  for (const kk of Object.keys(KIND.ptx.pins)) {
    const q = pinXY(p, kk);
    cyl(piece('tags', TIN, { shine: true }).m, q[0], q[1], H + 2, H + 6, 0.9, 10);
    pins[kk] = [q[0], q[1], H + 6];
  }
}

/** Built when k === 'relay'. */
export function buildRelay(ctx: PartBuild): void {
  const { P, lead, p, piece, pins, terminal, th } = ctx;

  box(piece('base', '#2a2a2a').m, -14, -11, 0, 14, 11, 3);
  box(piece('frame', '#9aa0a6', { shine: true }).m, -12, -9, 3, -9, 9, 30);
  box(P.frame.m, -12, -9, 27, 6, 9, 30);
  cyl(piece('coil', '#c06a2a').m, -1, 0, 3, 24, 7, 24);
  cyl(piece('core', '#9aa0a6', { shine: true }).m, -1, 0, 24, 26, 3, 16);
  box(piece('armature', '#9aa0a6', { shine: true }).m, 6, -6, 26, 7, 6, 31);
  box(piece('contacts', '#d0b060', { shine: true }).m, 8, -5, 8, 9, 5, 28);
  for (const kk of Object.keys(KIND.relay.pins)) {
    const q = pinXY(p, kk);
    pins[kk] = [q[0], q[1], th];
    terminal(q[0], q[1]);
    lead([
      [Math.max(-12, Math.min(12, q[0])), Math.max(-9, Math.min(9, q[1])), 2],
      [q[0], q[1], th],
    ]);
  }
}
