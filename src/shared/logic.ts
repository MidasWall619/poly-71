// Digital chips as devices: at each accepted time step a chip reads its inputs as logic levels (against its input
// threshold, a share of its own supply), runs its function, and drives each output through its output resistance to
// one supply or the other (or neither: tri-state and open collector). Between steps the outputs hold, so the solver
// sees only resistors: digital parts add no Newton work. An output change shows from the next step on, so the step
// is the delay's resolution. Flip-flops and counters start cleared at the operating point; a real chip powers up
// either way.
import { Device } from './spice/devices';

export type Level = 0 | 1 | 'Z';
/** A chip's inputs as levels, which inputs rose since the last step, and its memory. */
export interface Ctx {
  i: (role: string) => boolean;
  rose: (role: string) => boolean;
  fell: (role: string) => boolean;
  st: Record<string, number>;
  /** analog pins: voltage from VSS, and the supply */
  v: (role: string) => number;
  vdd: number;
  t: number;
  /** the part's own memory image, for ROMs */
  mem?: Uint8Array;
}
export interface ChipFn {
  inputs: string[];
  outputs: string[];
  /** outputs that only pull low (open collector or open drain) */
  open?: string[];
  /** analog pins the function reads (not logic inputs) */
  analog?: string[];
  run: (c: Ctx) => Record<string, Level>;
  /** pins it may drive low through a switch of its own resistance (a 4538's timing pin), by role: on or off */
  pull?: (c: Ctx) => Record<string, boolean>;
  /** a clock of its own: the next time it changes, so the run steps no wider */
  next?: (c: Ctx) => number;
}

export class LogicChip extends Device {
  private out: Level[];
  private pullOn: boolean[];
  private prev: boolean[];
  private now: boolean[];
  readonly roles: string[];
  constructor(
    ref: string,
    /** role of each terminal, then VDD and VSS last */
    roles: string[],
    nodes: number[],
    private fn: ChipFn,
    private d: { vth: number; rout: number; hyst?: [number, number] },
    private mem?: Uint8Array,
  ) {
    super(ref, nodes);
    this.roles = roles;
    // only the roles this part has pins for (a ROM's unused high address lines read low)
    this.fn = { ...fn, inputs: fn.inputs.filter(r => roles.includes(r)), outputs: fn.outputs.filter(r => roles.includes(r)) };
    this.out = this.fn.outputs.map(() => 'Z' as Level);
    this.pullOn = (this.fn.pull ? Object.keys(this.fn.pull(this.ctx(() => 0, 0))) : []).map(() => false);
    this.prev = this.fn.inputs.map(() => false);
    this.now = this.fn.inputs.map(() => false);
  }
  st: Record<string, number> = {};
  private at = (role: string) => this.roles.indexOf(role);
  private ctx(X: (i: number) => number, t: number): Ctx {
    const vss = X(this.nodes[this.n - 1]),
      vdd = X(this.nodes[this.n - 2]) - vss;
    return {
      i: r => this.now[this.fn.inputs.indexOf(r)] ?? false,
      rose: r => {
        const k = this.fn.inputs.indexOf(r);
        return k >= 0 && this.now[k] && !this.prev[k];
      },
      fell: r => {
        const k = this.fn.inputs.indexOf(r);
        return k >= 0 && !this.now[k] && this.prev[k];
      },
      st: this.st,
      v: r => X(this.nodes[this.at(r)]) - vss,
      vdd,
      t,
      mem: this.mem,
    };
  }
  eval() {
    const { I, J, n, nodes } = this,
      g = 1 / this.d.rout,
      dd = n - 2,
      ss = n - 1;
    const V = this.V;
    const tie = (p: number, rail: number, gg: number) => {
      const i = gg * (V[p] - V[rail]);
      I[p] += i;
      I[rail] -= i;
      J[p * n + p] += gg;
      J[p * n + rail] -= gg;
      J[rail * n + p] -= gg;
      J[rail * n + rail] += gg;
    };
    void nodes;
    this.fn.outputs.forEach((r, k) => {
      const o = this.out[k],
        p = this.at(r);
      if (o === 1) tie(p, dd, g);
      else if (o === 0) tie(p, ss, g);
    });
    if (this.fn.pull)
      Object.keys(this.fn.pull(this.ctx(() => 0, 0))).forEach((r, k) => {
        if (this.pullOn[k]) tie(this.at(r), ss, g);
      });
  }
  settle(X: (i: number) => number, _dt: number, t = 0) {
    const vss = X(this.nodes[this.n - 1]),
      vdd = X(this.nodes[this.n - 2]) - vss;
    // unpowered: everything off
    if (vdd < 1) {
      const was = this.out.some(o => o !== 'Z') || this.pullOn.some(Boolean);
      this.out.fill('Z');
      this.pullOn.fill(false);
      return was;
    }
    this.prev = this.now.slice();
    this.now = this.fn.inputs.map((r, k) => {
      const v = X(this.nodes[this.at(r)]) - vss;
      if (this.d.hyst) return v > vdd * (this.prev[k] ? this.d.hyst[1] : this.d.hyst[0]);
      return v > vdd * this.d.vth;
    });
    const c = this.ctx(X, t),
      res = this.fn.run(c);
    let changed = false;
    this.fn.outputs.forEach((r, k) => {
      let o = res[r] ?? this.out[k];
      if (this.fn.open?.includes(r) && o === 1) o = 'Z';
      if (o !== this.out[k]) {
        this.out[k] = o;
        changed = true;
      }
    });
    if (this.fn.pull) {
      const p = this.fn.pull(c);
      Object.values(p).forEach((on, k) => {
        if (on !== this.pullOn[k]) {
          this.pullOn[k] = on;
          changed = true;
        }
      });
    }
    return changed;
  }
  /** The outputs now, for readouts: 1, 0 or Z by role. */
  levels(): Record<string, Level> {
    return Object.fromEntries(this.fn.outputs.map((r, k) => [r, this.out[k]]));
  }
}

