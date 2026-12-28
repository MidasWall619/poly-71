// Small helpers every part of the Circuit editor uses: the circuit and saving it, the picked part, the sheet's pan and
// zoom, and finding elements in the section.
import { MM_PER_GRID, Circuit, type CPart } from '../../shared/circuit';
import { circuitStore } from '../cstore';
import type { XY } from '../schem';
import { editor } from './state';

export const currentCircuit = (): Circuit => circuitStore.c;
export function put(circuit: Circuit) {
  circuitStore.set(circuit);
}
/** With the 3D following the schematic, the 3D spot and turn come from the schematic. */
export const follow = (circuit: Circuit, part: CPart): CPart =>
  circuit.follow
    ? { ...part, p3: [part.x * MM_PER_GRID, -part.y * MM_PER_GRID, part.p3[2] ?? 0], r3: (360 - part.r) % 360 }
    : part;
// ---------- the section ----------
export const pan = { x: 0, y: 0, z: 2 },
  mouse: XY = [0, 0],
  SECKEY = 'kittykad.section';
export const $ = <E extends Element = HTMLElement>(q: string) =>
  editor.root!.querySelector<E & Element>(q) as unknown as E;
export const cur = () =>
  editor.sel?.t === 'part' ? currentCircuit().parts.find(part => part.id === editor.sel!.id) : undefined;
