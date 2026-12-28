// The Circuit section's editor state: what's shown, picked, being placed or wired, and which panels and overlays are
// on. It lives in one object so the editor's modules (schematic.ts and the files in this folder) can share it.
// The circuit itself is not here: it's in circuitStore (cstore.ts), with its own undo.
import type { End } from '../../shared/circuit';
import type { EmReport } from '../../shared/emspec';
import type { Check } from '../../shared/opcheck';
import type { TubeSpec } from '../../shared/sim/types';
import type { PcbShow } from '../circuit3d';
import type { Sel } from '../cstore';
import type { Bench } from '../cview';
import type { OpResult } from '../simulate';
import type { visionPanel, tints } from '../vision';
import type { benchPanel, Ch } from '../workbench';

/** Which views of the circuit are showing: the schematic, the 3D build, or both side by side. */
export type EditorView = '2d' | '3d' | 'both';

export const editor = {
  // ---------- the section and what's on screen ----------
  /** The Circuit section's element, once built. */
  root: null as HTMLElement | null,
  view: '2d' as EditorView,
  /** The 3D build has been zoomed to fit once; the schematic likewise. */
  fitted3d: false,
  fittedSheet: false,
  /** The SPICE netlist is showing in the inspector. */
  showNet: false,

  // ---------- picking, placing and wiring ----------
  /** What's picked: a part or a wire. */
  sel: null as Sel,
  /** A part from the palette following the pointer, waiting to be placed, with its turn. */
  place: null as { kind: string; r: number } | null,
  /** The pin a wire is being drawn from. */
  wiring: null as End | null,
  /** The pin or part under the pointer, as a key, for highlighting. */
  hot: '',
  /** A scope channel waiting for its probe to be clipped to a pin. */
  probing: null as Ch | null,
  /** The tracing picture under the sheet is being dragged. */
  movingUnder: false,
  /** The tracing picture is hidden. */
  underHidden: false,

  // ---------- the 3D build ----------
  /** The Circuit section's own 3D engine, made when the 3D view is first shown. */
  bench: null as Bench | null,
  /** The routed board for a printed-circuit build, and the circuit it was routed for. */
  pcbShow: null as PcbShow | null,
  pcbKey: '',
  /** What the router is busy with, and a note to show while it works. */
  pcbBusy: '',
  pcbNote: '',
  /** Colour the 3D build by temperature, and by net. */
  heat3d: false,
  byNet: false,

  // ---------- the operating point and voltages ----------
  /** Print each net's voltage on the schematic. */
  volts: false,
  /** The latest operating point, its rating checks and the tubes it used. */
  opNow: null as { op: OpResult; check: Check; tubes: Record<string, TubeSpec> } | null,
  /** The timer that re-runs the operating point shortly after the circuit settles. */
  opTimer: 0,
  /** How many part values the operating point is waiting for. */
  opNeed: 0,
  /** The listener for "part data needed" has been added. */
  needHooked: false,

  // ---------- panels ----------
  /** The workbench (generator, scope, meter), when open. */
  wb: null as ReturnType<typeof benchPanel> | null,
  /** The question box, when open. */
  askBox: null as { el: HTMLElement; focus: () => void; ask: (q: string) => void } | null,
  /** Spectrum vision: on or off, its latest report, a counter so late results are dropped, its timer and its panel. */
  spec3d: false,
  emRep: null as EmReport | null,
  emSeq: 0,
  emTimer: 0,
  vis: null as (ReturnType<typeof visionPanel> & { tints: typeof tints }) | null,
};