// ---------- the chip library: each function by the roles of its pins ----------
const bits = (c: Ctx, names: string[]) => names.reduce((a, n, k) => a | ((c.i(n) ? 1 : 0) << k), 0);
const put = (names: string[], v: number, w?: (k: number) => Level): Record<string, Level> =>
  Object.fromEntries(names.map((n, k) => [n, w ? w(k) : (((v >> k) & 1) as Level)]));
const range = (pre: string, n: number, from = 0, post = '') => Array.from({ length: n }, (_, k) => `${pre}${k + from}${post}`);
const seg7 = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f]; // a..g as bits 0..6

/** A D flip-flop per section: clock rises, Q takes D; set and reset override (active-low if lowS). */
function dff(sections: { d: string; c: string; s?: string; r?: string; q: string; qn?: string }[], lowSR: boolean): ChipFn {
  return {
    inputs: sections.flatMap(x => [x.d, x.c, ...(x.s ? [x.s] : []), ...(x.r ? [x.r] : [])]),
    outputs: sections.flatMap(x => [x.q, ...(x.qn ? [x.qn] : [])]),
    run: c => {
      const o: Record<string, Level> = {};
      sections.forEach((x, k) => {
        const key = `q${k}`,
          set = x.s ? c.i(x.s) !== lowSR : false,
          rst = x.r ? c.i(x.r) !== lowSR : false;
        if (set || rst) c.st[key] = set ? 1 : 0;
        else if (c.rose(x.c)) c.st[key] = c.i(x.d) ? 1 : 0;
        const q = (c.st[key] ?? 0) as 0 | 1;
        o[x.q] = set && rst ? 1 : q;
        if (x.qn) o[x.qn] = set && rst ? 1 : ((1 - q) as 0 | 1);
      });
      return o;
    },
  };
}
/** An n-bit register clocked on a rising edge, with an optional active-low clear and output enable. */
function reg(d: string[], q: string[], clk: string, clrN?: string, oeN?: string, latch = false): ChipFn {
  return {
    inputs: [...d, clk, ...(clrN ? [clrN] : []), ...(oeN ? [oeN] : [])],
    outputs: q,
    run: c => {
      if (clrN && !c.i(clrN)) c.st.v = 0;
      else if (latch ? c.i(clk) : c.rose(clk)) c.st.v = bits(c, d);
      const off = oeN ? c.i(oeN) : false;
      return put(q, c.st.v ?? 0, off ? () => 'Z' : undefined);
    },
  };
}
/** A binary counter, counting on the clock's rising (or falling) edge, with a reset (active high unless resetN). */
function counter(q: string[], clk: string, rst: string, fall = false, resetN = false): ChipFn {
  return {
    inputs: [clk, rst],
    outputs: q,
    run: c => {
      if (c.i(rst) !== resetN) c.st.v = 0;
      else if (fall ? c.fell(clk) : c.rose(clk)) c.st.v = ((c.st.v ?? 0) + 1) % 2 ** q.length;
      return put(q, c.st.v ?? 0);
    },
  };
}
/** The chip functions, by name. Pin roles are the symbol's own pin names, with ~{ } and braces taken off. */
export const CHIPS: Record<string, ChipFn> = {
  // flip-flops: two D flip-flops with set and reset (74HC74 active low; CD4013 active high), by section: A, B
  dff74: dff(
    [
      { d: 'D.A', c: 'C.A', s: 'S_N.A', r: 'R_N.A', q: 'Q.A', qn: 'Q_N.A' },
      { d: 'D.B', c: 'C.B', s: 'S_N.B', r: 'R_N.B', q: 'Q.B', qn: 'Q_N.B' },
    ],
    true,
  ),
  dff4013: dff(
    [
      { d: 'D.A', c: 'C.A', s: 'S.A', r: 'R.A', q: 'Q.A', qn: 'Q_N.A' },
      { d: 'D.B', c: 'C.B', s: 'S.B', r: 'R.B', q: 'Q.B', qn: 'Q_N.B' },
    ],
    false,
  ),
  // registers
  '74174': reg(range('D', 6), range('Q', 6), 'CP', 'MR_N'),
  '74273': reg(range('D', 8), range('Q', 8), 'CP', 'MR_N'),
  '74374': reg(range('D', 8), range('O', 8), 'CP', undefined, 'OE'),
  '74574': reg(range('D', 8), range('Q', 8), 'CP', undefined, 'OE'),
  '74373': reg(range('D', 8), range('O', 8), 'LE', undefined, 'OE', true),
  // 8-bit shift register with output latch (74HC595)
  '74595': {
    inputs: ['SER', 'SRCLK', 'SRCLR_N', 'RCLK', 'OE_N'],
    outputs: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', "QH'"],
    run: c => {
      if (!c.i('SRCLR_N')) c.st.s = 0;
      else if (c.rose('SRCLK')) c.st.s = (((c.st.s ?? 0) << 1) | (c.i('SER') ? 1 : 0)) & 0xff;
      if (c.rose('RCLK')) c.st.l = c.st.s ?? 0;
      const off = c.i('OE_N'),
        l = c.st.l ?? 0;
      return { ...put(['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'], l, off ? () => 'Z' : undefined), "QH'": (((c.st.s ?? 0) >> 7) & 1) as 0 | 1 };
    },
  },
  // parallel-load shift register (74HC165): Q7 is the last stage
  '74165': {
    inputs: ['PL_N', 'CP', 'CE_N', 'DS', ...range('D', 8)],
    outputs: ['Q7', 'Q7_N'],
    run: c => {
      if (!c.i('PL_N')) c.st.s = bits(c, range('D', 8));
      else if (!c.i('CE_N') && c.rose('CP')) c.st.s = (((c.st.s ?? 0) >> 1) | ((c.i('DS') ? 1 : 0) << 7)) & 0xff;
      // D0 shifts toward Q7: the register's bit 7 is D7, Q7 shows it, and each clock moves D(n-1) into place
      const q7 = ((c.st.s ?? 0) >> 7) & 1;
      return { Q7: q7 as 0 | 1, Q7_N: (1 - q7) as 0 | 1 };
    },
  },
  // serial-in shift register (74HC164): data is A AND B
  '74164': {
    inputs: ['A', 'B', 'CLK', 'CLR_N'],
    outputs: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'],
    run: c => {
      if (!c.i('CLR_N')) c.st.s = 0;
      else if (c.rose('CLK')) c.st.s = (((c.st.s ?? 0) << 1) | (c.i('A') && c.i('B') ? 1 : 0)) & 0xff;
      return put(['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'], c.st.s ?? 0);
    },
  },
  // 4-bit counter with load, enables and terminal count (74HC161)
  '74161': {
    inputs: ['MR_N', 'CP', 'D0', 'D1', 'D2', 'D3', 'CEP', 'CET', 'PE_N'],
    outputs: ['Q0', 'Q1', 'Q2', 'Q3', 'TC'],
    run: c => {
      if (!c.i('MR_N')) c.st.v = 0;
      else if (c.rose('CP')) {
        if (!c.i('PE_N')) c.st.v = bits(c, ['D0', 'D1', 'D2', 'D3']);
        else if (c.i('CEP') && c.i('CET')) c.st.v = ((c.st.v ?? 0) + 1) & 15;
      }
      const v = c.st.v ?? 0;
      return { ...put(['Q0', 'Q1', 'Q2', 'Q3'], v), TC: (v === 15 && c.i('CET') ? 1 : 0) as 0 | 1 };
    },
  },
  // 4-bit up/down counter (74HC191): PL loads, CE enables (both low), D/U high counts down
  '74191': {
    inputs: ['P0', 'P1', 'P2', 'P3', 'PL', 'CE', 'D/U', 'CP'],
    outputs: ['Q0', 'Q1', 'Q2', 'Q3', 'TC', 'RC'],
    run: c => {
      if (!c.i('PL')) c.st.v = bits(c, ['P0', 'P1', 'P2', 'P3']);
      else if (!c.i('CE') && c.rose('CP')) c.st.v = ((c.st.v ?? 0) + (c.i('D/U') ? 15 : 1)) & 15;
      const v = c.st.v ?? 0,
        tc = c.i('D/U') ? v === 0 : v === 15;
      return { ...put(['Q0', 'Q1', 'Q2', 'Q3'], v), TC: (tc ? 1 : 0) as 0 | 1, RC: (tc && !c.i('CE') && !c.i('CP') ? 0 : 1) as 0 | 1 };
    },
  },
  // BCD up/down counter with separate clocks (74HC192)
  '74192': {
    inputs: ['A', 'B', 'C', 'D', 'UP', 'DOWN', 'LOAD_N', 'CLR'],
    outputs: ['QA', 'QB', 'QC', 'QD', 'CO_N', 'BO_N'],
    run: c => {
      if (c.i('CLR')) c.st.v = 0;
      else if (!c.i('LOAD_N')) c.st.v = bits(c, ['A', 'B', 'C', 'D']);
      else if (c.rose('UP')) c.st.v = ((c.st.v ?? 0) + 1) % 10;
      else if (c.rose('DOWN')) c.st.v = ((c.st.v ?? 0) + 9) % 10;
      const v = c.st.v ?? 0;
      return { ...put(['QA', 'QB', 'QC', 'QD'], v), CO_N: (v === 9 && !c.i('UP') ? 0 : 1) as 0 | 1, BO_N: (v === 0 && !c.i('DOWN') ? 0 : 1) as 0 | 1 };
    },
  },
  // ripple counters: CD4040 / 74HC4040 (12 stages, falling clock), CD4060 (14 stages, own oscillator)
  '4040': counter(range('Q', 12), 'CLK', 'RESET', true),
  '4040q1': counter(range('Q', 12, 1), 'CLK', 'RESET', true),
  '4060': {
    // the oscillator's two inverters (Φ1 in, Φ0 and ~Φ0 out) with the outside R and C; stages count Φ0 falling
    inputs: ['Φ1_N', 'CLR'],
    outputs: ['Φ0', 'Φ0_N', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q10', 'Q12', 'Q13', 'Q14'],
    run: c => {
      const phi = !c.i('Φ1_N');
      if (c.i('CLR')) c.st.v = 0;
      // the stages count on the oscillator input's falling edge (Φ0 rising)
      else if (!c.st.p && phi) c.st.v = ((c.st.v ?? 0) + 1) % 16384;
      c.st.p = phi ? 1 : 0;
      const v = c.st.v ?? 0,
        q = (n: number) => ((v >> (n - 1)) & 1) as 0 | 1;
      return {
        Φ0: (phi ? 1 : 0) as 0 | 1,
        Φ0_N: (phi ? 0 : 1) as 0 | 1,
        ...Object.fromEntries([4, 5, 6, 7, 8, 9, 10, 12, 13, 14].map(n => [`Q${n}`, q(n)])),
      };
    },
  },
  // up/down BCD or binary counter (CD4510 BCD, CD4516 binary): PE loads, CI low enables, U/D high counts up
  '4510': updown(10),
  '4516': updown(16),
  // up/down counter with 7-segment outputs (CD40110): CKU and CKD rising, LE latches the display, TE_n enables
  '40110': {
    inputs: ['CKU', 'CKD', 'LE', 'TE_N', 'RST'],
    outputs: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'CARRY_N', 'BORROW_N'],
    run: c => {
      if (c.i('RST')) c.st.v = 0;
      else if (!c.i('TE_N')) {
        if (c.rose('CKU')) c.st.v = ((c.st.v ?? 0) + 1) % 10;
        if (c.rose('CKD')) c.st.v = ((c.st.v ?? 0) + 9) % 10;
      }
      if (!c.i('LE')) c.st.d = c.st.v ?? 0;
      const v = c.st.v ?? 0;
      return {
        ...put(['A', 'B', 'C', 'D', 'E', 'F', 'G'], seg7[c.st.d ?? 0]),
        CARRY_N: (v === 9 && c.i('CKU') ? 0 : 1) as 0 | 1,
        BORROW_N: (v === 0 && c.i('CKD') ? 0 : 1) as 0 | 1,
      };
    },
  },
  // BCD to 7-segment latch and decoder (CD4511): LT_n lights all, BL_n blanks, LE high holds
  '4511': {
    inputs: ['DA', 'DB', 'DC', 'DD', 'LT_N', 'BL_N', 'LE'],
    outputs: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG'],
    run: c => {
      if (!c.i('LE')) c.st.v = bits(c, ['DA', 'DB', 'DC', 'DD']);
      const v = c.st.v ?? 0,
        s = !c.i('LT_N') ? 0x7f : !c.i('BL_N') || v > 9 ? 0 : seg7[v];
      return put(['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG'], s);
    },
  },
  // BCD to decimal nixie driver (74141): the chosen output sinks, the rest are off; 10 to 15 none
  '74141': {
    inputs: ['A', 'B', 'C', 'D'],
    outputs: range('', 10),
    open: range('', 10),
    run: c => {
      const v = bits(c, ['A', 'B', 'C', 'D']);
      return put(range('', 10), 0, k => (k === v ? 0 : 'Z'));
    },
  },
  // decoders and multiplexers
  '74138': {
    inputs: ['A0', 'A1', 'A2', 'E0_N', 'E1_N', 'E2'],
    outputs: range('Y', 8, 0, '_N'),
    run: c => {
      const on = !c.i('E0_N') && !c.i('E1_N') && c.i('E2'),
        a = bits(c, ['A0', 'A1', 'A2']);
      return put(range('Y', 8, 0, '_N'), 0, k => (on && k === a ? 0 : 1));
    },
  },
  '74154': {
    inputs: ['A0', 'A1', 'A2', 'A3', 'E0', 'E1'],
    outputs: range('S', 16),
    run: c => {
      const on = !c.i('E0') && !c.i('E1'),
        a = bits(c, ['A0', 'A1', 'A2', 'A3']);
      return put(range('S', 16), 0, k => (on && k === a ? 0 : 1));
    },
  },
  '74153': {
    inputs: ['S0', 'S1', 'EA', 'EB', 'I0A', 'I1A', 'I2A', 'I3A', 'I0B', 'I1B', 'I2B', 'I3B'],
    outputs: ['ZA', 'ZB'],
    run: c => {
      const s = bits(c, ['S0', 'S1']);
      return { ZA: (!c.i('EA') && c.i(`I${s}A`) ? 1 : 0) as 0 | 1, ZB: (!c.i('EB') && c.i(`I${s}B`) ? 1 : 0) as 0 | 1 };
    },
  },
  '74157': {
    inputs: ['S', 'E', 'I0A', 'I1A', 'I0B', 'I1B', 'I0C', 'I1C', 'I0D', 'I1D'],
    outputs: ['ZA', 'ZB', 'ZC', 'ZD'],
    run: c => Object.fromEntries(['A', 'B', 'C', 'D'].map(x => [`Z${x}`, (!c.i('E') && c.i(`I${c.i('S') ? 1 : 0}${x}`) ? 1 : 0) as 0 | 1])),
  },
  // 8-bit identity comparator (74HC688): P=R low when equal and G low
  '74688': {
    inputs: ['G', ...range('P', 8), ...range('R', 8)],
    outputs: ['P=R'],
    run: c => ({ 'P=R': (!c.i('G') && bits(c, range('P', 8)) === bits(c, range('R', 8)) ? 0 : 1) as 0 | 1 }),
  },
  // octal buffers with active-low enables, two groups of four
  '74244': {
    inputs: ['1OE', '2OE', ...range('1A', 4), ...range('2A', 4)],
    outputs: [...range('1Y', 4), ...range('2Y', 4)],
    run: c => ({
      ...put(range('1Y', 4), 0, k => (c.i('1OE') ? 'Z' : c.i(`1A${k}`) ? 1 : 0)),
      ...put(range('2Y', 4), 0, k => (c.i('2OE') ? 'Z' : c.i(`2A${k}`) ? 1 : 0)),
    }),
  },
  '74244n': {
    // the 74LS244 symbol's naming: I0a..I3a to O0a..O3a under OEa
    inputs: ['OEA', 'OEB', ...range('I', 4, 0, 'A'), ...range('I', 4, 0, 'B')],
    outputs: [...range('O', 4, 0, 'A'), ...range('O', 4, 0, 'B')],
    run: c => ({
      ...put(range('O', 4, 0, 'A'), 0, k => (c.i('OEA') ? 'Z' : c.i(`I${k}A`) ? 1 : 0)),
      ...put(range('O', 4, 0, 'B'), 0, k => (c.i('OEB') ? 'Z' : c.i(`I${k}B`) ? 1 : 0)),
    }),
  },
  // hex buffer (CD4050)
  '4050': {
    inputs: range('', 6, 1, 'A'),
    outputs: range('', 6, 1, 'Y'),
    run: c => put(range('', 6, 1, 'Y'), 0, k => (c.i(`${k + 1}A`) ? 1 : 0)),
  },
  // 8-input OR/NOR (CD4078)
  '4078': {
    inputs: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    outputs: ['OR', 'NOR'],
    run: c => {
      const any = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].some(x => c.i(x));
      return { OR: (any ? 1 : 0) as 0 | 1, NOR: (any ? 0 : 1) as 0 | 1 };
    },
  },
  // RS-422 line driver (AM26LS31): Y follows A, Z its opposite, while G is high or ~G low
  am26ls31: {
    inputs: ['G', 'G_N', '1A', '2A', '3A', '4A'],
    outputs: ['1Y', '1Z', '2Y', '2Z', '3Y', '3Z', '4Y', '4Z'],
    run: c => {
      const on = c.i('G') || !c.i('G_N');
      return Object.fromEntries(
        [1, 2, 3, 4].flatMap(k => [
          [`${k}Y`, on ? ((c.i(`${k}A`) ? 1 : 0) as Level) : 'Z'],
          [`${k}Z`, on ? ((c.i(`${k}A`) ? 0 : 1) as Level) : 'Z'],
        ]),
      );
    },
  },
  // RS-422 line receiver (AM26LS32): Y high when A+ is above B− (by 0.2 V or more, its sensitivity)
  am26ls32: {
    inputs: ['G', 'G_N'],
    analog: ['1A+', '1B-', '2A+', '2B-', '3A+', '3B-', '4A+', '4B-'],
    outputs: ['1Y', '2Y', '3Y', '4Y'],
    run: c => {
      const on = c.i('G') || !c.i('G_N');
      return Object.fromEntries(
        [1, 2, 3, 4].map(k => {
          const dv = c.v(`${k}A+`) - c.v(`${k}B-`),
            key = `y${k}`;
          // ±0.2 V: below the threshold it keeps its last state (a hold within the sensitivity band)
          if (dv > 0.2) c.st[key] = 1;
          else if (dv < -0.2) c.st[key] = 0;
          return [`${k}Y`, on ? ((c.st[key] ?? 0) as Level) : 'Z'];
        }),
      );
    },
  },
  // EPROM: the byte at the address while CE and OE are low (from the part's own memory image)
  rom: {
    inputs: [...range('A', 15), 'CE_N', 'OE_N'],
    outputs: range('D', 8),
    run: c => {
      if (c.i('CE_N') || c.i('OE_N') || !c.mem) return put(range('D', 8), 0, () => 'Z');
      const a = bits(c, range('A', 15)) % c.mem.length;
      return put(range('D', 8), c.mem[a]);
    },
  },
};

