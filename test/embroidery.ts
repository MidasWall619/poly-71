// Embroidery: shapes into stitches, the machine files (each read back by pyembroidery, an independent open-source
// reader, when it's installed), and the Game Boy machine's link-cable format read back by the rules in Shonumi's notes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { Cmd, normalize, stitchCount, bounds, type Design } from '../src/shared/embroidery/design';
import { digitize, fillRows, resample } from '../src/shared/embroidery/digitize';
import { FORMATS, writeDST, writeEXP } from '../src/shared/embroidery/formats';
import { AREA, gbCalibration, gbDecode, gbProblem, gbSessions } from '../src/shared/embroidery/gameboy';
import { designSVG } from '../src/shared/embroidery/preview';
import { lettering, letteringProblem, satinWidthFor } from '../src/shared/embroidery/lettering';
import { pictureToStitches } from '../src/shared/embroidery/picture';
import opentype from 'opentype.js';
import { readFileSync } from 'node:fs';

let pass = 0,
  fail = 0;
const ok = (name: string, cond: boolean, info = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name} ${info}`);
  cond ? pass++ : fail++;
};
type V2 = [number, number];
const circle = (c: V2, r: number, n = 90): V2[] =>
  Array.from(
    { length: n },
    (_, i) => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + r * Math.sin((i / n) * 2 * Math.PI)] as V2,
  );
const square = (s: number): V2[] => [
  [0, 0],
  [s, 0],
  [s, s],
  [0, s],
];
const sewn = (d: Design) => d.stitches.filter(s => s.c === Cmd.Stitch);
/** Stitch lines (from one needle point to the next, not across jumps), in mm with y up. */
function lines(d: Design): [V2, V2][] {
  const out: [V2, V2][] = [];
  let prev: V2 | null = null;
  for (const s of d.stitches) {
    const p: V2 = [s.x / 10, -s.y / 10];
    if (s.c === Cmd.Stitch && prev) out.push([prev, p]);
    prev = s.c === Cmd.Stitch || s.c === Cmd.Jump ? p : prev;
  }
  return out;
}
const segDist = (p: V2, [a, b]: [V2, V2]) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};

// ---------- fill ----------
{
  const d = digitize(
      [{ kind: 'fill', thread: { rgb: 0xff0000, name: 'Red' }, outer: square(20), pull: 0, underlay: false }],
      {
        name: 'square',
        ties: false,
      },
    ),
    st = sewn(d).map(s => [s.x / 10, -s.y / 10] as V2),
    inside = st.every(p => p[0] > -0.05 && p[0] < 20.05 && p[1] > -0.05 && p[1] < 20.05);
  ok('a filled square stays inside its outline', inside);
  // every point of the square is within one row spacing of a stitch: the area is covered
  const L = lines(d);
  let worst = 0;
  for (let x = 0.5; x < 20; x += 1)
    for (let y = 0.5; y < 20; y += 1) worst = Math.max(worst, Math.min(...L.map(l => segDist([x, y], l))));
  ok('and covers it: no spot more than a row away from thread', worst <= 0.4, `${worst.toFixed(2)} mm`);
  // rows at 45°, 0.4 mm apart, across a 20 mm square: the diagonal is 28.3 mm, so 70 or 71 rows
  const rows = fillRows(square(20), [], 45, 0.4, 3.5);
  // count the rows: each row is a run of points at one height (in the rotated frame)
  const a = -Math.PI / 4,
    heights = new Set(rows.flat().map(p => (p[0] * Math.sin(a) + p[1] * Math.cos(a)).toFixed(3))),
    n = heights.size;
  ok(
    'rows 0.4 mm apart: 70 across the 28.3 mm diagonal',
    rows.length === 1 && n >= 70 && n <= 71,
    `${n} rows in ${rows.length} piece`,
  );
  const along = rows.flat();
  const lengths: number[] = [];
  for (let i = 1; i < along.length; i++)
    lengths.push(Math.hypot(along[i][0] - along[i - 1][0], along[i][1] - along[i - 1][1]));
  ok(
    'no stitch in a fill is longer than its stitch length',
    Math.max(...lengths) <= 3.5 * 1.31 + 1e-9,
    `${Math.max(...lengths).toFixed(2)} mm`,
  );
}
{
  // a ring: the hole is left open
  const d = digitize(
    [
      {
        kind: 'fill',
        thread: { rgb: 0, name: 'K' },
        outer: circle([0, 0], 15),
        holes: [circle([0, 0], 6).reverse()],
        pull: 0,
        underlay: false,
      },
    ],
    { name: 'ring', ties: false },
  );
  const inHole = sewn(d).filter(s => Math.hypot(s.x / 10, s.y / 10) < 5.9).length,
    across = lines(d).filter(l => segDist([0, 0], l) < 5.5).length;
  ok('a hole gets no needle points', inHole === 0, String(inHole));
  ok('and no stitch crosses it', across === 0, String(across));
}
{
  // pull compensation widens a fill by its amount on every side
  const d = digitize([{ kind: 'fill', thread: { rgb: 0, name: 'K' }, outer: square(20), pull: 0.3, underlay: false }], {
      name: 'p',
      ties: false,
    }),
    [l, t, r, b] = bounds(d);
  ok(
    'pull compensation widens the fill 0.3 mm each side',
    Math.abs((r - l) / 10 - 20.6) <= 0.11 && Math.abs((b - t) / 10 - 20.6) <= 0.11,
    `${((r - l) / 10).toFixed(1)} × ${((b - t) / 10).toFixed(1)} mm`,
  );
}

// ---------- satin and run ----------
{
  const path: V2[] = [
      [0, 0],
      [30, 0],
    ],
    d = digitize([{ kind: 'satin', thread: { rgb: 0, name: 'K' }, outer: path, width: 4, pull: 0 }], {
      name: 's',
      ties: false,
    }),
    ys = sewn(d).map(s => -s.y / 10);
  ok(
    'a satin band is as wide as asked',
    Math.abs(Math.max(...ys) - 2) < 0.06 && Math.abs(Math.min(...ys) + 2) < 0.06,
    `${Math.min(...ys)} to ${Math.max(...ys)}`,
  );
  ok('and zigzags every 0.4 mm along', Math.abs(sewn(d).length - (30 / 0.4 + 1)) <= 1, String(sewn(d).length));
  const r = digitize([{ kind: 'run', thread: { rgb: 0, name: 'K' }, outer: path, length: 2.5 }], {
    name: 'r',
    ties: false,
  });
  ok('a running line of 30 mm in 2.5 mm stitches has 12 stitches', sewn(r).length === 13, String(sewn(r).length));
  const t3 = digitize([{ kind: 'run', thread: { rgb: 0, name: 'K' }, outer: path, length: 2.5, triple: true }], {
    name: 't',
    ties: false,
  });
  ok('a triple line goes over each stitch three times', sewn(t3).length === 1 + 12 * 3, String(sewn(t3).length));
  const ringBorder = digitize(
    [
      {
        kind: 'satin',
        thread: { rgb: 0, name: 'K' },
        outer: circle([0, 0], 15),
        holes: [circle([0, 0], 6)],
        closed: true,
        width: 2,
        pull: 0,
      },
    ],
    { name: 'b', ties: false },
  );
  const radii = sewn(ringBorder).map(s => Math.hypot(s.x / 10, s.y / 10));
  ok('a satin border goes round the hole too', radii.some(r => r < 7.5) && radii.some(r => r > 13.5));
  ok('resampling keeps the ends', JSON.stringify(resample(path, 2.5).slice(-1)[0]) === '[30,0]');
}

// ---------- a whole design ----------
const paw = digitize(
  [
    {
      kind: 'fill',
      thread: { rgb: 0xe06a8c, name: 'Pink' },
      outer: circle([0, 0], 14),
      holes: [circle([0, -2], 4).reverse()],
    },
    ...[
      [-15, 16],
      [-5, 22],
      [5, 22],
      [15, 16],
    ].map(c => ({
      kind: 'fill' as const,
      thread: { rgb: 0xe06a8c, name: 'Pink' },
      outer: circle(c as V2, 5, 40),
      angle: 135,
    })),
    {
      kind: 'satin',
      thread: { rgb: 0x3b2a4a, name: 'Plum' },
      outer: circle([0, 0], 14.8, 120),
      closed: true,
      width: 2,
    },
    {
      kind: 'run',
      thread: { rgb: 0x2a7fd4, name: 'Blue' },
      outer: [
        [-20, -20],
        [20, -20],
      ],
      triple: true,
    },
  ],
  { name: 'Paw' },
);
ok(
  'a three-thread design has two colour changes',
  paw.stitches.filter(s => s.c === Cmd.Color).length === 2 && paw.threads.length === 3,
);
ok('objects far apart are trimmed between', paw.stitches.filter(s => s.c === Cmd.Trim).length >= 4);
ok('the preview draws every thread', (designSVG(paw).match(/<path/g) || []).length >= 6);

// ---------- files ----------
{
  // DST, by hand: a move of (+1, +1) is bit 0 of byte 0 for x and bit 6 (y is flipped) ...
  const one = writeDST({ name: 'x', threads: [{ rgb: 0, name: '' }], stitches: [{ x: 1, y: 1, c: Cmd.Stitch }] });
  ok(
    'a DST file starts with its 512-byte header',
    one.length === 512 + 6 && String.fromCharCode(...one.slice(0, 3)) === 'LA:',
  );
  ok(
    'a DST move of one unit right and one down',
    one[512] === 0b01000001 && one[513] === 0 && one[514] === 0b00000011,
    [...one.slice(512, 515)].map(b => b.toString(2)).join(' '),
  );
  ok('and it ends with the end code', one[517] === 0b11110011);
  const far = writeDST({ name: 'x', threads: [{ rgb: 0, name: '' }], stitches: [{ x: 300, y: 0, c: Cmd.Stitch }] });
  ok('a 30 mm stitch is split into three DST moves of 10 mm', (far.length - 512) / 3 === 4);
  const exp = writeEXP({ name: 'x', threads: [{ rgb: 0, name: '' }], stitches: [{ x: -5, y: 7, c: Cmd.Stitch }] });
  ok(
    'EXP stores a move as two signed bytes, y up',
    exp[0] === 0xfb && exp[1] === 0xf9,
    `${exp[0].toString(16)} ${exp[1].toString(16)}`,
  );
  const n = normalize(paw, 121, 121);
  let longest = 0;
  for (let i = 1; i < n.stitches.length; i++)
    longest = Math.max(
      longest,
      Math.abs(n.stitches[i].x - n.stitches[i - 1].x),
      Math.abs(n.stitches[i].y - n.stitches[i - 1].y),
    );
  ok('every move fits the format after splitting', longest <= 121, String(longest));
}
{
  // every format, read back by pyembroidery
  mkdirSync('test/out/emb', { recursive: true });
  for (const f of FORMATS) writeFileSync(`test/out/emb/paw.${f.ext}`, f.write(paw));
  writeFileSync(
    'test/out/emb/paw.json',
    JSON.stringify({ stitches: sewn(normalize(paw, 1e9, 1e9)).map(s => [s.x, s.y]), colors: paw.threads.length - 1 }),
  );
  let have = false;
  try {
    execFileSync('python3', ['-c', 'import pyembroidery'], { stdio: 'ignore' });
    have = true;
  } catch {
    console.log('  (pyembroidery is not installed: pip install pyembroidery to read the files back)');
  }
  if (have) {
    const script = `
