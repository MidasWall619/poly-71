// Turning each kind of part into the simulator's elements (resistors, capacitors, sources, tubes…). One function
// per kind, grouped by family in the files beside this one. Sim.build() calls the one for each part.
import type { PartStamp } from './context';
import {
  stampResistor,
  stampLamp,
  stampMeter,
  stampSpeaker,
  stampPotentiometer,
  stampCapacitor,
  stampVariableCapacitor,
  stampCrystal,
  stampCanCapacitor,
  stampInductor,
  stampFuse,
} from './passive';
import { stampOutputTransformer, stampPowerTransformer, stampRelay } from './magnetic';
import { stampBiasCell, stampDcSupply, stampSignalSource, stampJack } from './sources';
import { stampDiode, stampSwitch, stampNeonLamp, stampMultiSwitch } from './switching';
import { stampSpice } from './spice';
import { stampChip } from './chips';
import { stampTube } from './tubes';

/** Each kind's function, by kind. */
export const STAMPS: Record<string, (ctx: PartStamp) => void> = {
  res: stampResistor,
  lamp: stampLamp,
  meter: stampMeter,
  spk: stampSpeaker,
  pot: stampPotentiometer,
  cap: stampCapacitor,
  ecap: stampCapacitor,
  vcap: stampVariableCapacitor,
  xtal: stampCrystal,
  canecap: stampCanCapacitor,
  ind: stampInductor,
  xfmr: stampOutputTransformer,
  ppxfmr: stampOutputTransformer,
  bias: stampBiasCell,
  dc: stampDcSupply,
  sig: stampSignalSource,
  jack: stampJack,
  ptx: stampPowerTransformer,
  diode: stampDiode,
  msw: stampMultiSwitch,
  spice: stampSpice,
  chip: stampChip,
  led: stampDiode,
  selen: stampDiode,
  triode: stampTube,
  pentode: stampTube,
  tdiode: stampTube,
  sw: stampSwitch,
  hgsw: stampSwitch,
  fuse: stampFuse,
  neon: stampNeonLamp,
  relay: stampRelay,
};
