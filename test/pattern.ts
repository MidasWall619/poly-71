// Sewing patterns (src/shared/pattern/): shapes whose flat patterns are known exactly. A tube cut in half lies flat
// as two rectangles; a cone as a ring sector; a closed can, its ends left open and one seam drawn down its side, as
// one rectangle. A ball can't lie flat, so its pieces must show some stretch, and a closed ball with no seam at all
// must be refused.
import { cutPanels, flattenPanel, type Surface } from '../src/shared/pattern/flatten';
import { bodyPiece, bodySeams, bodyProblem, type Body } from '../src/shared/pattern/bodyform';
import { layOut, loopArea, patternSVG, patternDXF, patternPages, PATTERN_DEFAULTS } from '../src/shared/pattern/layout';

let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const P = Math.PI;

/** A surface of revolution: radius r(z) at heights zs, N round; capped ends if asked. */
function turned(rs: number[], zs: number[], N: number, caps = false): Surface {
  const pos: number[] = [],
    tri: number[] = [];
  zs.forEach((z, j) => {
    for (let i = 0; i < N; i++) {
      const a = (2 * P * i) / N;
      pos.push(rs[j] * Math.cos(a), rs[j] * Math.sin(a), z);
    }
  });
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i,
        b = j * N + ((i + 1) % N),
        c = (j + 1) * N + i,
        d = (j + 1) * N + ((i + 1) % N);
      tri.push(a, b, d, a, d, c);
    }
  if (caps) {
    const bot = pos.length / 3,
      top = bot + 1,
      last = (zs.length - 1) * N;
    pos.push(0, 0, zs[0], 0, 0, zs[zs.length - 1]);
    for (let i = 0; i < N; i++) {
      tri.push(bot, (i + 1) % N, i);
      tri.push(top, last + i, last + ((i + 1) % N));
    }
  }
  return { pos, tri };
}
/** The sides of the smallest box round the points, turned whichever way makes it smallest. */
const span = (p: [number, number][]) => {
  let best = [Infinity, Infinity];
  for (let k = 0; k < 1800; k++) {
    const a = (Math.PI * k) / 1800,
      c = Math.cos(a),
      s = Math.sin(a),
      xs = p.map(q => q[0] * c + q[1] * s),
      ys = p.map(q => -q[0] * s + q[1] * c),
      w = Math.max(...xs) - Math.min(...xs),
      h = Math.max(...ys) - Math.min(...ys);
    if (w * h < best[0] * best[1]) best = [w, h];
  }
  return best.sort((a, b) => b - a);
};
const worst = (s: number[]) => [...s].sort((a, b) => a - b)[Math.floor(s.length * 0.98)];

// ---------- a tube cut in half ----------
{
  const N = 96,
    R = 20,
    tube = turned([R, R, R, R, R, R, R], [0, 10, 20, 30, 40, 50, 60], N),
    cut = cutPanels(tube, { planes: [{ p: [0, 0, 0], n: [0, 1, 0] }], lines: [], open: [], skip: [] }, 4),
    t0 = performance.now(),
    ps = [0, 1].map(i => flattenPanel(cut, i)),
    ms = performance.now() - t0,
    half = (N * 2 * R * Math.sin(P / N)) / 2,
    [w, h] = span(ps[0].p2);
  ok('a tube cut along a plane through its middle makes two panels', cut.count === 2, String(cut.count));
  ok(
    'each lies flat as a rectangle half the way round by 60',
    Math.abs(w - half) < 0.05 && Math.abs(h - 60) < 0.05,
    `${w.toFixed(3)} × ${h.toFixed(3)} (want ${half.toFixed(3)} × 60), ${ms.toFixed(0)} ms`,
  );
  ok(
    'with no stretch at all (a tube is flat bent round)',
    worst(ps[0].stretch) < 0.002,
    `${(worst(ps[0].stretch) * 100).toFixed(3)}%`,
  );
  ok(
    'and one outline each, no holes',
    ps.every(p => p.loops.length === 1),
  );
}

