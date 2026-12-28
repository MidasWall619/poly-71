// Each part's 3D shape, built to scale in millimetres around its own origin, with where its pins end up. The per-kind
// builders are in parts/; this picks one, then turns the result to the part's angle. Results are cached by part.
import { type Circuit, KIND, parseVal, bands, tubeSize, MYK } from '../../shared/circuit';
import type { V3 } from '../../shared/types';
import type { CPart } from '../servicemanual';
import { tidy } from '../store';
import { newMesh, cyl, wire, revolve, wall, stadium } from '../tube3d';
import { baseOf, norm, twin } from './catalog';
import { crtGeo } from './crt';
import { Geo, TubeInside, Piece, TERM, BRASS, TIN, LEAD, pinXY, LED, BAKE, PIN_CIRCLE, TubeAsm } from './kit';
import { axial, addPlaced, box, turn, turnP } from './mesh';
import type { PartBuild } from './parts/context';
import {
  buildResistor,
  buildCapacitor,
  buildElectrolytic,
  buildPotentiometer,
  buildVariableCapacitor,
  buildCrystal,
  buildFuse,
  buildCanCapacitor,
} from './parts/passive';
import { buildAxialDiode, buildLed, buildSelenium } from './parts/semis';
import { buildTransformer, buildPowerTransformer, buildSpeaker, buildRelay } from './parts/magnetic';
import { buildTube, buildNeon, buildMercurySwitch } from './parts/tubes';
import {
  buildBiasCell,
  buildSource,
  buildJack,
  buildSwitch,
  buildLamp,
  buildMeter,
  buildTagStrip,
  buildCrt,
  buildMyPart,
  buildGround,
} from './parts/panel';