/** Logic gates, one function per section: sections list each section's input roles and output role. */
export function gates(kind: 'and' | 'nand' | 'or' | 'nor' | 'xor' | 'inv' | 'buf', sections: [string[], string][]): ChipFn {
  const f = (v: boolean[]) =>
    ({
      and: v.every(Boolean),
      nand: !v.every(Boolean),
      or: v.some(Boolean),
      nor: !v.some(Boolean),
      xor: v.filter(Boolean).length % 2 === 1,
      inv: !v[0],
      buf: v[0],
    })[kind];
  return {
    inputs: sections.flatMap(s => s[0]),
    outputs: sections.map(s => s[1]),
    run: c => Object.fromEntries(sections.map(([ins, o]) => [o, (f(ins.map(x => c.i(x))) ? 1 : 0) as Level])),
  };
}
/** Dual retriggerable monostable (CD4538 class), by section: a trigger empties the timing capacitor through the
 *  RxCx pin, then lets it charge through Rx; Q stays high until RxCx climbs to the timing threshold (share of VDD). */
export function mono(vtim: number): ChipFn {
  const secs = ['A', 'B'];
  return {
    inputs: secs.flatMap(x => [`R.${x}`, `CLK+.${x}`, `CLK-.${x}`]),
    analog: secs.map(x => `RXCX.${x}`),
    outputs: secs.flatMap(x => [`Q.${x}`, `Q_N.${x}`]),
    run: c => {
      const o: Record<string, Level> = {};
      for (const x of secs) {
        const on = `on${x}`,
          dis = `dis${x}`;
        const trig = (c.rose(`CLK+.${x}`) && !c.i(`CLK-.${x}`)) || (c.fell(`CLK-.${x}`) && c.i(`CLK+.${x}`));
        if (!c.i(`R.${x}`)) {
          c.st[on] = 0;
          c.st[dis] = 0;
        } else if (trig) {
          c.st[on] = 1;
          c.st[dis] = 1;
        }
        const v = c.v(`RXCX.${x}`);
        if (c.st[dis] && v < 0.02 * c.vdd) c.st[dis] = 0;
        if (c.st[on] && !c.st[dis] && v > vtim * c.vdd) c.st[on] = 0;
        o[`Q.${x}`] = (c.st[on] ? 1 : 0) as Level;
        o[`Q_N.${x}`] = (c.st[on] ? 0 : 1) as Level;
      }
      return o;
    },
    pull: c => Object.fromEntries(secs.map(x => [`RXCX.${x}`, !!c.st[`dis${x}`]])),
  };
}
/** A clock oscillator module: a square wave at f hertz while EN is high (or not connected). */
export function clock(f: number): ChipFn {
  return {
    inputs: ['EN'],
    outputs: ['OUT'],
    run: c => ({ OUT: (Math.floor(2 * f * c.t) % 2 === 0 ? 1 : 0) as Level }),
  };
}
/** Static RAM (6264): CS1 low and CS2 high select; WE low writes the I/O pins' byte, OE low reads it out. */
export const sram: ChipFn = {
  inputs: [...range('A', 13), 'CS1_N', 'CS2', 'OE_N', 'WE_N', ...range('I/O', 8)],
  outputs: range('I/O', 8),
  run: c => {
    const sel = !c.i('CS1_N') && c.i('CS2'),
      a = bits(c, range('A', 13)),
      key = `m${a}`;
    if (sel && !c.i('WE_N')) {
      c.st[key] = bits(c, range('I/O', 8));
      return put(range('I/O', 8), 0, () => 'Z');
    }
    if (sel && !c.i('OE_N')) return put(range('I/O', 8), c.st[key] ?? 0);
    return put(range('I/O', 8), 0, () => 'Z');
  },
};
/** Dual 64-stage shift register (CD4517), taps at 16, 32, 48 and 64; WE high makes the taps inputs (not modelled:
 *  the taps then float). */
