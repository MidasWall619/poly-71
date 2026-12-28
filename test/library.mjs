// The fursuit library, driven the way a person would: browse, search, add, and bring in files of every kind.
import { open } from './browser.mjs';
import { gzipSync, deflateRawSync, crc32 } from 'zlib';
const h = await open({ width: 1440, height: 900 });
const { p, settle } = h;
let pass = 0,
  fail = 0;
const ok = (n, c, x = '') => {
    c ? pass++ : fail++;
    console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
  },
  q = (f, a) => p.evaluate(f, a),
  fresh = async () => {
    await q(() => cub.Files.fresh());
    await settle(300);
  },
  lib = async () => {
    await p.locator('#bar [data-a=lib]').click();
    await p.waitForSelector('.lib .card');
  };
await p.waitForFunction(() => document.body.dataset.thumbs === '1', null, { timeout: 120000 });
await lib();
const kits = await q(async () => (await fetch('library/index.json')).json());
ok(
  'every kit is on show',
  (await p.locator('.card[data-go^=kit]').count()) === kits.length,
  `${kits.length} kits, ${kits.reduce((a, k) => a + k.parts.length, 0)} parts`,
);
ok(
  'every kit names its maker, licence and source',
  kits.every(k => k.by && k.lic && k.licAt && /^https:/.test(k.url)),
);
const files = await q(async ks => {
  const bad = [];
  for (const k of ks) {
    const l = [
      ...(k.parts.length ? [k.id + (k.json ? '.json' : '.bin'), k.id + '.webp', k.id + '-parts.webp'] : []),
      ...(k.pics || []).map(x => x[0] + '.webp'),
      ...(/^https/.test(k.licAt) ? [] : ['licences/' + k.licAt]),
    ];
    for (const f of l) if (!(await fetch('library/' + f)).ok) bad.push(f);
  }
  return bad;
}, kits);
ok('nothing is missing', !files.length, files.join());
await p.locator('.lib input').fill('claw');
await p.waitForTimeout(400);
ok(
  'search finds the claw',
  (await p.locator('[data-go="kit:claw"]').count()) === 1 && (await p.locator('[data-go="kit:boop"]').count()) === 0,
);
ok('search reaches the links too', (await p.locator('.links a').count()) >= 2);
await p.locator('.lib [data-x]').click();
await fresh();
// every part of every kit has to open, stand on the rug and match its listed size
const t0 = Date.now();
let n = 0;
const wrong = [];
for (const k of kits) {
  await lib();
  await p.locator(`[data-go="kit:${k.id}"]`).click();
  await p.waitForTimeout(80);
  const i = k.parts.length
    ? k.parts.map((x, j) => [x.t, j]).sort((a, b) => a[0] - b[0])[Math.floor(k.parts.length / 2)][1]
    : -1;
  if (i < 0) {
    ok('wiring shows its pictures', (await p.locator('.sheets img').count()) === 4);
    await p.keyboard.press('Escape');
    continue;
  }
  await p.locator(`[data-p="${i}"]`).click();
  await p.waitForFunction(c => cub.S.doc.nodes.length === c, ++n, { timeout: 60000 });
  await settle(100);
  const r = await q(() => {
    const d = cub.S.doc.nodes.at(-1),
      b = cub.S.built.get(d.id);
    return {
      s: b.max.map((v, j) => v - b.min[j]),
      z: d.pos[2] + b.min[2],
      fatal: b.fatal,
      open: b.open,
      by: d.credit.by,
    };
  });
  if (
    r.fatal ||
    (r.open === true && k.parts[i].ok) ||
    r.s.some((v, j) => Math.abs(v - k.parts[i].s[j]) > 0.15) ||
    Math.abs(r.z) > 0.01 ||
    r.by !== k.by
  )
    wrong.push(k.id + ' ' + JSON.stringify(r));
}
ok(
  'a part from every kit opens at its true size, credited',
  !wrong.length,
  wrong.join(' | ') || `${n} parts in ${Date.now() - t0}ms`,
);
ok('the maker is named in the panel', /Made by/.test(await p.locator('#panel').textContent()));
await fresh();
await lib();
await p.locator('[data-go="kit:sigma"]').click();
await p.locator('[data-whole]').click();
await p.waitForFunction(() => cub.S.doc.nodes.length >= 5, null, { timeout: 90000 });
await settle(800);
const w = await q(() => {
  const b = cub.S.doc.nodes.map(n => {
    const g = cub.S.built.get(n.id);
    return { lo: g.min.map((v, i) => v + n.pos[i]), hi: g.max.map((v, i) => v + n.pos[i]), tie: n.tie };
  });
  return {
    size: [0, 1, 2].map(i => Math.max(...b.map(x => x.hi[i])) - Math.min(...b.map(x => x.lo[i]))),
    low: Math.min(...b.map(x => x.lo[2])),
    tied: new Set(b.map(x => x.tie)).size === 1,
  };
});
ok(
  'Sigma arrives put together',
  w.tied && Math.abs(w.low) < 0.01 && w.size.every(v => v > 180 && v < 360),
  w.size.map(v => v.toFixed(0)).join(' x '),
);
await h.shot('library-sigma');
await q(() => {
  const S = cub.S,
    n = S.doc.nodes[0];
  S.select([n.id]);
  cub.A.slice('z');
});
await settle(800);
ok(
  'a library part can be cut in two',
  await q(
    () =>
      cub.S.picked.length === 1 && !cub.S.built.get(cub.S.sel[0]).fatal && cub.S.built.get(cub.S.sel[0]).volume > 100,
  ),
);
await fresh();
// files of their own: a zip of models, a Bambu-style 3MF, and several at once
const cube = s => {
  const v = [
      [0, 0, 0],
      [s, 0, 0],
      [s, s, 0],
      [0, s, 0],
      [0, 0, s],
      [s, 0, s],
      [s, s, s],
      [0, s, s],
    ],
    t = [
      [0, 2, 1],
      [0, 3, 2],
      [4, 5, 6],
      [4, 6, 7],
      [0, 1, 5],
      [0, 5, 4],
      [1, 2, 6],
      [1, 6, 5],
      [2, 3, 7],
      [2, 7, 6],
      [3, 0, 4],
      [3, 4, 7],
    ];
  return { v, t };
};
const stl = s => {
  const { v, t } = cube(s),
    b = Buffer.alloc(84 + t.length * 50);
  b.writeUInt32LE(t.length, 80);
  t.forEach((f, i) =>
    f.forEach((k, j) => v[k].forEach((c, m) => b.writeFloatLE(c, 84 + i * 50 + 12 + j * 12 + m * 4))),
  );
  return b;
};
const zip = (list, store = false) => {
  const L = [],
    C = [];
  let o = 0;
  for (const [name, data] of list) {
    const nm = Buffer.from(name),
      z = store ? data : deflateRawSync(data),
      c = crc32(data),
      a = Buffer.alloc(30),
      d = Buffer.alloc(46);
    a.writeUInt32LE(0x04034b50, 0);
    a.writeUInt16LE(store ? 0 : 8, 8);
    a.writeUInt32LE(c, 14);
    a.writeUInt32LE(z.length, 18);
    a.writeUInt32LE(data.length, 22);
    a.writeUInt16LE(nm.length, 26);
    d.writeUInt32LE(0x02014b50, 0);
    d.writeUInt16LE(store ? 0 : 8, 10);
    d.writeUInt32LE(c, 16);
    d.writeUInt32LE(z.length, 20);
    d.writeUInt32LE(data.length, 24);
    d.writeUInt16LE(nm.length, 28);
    d.writeUInt32LE(o, 42);
    L.push(a, nm, z);
    C.push(d, nm);
    o += 30 + nm.length + z.length;
  }
  const c = Buffer.concat(C),
    e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(list.length, 8);
  e.writeUInt16LE(list.length, 10);
  e.writeUInt32LE(c.length, 12);
  e.writeUInt32LE(o, 16);
  return Buffer.concat([...L, c, e]);
};
const mesh = s => {
  const { v, t } = cube(s);
  return `<mesh><vertices>${v.map(a => `<vertex x="${a[0]}" y="${a[1]}" z="${a[2]}"/>`).join('')}</vertices><triangles>${t.map(a => `<triangle v1="${a[0]}" v2="${a[1]}" v3="${a[2]}"/>`).join('')}</triangles></mesh>`;
};
const three = zip([
  [
    '3D/3dmodel.model',
    Buffer.from(
      `<?xml version="1.0"?><model unit="millimeter" xmlns:p="x"><resources><object id="4" type="model"><components><component p:path="/3D/Objects/a.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/><component p:path="/3D/Objects/a.model" objectid="1" transform="2 0 0 0 1 0 0 0 1 40 0 0"/></components></object></resources><build><item objectid="4" transform="0 1 0 -1 0 0 0 0 1 100 100 0"/></build></model>`,
    ),
  ],
  [
    '3D/Objects/a.model',
    Buffer.from(
      `<model unit="millimeter"><resources><object id="1" type="model">${mesh(10)}</object></resources></model>`,
    ),
  ],
]);
const give = (name, b) =>
  q(
    async ([name, d]) => cub.Files.take({ name, data: Uint8Array.from(atob(d), c => c.charCodeAt(0)).buffer }),
    [name, b.toString('base64')],
  );