/** One part's 3D shape: its named pieces, where its pins end up, and its footprint, turned to the part's angle. */
export function geometry(part: CPart, board: Circuit['board'], body: boolean): Geo {
  let tube: TubeInside | undefined;
  const P: Record<string, Piece> = {},
    piece = (name: string, color: string, x: Partial<Piece> = {}) => (P[name] ??= { name, color, m: newMesh(), ...x }),
    th = TERM[board],
    pins: Record<string, V3> = {};
  const terminal = (x: number, y: number, ring?: string) => {
    if (board === 'turret') {
      cyl(piece('turrets', BRASS, { shine: true }).m, x, y, 0, 5.6, 1.1, 14);
      cyl(P.turrets.m, x, y, 4.4, 5, 1.6, 14);
    } else if (board === 'pcb') cyl(piece('pads', '#d9a65a', { shine: true }).m, x, y, 0, 0.08, 1.3, 16);
    else {
      cyl(piece('tags', TIN, { shine: true }).m, x, y, 0, 3, 0.8, 10);
    }
    if (ring) cyl(piece('ring', ring).m, x, y, 0, 1.4, board === 'turret' ? 1.7 : 1.5, 14);
  };
  const lead = (path: V3[]) => wire(piece('leads', LEAD, { shine: true }).m, path, 0.32, 6);
  const twoEnd = (len: number, zc: number) => {
    for (const k of Object.keys(KIND[part.kind].pins)) {
      const q = pinXY(part, k),
        s = Math.sign(q[0]);
      pins[k] = [q[0], q[1], th];
      terminal(q[0], q[1]);
      lead([
        [(s * len) / 2, 0, zc],
        [q[0] - s * 0.9, 0, zc],
        [q[0], 0, th],
      ]);
    }
  };
  const k = part.kind,
    v = parseVal(part.value);
  const partBuild: PartBuild = {
    P,
    board,
    body,
    k,
    lead,
    p: part,
    piece,
    pins,
    terminal,
    th,
    twoEnd,
    v,
    setTube: value => (tube = value),
  };
  if (k === 'res') buildResistor(partBuild);
  else if (k === 'cap') buildCapacitor(partBuild);
  else if (k === 'ecap') buildElectrolytic(partBuild);
  else if (k === 'diode' || (k === 'ind' && !(v >= 0.05))) buildAxialDiode(partBuild);
  else if (k === 'led') buildLed(partBuild);
  else if (k === 'ind' || k === 'xfmr' || k === 'ppxfmr') buildTransformer(partBuild);
  else if (k === 'pot') buildPotentiometer(partBuild);
  else if (k === 'triode' || k === 'pentode' || k === 'tdiode') buildTube(partBuild);
  else if (k === 'bias') buildBiasCell(partBuild);
  else if (k === 'dc' || k === 'sig') buildSource(partBuild);
  else if (k === 'jack') buildJack(partBuild);
  else if (k === 'sw') buildSwitch(partBuild);
  else if (k === 'spk') buildSpeaker(partBuild);
  else if (k === 'ptx') buildPowerTransformer(partBuild);
  else if (k === 'vcap') buildVariableCapacitor(partBuild);
  else if (k === 'relay') buildRelay(partBuild);
  else if (k === 'hgsw') buildMercurySwitch(partBuild);
  else if (k === 'neon') buildNeon(partBuild);
  else if (k === 'lamp') buildLamp(partBuild);
  else if (k === 'meter') buildMeter(partBuild);
  else if (k === 'fuse') buildFuse(partBuild);
  else if (k === 'xtal') buildCrystal(partBuild);
  else if (k === 'selen') buildSelenium(partBuild);
  else if (k === 'canecap') buildCanCapacitor(partBuild);
  else if (k === 'tag') buildTagStrip(partBuild);
  else if (k === 'crt') buildCrt(partBuild);
  else if (k.startsWith('my-')) buildMyPart(partBuild);
  else if (k === 'gnd') buildGround(partBuild);
  const r3 = ((part.r3 % 360) + 360) % 360,
    lo: [number, number] = [1e9, 1e9],
    hi: [number, number] = [-1e9, -1e9],
    pieces = Object.values(P).filter(piece => piece.m.t.length);
  for (const q of pieces) {
    if (r3) turn(q.m, r3);
    for (let i = 0; i < q.m.v.length; i += 3) {
      lo[0] = Math.min(lo[0], q.m.v[i]);
      lo[1] = Math.min(lo[1], q.m.v[i + 1]);
      hi[0] = Math.max(hi[0], q.m.v[i]);
      hi[1] = Math.max(hi[1], q.m.v[i + 1]);
    }
  }
  for (const kk of Object.keys(pins)) pins[kk] = turnP(pins[kk], r3);
  if (tube && r3) {
    const t = (v: V3) => turnP(v, r3);
    tube = {
      zm: tube.zm,
      pinIn: Object.fromEntries(Object.entries(tube.pinIn).map(([kk, v]) => [kk, t(v)])),
      asm: tube.asm.map(q => ({
        plate: t(q.plate),
        grids: q.grids.map(t),
        cathode: t(q.cathode),
        heater: [t(q.heater[0]), t(q.heater[1])] as [V3, V3],
      })),
    };
  }
  return { pieces, pins, lo, hi, tube };
}
export const cradlePiece = (piece: (name: string, color: string) => Piece) => piece('cradle', '#8a6a44');
export const geoCache = new Map<string, Geo>();
export const geoKey = (part: CPart, circuit: Circuit, body: boolean) =>
  `${part.kind}${part.kind.startsWith('my-') ? JSON.stringify(MYK[part.kind] ?? '') : ''}|${part.kind === 'gnd' ? '' : part.value}|${part.kind === 'triode' ? (twin(part) ? 'tw' : '') : ''}|${tidy(((part.r3 % 360) + 360) % 360)}|${circuit.board}|${body ? 1 : 0}`;
export function geo(part: CPart, circuit: Circuit, body = true) {
  const k = geoKey(part, circuit, body);
  let g = geoCache.get(k);
  if (!g) {
    g = geometry(part, circuit.board, body);
    geoCache.set(k, g);
  }
  return { g, k };
}
