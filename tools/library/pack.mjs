// Squeezes the kits from fetch.py into the files Cub ships: 16-bit positions, meshopt streams, gzip.
// node tools/library/pack.mjs <work folder>
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { MeshoptEncoder as E } from 'meshoptimizer';
import { MeshoptDecoder as D } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import Module from 'manifold-3d';
await E.ready;
await D.ready;
const W = await Module();
W.setup();
const src = process.argv[2],
  out = 'public/library';
fs.mkdirSync(out + '/licences', { recursive: true });
const FIX = {
  BACKSECTION: 'Back section',
  BOTTOMSECTION: 'Bottom section',
  'VISOR HOLLOW': 'Visor',
  'VISOR HOLLOW BOT': 'Visor, lower half',
  'VISOR HOLLOW TOP': 'Visor, upper half',
  'VISOR MOLD': 'Visor mould',
  'Visor mold': 'Visor mould',
  'Button 7x [a]': 'Button (print 7)',
  'Remote box 1x': 'Box',
  'Remote lid 1x': 'Lid',
  'Remote switch 1x [a]': 'Switch',
  'Synthpass r 1 shell btm': 'Shell, bottom',
  'Synthpass r 1 shell top': 'Shell, top',
  'Acom Pin': 'Pin',
  'Visor matrix for vacuum Forming': 'Visor mould for vacuum forming',
  'Visor board for led': 'Visor LED board',
  'Coela Proto Public MAX7219 Full Model': 'Whole head, assembled',
  'Epsilon Full': 'Whole head, assembled',
  'Test Battery Holder 3': 'Battery holder',
  'Upper 2': 'Upper, right',
  'Upper 1': 'Upper, left',
  'MAX Face': 'MAX7219 face',
};
const tidy = s => {
  s = FIX[s] ?? s;
  s = s
    .replace(/^FOC Ears /, '')
    .replace(
      /capfor (\d)xmatrix (left|right)/,
      (_, n, d) => `cap, ${{ 1: 'one', 2: 'two', 4: 'four' }[n]} matrix, ${d}`,
    )
    .replace(/^B 0x Cat |^B0x ?Cat /, 'Box Cat ')
    .replace(/Dis?plays?$/, 'display')
    .replace(/\bBot\b/g, 'bottom')
    .replace(/\bL$/, 'left')
    .replace(/\bR$/, 'right')
    .replace(/ 1$/, ' A')
    .replace(/ 2$/, ' B');
  const keep = /^(HUB75|MAX7219|WS35|KSWS35|P3|LED|DC|V\d|USB|PCB|TPU|C|A|B)$/;
  s = s
    .split(' ')
    .map((w, i) => (keep.test(w) ? w : i ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
  return s
    .replace(/\bpcb\b/gi, 'board')
    .replace(/\btpu\b/i, 'TPU')
    .replace(/\btype C\b/i, 'type C');
};
const order = [
  'feline-head',
  'skull-cat',
  'sigma',
  'epsilon',
  'delta',
  'beta',
  'wolfy',
  'p3-proto',
  'panel-proto',
  'body-armor',
  'claw',
  'foc-ears',
  'cylinder-fan',
  'usbc-fan',
  'paw-remote',
  'boop',
  'con-badge',
];
const index = [];
for (const id of order) {
  if (!fs.existsSync(`${src}/${id}.json`)) {
    console.log('missing', id);
    continue;
  }
  const k = JSON.parse(fs.readFileSync(`${src}/${id}.json`)),
    raw = fs.readFileSync(`${src}/${id}.raw`);
  let o = 0;
  const bits = [],
    parts = [];
  let at = 0,
    lost = 0;
  for (const p of k.parts) {
    const nv = p.nv,
      v = new Float32Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + nv * 12));
    o += nv * 12;
    let t = new Uint32Array(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + p.tris * 12));
    o += p.tris * 12;
    const lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (let i = 0; i < v.length; i++) {
      const c = i % 3;
      if (v[i] < lo[c]) lo[c] = v[i];
      if (v[i] > hi[c]) hi[c] = v[i];
    }
    const step = Math.max(...hi.map((h, i) => h - lo[i])) / 65535;
    const [map, n] = E.reorderMesh(t, true, true),
      q = new Uint16Array(n * 4);
    for (let i = 0; i < nv; i++) {
      const m = map[i];
      if (m === 0xffffffff) continue;
      for (let c = 0; c < 3; c++) q[m * 4 + c] = Math.round((v[i * 3 + c] - lo[c]) / step);
    }
    const a = E.encodeVertexBuffer(new Uint8Array(q.buffer), n, 8),
      b = E.encodeIndexBuffer(new Uint8Array(t.buffer), t.length, 4);
    // read it back exactly as the app will, and make sure it's still a proper solid
    const q2 = new Uint16Array(n * 4),
      t2 = new Uint32Array(t.length);
    D.decodeVertexBuffer(new Uint8Array(q2.buffer), n, 8, a);
    D.decodeIndexBuffer(new Uint8Array(t2.buffer), t.length, 4, b);
    const w = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) w[i * 3 + c] = lo[c] + q2[i * 4 + c] * step;
    let ok = false;
    try {
      const m = new W.Manifold(new W.Mesh({ numProp: 3, vertProperties: w, triVerts: t2 }));
      ok = m.status() === 'NoError' && !m.isEmpty();
      m.delete();
    } catch {
      /* not closed */
    }
    if (p.closed && !ok) lost++;
    parts.push({
      n: tidy(p.n),
      ...(k.parts.length > 12 && !/^(STLs|modeling|3d_models)$/.test(p.g) ? { g: p.g } : {}),
      t: p.tris,
      of: p.from_,
      s: p.size,
      ok: ok ? 1 : 0,
      nv: n,
      lo: lo.map(x => +x.toFixed(4)),
      k: step,
      a: [at, a.length],
      b: [at + a.length, b.length],
    });
    bits.push(a, b);
    at += a.length + b.length;
  }
  const body = zlib.gzipSync(Buffer.concat(bits.map(x => Buffer.from(x.buffer, x.byteOffset, x.byteLength))), {
    level: 9,
  });
  fs.writeFileSync(`${out}/${id}.bin`, body);
  index.push({ id, cat: k.cat, t: k.t, by: k.by, lic: k.lic, url: k.url, about: k.about, bytes: body.length, parts });
  console.log(
    id.padEnd(13),
    String(parts.length).padStart(3),
    'parts',
    (parts.reduce((a, p) => a + p.t, 0) / 1e3).toFixed(0).padStart(6),
    'k triangles',
    (body.length / 1e6).toFixed(2),
    'MB',
    parts
      .filter(p => !p.ok)
      .map(p => 'OPEN ' + p.n)
      .join(', '),
    lost ? lost + ' LOST' : '',
  );
}
const LIC = {
  'GPL-3.0': 'GPL-3.0.txt',
  'AGPL-3.0': 'AGPL-3.0.txt',
  'CC BY 4.0': 'CC-BY-4.0.txt',
  'CC BY-SA 4.0': 'CC-BY-SA-4.0.txt',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-NC': 'https://creativecommons.org/licenses/by-nc/4.0/',
};
for (const k of index) k.licAt = LIC[k.lic] || k.id + '.txt';
index.push({
  id: 'wiring',
  cat: 'Cooling and tech',
  t: 'LED eyes and fan wiring',
  by: 'kytulendu',
  lic: 'CC0',
  licAt: 'https://creativecommons.org/publicdomain/zero/1.0/',
  url: 'https://github.com/kytulendu/openfur',
  about:
    'Two ready-drawn circuits: a simple one for glowing eyes and a fan, and a power-bank version with fan speed control.',
  bytes: 0,
  parts: [],
  pics: [
    ['wiring-1', 'Simple eyes and fan'],
    ['wiring-2', 'Power bank version'],
    ['wiring-3', 'Power bank version, built'],
    ['wiring-4', 'Fan speed board'],
  ],
});
fs.writeFileSync(
  out + '/licences/CREDITS.txt',
  "Everything in the fursuit library was made and shared by someone. Meshes over 8,000 triangles were thinned\n(surface kept to within 0.1 mm) and repacked for this app in December 2026; a few were mended to close gaps.\nEach one stays under its maker's licence, and the originals are at the links.\n\n" +
    index.map(k => `${k.t}\n  by ${k.by}\n  licence: ${k.lic} (${k.licAt})\n  from ${k.url}\n`).join('\n'),
);
fs.writeFileSync(out + '/index.json', JSON.stringify(index));
console.log(
  'total',
  (index.reduce((a, k) => a + k.bytes, 0) / 1e6).toFixed(1),
  'MB,',
  index.reduce((a, k) => a + k.parts.length, 0),
  'parts, index',
  (fs.statSync(out + '/index.json').size / 1e3).toFixed(0),
  'kB',
);