await give('part.3mf', three);
await settle(400);
let s = await q(() => {
  const n = cub.S.doc.nodes[0],
    b = cub.S.built.get(n.id);
  return { s: b.max.map((v, i) => +(v - b.min[i]).toFixed(3)), v: b.volume, fatal: b.fatal };
});
ok(
  '3MF opens with its parts placed and turned',
  JSON.stringify(s.s) === '[10,60,10]' && Math.abs(s.v - 3000) < 1,
  JSON.stringify(s),
);
await fresh();
await give(
  'tail kit.zip',
  zip([
    ['kit/base.stl', stl(30)],
    ['kit/readme.txt', Buffer.from('hi')],
    ['__MACOSX/kit/._base.stl', Buffer.from('x')],
    ['kit/tip_v2.stl', stl(12)],
    ['kit/inner.3mf', three],
  ]),
);
await p.waitForSelector('.lib .parts.plain');
ok(
  'a zip becomes a kit of its own',
  (await p.locator('.lib [data-p]').count()) === 3,
  await p.locator('.lib h2').textContent(),
);
await p.locator('.lib input[data-k=by]').fill('Juniper');
await p.locator('.lib input[data-k=by]').blur();
await p.locator('.lib [data-all]').click();
await p.waitForFunction(() => cub.S.doc.nodes.length === 3, null, { timeout: 30000 });
await settle(300);
ok(
  'all its parts go on the rug',
  await q(() => cub.S.doc.nodes.every(n => !cub.S.built.get(n.id).fatal && n.credit.by === 'Juniper')),
);
await give('broken.zip', Buffer.from('PK\x03\x04 nope nope nope nope nope nope'));
await p.waitForTimeout(300);
ok(
  'a broken zip is turned away kindly',
  /damaged|no 3D/.test(await p.locator('#toast').textContent()),
  await p.locator('#toast').textContent(),
);
const dt = await p.evaluateHandle(
  ([a, b]) => {
    const d = new DataTransfer(),
      f = (n, s) => new File([Uint8Array.from(atob(s), c => c.charCodeAt(0))], n);
    d.items.add(f('ear left.stl', a));
    d.items.add(f('ear right.stl', b));
    return d;
  },
  [stl(8).toString('base64'), stl(9).toString('base64')],
);
await p.dispatchEvent('body', 'drop', { dataTransfer: dt });
await p.waitForFunction(() => document.querySelectorAll('.lib .parts.plain [data-p]').length === 2, null, {
  timeout: 20000,
});
ok('several files dropped at once go to My files', true);
await p.keyboard.press('Escape');
await p.waitForTimeout(700);
await p.reload();
await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 90000 });
await lib();
ok('My files are still there next time', (await p.locator('.card[data-go^=find]').count()) === 2);
await p.waitForTimeout(21500);
await p.locator('.card[data-go^=find]').first().click();
await p.locator('[data-p="0"]').click();
const c0 = await q(() => cub.S.doc.nodes.length);
await p.waitForFunction(c => cub.S.doc.nodes.length > c - 1 && !document.querySelector('dialog[open]'), c0);
await settle(600);
ok(
  'and survive the tidy-up of unused meshes',
  await q(() => !cub.S.built.get(cub.S.doc.nodes.at(-1).id).fatal && cub.S.doc.nodes.at(-1).name.startsWith('ear')),
);
await lib();
await p.locator('.card[data-go^=find]').first().click();
await p.locator('[data-bin]').click();
await p.locator('[data-bin]').click();
await p.waitForFunction(() => document.querySelectorAll('.card[data-go^=find]').length === 1);
ok('a file can be removed', true);
await p.keyboard.press('Escape');
await fresh();
// what you save keeps the credit and the new file type, and old files still open
await lib();
await p.locator('[data-go="kit:claw"]').click();
await p.locator('[data-p="0"]').click();
await p.waitForFunction(() => cub.S.doc.nodes.length === 1);
await settle();
const [d] = await Promise.all([p.waitForEvent('download'), q(() => cub.Files.save())]);
ok('designs save as .furform', d.suggestedFilename().endsWith('.furform'), d.suggestedFilename());
await d.saveAs('test/out/claw.furform');
const { readFileSync } = await import('fs'),
  txt = readFileSync('test/out/claw.furform');