// ---------- a cone ----------
{
  const N = 96,
    zs = [0, 10, 20, 30, 40],
    rs = zs.map(z => 30 - z / 2),
    cone = turned(rs, zs, N),
    cut = cutPanels(
      cone,
      {
        planes: [],
        lines: [
          [
            [30, 0, 0],
            [10, 0, 40],
          ],
        ],
        open: [],
        skip: [],
      },
      3,
    ),
    p = flattenPanel(cut, 0);
  // the flat pattern is a ring sector: its area equals the cone's side
  const slant = Math.hypot(20, 40),
    lateral = P * (30 + 10) * slant * ((N * Math.sin(P / N)) / P);
  ok('a cone with one seam drawn down its side is one panel', cut.count === 1);
  ok(
    'it flattens with no stretch (a cone is flat rolled up)',
    worst(p.stretch) < 0.004,
    `${(worst(p.stretch) * 100).toFixed(3)}%`,
  );
  ok(
    'to its true side area',
    Math.abs(p.area2 / lateral - 1) < 0.003,
    `${p.area2.toFixed(0)} vs ${lateral.toFixed(0)} mm²`,
  );
}

// ---------- a closed can: ends left open, one seam down the side ----------
{
  const N = 96,
    R = 15,
    can = turned([R, R, R, R, R], [0, 10, 20, 30, 40], N, true),
    cut = cutPanels(
      can,
      {
        planes: [],
        lines: [
          [
            [R, 0, 0],
            [R, 0, 40],
          ],
        ],
        open: [
          { p: [0, 0, 0.001], n: [0, 0, -1] },
          { p: [0, 0, 39.999], n: [0, 0, 1] },
        ],
        skip: [],
      },
      3,
    ),
    p = flattenPanel(cut, 0),
    [w, h] = span(p.p2),
    round = N * 2 * R * Math.sin(P / N);
  ok('a closed can with its ends left open and one seam: one panel', cut.count === 1, String(cut.count));
  ok(
    'lying flat as one rectangle, the way round by 40',
    Math.abs(w - round) < 0.1 && Math.abs(h - 40) < 0.05,
    `${w.toFixed(2)} × ${h.toFixed(2)} (want ${round.toFixed(2)} × 40)`,
  );
}

// ---------- a ball ----------
{
  const zs: number[] = [],
    rs: number[] = [];
  for (let j = 0; j <= 24; j++) {
    const th = (P * j) / 24;
    zs.push(-25 * Math.cos(th));
    rs.push(Math.max(1e-3, 25 * Math.sin(th)));
  }
  const ball = turned(rs, zs, 64, true);
  let threw = '';
  try {
    flattenPanel(cutPanels(ball, { planes: [], lines: [], open: [], skip: [] }, 4), 0);
  } catch (e) {
    threw = (e as Error).message;
  }
  ok('a ball with no seam is refused: it has to be opened first', /closed all round/.test(threw), threw);
  const cut = cutPanels(
      ball,
      {
        planes: [0, 1, 2, 3, 4, 5].map(k => ({
          p: [0, 0, 0] as [number, number, number],
          n: [Math.cos((P * k) / 6), Math.sin((P * k) / 6), 0] as [number, number, number],
        })),
        lines: [],
        open: [],
        skip: [],
      },
      3,
    ),
    gores = Array.from({ length: cut.count }, (_, i) => flattenPanel(cut, i)),
    st = gores.flatMap(g => g.stretch),
    a3 = gores.reduce((a, g) => a + g.area3, 0),
    a2 = gores.reduce((a, g) => a + g.area2, 0);
  ok('cut into 12 gores like a beach ball', cut.count === 12, String(cut.count));
  ok(
    'which lie flat with only a little stretch (under 3% almost everywhere)',
    worst(st) < 0.03 && worst(st) > 0.001,
    `${(worst(st) * 100).toFixed(2)}%`,
  );
  ok('and very nearly the ball\u2019s own area', Math.abs(a2 / a3 - 1) < 0.01, `${(a2 / a3).toFixed(4)}`);
}

