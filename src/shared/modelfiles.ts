// Maker model files (SPICE .lib, .mod and the like) filed into the part library. Makers' licences mostly don't allow
// passing their models on, so FurForm ships none: the person downloads them and loads them here, optionally with a
// links table (part, model name inside, file, and the file's sha256) that says which model in which file is which
// part. Without a table each file is filed under its own name ("2N3904.LIB" as 2N3904).
import type { Library } from './partdata';
import { csvRows } from './pintables';

export interface ModelFile {
  name: string;
  text: string;
  /** the file's sha256, hex, if the caller worked it out */
  sha256?: string;
}
export interface ModelLink {
  part: string;
  model: string;
  file: string;
  sha256?: string;
}
export interface ModelLoad {
  lib: Library;
  /** "PART: what was filed" */
  filed: string[];
  /** what couldn't be used, and why */
  problems: string[];
}

/** Reads a links table: columns part, model name (inside), file, and optionally sha256. */
export function readModelLinks(text: string): ModelLink[] {
  const rows = csvRows(text);
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase()),
    col = (re: RegExp) => head.findIndex(h => re.test(h));
  const iP = col(/^part$/),
    iM = col(/^model/),
    iF = col(/^file$/),
    iS = col(/sha256/);
  if (iP < 0 || iM < 0 || iF < 0) return [];
  return rows
    .slice(1)
    .map(r => ({
      part: (r[iP] ?? '').trim(),
      // "LM2903B (see file)", "d1n5340b (subcircuit)", "LM13700/NS": the name is the first word
      model: (r[iM] ?? '').trim().split(/\s+/)[0],
      file: (r[iF] ?? '').trim(),
      ...(iS >= 0 && (r[iS] ?? '').trim() ? { sha256: (r[iS] ?? '').trim().toLowerCase() } : {}),
    }))
    .filter(l => l.part && l.model && l.file);
}

/** The lines of a SPICE file with continuation lines joined and comments dropped. */
function joined(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.replace(/;.*$/, '');
    if (/^\s*\*/.test(l) || !l.trim()) continue;
    if (/^\s*\+/.test(l) && out.length) out[out.length - 1] += ' ' + l.replace(/^\s*\+/, '');
    else out.push(l);
  }
  return out;
}
interface Block {
  name: string;
  lines: string[];
}
function blocks(text: string): { subs: Map<string, Block>; models: Map<string, string> } {
  const subs = new Map<string, Block>(),
    models = new Map<string, string>();
  let cur: Block | null = null;
  for (const l of joined(text)) {
    const s = /^\s*\.subckt\s+(\S+)/i.exec(l);
    if (s) {
      cur = { name: s[1], lines: [l] };
      continue;
    }
    if (cur) {
      cur.lines.push(l);
      if (/^\s*\.ends\b/i.test(l)) {
        subs.set(cur.name.toLowerCase(), cur);
        cur = null;
      }
      continue;
    }
    const m = /^\s*\.model\s+(\S+)/i.exec(l);
    if (m) models.set(m[1].toLowerCase(), l);
  }
  return { subs, models };
}
/** The named model's text: a .model card, or a subcircuit with every subcircuit and .model card it uses. */
export function extractModel(text: string, name: string): { text: string; type: string } | null {
  const { subs, models } = blocks(text),
    key = name.toLowerCase();
  const card = models.get(key);
  if (card) return { text: card + '\n', type: (/^\s*\.model\s+\S+\s+([a-z]+)/i.exec(card)?.[1] ?? '').toLowerCase() };
  const top = subs.get(key);
  if (!top) return null;
  const want: Block[] = [],
    seen = new Set<string>(),
    cards = new Set<string>();
  const walk = (b: Block) => {
    if (seen.has(b.name.toLowerCase())) return;
    seen.add(b.name.toLowerCase());
    want.push(b);
    for (const l of b.lines.slice(1)) {
      // models used inside (and inner .model cards stay in the block)
      for (const t of l.trim().split(/\s+/).slice(1)) {
        const c = models.get(t.toLowerCase());
        if (c) cards.add(c);
      }
      const x = /^\s*x\S*\s+(.*)$/i.exec(l);
      if (x) {
        const callee = x[1]
          .replace(/\bparams:.*$/i, '')
          .trim()
          .split(/\s+/)
          .filter(t => !t.includes('='))
          .pop();
        const sb = callee && subs.get(callee.toLowerCase());
        if (sb) walk(sb);
      }
    }
  };
  walk(top);
  return { text: [...want.map(b => b.lines.join('\n')), ...cards].join('\n') + '\n', type: 'subckt' };
}

/** The library kind a model files under: by its .model type, or for a subcircuit by the part number. */
function kindOf(type: string, part: string): string | null {
  if (type === 'd') return 'diode';
  if (type === 'npn' || type === 'pnp') return 'bjt';
  if (type === 'nmos' || type === 'pmos' || type === 'vdmos') return 'mos';
  if (type === 'njf' || type === 'pjf') return 'jfet';
  if (type !== 'subckt') return null;
  const p = part.toUpperCase();
  if (/^(1N\d|BAT|SB\d|UF\d|1\.5KE|P6KE|BZX|BZT)/.test(p)) return 'diode';
  if (/^LM13700|^LM13600/.test(p)) return 'ota';
  if (/^IRF|^IRL|^BS[S1]\d|^2N7\d{3}/.test(p)) return 'mos';
  return null;
}

/** Files the models of the given files into a library: by the links table if given, else each file by its name. */
export function modelLibrary(files: ModelFile[], links: ModelLink[] = []): ModelLoad {
  const lib: Library = {},
    filed: string[] = [],
    problems: string[] = [],
    byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
  const file = (part: string, f: ModelFile, name: string | null, sha?: string) => {
    let m: { text: string; type: string } | null = null;
    if (name) m = extractModel(f.text, name);
    else {
      // no table: the file's only (or first) model
      const { subs, models } = blocks(f.text);
      const first = [...subs.keys()][0] ?? [...models.keys()][0];
      if (first) m = extractModel(f.text, first);
    }
    if (!m) return problems.push(`${part}: ${f.name} has no ${name ? `model "${name}"` : 'model'} in it`);
    const kind = kindOf(m.type, part);
    if (!kind) return problems.push(`${part}: FurForm builds this part from its data-sheet values, so its model in ${f.name} isn't used`);
    if (sha && f.sha256 && sha !== f.sha256) problems.push(`${part}: ${f.name} isn't the file the table names (its checksum differs); used anyway, check it`);
    const checked = sha && f.sha256 === sha ? ', checked against the table checksum' : '';
    lib[`${kind}|${part.toUpperCase()}`] = { model: { v: m.text, src: `maker model: ${f.name}${name ? `, model ${name}` : ''}${checked}` } };
    filed.push(`${part}: ${kind} model from ${f.name}`);
  };
  if (links.length) {
    for (const l of links) {
      const f = byName.get(l.file.toLowerCase());
      if (f) file(l.part, f, l.model, l.sha256);
    }
    const named = new Set(links.map(l => l.file.toLowerCase()));
    for (const f of files) if (!named.has(f.name.toLowerCase())) problems.push(`${f.name}: the links table doesn't name this file`);
  } else for (const f of files) file(f.name.replace(/\.[^.]+$/, ''), f, null);
  return { lib, filed, problems };
}

/** A file's sha256 as hex (browser and Node both have WebCrypto). */
export async function sha256(data: ArrayBuffer | string): Promise<string> {
  const d = await globalThis.crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