ok('credit travels in the file', JSON.parse(txt).nodes[0].credit.by === 'kytulendu');
await fresh();
await give('old design.cub', txt);
await settle(400);
ok(
  'older .cub files open',
  await q(() => cub.S.doc.nodes.length === 1 && !cub.S.built.get(cub.S.doc.nodes[0].id).fatal),
);
await fresh();
await p.locator('#cmd input').fill('head 560');
await p.keyboard.press('Enter');
await settle(5000);
ok(
  '"head 560" makes a head base',
  await q(
    () =>
      cub.S.doc.nodes[0].type === 'headbase' &&
      cub.S.doc.nodes[0].params.around === 560 &&
      !cub.S.built.get(cub.S.doc.nodes[0].id).fatal,
  ),
);
await p.locator('select[data-ch=kind]').selectOption('dragon');
await settle(5000);
await h.shot('library-head');
ok(
  'its face can be changed',
  await q(() => {
    const b = cub.S.built.get(cub.S.doc.nodes[0].id);
    return b.max[1] - b.min[1] > 330;
  }),
);
ok('no errors', !h.errs.length, h.errs.slice(0, 3).join(' | '));
console.log(pass, 'passed', fail, 'failed');
await h.close();
process.exit(fail ? 1 : 0);
void gzipSync;
