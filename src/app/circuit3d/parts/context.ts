// What each part's 3D builder gets from geometry(): the part, the board it sits on, and helpers that add named pieces,
// terminals and leads, all in the part's own millimetres before it's turned to its angle.
import type { Circuit, CPart } from '../../../shared/circuit';
import type { V3 } from '../../../shared/types';
import type { Piece, TubeInside } from '../kit';

export interface PartBuild {
  /** The part being built. */
  p: CPart;
  /** Its kind (p.kind). */
  k: string;
  /** Its value as a number (ohms, farads, henries…), NaN if it isn't one. */
  v: number;
  /** The board it's built on. */
  board: Circuit['board'];
  /** Height of a terminal's top on this board (mm), where leads land. */
  th: number;
  /** False when only the pins and outline are wanted, not the body. */
  body: boolean;
  /** The pieces made so far, by name. */
  P: Record<string, Piece>;
  /** The piece with this name, made on first use with this colour. Pieces are drawn and named separately in 3D. */
  piece: (name: string, color: string, x?: Partial<Piece>) => Piece;
  /** Where each pin ends up (mm, part-local), for wires to land on. Builders fill this in. */
  pins: Record<string, V3>;
  /** A board terminal at (x, y): a turret, a pad or a solder tag depending on the board, with an optional colour ring. */
  terminal: (x: number, y: number, ring?: string) => void;
  /** A bent wire lead along a path. */
  lead: (path: V3[]) => void;
  /** Two terminals len apart with the part's leads bent down to them from height zc (axial parts). */
  twoEnd: (len: number, zc: number) => void;
  /** Records a tube's insides, for plan() to join its electrodes to its base pins. */
  setTube: (value: TubeInside) => void;
}