export const shift4517: ChipFn = {
  inputs: ['DA', 'CLA', 'WEA', 'DB', 'CLB', 'WEB'],
  outputs: ['Q16A', 'Q32A', 'Q48A', 'Q64A', 'Q16B', 'Q32B', 'Q48B', 'Q64B'],
  run: c => {
    const o: Record<string, Level> = {};
    for (const x of ['A', 'B']) {
      const k = `s${x}`;
      // 64 bits as two 32-bit halves
      if (c.rose(`CL${x}`)) {
        const lo = c.st[`${k}l`] ?? 0,
          hi = c.st[`${k}h`] ?? 0;
        c.st[`${k}h`] = ((hi << 1) | (lo >>> 31)) >>> 0;
        c.st[`${k}l`] = ((lo << 1) | (c.i(`D${x}`) ? 1 : 0)) >>> 0;
      }
      const lo = c.st[`${k}l`] ?? 0,
        hi = c.st[`${k}h`] ?? 0,
        tap = (n: number) => ((n <= 32 ? (lo >>> (n - 1)) & 1 : (hi >>> (n - 33)) & 1) as Level);
      for (const n of [16, 32, 48, 64]) o[`Q${n}${x}`] = c.i(`WE${x}`) ? 'Z' : tap(n);
    }
    return o;
  },
};

