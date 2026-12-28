// Tubes in the 3D build: which catalogue entry a part's value is, whether it's one section of a twin, which socket it
// plugs into, and which socket pin each electrode is on.
import type { CPart } from '../servicemanual';
import { isTwin, tubePin } from '../../shared/circuit';
import { RAW } from '../tubedata';

// ---------- the tube catalogue, for twin sections and socket types ----------
export interface TInfo {
  name: string;
  st: string;
  job: string;
  base: string;
}
export let cat: Map<string, TInfo> | null = null;
export const norm = (s: string) => s.toUpperCase().replace(/[\s\-–]/g, '');
/** A tube type's catalogue entry (structure, base, heater), or undefined if it isn't in the catalogue. */

export function tubeInfo(v: string): TInfo | undefined {
  if (!cat) {
    cat = new Map();
    for (const l of RAW.split('\n')) {
      const f = l.split('|');
      if (f.length < 6) continue;
      const t = { name: f[0].trim(), st: f[2].trim(), job: f[3].trim(), base: f[5].trim() };
      for (const n of [f[0], ...f[1].split(',')]) if (n.trim() && !cat.has(norm(n))) cat.set(norm(n), t);
    }
  }
  return cat.get(norm(v));
}
/** Catalogue tube types that fit a schematic kind (triode, pentode or diode), for the value box's suggestions. */

export const tubeNames = (kind: string) => {
  tubeInfo('');
  const ok = kind === 'triode' ? /^(T|TT|NUV|DT|DDT)$/ : kind === 'pentode' ? /^(P|BT|TP|DDP)$/ : /^(D|DD)$/;
  return [
    ...new Set(
      [...cat!.values()].filter(t => ok.test(t.st) && (kind !== 'tdiode' || t.job === 'rect')).map(t => t.name),
    ),
  ].sort();
};
/** True when a triode part is one section of a twin tube, so two parts with one reference share a bulb. */

export const twin = (part: CPart) =>
  part.kind === 'triode' && (tubeInfo(part.value)?.st === 'TT' || (!tubeInfo(part.value) && isTwin(part.value)));
/** Which socket a tube part needs, from the catalogue or, failing that, its type number. */

export const baseOf = (part: CPart): 'noval' | 'octal' | 'b7' | 'ux4' => {
  const b = tubeInfo(part.value)?.base ?? '',
    v = norm(part.value);
  if (/4-pin|UX4|5-pin|UX5/i.test(b) || (!b && /^(2A3|300B|45|80|5Z3|50|10Y)$/.test(v))) return 'ux4';
  if (/miniature|7-pin|B7G/i.test(b)) return 'b7';
  return octal(part) ? 'octal' : 'noval';
};
export const octal = (part: CPart) => {
  const b = tubeInfo(part.value)?.base ?? '';
  return (
    /octal|loctal/i.test(b) ||
    (!b && /^(6S[NL]7|EL34|6CA7|6L6|5881|6V6|KT|6550|5AR4|GZ34|5U4|5Y3)/i.test(norm(part.value)))
  );
};
/** Which socket pin each schematic pin lands on. */

export function sockPin(part: CPart, pin: string): number {
  const b = baseOf(part),
    v = norm(part.value);
  if (b === 'ux4') return (part.kind === 'tdiode' ? { a: 2, k: 1 } : ({ a: 2, g: 3, k: 1, g1: 3 } as any))[pin] ?? 1;
  if (b === 'b7') {
    if (part.kind === 'triode') return ({ a: 1, g: 6, k: 7 } as any)[pin];
    if (/^(6AQ5|6005|6095|EL90|6P1P)/.test(v)) return ({ a: 5, g2: 6, g1: 1, k: 2 } as any)[pin];
    return ({ a: 5, g2: 6, g1: 1, k: 7, g: 1 } as any)[pin];
  }
  if (part.kind === 'tdiode') return ({ a: 4, k: 8 } as any)[pin] as number;
  if (part.kind === 'pentode') return tubePin('pentode', part.value, part.unit, pin);
  return b === 'octal' ? tubePin('triode', '6SN7', part.unit, pin) : tubePin('triode', '12AX7', part.unit, pin);
}
