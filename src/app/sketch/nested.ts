// Sketches that live inside a loft or sweep (its profiles, path, rail or centre line).
// They are placed relative to their loft or sweep, so to draw on one the sketcher needs its place in the world.
import { compose } from '../../shared/pose';
import type { Node, Quat, V3 } from '../../shared/types';

/** The loft or sweep holding a sketch, and the sketch itself, if the sketch is one of their children. */
export function ownerOf(nodes: Node[], id: string): { parent: Node; child: Node } | null {
  for (const parent of nodes) {
    const child = parent.children?.find(k => k.id === id);
    if (child) return { parent, child };
  }
  return null;
}
/** Where a child sketch sits in the world. */
export function inside(parent: Node, child: Node): { pos: V3; q: Quat } {
  return compose(parent, child);
}
