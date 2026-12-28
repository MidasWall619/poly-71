// The document model. Everything the app knows about a design is plain JSON in this shape,
// so undo, autosave, files and the geometry worker all speak the same language.
export type V3 = [number, number, number];
/** A point in a flat sketch, in millimetres. */
export type V2 = [number, number];
/** A rotation as a quaternion [x, y, z, w]. */
export type Quat = [number, number, number, number];

/**
 * One piece of a sketch: a line, an arc through three points, a circle, a spline or an ellipse. Construction pieces (con)
 * guide the drawing and carry rules but never make an area.
 */
export type Entity = (
  | { t: 'line'; a: V2; b: V2 }
  | { t: 'arc'; a: V2; m: V2; b: V2 }
  | { t: 'circle'; c: V2; r: number }
  /** Runs smoothly through fit points p; drawn from parameter s to e when trimmed (see curves.ts). */
  | { t: 'spline'; p: V2[]; closed?: boolean; s?: number; e?: number }
  /** Centre c, radii rx and ry, turned by rot (radians); an arc from parameter s to e when trimmed. */
  | { t: 'ellipse'; c: V2; rx: number; ry: number; rot: number; s?: number; e?: number }
) & {
  con?: boolean;
};

/** A reference to a face or edge that survives the shape being resized:
 *  position is stored relative to the bounding box, plus a direction. */
export interface Ref {
  /** The kind of surface or curve (PLANE, CYLINDRE, LINE, CIRCLE...). */
  k: string;
  /** Where it is, as a fraction of the part's size each way. */
  n: V3;
  /** Where it is, in mm. */
  p: V3;
  /** A face's normal, or an edge's direction. */
  d: V3;
  /** How big: an edge's length or a face's area. */
  L?: number;
  /** A circle's or cylinder's radius. */
  r?: number;
  /** An edge's two faces: their normals where they meet it. What an edge is between rarely changes when sizes do. */
  adj?: V3[];
}

/** One change applied to a part after its base shape, in order. Values are millimetres; angles are degrees. */
export type Step = (
  | { type: 'round'; refs: Ref[]; v: number }
  | { type: 'bevel'; refs: Ref[]; v: number }
  | { type: 'push'; refs: Ref[]; v: number }
  | { type: 'hollow'; refs: Ref[]; v: number }
  | { type: 'flip'; axis: 'x' | 'y' | 'z' }
  | { type: 'slice'; axis: 'x' | 'y' | 'z'; v: number; keep: 'low' | 'high' }
  | { type: 'thin'; v: number }
  | { type: 'grid'; nx: number; ny: number; nz: number; dx: number; dy: number; dz: number }
  | { type: 'ring'; n: number; r: number; angle: number }
) & {
  /** Where it comes in the design history (see history.ts). */
  seq?: number;
  /** Switched off in the history: skipped when building. */
  off?: boolean;
};

/** Looks only: how fluffy a part is and what is painted into the fluff. */
export interface Fur {
  len: number;
  mark?: 'plain' | 'spots' | 'stripes' | 'tips';
  c2?: string;
}

/** A picture lying under a sketch, for tracing. Position and width are in the sketch's own millimetres. */
export interface Pic {
  src: string;
  x: number;
  y: number;
  w: number;
  px: number;
  py: number;
  fade: number;
}

/**
 * One part of the design: a base shape (type and params) placed at pos and turned by q, then changed by steps.
 * Groups hold children, placed relative to the group. A hole cuts away whatever it overlaps in its group.
 */
export interface Node {
  id: string;
  type: string;
  name: string;
  params: Record<string, any>;
  pos: V3;
  q: Quat;
  color: string;
  hole: boolean;
  fur?: Fur;
  /** Its sewing pattern: where the seams go, and how the pattern is laid out (see shared/pattern). */
  pattern?: { plan: import('./pattern/flatten').SeamPlan; opts: Partial<import('./pattern/layout').PatternOptions> };
  pic?: Pic;
  /** See-through, 0 to 1 (glass). */
  see?: number;
  /** Polished metal look. */
  shine?: boolean;
  /** Built from the circuit: the circuit part, wire or board this belongs to. */
  circ?: string;
  /** Parts with the same tie are picked up and moved together. */
  tie?: string;
  /** Who made it, when it came from someone else. Stays with the part wherever it goes. */
  credit?: { by: string; lic?: string; url?: string };
  hidden?: boolean;
  locked?: boolean;
  /** Where it comes in the design history (see history.ts). */
  seq?: number;
  /** Switched off in the history: not built and not shown. */
  off?: boolean;
  steps: Step[];
  children?: Node[];
}

/** A whole 3D design. mat is the cutting mat's size in millimetres; snap is the drag step (0 for none). */
export interface Doc {
  v: 1;
  name: string;
  nodes: Node[];
  units: 'mm' | 'cm' | 'in';
  snap: number;
  mat: number;
  circuit?: import('./circuit').Circuit;
  /** The next history number to hand out (see history.ts). */
  next?: number;
  /** Set while rolled back in the history: the full design, and where the marker is. nodes is the design at the marker. */
  rolled?: { full: Node[]; from: number; at: number; joints?: import('./joints').Joint[] };
  /** Contact set: these parts stop when they meet instead of passing through each other (see collide.ts). */
  contact?: { on: boolean; parts: string[] };
  /** Joints between parts (assemblies). See joints.ts. */
  joints?: import('./joints').Joint[];
  /** Motion studies: joint values over time, played back (see motion.ts). */
  motions?: import('./motion').Motion[];
  /** The drawing sheet: dimensions placed by hand, and whether the overall sizes are drawn. See drawdims.ts. */
  sheet?: { dims: import('./drawdims').SheetDim[]; auto?: boolean };
  /** Named sizes: name = value or sum ("lid = width/2 + 1"). See src/app/named.ts. */
  params?: { name: string; expr: string }[];
}

/** One face of a built part: where its triangles are in the mesh, what kind of surface, its centre, normal and area. */
export interface FaceInfo {
  start: number;
  count: number;
  kind: string;
  c: V3;
  n: V3;
  area: number;
  ref: Ref;
  r?: number;
}
/** One edge of a built part: where its line segments are, what kind, its midpoint, ends and length. */
export interface EdgeInfo {
  start: number;
  count: number;
  kind: string;
  m: V3;
  a: V3;
  b: V3;
  len: number;
  ref: Ref;
  r?: number;
  c?: V3;
}
/** A part as the kernel built it: the mesh to draw (millimetres, part-local), its faces and edges for picking, size and volume. */
export interface Built {
  id: string;
  key: string;
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
  lines: Float32Array;
  faces: FaceInfo[];
  edges: EdgeInfo[];
  min: V3;
  max: V3;
  volume: number;
  area: number;
  errors: (string | null)[];
  /** Per step: a note when its edges or faces were found again by their shape, not where they were. */
  notes?: (string | null)[];
  fatal?: string;
  /** A sketch kept as lines: drawn as curves, with no solid. */
  wire?: boolean;
  /** Set for dense meshes: how many triangles, and whether the surface is open. */
  mesh?: number;
  open?: boolean;
}
