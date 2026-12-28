// Pin tables for switches: which pins each position joins, loaded from a CSV the owner of a design supplies.
// Used for a switch whose pin names don't settle it, such as a three-pad toggle on a header. Nothing is guessed:
// a row that doesn't match the circuit is reported, and the switch stays as it was.
import { MYK, useKinds, type Circuit, type CPart, type MyKind } from './circuit';
import type { Contacts } from './importparts';

/** Splits CSV text into rows of cells (quotes, doubled quotes and commas inside quotes handled). */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(c => c.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(c => c.trim())) rows.push(row);
  return rows;
}

export interface PinTableResult {
  c: Circuit;
  /** switches that now have their table */
  applied: string[];
  /** rows or switches that could not be used, and why */
  problems: string[];
}

/**
 * Applies a pin table: CSV with the columns reference, position, pins joined (and optionally label and why). "pins
 * joined" names pins by the design's pin names or numbers, joined by "-", several pairs separated by ";" or "+";
 * an empty cell means the position joins nothing. Positions keep the order the part's value lists them in, if it
 * does, and otherwise the order of the rows.
 */
export function applyPinTable(c: Circuit, text: string, file: string): PinTableResult {
  const rows = csvRows(text),
    problems: string[] = [],
    applied: string[] = [];
  if (!rows.length) return { c, applied, problems: ['the file is empty'] };
  const head = rows[0].map(h => h.trim().toLowerCase()),
    col = (name: string) => head.findIndex(h => h.startsWith(name));
  const iRef = col('reference'),
    iPos = col('position'),
    iPins = col('pins'),
    iLabel = col('label');
  if (iRef < 0 || iPos < 0 || iPins < 0)
    return { c, applied, problems: ['the first row must name the columns reference, position and pins joined'] };
  const byRef = new Map<string, { pos: string; pins: string; label: string }[]>();
  for (const r of rows.slice(1)) {
    const ref = (r[iRef] ?? '').trim();
    if (!ref) continue;
    (byRef.get(ref) ?? byRef.set(ref, []).get(ref)!).push({
      pos: (r[iPos] ?? '').trim(),
      pins: (r[iPins] ?? '').trim(),
      label: iLabel >= 0 ? (r[iLabel] ?? '').trim() : '',
    });
  }
  const kinds: Record<string, MyKind> = { ...(c.kinds ?? {}) },
    parts = c.parts.map(p => ({ ...p }));
  for (const [ref, list] of byRef) {
    const targets = parts.filter(p => p.ref === ref && p.kind !== 'gnd');
    if (!targets.length) {
      problems.push(`${ref}: not in this circuit`);
      continue;
    }
    for (const part of targets) {
      const my = MYK[part.kind];
      if (!my) {
        problems.push(`${ref}: a built-in ${part.kind}, which has its own positions`);
        continue;
      }
      // pin names the design gives, and the pin numbers themselves
      const byName = new Map<string, string>();
      for (const pin of my.pins) {
        byName.set(pin.toLowerCase(), pin);
        const fn = my.labels?.[pin];
        if (fn) byName.set(fn.toLowerCase(), pin);
      }
      const bad: string[] = [],
        closed: [string, string][][] = [];
      for (const row of list) {
        const pairs: [string, string][] = [];
        for (const pair of row.pins.split(/[;+]/).map(s => s.trim()).filter(Boolean)) {
          const ends = pair.split(/\s*-\s*/);
          const a = byName.get(ends[0]?.toLowerCase() ?? ''),
            b = byName.get(ends[1]?.toLowerCase() ?? '');
          if (ends.length !== 2 || !a || !b) bad.push(`"${pair}" in position ${row.pos}`);
          else pairs.push([a, b]);
        }
        closed.push(pairs);
      }
      if (bad.length) {
        problems.push(`${ref}: no pins named ${bad.join(', ')} (its pins are ${my.pins.map(p => my.labels?.[p] ?? p).join(', ')})`);
        continue;
      }
      // keep the order the value lists the positions in ("TUBE A OSCILLATOR: 1, 2"), when it names them all
      const names = list.map(r => r.pos),
        listed = part.value.includes(':')
          ? part.value
              .slice(part.value.indexOf(':') + 1)
              .split(',')
              .map(s => s.trim())
          : [],
        order =
          listed.length === names.length && listed.every(n => names.includes(n))
            ? listed.map(n => names.indexOf(n))
            : names.map((_, i) => i);
      const labels = [...new Set(list.map(r => r.label).filter(Boolean))];
      const contacts: Contacts = {
        positions: order.map(i => names[i]),
        closed: order.map(i => closed[i]),
        from: `the pin table in ${file}${labels.length ? ` (labelled ${labels.join(', ')})` : ''}`,
        ...(labels.length ? { label: labels.join(', ') } : {}),
      };
      // a kind of its own for switches that have a table, so others of the same symbol stay as they were
      const id = part.kind.endsWith('-table') ? part.kind : `${part.kind}-table`;
      kinds[id] ??= {
        ...my,
        acts: 'msw',
        imported: 'model',
        note: `A switch from the imported design. Which pins each position joins comes from a pin table that was loaded.`,
      };
      part.kind = id;
      part.contacts = contacts;
      part.knob ??= 0;
      applied.push(ref);
    }
  }
  useKinds(kinds);
  return { c: { ...c, parts: parts as CPart[], kinds }, applied: [...new Set(applied)], problems };
}