// ---------- the pattern sheet ----------
{
  const N = 96,
    R = 20,
    tube = turned([R, R, R, R, R, R, R], [0, 10, 20, 30, 40, 50, 60], N),
    cut = cutPanels(tube, { planes: [{ p: [0, 0, 0], n: [1, 0, 0] }], lines: [], open: [], skip: [] }, 4),
    panels = [0, 1].map(i => flattenPanel(cut, i)),
    o = { ...PATTERN_DEFAULTS, notchEvery: 25, name: 'Tube', up: [0, 0, 1] as [number, number, number] },
    sh = layOut(panels, o),
    p = sh.pieces[0],
    w = (N * 2 * R * Math.sin(P / N)) / 2,
    want = (w + 20) * (60 + 20) - (4 - P) * 100;
  ok(
    'the two mirror-image halves of a tube are one piece, cut 2',
    sh.pieces.length === 1 && p.cut === 2,
    `${sh.pieces.length} pieces, cut ${p.cut}`,
  );
  ok(
    'with a 10 mm allowance all round (rounded at the corners)',
    Math.abs(Math.abs(loopArea(p.cutLine[0])) / want - 1) < 0.003,
    `${Math.abs(loopArea(p.cutLine[0])).toFixed(0)} vs ${want.toFixed(0)} mm²`,
  );
  ok(
    'turned so the fur runs down the page (the tube\u2019s length is upright)',
    (() => {
      const ys = p.sew[0].map(q => q[1]),
        xs = p.sew[0].map(q => q[0]);
      return (
        Math.abs(Math.max(...ys) - Math.min(...ys) - 60) < 0.1 && Math.abs(Math.max(...xs) - Math.min(...xs) - w) < 0.1
      );
    })(),
  );
  ok(
    'both seams lettered, and a notch 25 mm along each',
    p.labels
      .map(l => l.text)
      .sort()
      .join('') === 'AB' && p.notches.length === 2,
    `${p.labels.map(l => l.text)} ${p.notches.length}`,
  );
  ok('the two sides of every seam come out the same length', sh.mismatch.length === 0, JSON.stringify(sh.mismatch));
  const svg = patternSVG(sh, o),
    dxf = patternDXF(sh),
    pages = patternPages(sh, o, 'a4');
  ok(
    'it writes an SVG in millimetres with the cut and sew lines',
    /width="[\d.]+mm"/.test(svg) && svg.includes('Cut 2') && svg.includes('stroke-dasharray'),
  );
  ok(
    'a DXF with cut, sew and notch layers',
    ['CUT', 'SEW', 'NOTCH', 'TEXT'].every(l => dxf.includes('\n' + l + '\n')) && dxf.trim().endsWith('EOF'),
  );
  ok(
    'and pages to print at full size',
    pages.pages >= 1 && pages.html.includes('@page{size:210mm 297mm'),
    `${pages.pages} pages`,
  );
  // a ball in gores: matching seams have matching notches on both sides
  const zs: number[] = [],
    rs: number[] = [];
  for (let j = 0; j <= 24; j++) {
    const th = (P * j) / 24;
    zs.push(-40 * Math.cos(th));
    rs.push(Math.max(1e-3, 40 * Math.sin(th)));
  }
  const ball = turned(rs, zs, 64, true),
    bc = cutPanels(
      ball,
      {
        planes: [0, 1, 2].map(k => ({
          p: [0, 0, 0] as [number, number, number],
          n: [Math.cos((P * k) / 3), Math.sin((P * k) / 3), 0] as [number, number, number],
        })),
        lines: [],
        open: [],
        skip: [],
      },
      4,
    ),
    gs = Array.from({ length: bc.count }, (_, i) => flattenPanel(bc, i)),
    bs = layOut(gs, { ...o, notchEvery: 50, pairs: false, name: 'Ball' }),
    counts = new Map<string, number>();
  for (const pc of bs.pieces) for (const l of pc.labels) counts.set(l.text, (counts.get(l.text) ?? 0) + 1);
  ok(
    'six gores of a ball: each of the six seams is lettered on both pieces it joins',
    counts.size === 6 && [...counts.values()].every(v => v === 2),
    JSON.stringify([...counts]),
  );
  const notchCount = bs.pieces.map(pc => pc.notches.length);
  ok(
    'and notched the same number of times on each side (every 50 mm of seam)',
    notchCount.every(nc => nc === notchCount[0]) && notchCount[0] === 4,
    notchCount.join(','),
  );
}

