// The circuit's own store: its own undo history, selection and saving, kept apart from the 3D design document.
import { emptyCircuit, useKinds, type Circuit } from '../shared/circuit';

/** What's picked in the Circuit section: a part or a wire, or nothing. */
export type Sel = { t: 'part' | 'wire'; id: string } | null;
const KEY = 'kittykad.circuit.v1',
  NAMEKEY = 'kittykad.circuit.name';
type Fn = () => void;
function stored(): Circuit {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (j && Array.isArray(j.parts)) {
      useKinds(j.kinds); // part kinds made for an imported design travel inside the circuit
      return { ...emptyCircuit(), ...j };
    }
  } catch {
    /* first run, or blocked storage */
  }
  return emptyCircuit();
}

class CircuitStore {
  c: Circuit = stored();
  private base: Circuit = this.c;
  private past: Circuit[] = [];
  private future: Circuit[] = [];
  sel: Sel = null;
  name = (() => {
    try {
      return localStorage.getItem(NAMEKEY) || 'My circuit';
    } catch {
      return 'My circuit';
    }
  })();
  private subs = new Set<Fn>();
  private queued = false;
  private t = 0;
  get dirty() {
    return this.c !== this.base;
  }
  on(f: Fn) {
    this.subs.add(f);
    return () => this.subs.delete(f);
  }
  ping() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      for (const f of [...this.subs]) f();
    });
  }
  /** A change in progress, such as a drag: shown, not yet an undo step. */
  live(circuit: Circuit) {
    this.c = circuit;
    this.ping();
  }
  commit() {
    if (this.c === this.base) return;
    this.past.push(this.base);
    if (this.past.length > 300) this.past.shift();
    this.base = this.c;
    this.future = [];
    this.save();
    this.ping();
  }
  set(circuit: Circuit) {
    this.live(circuit);
    this.commit();
  }
  revert() {
    if (this.dirty) this.live(this.base);
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo() {
    this.revert();
    const circuit = this.past.pop();
    if (!circuit) return;
    this.future.push(this.base);
    this.c = this.base = circuit;
    this.save();
    this.ping();
  }
  redo() {
    this.revert();
    const circuit = this.future.pop();
    if (!circuit) return;
    this.past.push(this.base);
    this.c = this.base = circuit;
    this.save();
    this.ping();
  }
  /** A whole new circuit, such as one opened from a file: history starts again. */
  load(circuit: Circuit, name?: string) {
    useKinds(circuit.kinds);
    this.c = this.base = { ...emptyCircuit(), ...circuit };
    this.past = [];
    this.future = [];
    this.sel = null;
    if (name) this.rename(name);
    this.save();
    this.ping();
  }
  rename(n: string) {
    this.name = n.trim() || 'My circuit';
    try {
      localStorage.setItem(NAMEKEY, this.name);
    } catch {
      /* storage blocked */
    }
    this.ping();
  }
  select(s: Sel) {
    this.sel = s;
    this.ping();
  }
  private save() {
    clearTimeout(this.t);
    this.t = window.setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.base));
      } catch {
        /* storage full or blocked */
      }
    }, 150);
  }
}
/** The Circuit section's store: the circuit, its own undo, selection and saving. Never touches the 3D design. */
export const circuitStore = new CircuitStore();
