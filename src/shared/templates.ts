// Ready-made circuit blocks. Each is a small, complete circuit (with its own supply and input where it needs one) that drops
// in beside whatever is already on the sheet. Values are common textbook ones.
import { KIND, nextRef, type Circuit, type CPart, type CWire } from './circuit';

type P = [name: string, kind: string, value: string, x: number, y: number, r?: number, unit?: string, group?: string];
/** A ready-made circuit block: name, what it's for, and the circuit. */
export interface Tpl {
  id: string;
  name: string;
  group: 'Stages' | 'Power' | 'Voices' | 'Radio';
  note: string;
  parts: P[];
  wires: string;
}

/** The ready-made circuit blocks. */
export const TEMPLATES: Tpl[] = [
  {
    id: 'gain',
    name: 'Triode gain stage',
    group: 'Stages',
    note: '12AX7 with a bypassed 1.5k cathode resistor and 100k plate load on 250 V. Gain about 55.',
    parts: [
      ['IN', 'sig', '100mV 1kHz', -16, 3],
      ['g0', 'gnd', '', -16, 7],
      ['R1', 'res', '68k', -9, 0],
      ['R2', 'res', '1M', -5, 6, 90],
      ['g1', 'gnd', '', -5, 10],
      ['V', 'triode', '12AX7', 0, 0, 0, 'A'],
      ['Rk', 'res', '1.5k', -1, 8, 90],
      ['g2', 'gnd', '', -1, 12],
      ['Ck', 'ecap', '22u', 3, 8, 90],
      ['g3', 'gnd', '', 3, 12],
      ['RL', 'res', '100k', 0, -8, 90],
      ['B', 'dc', '250V', 10, -8],
      ['g4', 'gnd', '', 10, -4],
      ['Co', 'cap', '22n', 6, -4],
      ['Ro', 'res', '1M', 10, 1, 90],
      ['g5', 'gnd', '', 10, 5],
    ],
    wires:
      'IN.+ R1.a; IN.− g0.g; R1.b V.g; R2.a V.g; R2.b g1.g; V.k Rk.a; Rk.b g2.g; Ck.+ V.k; Ck.− g3.g; RL.b V.a; B.+ RL.a; B.− g4.g; V.a Co.a; Co.b Ro.a; Ro.b g5.g',
  },
  {
    id: 'cf',
    name: 'Cathode follower',
    group: 'Stages',
    note: '12AU7 with its grid at ground and a 22k cathode resistor. Gain just under 1, low output impedance for driving a tone stack or a cable.',
    parts: [
      ['IN', 'sig', '1V 1kHz', -15, 3],
      ['g0', 'gnd', '', -15, 7],
      ['Ci', 'cap', '100n', -9, 0],
      ['Rg', 'res', '1M', -5, 5, 90],
      ['g1', 'gnd', '', -5, 9],
      ['V', 'triode', '12AU7', 0, 0, 0, 'A'],
      ['B', 'dc', '250V', 7, -7],
      ['g2', 'gnd', '', 7, -3],
      ['Rk', 'res', '22k', -1, 8, 90],
      ['g3', 'gnd', '', -1, 12],
      ['Co', 'cap', '1u', 4, 4],
      ['Ro', 'res', '100k', 8, 8, 90],
      ['g4', 'gnd', '', 8, 12],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b V.g; Rg.a V.g; Rg.b g1.g; V.a B.+; B.− g2.g; V.k Rk.a; Rk.b g3.g; V.k Co.a; Co.b Ro.a; Ro.b g4.g',
  },
  {
    id: 'ltp',
    name: 'Long-tail pair phase inverter',
    group: 'Stages',
    note: '12AT7 with 82k and 100k plate loads and a 10k tail. Two outputs in opposite phase for a push-pull output stage.',
    parts: [
      ['IN', 'sig', '500mV 1kHz', -22, 6],
      ['g0', 'gnd', '', -22, 10],
      ['Ci', 'cap', '100n', -16, 0],
      ['VA', 'triode', '12AT7', -7, 0, 0, 'A', 'V'],
      ['VB', 'triode', '12AT7', 7, 0, 0, 'B', 'V'],
      ['Rb', 'res', '470', 0, 8, 90],
      ['Rt', 'res', '10k', 0, 15, 90],
      ['g1', 'gnd', '', 0, 20],
      ['Rg1', 'res', '1M', -12, 6, 90],
      ['Rg2', 'res', '1M', 3, 7, 90],
      ['Cg', 'cap', '100n', 3, -3, 90],
      ['g2', 'gnd', '', 5, -7, 180],
      ['R1', 'res', '82k', -7, -9, 90],
      ['R2', 'res', '100k', 7, -9, 90],
      ['B', 'dc', '350V', 16, -12],
      ['g3', 'gnd', '', 16, -8],
      ['Co1', 'cap', '47n', -12, -4],
      ['Ro1', 'res', '220k', -16, -8, 90],
      ['g4', 'gnd', '', -16, -4],
      ['Co2', 'cap', '47n', 12, -4],
      ['Ro2', 'res', '220k', 16, 1, 90],
      ['g5', 'gnd', '', 16, 5],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b VA.g; Rg1.a VA.g; Rg1.b Rt.a; VA.k Rb.a; VB.k Rb.a; Rb.b Rt.a; Rt.b g1.g; Rg2.a VB.g; Rg2.b Rt.a; Cg.b VB.g; Cg.a g2.g; VA.a R1.b; VB.a R2.b; R1.a B.+; R2.a B.+; B.− g3.g; VA.a Co1.b; Co1.a Ro1.b; Ro1.a g4.g; VB.a Co2.a; Co2.b Ro2.a; Ro2.b g5.g',
  },
  {
    id: 'cathodyne',
    name: 'Split-load phase inverter',
    group: 'Stages',
    note: '12AU7 with equal 47k loads on plate and cathode: the cathodyne. Two equal outputs in opposite phase at a gain of about 0.9.',
    parts: [
      ['IN', 'sig', '1V 1kHz', -16, 7],
      ['g0', 'gnd', '', -16, 11],
      ['Ci', 'cap', '100n', -9, 0],
      ['V', 'triode', '12AU7', 0, 0, 0, 'A'],
      ['Rb', 'res', '1.5k', -1, 7, 90],
      ['Rk', 'res', '47k', -1, 14, 90],
      ['g1', 'gnd', '', -1, 19],
      ['Rg', 'res', '1M', -5, 6, 90],
      ['RL', 'res', '47k', 0, -8, 90],
      ['B', 'dc', '300V', 9, -11],
      ['g2', 'gnd', '', 9, -7],
      ['Co1', 'cap', '100n', 5, -4],
      ['Ro1', 'res', '470k', 9, 1, 90],
      ['g3', 'gnd', '', 9, 5],
      ['Co2', 'cap', '100n', 4, 10],
      ['Ro2', 'res', '470k', 8, 14, 90],
      ['g4', 'gnd', '', 8, 18],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b V.g; Rg.a V.g; Rg.b Rk.a; V.k Rb.a; Rb.b Rk.a; Rk.b g1.g; V.a RL.b; RL.a B.+; B.− g2.g; V.a Co1.a; Co1.b Ro1.a; Ro1.b g3.g; Rk.a Co2.a; Co2.b Ro2.a; Ro2.b g4.g',
  },
  {
    id: 'tmb',
    name: 'Treble, middle and bass tone stack',
    group: 'Stages',
    note: 'The classic passive tone stack: 250p, 22n and 22n with treble 250k, bass 1M and middle 25k, fed through 39k as a plate would. Turn the knobs and listen.',
    parts: [
      ['IN', 'sig', '1V 440Hz', -20, 4],
      ['g0', 'gnd', '', -20, 8],
      ['Rs', 'res', '39k', -14, 0],
      ['C1', 'cap', '250p', -6, -8],
      ['Rsl', 'res', '56k', -8, 4, 90],
      ['T', 'pot', '250k', 0, -5, 90],
      ['C2', 'cap', '22n', -4, 9],
      ['Bs', 'pot', '1M', 0, 5, 90],
      ['C3', 'cap', '22n', -4, 15],
      ['M', 'pot', '25k', 0, 15, 90],
      ['g1', 'gnd', '', 0, 20],
      ['RL', 'res', '1M', 7, 1, 90],
      ['g2', 'gnd', '', 7, 6],
    ],
    wires:
      'IN.+ Rs.a; IN.− g0.g; Rs.b C1.a; Rs.b Rsl.a; C1.b T.a; T.b Bs.a; Rsl.b C2.a; C2.b Bs.a; Rsl.b C3.a; C3.b M.a; Bs.w M.a; Bs.b M.a; M.w g1.g; M.b g1.g; T.w RL.a; RL.b g2.g',
  },
  {
    id: 'se',
    name: 'Single-ended EL84 output stage',
    group: 'Stages',
    note: 'EL84 with a 150 Ω bypassed cathode, 5k:8 output transformer and an 8 Ω speaker on 280 V. Around 4 W before it clips.',
    parts: [
      ['IN', 'sig', '3V 440Hz', -20, 4],
      ['g0', 'gnd', '', -20, 8],
      ['Ci', 'cap', '22n', -14, 1],
      ['Rg', 'res', '470k', -10, 6, 90],
      ['g1', 'gnd', '', -10, 10],
      ['Rgs', 'res', '1k', -7, 1],
      ['V', 'pentode', 'EL84', 0, 0],
      ['Rk', 'res', '150', -1, 8, 90],
      ['Ck', 'ecap', '47u', 3, 8, 90],
      ['g2', 'gnd', '', -1, 12],
      ['g3', 'gnd', '', 3, 12],
      ['Rs', 'res', '1k', 8, -4, 90],
      ['T', 'xfmr', '5k:8', 4, -11],
      ['B', 'dc', '280V', -6, -14],
      ['g4', 'gnd', '', -6, -10],
      ['LS', 'spk', '8Ω 10in', 14, -11],
      ['g5', 'gnd', '', 9, -6],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b Rgs.a; Rg.a Rgs.a; Rg.b g1.g; Rgs.b V.g1; V.k Rk.a; Rk.b g2.g; Ck.+ V.k; Ck.− g3.g; V.g2 Rs.b; Rs.a B.+; V.a T.p2; T.p1 B.+; B.− g4.g; T.s1 LS.+; T.s2 LS.−; T.s2 g5.g',
  },
  {
    id: 'pp',
    name: 'Push-pull EL84 power amp',
    group: 'Stages',
    note: 'A 12AU7 split-load phase inverter driving two EL84s in push-pull, cathode biased with a shared 130 Ω and 100µF, into an 8k:8 output transformer on 320 V. Around 12 W, the classic small combo amp layout.',
    parts: [
      ['IN', 'sig', '1V 440Hz', -30, 7],
      ['g0', 'gnd', '', -30, 11],
      ['Ci', 'cap', '100n', -24, 0],
      ['Rg', 'res', '1M', -19, 6, 90],
      ['PI', 'triode', '12AU7', -14, 0, 0, 'A'],
      ['Rb', 'res', '1.5k', -15, 7, 90],
      ['Rk', 'res', '47k', -15, 14, 90],
      ['g1', 'gnd', '', -15, 19],
      ['RL', 'res', '47k', -14, -9, 90],
      ['C1', 'cap', '100n', -7, -4],
      ['C2', 'cap', '100n', -7, 10],
      ['Rg1', 'res', '470k', -4, 1, 90],
      ['Rg2', 'res', '470k', -4, 15, 90],
      ['g2', 'gnd', '', -4, 5],
      ['g3', 'gnd', '', -4, 19],
      ['S1', 'res', '1k', -1, -5],
      ['S2', 'res', '1k', -1, 11],
      ['VA', 'pentode', 'EL84', 6, -6],
      ['VB', 'pentode', 'EL84', 6, 12],
      ['Rkp', 'res', '130', 14, 6, 90],
      ['Ckp', 'ecap', '100u', 18, 6, 90],
      ['g4', 'gnd', '', 14, 10],
      ['g5', 'gnd', '', 18, 10],
      ['Rs', 'res', '470', 14, -14],
      ['T', 'ppxfmr', '8k:8', 22, -12],
      ['LS', 'spk', '8Ω 10in', 30, -12],
      ['g6', 'gnd', '', 25, -6],
      ['B', 'dc', '320V', 4, -20],
      ['g7', 'gnd', '', 4, -16],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b PI.g; Rg.a PI.g; Rg.b Rk.a; PI.k Rb.a; Rb.b Rk.a; Rk.b g1.g; PI.a RL.b; RL.a B.+; B.− g7.g; PI.a C1.a; Rk.a C2.a; C1.b Rg1.a; Rg1.b g2.g; C2.b Rg2.a; Rg2.b g3.g; C1.b S1.a; C2.b S2.a; S1.b VA.g1; S2.b VB.g1; VA.k Rkp.a; VB.k Rkp.a; Rkp.b g4.g; Ckp.+ Rkp.a; Ckp.− g5.g; VA.g2 Rs.b; VB.g2 Rs.b; Rs.a B.+; VA.a T.p1; VB.a T.p2; T.ct B.+; T.s1 LS.+; T.s2 LS.−; T.s2 g6.g',
  },
  {
    id: 'ppfixed',
    name: 'Fixed-bias push-pull 6L6',
    group: 'Stages',
    note: 'Two 6L6GCs with fixed grid bias from an adjustable −45 V bias supply, 6.6k:8 output transformer on 450 V. Trim the bias supply knob to set the idle current, as on a real Fender-style amp.',
    parts: [
      ['IN', 'sig', '2V 440Hz', -30, 7],
      ['g0', 'gnd', '', -30, 11],
      ['Ci', 'cap', '100n', -24, 0],
      ['Rg', 'res', '1M', -19, 6, 90],
      ['PI', 'triode', '12AU7', -14, 0, 0, 'A'],
      ['Rb', 'res', '1.5k', -15, 7, 90],
      ['Rk', 'res', '47k', -15, 14, 90],
      ['g1', 'gnd', '', -15, 19],
      ['RL', 'res', '47k', -14, -9, 90],
      ['C1', 'cap', '100n', -7, -4],
      ['C2', 'cap', '100n', -7, 10],
      ['Rg1', 'res', '220k', -4, 1, 90],
      ['Rg2', 'res', '220k', -4, 15, 90],
      ['BS', 'bias', '-45V', -9, 24],
      ['g2', 'gnd', '', -9, 19, 180],
      ['S1', 'res', '1.5k', -1, -5],
      ['S2', 'res', '1.5k', -1, 11],
      ['VA', 'pentode', '6L6GC', 6, -6],
      ['VB', 'pentode', '6L6GC', 6, 12],
      ['g4', 'gnd', '', 5, 0],
      ['g5', 'gnd', '', 5, 18],
      ['Rs', 'res', '470', 14, -14],
      ['Rpi', 'res', '22k', -2, -16],
      ['T', 'ppxfmr', '6.6k:8', 22, -12],
      ['LS', 'spk', '8Ω 12in', 30, -12],
      ['g6', 'gnd', '', 25, -6],
      ['B', 'dc', '450V', 6, -20],
      ['g7', 'gnd', '', 6, -16],
    ],
    wires:
      'IN.+ Ci.a; IN.− g0.g; Ci.b PI.g; Rg.a PI.g; Rg.b Rk.a; PI.k Rb.a; Rb.b Rk.a; Rk.b g1.g; PI.a RL.b; RL.a Rpi.a; Rpi.b B.+; B.− g7.g; PI.a C1.a; Rk.a C2.a; C1.b Rg1.a; C2.b Rg2.a; Rg1.b BS.out; Rg2.b BS.out; BS.com g2.g; C1.b S1.a; C2.b S2.a; S1.b VA.g1; S2.b VB.g1; VA.k g4.g; VB.k g5.g; VA.g2 Rs.b; VB.g2 Rs.b; Rs.a B.+; VA.a T.p1; VB.a T.p2; T.ct B.+; T.s1 LS.+; T.s2 LS.−; T.s2 g6.g',
  },
  {
    id: 'psu',
    name: 'Full-wave silicon power supply',
    group: 'Power',
    note: '300-0-300 V transformer, two 1N4007s, 47µF, 1k, 47µF. About 400 V into a 10k load, with the 6.3 V winding lighting a pilot lamp.',
    parts: [
      ['T', 'ptx', '300-0-300 V, 6.3 V', -10, 0],
      ['D1', 'diode', '1N4007', -2, -5],
      ['D2', 'diode', '1N4007', -2, -1],
      ['g0', 'gnd', '', -4, -2, 270],
      ['C1', 'ecap', '47u 450V', 4, 3, 90],
      ['g1', 'gnd', '', 4, 7],
      ['R', 'res', '1k', 8, -3],
      ['C2', 'ecap', '47u 450V', 12, 3, 90],
      ['g2', 'gnd', '', 12, 7],
      ['RL', 'res', '10k 25W', 16, 3, 90],
      ['g3', 'gnd', '', 16, 7],
      ['PL', 'lamp', '#47 6.3 V', -4, 6, 90],
    ],
    wires:
      'T.h1 D1.a; T.h2 D2.a; T.ct g0.g; D1.k C1.+; D2.k C1.+; C1.− g1.g; C1.+ R.a; R.b C2.+; C2.− g2.g; R.b RL.a; RL.b g3.g; T.f1 PL.a; T.f2 PL.b',
  },
  {
    id: 'vrect',
    name: 'Valve rectifier supply',
    group: 'Power',
    note: 'Half-wave tube rectifier into a choke-input-free CLC filter: 33µF, 10 H choke, 33µF. Expect the sag and hum a tube rectifier gives.',
    parts: [
      ['T', 'ptx', '250-0-250 V, 6.3 V', -12, 0],
      ['V', 'tdiode', '5Y3GT', -3, -6, 270],
      ['g0', 'gnd', '', -6, -2, 270],
      ['C1', 'ecap', '33u 450V', 3, 2, 90],
      ['g1', 'gnd', '', 3, 6],
      ['L', 'ind', '10H', 8, -6],
      ['C2', 'ecap', '33u 450V', 13, 2, 90],
      ['g2', 'gnd', '', 13, 6],
      ['RL', 'res', '15k 10W', 17, 2, 90],
      ['g3', 'gnd', '', 17, 6],
    ],
    wires: 'T.h1 V.a; T.ct g0.g; V.k C1.+; C1.− g1.g; C1.+ L.a; L.b C2.+; C2.− g2.g; L.b RL.a; RL.b g3.g',
  },
  {
    id: 'neon',
    name: 'Neon relaxation oscillator',
    group: 'Voices',
    note: 'An NE-2 across a capacitor charged through 1M from 120 V. It flashes and ticks at a rate set by the 22n: a classic buzzy voice.',
    parts: [
      ['B', 'dc', '120V', -10, 0],
      ['g0', 'gnd', '', -10, 4],
      ['R', 'res', '1M', -4, -6],
      ['C', 'cap', '22n', 2, 1, 90],
      ['g1', 'gnd', '', 2, 5],
      ['NE', 'neon', 'NE-2', 7, -1, 90],
      ['Ro', 'res', '1k', 7, 5, 90],
      ['g2', 'gnd', '', 7, 9],
    ],
    wires: 'B.+ R.a; B.− g0.g; R.b C.a; C.b g1.g; R.b NE.a; NE.b Ro.a; Ro.b g2.g',
  },
  {
    id: 'phase',
    name: 'Phase-shift oscillator',
    group: 'Voices',
    note: '12AX7 with a three-section 1.5n and 100k ladder from plate back to grid. A near-sine tone around 350 Hz. It starts from noise, as a real one does.',
    parts: [
      ['V', 'triode', '12AX7', 0, 0, 0, 'A'],
      ['RL', 'res', '220k', 0, -8, 90],
      ['B', 'dc', '300V', 8, -11],
      ['g0', 'gnd', '', 8, -7],
      ['Rk', 'res', '1.5k', -1, 8, 90],
      ['Ck', 'ecap', '22u', 3, 8, 90],
      ['g1', 'gnd', '', -1, 12],
      ['g2', 'gnd', '', 3, 12],
      ['C1', 'cap', '1.5n', 4, -4],
      ['R1', 'res', '100k', 6, 3, 90],
      ['C2', 'cap', '1.5n', 10, -4],
      ['R2', 'res', '100k', 12, 3, 90],
      ['C3', 'cap', '1.5n', 16, -4],
      ['R3', 'res', '100k', -6, 6, 90],
      ['g3', 'gnd', '', 6, 7],
      ['g4', 'gnd', '', 12, 7],
      ['g5', 'gnd', '', -6, 10],
    ],
    wires:
      'V.a RL.b; RL.a B.+; B.− g0.g; V.k Rk.a; Rk.b g1.g; Ck.+ V.k; Ck.− g2.g; V.a C1.a; C1.b R1.a; R1.b g3.g; C1.b C2.a; C2.b R2.a; R2.b g4.g; C2.b C3.a; C3.b V.g; R3.a V.g; R3.b g5.g',
  },
  {
    id: 'astable',
    name: 'Astable multivibrator',
    group: 'Voices',
    note: '12AU7 halves cross-coupled through 1.5n into 470k grid resistors: a buzzy square-ish wave, rich in odd harmonics.',
    parts: [
      ['VA', 'triode', '12AU7', -7, 0, 0, 'A', 'V'],
      ['VB', 'triode', '12AU7', 7, 0, 0, 'B', 'V'],
      ['R1', 'res', '47k', -7, -9, 90],
      ['R2', 'res', '47k', 7, -9, 90],
      ['B', 'dc', '250V', 15, -12],
      ['g0', 'gnd', '', 15, -8],
      ['C1', 'cap', '1.5n', 0, -3],
      ['C2', 'cap', '1.5n', 0, 3],
      ['Rg1', 'res', '470k', -12, 6, 90],
      ['Rg2', 'res', '470k', 3, 7, 90],
      ['g1', 'gnd', '', -12, 10],
      ['g2', 'gnd', '', 3, 11],
      ['g3', 'gnd', '', -8, 7],
      ['g4', 'gnd', '', 6, 7],
    ],
    wires:
      'VA.a R1.b; VB.a R2.b; R1.a B.+; R2.a B.+; B.− g0.g; VA.a C1.a; C1.b VB.g; VB.a C2.b; C2.a VA.g; Rg1.a VA.g; Rg1.b g1.g; Rg2.a VB.g; Rg2.b g2.g; VA.k g3.g; VB.k g4.g',
  },
  {
    id: 'regen',
    name: 'Regenerative detector',
    group: 'Radio',
    note: 'A one-tube regenerative receiver: 240 µH coil with a 365p tuning capacitor, grid-leak detector, tickler coil and RF choke into headphones on 90 V. Radio frequencies are far above what the simulator runs, so this one is for building.',
    parts: [
      ['ANT', 'jack', 'antenna', -18, -4],
      ['Ca', 'cap', '47p', -12, -4],
      ['L1', 'ind', '240uH', -8, 2, 90],
      ['VC', 'vcap', '365p', -3, 2, 90],
      ['g0', 'gnd', '', -8, 7],
      ['g1', 'gnd', '', -3, 7],
      ['Cg', 'cap', '100p', 1, -4],
      ['Rg', 'res', '2.2M', 5, -8],
      ['V', 'triode', '6C4', 9, -4],
      ['g2', 'gnd', '', 8, 4],
      ['L2', 'ind', '50uH', 9, -12, 90],
      ['RFC', 'ind', '2.5mH', 13, -15],
      ['PH', 'jack', 'headphones', 19, -15],
      ['B', 'dc', '90V', 24, -10],
      ['g3', 'gnd', '', 24, -6],
      ['Cb', 'cap', '1n', 16, -10, 90],
      ['g4', 'gnd', '', 16, -6],
    ],
    wires:
      'ANT.tip Ca.a; ANT.sleeve g0.g; Ca.b L1.a; L1.a VC.a; L1.b g0.g; VC.b g1.g; L1.a Cg.a; Cg.b V.g; Rg.a Cg.b; Rg.b V.k; V.k g2.g; V.a L2.b; L2.a RFC.a; RFC.b PH.tip; PH.sleeve B.+; B.− g3.g; L2.a Cb.a; Cb.b g4.g',
  },
];

/** Puts a template to the right of what is already on the sheet, with fresh references and ids. */
export function insertTpl(circuit: Circuit, t: Tpl, uid: () => string): { c: Circuit; ids: string[] } {
  const xs = circuit.parts.map(part => part.x),
    dx = circuit.parts.length ? Math.max(...xs) + 14 - Math.min(...t.parts.map(p => p[3])) : 0,
    dy = circuit.parts.length
      ? Math.round(
          (Math.min(...circuit.parts.map(part => part.y)) + Math.max(...circuit.parts.map(part => part.y))) / 2,
        )
      : 0;
  const parts: CPart[] = [...circuit.parts],
    by = new Map<string, CPart>(),
    groups = new Map<string, string>(),
    ids: string[] = [];
  for (const [name, kind, value, x, y, r = 0, unit, group] of t.parts) {
    if (!KIND[kind]) continue;
    const cur: Circuit = { ...circuit, parts };
    const ref = kind === 'gnd' ? 'GND' : group && groups.has(group) ? groups.get(group)! : nextRef(cur, kind);
    if (group) groups.set(group, ref);
    const part: CPart = { id: uid(), kind, ref, value, x: x + dx, y: y + dy, r, unit, p3: [0, 0, 0], r3: 0 };
    parts.push(part);
    by.set(name, part);
    ids.push(part.id);
  }
  const wires: CWire[] = [...circuit.wires];
  for (const w of t.wires.split(';')) {
    const [a, b] = w.trim().split(/\s+/);
    if (!a || !b) continue;
    const [an, ap] = [a.slice(0, a.indexOf('.')), a.slice(a.indexOf('.') + 1)],
      [bn, bp] = [b.slice(0, b.indexOf('.')), b.slice(b.indexOf('.') + 1)],
      part = by.get(an),
      pb = by.get(bn);
    if (!part || !pb || !(ap in KIND[part.kind].pins) || !(bp in KIND[pb.kind].pins))
      throw new Error(`Template ${t.id}: bad wire ${w}`);
    wires.push({ id: uid(), a: { part: part.id, pin: ap }, b: { part: pb.id, pin: bp } });
  }
  return { c: { ...circuit, parts, wires }, ids };
}
