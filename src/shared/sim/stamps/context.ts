// What every part's stamp gets: the part, its resolved data, and helpers that add elements to the simulator's lists.
// Sim.build() makes one of these per part and hands it to that kind's function in STAMPS.
import type { Circuit, CPart, Fault } from '../../circuit';
import type { Sim } from '../../sim';
import type { Capacitor, Resistor, Switch, VoltageSource } from '../elements';

/** A function that reads one node's voltage from the solution vector (0 for ground). */
export type NodeVoltage = (x: Float64Array) => number;

export interface PartStamp {
  /** The simulator being built: its element lists, setup and mains frequency. */
  host: Sim;
  /** The whole circuit, for parts that look at others (the power transformer finds the tubes it heats). */
  c: Circuit;
  /** The part, with a user-made kind already mapped to the built-in kind it behaves as. */
  p: CPart;
  /** The part exactly as it is in the circuit. */
  p0: CPart;
  /** The part's reference and section, for messages and element labels ("V1A"). */
  refNow: string;
  /** The part's marked value as a number (ohms, farads, henries…), after any fault and tolerance trial. */
  val: number;
  /** The marked value as written, before faults and tolerance trials. */
  val0: number;
  /** The tolerance trial's factor on the value (1 normally). */
  vary: number;
  /** A fault put in for troubleshooting practice, if any. */
  F: Fault | undefined;
  /** Transformer cores saturate (false when turned off for a cleaner analysis). */
  sat: boolean;
  /** A data value the part must have (see partdata.ts); throws a plain message naming it if it's missing. */
  D: (key: string) => number;
  /** True if the part has this data value. */
  has: (key: string) => boolean;
  /** A text data value the part must have (a SPICE model); throws a plain message naming it if it's missing. */
  text: (key: string) => string;
  /** True if the part has this text value. */
  hasText: (key: string) => boolean;
  /** Throws a plain message about the part unless ok. */
  need: (ok: boolean, what: string) => void;
  /** The node a pin is on (-1 for ground). */
  e: (pin: string) => number;
  /** Reads a pin's voltage from the solution. */
  V: (pin: string) => NodeVoltage;
  /** A new internal node, for elements inside one part (a transformer's core, a tube's cathode lead). */
  nn: (name?: string) => number;
  /** Adds an element to one of the simulator's lists and returns it. */
  add: <X>(list: X[], element: X) => X;
  /** Adds a resistor between two nodes, in ohms. noisy: it adds thermal noise. */
  res: (a: number, b: number, ohms: number, noisy?: boolean) => Resistor;
  /** Adds a capacitor between two nodes, in farads. */
  cap: (a: number, b: number, farads: number) => Capacitor;
  /** Adds a voltage source with internal conductance g; f gives its voltage at time t; sp is its SPICE form. */
  src: (
    a: number,
    b: number,
    g: number,
    f: (t: number, dc: boolean) => number,
    sp: string,
    input?: boolean,
  ) => VoltageSource;
  /** Adds a switch (or neon, relay contact or fuse) with its on and off conductances. */
  sw: (
    a: number,
    b: number,
    on: boolean,
    kind: Switch['kind'],
    gOn: number,
    gOff: number,
    extra?: Partial<Switch>,
  ) => Switch;
  /** A closed contact's conductance from its resistance in ohms (a near-perfect 1,000,000 siemens when 0). */
  ideal: (ohms: number) => number;
  /** Records a two-pin part's voltage, current and power for the operating point, from a current function. */
  two: (current: NodeVoltage, pin1: string, pin2: string) => number;
  /** The current through a resistor element, for two(). */
  cur2: (res: Resistor) => NodeVoltage;
}