function updown(mod: number): ChipFn {
  return {
    inputs: ['PE', 'CLK', 'U/D', 'CI', 'RST', 'A1', 'A2', 'A3', 'A4'],
    outputs: ['Q1', 'Q2', 'Q3', 'Q4', 'CO'],
    run: c => {
      if (c.i('RST')) c.st.v = 0;
      else if (c.i('PE')) c.st.v = bits(c, ['A1', 'A2', 'A3', 'A4']) % mod;
      else if (!c.i('CI') && c.rose('CLK')) c.st.v = ((c.st.v ?? 0) + (c.i('U/D') ? 1 : mod - 1)) % mod;
      const v = c.st.v ?? 0,
        end = c.i('U/D') ? v === mod - 1 : v === 0;
      return { ...put(['Q1', 'Q2', 'Q3', 'Q4'], v), CO: (end && !c.i('CI') ? 0 : 1) as 0 | 1 };
    },
  };
}

const sec = (n: number, ins: string[]) => Array.from({ length: n }, (_, k) => [ins.map(x => `${x}.${k + 1}`), `Y.${k + 1}`] as [string[], string]);
Object.assign(CHIPS, {
  '4517': shift4517,
  sram,
  xor4: gates('xor', sec(4, ['A', 'B'])),
  inv6: gates('inv', sec(6, ['A'])),
  schmitt6: gates('inv', sec(6, ['A'])),
  and4x2: gates('and', sec(2, ['A', 'B', 'C', 'D'])),
});
// dual 4-bit binary counter (CD4520B): each counts on CLOCK rising while ENABLE is high, or on ENABLE falling while
// CLOCK is low; RESET high clears it
CHIPS['4520'] = {
  inputs: ['CK.A', 'EN.A', 'R.A', 'CK.B', 'EN.B', 'R.B'],
  outputs: ['Q1.A', 'Q2.A', 'Q3.A', 'Q4.A', 'Q1.B', 'Q2.B', 'Q3.B', 'Q4.B'],
  run: c => {
    const out: Record<string, Level> = {};
    for (const s of ['A', 'B']) {
      const k = `v${s}`;
      if (c.i(`R.${s}`)) c.st[k] = 0;
      else if ((c.rose(`CK.${s}`) && c.i(`EN.${s}`)) || (c.fell(`EN.${s}`) && !c.i(`CK.${s}`))) c.st[k] = ((c.st[k] ?? 0) + 1) & 15;
      for (let b = 0; b < 4; b++) out[`Q${b + 1}.${s}`] = (((c.st[k] ?? 0) >> b) & 1) as 0 | 1;
    }
    return out;
  },
};