// ---------- a body form from measurements ----------
{
  // one person's measurements, for the test (mm)
  const b: Body = {
    chest: 960,
    waist: 820,
    hips: 1000,
    neck: 380,
    shoulders: 440,
    armhole: 440,
    upperArm: 300,
    elbow: 260,
    wrist: 170,
    shoulderToElbow: 340,
    armLength: 600,
    thigh: 560,
    knee: 380,
    calf: 360,
    ankle: 240,
    crotchHeight: 800,
    hipHeight: 900,
    waistHeight: 1050,
    chestHeight: 1250,
    shoulderHeight: 1420,
    neckHeight: 1470,
    kneeHeight: 480,
    ankleHeight: 80,
    head: 570,
    headHeight: 230,
  };
  ok('the measurements make sense', bodyProblem(b) === null);
  ok('heights out of order are caught', /above the waist/.test(bodyProblem({ ...b, chestHeight: 1000 }) || ''));
  /** Length round the piece where a level plane at z cuts it. */
  const roundAt = (s: Surface, z: number) => {
    let L = 0;
    for (let t = 0; t < s.tri.length; t += 3) {
      const v = [0, 1, 2].map(k => [s.pos[s.tri[t + k] * 3], s.pos[s.tri[t + k] * 3 + 1], s.pos[s.tri[t + k] * 3 + 2]]),
        pts: number[][] = [];
      for (let e = 0; e < 3; e++) {
        const A = v[e],
          B = v[(e + 1) % 3],
          a = A[2] - z,
          c = B[2] - z;
        if (a < 0 !== c < 0) {
          const f = a / (a - c);
          pts.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]);
        }
      }
      if (pts.length === 2) L += Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    }
    return L;
  };
  const torso = bodyPiece('torso', b);
  const near = (x: number, y: number) => Math.abs(x / y - 1) < 0.002;
  ok(
    'the torso is the measured size round, at each measured height',
    near(roundAt(torso, b.waistHeight + 0.01), b.waist) &&
      near(roundAt(torso, b.chestHeight + 0.01), b.chest) &&
      near(roundAt(torso, b.hipHeight + 0.01), b.hips),
    [b.waistHeight, b.chestHeight, b.hipHeight].map(z => roundAt(torso, z + 0.01).toFixed(1)).join(', '),
  );
  const arm = bodyPiece('armL', b);
  ok(
    'an arm is the measured size round at the wrist and elbow',
    near(roundAt(arm, b.shoulderHeight - b.armLength + 0.01), b.wrist) &&
      near(roundAt(arm, b.shoulderHeight - b.shoulderToElbow), b.elbow),
  );
  // the sleeve pattern: one piece, one seam, as long as the arm, as wide round as each measurement
  const sc = cutPanels(arm, bodySeams('armL', b, arm), 6),
    sleeve = flattenPanel(sc, 0);
  ok('the usual sleeve seams make one sleeve piece', sc.count === 1, String(sc.count));
  // its open edges: the top all round the armhole, the bottom round the wrist; its seam as long as the arm
  const zs3 = sleeve.p3.map(q => q[2]),
    top = Math.max(...zs3),
    bot = Math.min(...zs3);
  let atTop = 0,
    atBot = 0;
  for (const l of sleeve.loops)
    for (let i = 0; i < l.length; i++) {
      const a = sleeve.p3[l[i]],
        c = sleeve.p3[l[(i + 1) % l.length]],
        d = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      if (Math.abs(a[2] - top) < 0.01 && Math.abs(c[2] - top) < 0.01) atTop += d;
      if (Math.abs(a[2] - bot) < 0.01 && Math.abs(c[2] - bot) < 0.01) atBot += d;
    }
  ok(
    'its top edge goes round the armhole and its bottom round the wrist',
    Math.abs(atTop / b.armhole - 1) < 0.01 && Math.abs(atBot / b.wrist - 1) < 0.01,
    `${atTop.toFixed(1)}, ${atBot.toFixed(1)}`,
  );
  ok('and it is as long as the arm', Math.abs(top - bot - (b.armLength - 1)) < 0.5, (top - bot).toFixed(1));
  // the torso pattern: front and back, left and right, with armholes and the neck open
  const tc = cutPanels(torso, bodySeams('torso', b, torso), 8),
    tp = Array.from({ length: tc.count }, (_, i) => flattenPanel(tc, i)),
    sheet = layOut(tp, { ...PATTERN_DEFAULTS, name: 'Torso' });
  ok(
    'the torso pattern is four panels: front and back, each cut as a pair',
    tc.count === 4 && sheet.pieces.length === 2 && sheet.pieces.every(p => p.cut === 2),
    `${tc.count} panels, ${sheet.pieces.length} pieces`,
  );
  ok(
    'named by where they go (a pair is for both sides)',
    sheet.pieces
      .map(p => p.name.replace(/^\d+ /, ''))
      .sort()
      .join(', ') === 'Back, Front',
    sheet.pieces.map(p => p.name).join(', '),
  );
  // round the left armhole: the open edges lying on its cut, over all panels
  const X = bodySeams('torso', b, torso).open.find(o => o.name === 'left armhole')!.p[0];
  let hole = 0;
  for (const p of tp)
    for (const l of p.loops)
      for (let i = 0; i < l.length; i++) {
        const a = p.p3[l[i]],
          c = p.p3[l[(i + 1) % l.length]];
        if (Math.abs(a[0] - X) < 0.01 && Math.abs(c[0] - X) < 0.01)
          hole += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      }
  ok(
    'the armholes are as long round as measured',
    Math.abs(hole / b.armhole - 1) < 0.03,
    `${hole.toFixed(0)} vs ${b.armhole}`,
  );
}

console.log(`Sewing patterns: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
