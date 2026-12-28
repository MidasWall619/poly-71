// The Circuit section's 3D build against a saved snapshot: one of every part kind on each kind of board, with each
// piece's name, size and a checksum of its corners. Any change in the 3D shapes shows up here.
//   built and run by npm test; add --update to rewrite the snapshot after a deliberate change
import './nodestub';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { plan, type Item } from '../src/app/circuit3d';
import { KIND, type Circuit, type CPart } from '../src/shared/circuit';

const FILE = 'test/fixtures/build3d.snapshot.json';
const values: Record<string, string> = {
  triode: '12AX7',
  pentode: 'EL84',
  tdiode: '5Y3GT',
  crt: '3BP1',
  ind: '10H 100mA',
  led: 'red',
};
const kinds = Object.keys(KIND).filter(k => !k.startsWith('my-'));
const parts: CPart[] = kinds.map((kind, i) => ({
  id: `p${i}`,
  kind,
  ref: `${KIND[kind].pre}${i}`,
  value: values[kind] ?? KIND[kind].val,
  x: (i % 8) * 12,
  y: Math.floor(i / 8) * 12,
  r: 0,
  p3: [(i % 8) * 40, Math.floor(i / 8) * 40, 0],
  r3: (i * 90) % 360,
}));
// a small inductor too: it's drawn as an axial part, not a choke
parts.push({ id: 'small', kind: 'ind', ref: 'L99', value: '10m', x: 0, y: 100, r: 0, p3: [0, 400, 0], r3: 0 });
const out: Record<string, unknown> = {};
const sum = (a: number[]) => {
  let h = 0;
  for (let i = 0; i < a.length; i++) h = (h * 31 + Math.round(a[i] * 1000)) % 1e9;
  return h;
};
for (const board of ['turret', 'pcb', 'chassis'] as const) {
  const c: Circuit = { parts, wires: [], board, follow: false, at: [0, 0, 0] };
  const items: Item[] = plan(c);
  out[board] = items.map(it => {
    const m = it.mesh();
    return {
      circ: it.circ,
      piece: it.piece,
      name: it.name,
      color: it.color,
      origin: it.origin.map(v => +v.toFixed(4)),
      verts: m.v.length / 3,
      tris: m.t.length / 3,
      sum: sum(m.v),
      tsum: sum(m.t),
    };
  });
}
const text = JSON.stringify(out, null, 1);
if (process.argv.includes('--update') || !existsSync(FILE)) {
  writeFileSync(FILE, text);
  console.log(`snapshot written: ${kinds.length} kinds on 3 boards`);
} else {
  const want = JSON.parse(readFileSync(FILE, 'utf8')),
    got = JSON.parse(text);
  let pass = 0,
    fail = 0;
  for (const b of Object.keys(want)) {
    const w = want[b] as any[],
      g = got[b] as any[];
    if (w.length !== g.length) {
      fail++;
      console.log(`FAIL ${b}: ${g.length} pieces, snapshot has ${w.length}`);
      continue;
    }
    w.forEach((x, i) => {
      const same = JSON.stringify(x) === JSON.stringify(g[i]);
      same ? pass++ : fail++;
      if (!same) console.log(`FAIL ${b} ${x.name}: shape differs from the snapshot`);
    });
  }
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