/** What a part-number table did: how many parts took a part number, and any rows that could not be used. */
export interface PartNumberResult {
  c: Circuit;
  /** parts given a part number */
  set: number;
  /** rows that named a value no part has */
  unmatched: string[];
  problems: string[];
}
/**
 * Applies a part-number table: CSV with the columns value and part number (and optionally symbol). Every part whose
 * value is exactly that value (and drawn with that symbol, if given) takes that part number, which the library is
 * then looked up by. The design's own value is kept.
 */
export function applyPartNumbers(c: Circuit, text: string): PartNumberResult {
  const rows = csvRows(text),
    unmatched: string[] = [];
  if (!rows.length) return { c, set: 0, unmatched, problems: ['the file is empty'] };
  const head = rows[0].map(h => h.trim().toLowerCase()),
    iVal = head.findIndex(h => h === 'value'),
    iPn = head.findIndex(h => h === 'part number' || h === 'mpn'),
    iSym = head.findIndex(h => h === 'symbol');
  if (iVal < 0 || iPn < 0) return { c, set: 0, unmatched, problems: ['the first row must name the columns value and part number'] };
  const map = new Map<string, string>();
  for (const r of rows.slice(1)) {
    const v = (r[iVal] ?? '').trim(),
      pn = (r[iPn] ?? '').trim();
    if (!v || !pn) continue;
    map.set(`${v}\u0000${iSym >= 0 ? (r[iSym] ?? '').trim() : ''}`, pn);
  }
  let set = 0;
  const used = new Set<string>();
  const parts = c.parts.map(p => {
    const k = [`${p.value.trim()}\u0000${p.sym ?? ''}`, `${p.value.trim()}\u0000`].find(x => map.has(x));
    if (!k) return p;
    used.add(k);
    const pn = map.get(k)!;
    if (pn === p.mpn) return p;
    set++;
    return { ...p, mpn: pn };
  });
  for (const k of map.keys()) if (!used.has(k)) unmatched.push(k.split('\u0000')[0]);
  return { c: { ...c, parts }, set, unmatched, problems: [] };
}

/** What a memory-image table did. */
export interface MemoryResult {
  c: Circuit;
  /** chips given their contents */
  set: string[];
  problems: string[];
}
/**
 * Puts memory images into the circuit's ROM and EEPROM chips: a table with the columns chip (the reference) and image
 * file, and optionally sha256 (the file is checked against it) and file offset range ("0000 to 1FFF hex", the part of
 * the file the chip holds); and the image files themselves. A chip's contents are kept with the part (as base64).
 */
