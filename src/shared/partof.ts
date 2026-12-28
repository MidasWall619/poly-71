// Running part of a design alone (prompt R2.2): one sheet, a list of parts, or the parts on a group of nets. Every net
// where the kept parts meet the rest is an edge. An edge is held by a fixed source the caller gives (a voltage, or any
// SPICE source such as "PWL(0 0 20m 0 20.01m 2.43)"), and the result lists the edge and every part it stands in for.
import { nets, KIND, type Circuit, type CPart, type CWire, type End } from './circuit';

export interface Pick {
  /** keep the parts drawn on these sheets (whole names, as the design gives them) */
  sheets?: string[];
  /** keep these parts by reference ("R4004", or "U4001" for every unit of it) */
  refs?: string[];
  /** keep every part with a pin on one of these nets */
  nets?: string[];
  /** a kept part simulated from SPICE text instead of its own model: its pins become the deck's ports in pin order */
  swap?: Record<string, { text: string; ports: string[]; pins: string[] }>;
}
export interface Edge {
  /** the net's name, or N<n> if the design gives none */
  net: string;
  /** what holds it: a SPICE source ("250", "PWL(…)"), or null when nothing was given for it: then the parts left out
   *  are simply not there, as if cut off the board */
  held: string | null;
  /** the parts left out that touch it */
  replaces: string[];
}
export interface PartOf {
  c: Circuit;
  edge: Edge[];
  /** every part left out, by reference */
  left: string[];
  /** kept parts swapped for SPICE text */
  swapped: string[];
  problems: string[];
}

const refOf = (p: CPart) => p.ref + (p.unit ?? '');

/** The name of each net of a circuit, keyed by its root in nets(): from the wires' names, else GND, else N1, N2… */
export function netNameMap(c: Circuit, n = nets(c)): Map<string, string> {
  const names = new Map<string, string>(),
    g = n.get('GND');
  if (g) names.set(g, 'GND');
  for (const w of c.wires) {
    const r = n.get(`${w.a.part}.${w.a.pin}`);
    if (r && w.net && !names.has(r)) names.set(r, w.net);
  }
  let i = 1;
  for (const r of new Set(n.values())) if (!names.has(r)) names.set(r, `N${i++}`);
  return names;
}

/** Cuts a part of a design out to run alone; `hold` gives the source for each edge net by name. */
export function partOf(c: Circuit, pick: Pick, hold: Record<string, string> = {}): PartOf {
  const n = nets(c),
    names = netNameMap(c, n),
    g = n.get('GND'),
    problems: string[] = [];
  const pinsOf = (p: CPart) => Object.keys(KIND[p.kind]?.pins ?? {}),
    rootOf = (p: CPart, pin: string) => n.get(`${p.id}.${pin}`)!,
    pickNets = new Set(pick.nets ?? []),
    refs = new Set(pick.refs ?? []),
    sheets = new Set(pick.sheets ?? []);
  const kept = new Set<string>();
  for (const p of c.parts) {
    if (p.kind === 'gnd') continue;
    if (refs.has(p.ref) || refs.has(refOf(p)) || (p.sheet && sheets.has(p.sheet)) || pinsOf(p).some(pin => pickNets.has(names.get(rootOf(p, pin)) ?? ''))) kept.add(p.id);
  }
  for (const r of refs) if (!c.parts.some(p => p.ref === r || refOf(p) === r)) problems.push(`${r} isn't in this design`);
  for (const s of sheets) if (!c.parts.some(p => p.sheet === s)) problems.push(`no part is drawn on a sheet called "${s}"`);
  for (const x of pickNets) if (![...names.values()].includes(x)) problems.push(`no net is called ${x}`);
  // nets of kept parts, and which left-out parts touch each
  const keptRoots = new Set<string>(),
    others = new Map<string, Set<string>>();
  for (const p of c.parts) {
    if (p.kind === 'gnd') continue;
    for (const pin of pinsOf(p)) {
      const r = rootOf(p, pin);
      if (kept.has(p.id)) keptRoots.add(r);
      else (others.get(r) ?? others.set(r, new Set()).get(r)!).add(refOf(p));
    }
  }
  const edgeRoots = [...keptRoots].filter(r => r !== g && (others.has(r) || names.get(r)! in hold));
  for (const x of Object.keys(hold)) if (![...keptRoots].some(r => names.get(r) === x)) problems.push(`${x} is held but no kept part touches it`);
  // the new circuit: kept parts, the wires between them, ground symbols on kept nets, one source per held edge
  const wiredToKept = new Set<string>();
  for (const w of c.wires) {
    if (kept.has(w.a.part)) wiredToKept.add(w.b.part);
    if (kept.has(w.b.part)) wiredToKept.add(w.a.part);
  }
  const parts: CPart[] = c.parts.filter(p => kept.has(p.id) || (p.kind === 'gnd' && wiredToKept.has(p.id)));
  const ids = new Set(parts.map(p => p.id)),
    wires: CWire[] = c.wires.filter(w => ids.has(w.a.part) && ids.has(w.b.part));
  const kinds: NonNullable<Circuit['kinds']> = { ...(c.kinds ?? {}) },
    edge: Edge[] = [],
    swapped: string[] = [];
  // a net of kept parts that only met through a left-out part's wire chain stays one net: join its kept pins again
  const byRoot = new Map<string, End[]>();
  for (const p of parts) for (const pin of pinsOf(p)) (byRoot.get(rootOf(p, pin)) ?? byRoot.set(rootOf(p, pin), []).get(rootOf(p, pin))!).push({ part: p.id, pin });
  const within = nets({ ...c, parts, wires });
  for (const [r, ends] of byRoot)
    for (let i = 1; i < ends.length; i++)
      if (within.get(`${ends[0].part}.${ends[0].pin}`) !== within.get(`${ends[i].part}.${ends[i].pin}`)) {
        wires.push({ id: `rejoin-${r}-${i}`, a: ends[0], b: ends[i], ...(names.get(r) ? { net: names.get(r) } : {}) });
      }
  let k = 0;
  for (const r of edgeRoots) {
    const name = names.get(r)!,
      held = hold[name] ?? null,
      anchor = byRoot.get(r)?.[0];
    edge.push({ net: name, held, replaces: [...(others.get(r) ?? [])].sort() });
    if (held === null || !anchor) continue;
    const kind = `my-edge${k++}`,
      text = `V1 e 0 ${held}\n`;
    kinds[kind] = { name: `Edge source ${name}`, pre: 'VE', val: held, pins: ['e'], acts: 'spice', shape: 'box', size: [4, 4, 4], color: '#c33', spice: { text, ports: ['e'], from: `edge of the part run alone: ${name}` } } as never;
    const id = `edge-${k}`;
    parts.push({ id, kind, ref: `VE${k}`, value: held, x: 0, y: 0, r: 0, p3: [0, 0, 0], r3: 0 } as CPart);
    wires.push({ id: `edge-w-${k}`, a: anchor, b: { part: id, pin: 'e' }, net: name });
  }
  // kept parts simulated from SPICE text instead
  for (const [ref, sw] of Object.entries(pick.swap ?? {})) {
    const i = parts.findIndex(p => refOf(p) === ref || p.ref === ref);
    if (i < 0) {
      problems.push(`${ref} is to be swapped but isn't kept`);
      continue;
    }
    const old = parts[i],
      kind = `my-swap${swapped.length}`;
    kinds[kind] = { name: `${ref} as SPICE text`, pre: 'X', val: '', pins: sw.ports, acts: 'spice', shape: 'box', size: [5, 5, 5], color: '#888', spice: { text: sw.text, ports: sw.ports, from: `${ref} swapped for SPICE text` } } as never;
    const pmap = new Map(sw.pins.map((pin, j) => [pin, sw.ports[j]]));
    parts[i] = { ...old, kind, data: undefined, pinNo: undefined } as CPart;
    for (const w of wires)
      for (const end of [w.a, w.b])
        if (end.part === old.id) {
          const to = pmap.get(end.pin);
          if (to) end.pin = to;
          else problems.push(`${ref}: its pin ${end.pin} has no port in the SPICE text, so it is left open`);
        }
    swapped.push(ref);
  }
  const left = c.parts.filter(p => p.kind !== 'gnd' && !kept.has(p.id)).map(refOf);
  return { c: { ...c, parts, wires: wires.map(w => ({ ...w, a: { ...w.a }, b: { ...w.b } })), kinds }, edge, left, swapped, problems };
}