import pyembroidery as P, json, sys
want = json.load(open('test/out/emb/paw.json'))
w = [tuple(x) for x in want['stitches']]
out = {}
for ext in ${JSON.stringify(FORMATS.map(f => f.ext))}:
    p = P.read('test/out/emb/paw.' + ext)
    st = [(int(s[0]), int(s[1])) for s in p.stitches if (s[2] & P.COMMAND_MASK) == P.STITCH]
    it = iter(st)
    order = all(any(q == s for q in it) for s in w)
    changes = sum(1 for s in p.stitches if (s[2] & P.COMMAND_MASK) in (P.COLOR_CHANGE, P.NEEDLE_SET))
    out[ext] = [order, changes, len(st)]
print(json.dumps(out))`;
    const r = JSON.parse(execFileSync('python3', ['-c', script]).toString()) as Record<
      string,
      [boolean, number, number]
    >;
    for (const f of FORMATS) {
      const [order, changes] = r[f.ext];
      ok(`${f.name}: pyembroidery reads every stitch back, in place and in order`, order, `${r[f.ext][2]} stitches`);
      ok(
        `${f.name}: and the ${paw.threads.length - 1} thread changes`,
        changes === paw.threads.length - 1,
        String(changes),
      );
    }
  }
}

// ---------- the Game Boy machine ----------
{
  const step = 0.2,
    ss = gbSessions(paw, { step });
  ok('one link-cable session per thread', ss.length === 3);
  ok(
    'every packet is 128 bytes',
    ss.every(s => (s.bytes.length - 4) % 128 === 0),
  );
  let all = true,
    sums = true;
  ss.forEach(s => {
    const r = gbDecode(s.bytes);
    sums &&= r.checksums;
    // the decoded positions, against the design's stitches in steps, after the centring shift
    const block = paw.stitches,
      k: { x: number; y: number }[] = [];
    let t = 0;
    for (const st of block) {
      if (st.c === Cmd.Color) t++;
      else if (st.c === Cmd.Stitch && t === s.thread)
        k.push({ x: Math.round(st.x / 10 / step), y: Math.round(st.y / 10 / step) });
    }
    const off = [r.stitches[0][0] - k[0].x, r.stitches[0][1] - k[0].y];
    let j = 0;
    for (const w of k) {
      while (j < r.stitches.length && (r.stitches[j][0] - off[0] !== w.x || r.stitches[j][1] - off[1] !== w.y)) j++;
      if (j >= r.stitches.length) {
        all = false;
        break;
      }
    }
    const xs = r.stitches.map(p => p[0]),
      ys = r.stitches.map(p => p[1]);
    all &&= Math.min(...xs) >= 0 && Math.max(...xs) <= AREA.w && Math.min(...ys) >= 0 && Math.max(...ys) <= AREA.h;
  });
  ok('read back by the rules in the notes, every stitch is where the design puts it, inside the arm’s reach', all);
  ok('and every packet adds up to its checksum', sums);
  const be = gbSessions(paw, { step, order: 'be' })[0].bytes,
    le = ss[0].bytes;
  ok('the checksum byte order can be swapped', be[4 + 126] === le[4 + 127] && be[4 + 127] === le[4 + 126]);
  ok('a design too big for the arm is refused with its size', /Make it smaller/.test(gbProblem(paw, { step: 0.05 })));
  ok('without calibration it asks for the square', /calibration square/.test(gbProblem(paw, { step: 0 })));
  const cal = gbDecode(gbCalibration({}).bytes).stitches,
    cx = cal.map(p => p[0]),
    cy = cal.map(p => p[1]);
  ok(
    'the calibration square is 100 steps a side',
    Math.max(...cx) - Math.min(...cx) === 100 && Math.max(...cy) - Math.min(...cy) === 100,
  );
  const biggest = Math.max(
    ...ss.flatMap(s => gbDecode(s.bytes).moves.map(m => Math.max(Math.abs(m[0]), Math.abs(m[1])))),
  );
  ok('no stitch moves more than 16 steps', biggest <= 16, String(biggest));
}

// ---------- the bridge firmware, against a simulated machine ----------
{
  const dir = 'firmware/gb-embroidery-bridge/test';
  let gpp = false;
  try {
    execFileSync('g++', ['--version'], { stdio: 'ignore' });
    gpp = existsSync(dir + '/sim.cpp');
  } catch {
    console.log('  (no g++: the firmware simulation is skipped)');
  }
  if (gpp) {
    execFileSync('g++', ['-std=c++17', '-Wall', '-Werror', '-I', dir, dir + '/sim.cpp', '-o', 'test/out/gbsim']);
    const out = execFileSync('test/out/gbsim').toString();
    ok(
      'the bridge firmware hands the machine exactly the bytes sent',
      /machine got: 80 80 80 86 B9 5A/.test(out),
      out.split('\n')[0],
    );
    ok('it clocks 0x00 out itself after each one', /internal got: 00 00 00 00 00 00/.test(out));
    ok('and reports the machine’s status back', /bridge said: 4B 46/.test(out));
    ok('it answers to its name', /version: KKGB 1/.test(out));
  }
}

// ---------- lettering ----------
{
  const th = { rgb: 0x3b2a4a, name: 'Plum' },
    H = lettering({ text: 'H', font: 'Sans', height: 10, kind: 'satin' }, th),
    pts = H.flatMap(o => o.outer),
    ys = pts.map(p => p[1]);
  ok('a satin H is three columns', H.length === 3 && H.every(o => o.kind === 'satin'));
  ok(
    '10 mm tall, standing on the baseline',
    Math.abs(Math.min(...ys)) < 1e-9 && Math.abs(Math.max(...ys) - 10) < 1e-9,
    `${Math.min(...ys)} to ${Math.max(...ys)}`,
  );
  ok(
    'its columns are about a ninth of the height wide',
    H.every(o => o.width === satinWidthFor(10)) && satinWidthFor(10) === 1.1,
  );
  const two = lettering({ text: 'HI\nHI', font: 'Sans', height: 10, kind: 'satin' }, th),
    lows = two.flatMap(o => o.outer).map(p => p[1]);
  ok(
    'a second line goes 1.6 heights below the first',
    Math.abs(Math.min(...lows) + 16) < 1e-9,
    String(Math.min(...lows)),
  );
  const xs = H.flatMap(o => o.outer).map(p => p[0]);
  ok(
    'a line is centred',
    Math.abs(Math.max(...xs) + Math.min(...xs)) < 2,
    `${Math.min(...xs).toFixed(2)} to ${Math.max(...xs).toFixed(2)}`,
  );
  const i = lettering({ text: 'i', font: 'Sans', height: 10, kind: 'satin' }, th);
  ok('the dot of an i is one short satin bar', i.length === 2 && i.some(o => o.outer.length === 2));
  const b = readFileSync('node_modules/@fontsource/fredoka/files/fredoka-latin-700-normal.woff'),
    Round = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
    O = lettering({ text: 'O', font: 'Round', height: 20, kind: 'fill' }, th, { Round }),
    oy = O[0].outer.map(p => p[1]);
  ok('a filled O is one area with its hole', O.length === 1 && O[0].kind === 'fill' && O[0].holes!.length === 1);
  ok(
    'filled letters come out the asked height (a round letter overshoots a little)',
    Math.max(...oy) - Math.min(...oy) > 20 && Math.max(...oy) - Math.min(...oy) < 21.5,
    (Math.max(...oy) - Math.min(...oy)).toFixed(2),
  );
  // stitches deeper inside the hole than the 0.2 mm pull compensation allows
  const sewnO = digitize(O, { name: 'o', ties: false }),
    hole = O[0].holes![0],
    edge = (p: V2) => Math.min(...hole.map((a, k) => segDist(p, [a, hole[(k + 1) % hole.length]]))),
    inPoly = (p: V2) => {
      let c = false;
      for (let a = 0, z = hole.length - 1; a < hole.length; z = a++)
        if (
          hole[a][1] > p[1] !== hole[z][1] > p[1] &&
          p[0] < ((hole[z][0] - hole[a][0]) * (p[1] - hole[a][1])) / (hole[z][1] - hole[a][1]) + hole[a][0]
        )
          c = !c;
      return c;
    },
    deep = sewn(sewnO)
      .map(s => [s.x / 10, -s.y / 10] as V2)
      .filter(p => inPoly(p) && edge(p) > 0.3).length;
  ok("no stitch lands in an O's hole (beyond the 0.2 mm pull allowance)", deep === 0, String(deep));
  ok(
    'stroke fonts are not offered filled',
    /single-stroke/.test(letteringProblem({ text: 'a', font: 'Script', height: 10, kind: 'fill' })),
  );
  ok(
    'satin letters under 4 mm are turned away with a reason',
    /at least 4 mm/.test(letteringProblem({ text: 'a', font: 'Sans', height: 3, kind: 'satin' })),
  );
  const run = lettering({ text: 'ok', font: 'Sans', height: 3, kind: 'run' }, th);
  ok(
    'tiny words can be a triple line',
    run.every(o => o.kind === 'run' && o.triple),
  );
}

// ---------- a picture ----------
{
  // white, with a pink disc 60 px across and a dark bar 6 px thick, plus specks of noise
  const W = 200,
    Hh = 100,
    px = new Uint8ClampedArray(W * Hh * 4);
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++) {
      let c = [255, 255, 255];
      if ((x - 60) ** 2 + (y - 50) ** 2 < 30 ** 2) c = [230, 110, 150];
      if (x > 120 && x < 180 && y > 47 && y < 53) c = [30, 30, 50];
      if ((x * 31 + y * 17) % 97 === 0) c = [0, 0, 0]; // single-pixel specks
      const i = (y * W + x) * 4;
      [px[i], px[i + 1], px[i + 2], px[i + 3]] = [c[0], c[1], c[2], 255];
    }
  const r = pictureToStitches({ w: W, h: Hh, data: px }, { width: 100, colors: 3 });
  ok(
    'a three-colour picture gives two threads once the white background is left out',
    r.threads.length === 2 && r.background >= 0,
    r.threads.map(t => t.rgb.toString(16)).join(),
  );
  const disc = r.objects.filter(o => o.thread.rgb === r.threads[0].rgb),
    bar = r.objects.filter(o => o.thread.rgb === r.threads[1].rgb);
  ok(
    'specks smaller than a stitch can show are merged away: one disc, one bar',
    disc.length === 1 && bar.length === 1,
    `${disc.length} disc, ${bar.length} bar`,
  );
  const A = Math.abs(
    disc[0].outer.reduce((s, p, i, l) => s + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0) / 2,
  );
  ok(
    'the disc keeps its size: 30 mm across, about 707 mm²',
    Math.abs(A - Math.PI * 15 * 15) / (Math.PI * 225) < 0.03,
    A.toFixed(0),
  );
  const xs = disc[0].outer.map(p => p[0]);
  ok(
    'and its place: centred 20 mm left of the middle',
    Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 + 20) < 0.6,
    ((Math.max(...xs) + Math.min(...xs)) / 2).toFixed(2),
  );
  const ang = (((bar[0].angle ?? 0) % 180) + 180) % 180;
  ok('the thin bar is sewn across its length, like satin', Math.abs(ang - 90) < 3, ang.toFixed(1));
  ok(
    'the same picture always gives the same stitches',
    JSON.stringify(pictureToStitches({ w: W, h: Hh, data: px }, { width: 100, colors: 3 }).objects) ===
      JSON.stringify(r.objects),
  );
  const d2 = digitize(r.objects, { name: 'pic' });
  ok(
    'and it sews: two threads, one change',
    d2.stitches.filter(s => s.c === Cmd.Color).length === 1 && stitchCount(d2) > 500,
    String(stitchCount(d2)),
  );
}

console.log(`Embroidery: ${pass} passed, ${fail} failed (${stitchCount(paw)} stitches in the test design)`);
if (fail) process.exit(1);