export function applyMemoryImages(c: Circuit, table: string, files: { name: string; bytes: Uint8Array; sha256?: string }[]): MemoryResult {
  const rows = csvRows(table),
    set: string[] = [],
    problems: string[] = [];
  if (!rows.length) return { c, set, problems: ['the table is empty'] };
  const head = rows[0].map(h => h.trim().toLowerCase()),
    col = (re: RegExp) => head.findIndex(h => re.test(h));
  const iChip = col(/^(chip|reference)$/),
    iFile = col(/^(image )?file$/),
    iSha = col(/^sha256$/),
    iRange = col(/offset range|^range$/);
  if (iChip < 0 || iFile < 0) return { c, set, problems: ['the first row must name the columns chip and image file'] };
  const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
  const want = new Map<string, Uint8Array>();
  for (const r of rows.slice(1)) {
    const chip = (r[iChip] ?? '').trim(),
      name = (r[iFile] ?? '').trim();
    if (!chip || !name || !c.parts.some(p => p.ref === chip)) continue;
    const f = byName.get(name.toLowerCase());
    if (!f) {
      problems.push(`${chip}: ${name} wasn't among the files loaded`);
      continue;
    }
    const sha = iSha >= 0 ? (r[iSha] ?? '').trim().toLowerCase() : '';
    if (sha && f.sha256 && sha !== f.sha256) {
      problems.push(`${chip}: ${name} isn't the file the table names (its checksum differs); not used`);
      continue;
    }
    let bytes = f.bytes;
    const m = iRange >= 0 ? /([0-9a-f]+)\s*to\s*([0-9a-f]+)/i.exec(r[iRange] ?? '') : null;
    if (m) bytes = bytes.slice(parseInt(m[1], 16), parseInt(m[2], 16) + 1);
    want.set(chip, bytes);
  }
  const b64 = (u: Uint8Array) => {
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const parts = c.parts.map(p => {
    const bytes = want.get(p.ref);
    if (!bytes) return p;
    set.push(p.ref);
    return { ...p, data: { ...(p.data ?? {}), image: { v: 'base64:' + b64(bytes), src: 'memory image loaded with its table' } } };
  });
  return { c: { ...c, parts }, set, problems };
}

/**
 * Sets parts' values from a table: the columns reference (one, or several separated by commas) and value (or
 * "value to simulate now"), as for parts whose value is chosen at build time (marked SELECT). "not fitted" leaves
 * the part out of the simulation. The value the design gave is kept in the part's notes.
 */
export function applyPartValues(c: Circuit, text: string): { c: Circuit; set: string[]; problems: string[] } {
  const rows = csvRows(text),
    set: string[] = [],
    problems: string[] = [];
  if (!rows.length) return { c, set, problems: ['the table is empty'] };
  const head = rows[0].map(h => h.trim().toLowerCase()),
    iRef = head.findIndex(h => h === 'reference'),
    iVal = head.findIndex(h => h === 'value' || h.startsWith('value to simulate'));
  if (iRef < 0 || iVal < 0) return { c, set, problems: ['the first row must name the columns reference and value'] };
  const want = new Map<string, string>();
  for (const r of rows.slice(1))
    for (const ref of (r[iRef] ?? '').split(/[,;\s]+/).filter(Boolean)) {
      const v = (r[iVal] ?? '').trim();
      if (v) want.set(ref, v);
    }
  const parts = c.parts.map(p => {
    const v = want.get(p.ref);
    if (v === undefined) return p;
    set.push(p.ref);
    return { ...p, value: v };
  });
  for (const ref of want.keys()) if (!c.parts.some(p => p.ref === ref)) problems.push(`${ref} isn't in this circuit`);
  return { c: { ...c, parts }, set, problems };
}