/** The edge and what was replaced, in words, for every result of a part run alone. */
export function partOfReport(r: PartOf): string[] {
  const lines = [`Run alone: ${r.c.parts.filter(p => p.kind !== 'gnd' && !/^my-edge/.test(p.kind)).length} parts kept, ${r.left.length} left out.`];
  for (const e of r.edge)
    lines.push(`Edge ${e.net}: ${e.held === null ? 'left open: the parts it met are simply not there' : `held by a fixed source, ${e.held}`}${e.replaces.length ? `, in place of ${e.replaces.length > 6 ? `${e.replaces.slice(0, 6).join(', ')} and ${e.replaces.length - 6} more` : e.replaces.join(', ')}` : ''}.`);
  for (const s of r.swapped) lines.push(`${s} is simulated from SPICE text given for this run, not from its own model.`);
  return lines;
}

/**
 * An averaged supply for long runs (R2.4): the parts drawn on the supply's sheets are left out, and every rail where
 * they meet the rest is held at the mean it settled to in a run of the whole circuit (`means`, by net name; a rail
 * with no mean is left open), rising from zero over `rise` seconds. What this leaves out is said in `label`: the switching ripple, and how the supply's
 * voltages move with load and with time.
 */
export function averagedSupply(c: Circuit, sheets: string[], means: Record<string, number>, rise = 1e-3): PartOf & { label: string } {
  const on = new Set(sheets),
    keep = c.parts.filter(p => p.kind !== 'gnd' && !(p.sheet && on.has(p.sheet))).map(p => p.ref + (p.unit ?? '')),
    names = netNameMap(c),
    hold: Record<string, string> = {};
  const byLower = new Map([...names.values()].map(x => [x.toLowerCase(), x]));
  for (const [k, v] of Object.entries(means)) {
    const name = byLower.get(k.toLowerCase());
    // from zero to the mean over `rise`, as a supply switched on comes up (a rail there at once, with every
    // capacitor empty, drew currents Newton couldn't follow)
    if (name) hold[name] = rise > 0 ? `PWL(0 0 ${rise} ${v})` : String(v);
  }
  const r = partOf(c, { refs: keep }, hold);
  // a rail with no mean is only a problem if something on it was left out that drove it
  return {
    ...r,
    label: `Averaged supply: ${Object.entries(means).map(([k, v]) => `${k} ${v.toFixed(3)} V`).join(', ')}, the means a run of the whole circuit settled to${rise > 0 ? `, each rising from zero over ${rise * 1e3} ms` : ''}. Not simulated: the switching ripple, and how these move with load and with time.`,
  };
}
