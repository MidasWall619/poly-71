// The pointer tools' shared state: what's being dragged, the change in progress, and the bits of overlay (labels,
// the value box, the ruler, the snap dot) the tools draw over the 3D view. One object, so the tools' modules can
// share it.
import type * as THREE from 'three';
import type { Node } from '../../shared/types';
import type { Sub } from '../store';

/** A drag in progress: where it started, whether it has moved, and what to do as it moves and when it ends. */
export interface Drag {
  /** The drag moves parts (rather than turning the view or resizing). */
  move?: boolean;
  go: (x: number, y: number, e: PointerEvent) => void;
  end?: (moved: boolean) => void;
  x: number;
  y: number;
  moved: boolean;
}

export const pointer = {
  /** The live readout beside whatever is being dragged ("12 mm up"), and where it sits in the world. */
  label: null as { text: string; at: THREE.Vector3 } | null,
  /** The drag in progress. */
  drag: null as Drag | null,
  /** The snap point under the pointer while measuring or sketching. */
  dot: null as HTMLElement | null,

  // ---------- the exact-value change in progress: round, bevel, push, hollow, height ----------
  /** The part as it was before the change, and the faces or edges it applies to. */
  op0: null as Node | null,
  opSub: null as Sub | null,
  opRefs: null as any[] | null,

  // ---------- overlays ----------
  /** The ruler's SVG layer, its 3D marks, and a key of what they show so they're redrawn only when it changes. */
  svg: null as SVGSVGElement | null,
  ruleMesh: null as THREE.Object3D | null,
  ruleKey: '',
  /** The little value box that follows a change, and which change it's showing. */
  pillEl: null as HTMLElement | null,
  pillKind: '',
  /** The turn arrows on screen: each one's circle in the world (centre, the two directions across it, the axis it
   * turns about, its radius) and which of the part's own axes that is. The turn drag reads them. */
  arcs: new Map<string, { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; R: number; ax: number }>(),
  /** The protractor ring shown while turning. */
  ring: null as THREE.Object3D | null,
  /** The turn arrow being dragged. */
  turning: '',
  /** Turning by single degrees (on the outer ring, or with Shift), for showing and testing. */
  fine: false,
  /** The protractor's inner and outer ring radii (mm) while turning. */
  rings: [0, 0] as [number, number],
};
