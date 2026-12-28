// What every 3D part is made of: named pieces, board heights, terminal colours, and the tube internals that plan()
// joins to the base pins with stem leads.
import { KIND, MM_PER_GRID } from '../../shared/circuit';
import type { V3 } from '../../shared/types';
import type { CPart } from '../servicemanual';
import type { M } from '../tube3d';

// ---------- the parts themselves, in millimetres ----------
export interface Piece {
  name: string;
  color: string;
  m: M;
  see?: number;
  shine?: boolean;
}
/** Inside a tube: where each electrode's support ends at the lower mica, and where each base pin enters the glass, so plan() can run the stem leads between them. */
export interface TubeAsm {
  plate: V3;
  grids: V3[];
  cathode: V3;
  heater: [V3, V3];
}
export interface TubeInside {
  zm: number;
  pinIn: Record<number, V3>;
  asm: TubeAsm[];
}
export interface Geo {
  pieces: Piece[];
  pins: Record<string, V3>;
  lo: [number, number];
  hi: [number, number];
  tube?: TubeInside;
}
/** Pin circle radius of board-mount tube sockets, mm (EIA standard basings). */

export const PIN_CIRCLE: Record<string, number> = { noval: 5.95, octal: 8.73, b7: 4.77, ux4: 7.95 };
/** Height of each board's top surface (mm), and how far terminals stand above it (TERM). */

export const TOP = { turret: 3, pcb: 1.6, chassis: 51.5 } as const,
  TERM = { turret: 5.6, pcb: 0.08, chassis: 3 } as const;
export const LEAD = '#b9bdc3',
  BRASS = '#c9a54a',
  TIN = '#d0d4d8',
  BAKE = '#2b2623';
export const LED: Record<string, string> = {
  red: '#ff3b30',
  green: '#34c759',
  blue: '#2f7dff',
  yellow: '#ffd60a',
  white: '#f4f6ff',
  orange: '#ff9f0a',
  amber: '#ffb000',
};
export const pinXY = (part: CPart, pin: string): V3 => {
  const q = KIND[part.kind].pins[pin];
  return [q[0] * MM_PER_GRID, -q[1] * MM_PER_GRID, 0];
};
