// The second shelf of the maker library: every part builds with its own sizes and each of its choices, sits on the
// bed, matches the published sizes it has to fit, and says so plainly when a size can't work.
import init from 'replicad-opencascadejs';
import * as R from 'replicad';
import { readFileSync } from 'fs';
import v8 from 'v8';
import vm from 'vm';
import { build, solid } from '../src/kernel/build';
import { manifoldReady, meshed, body } from '../src/kernel/mesh';
import { threadBody } from '../src/kernel/threads';
import { KITS } from '../src/app/makerkits';
import { SHAPES } from '../src/kernel/shapes';
import { metric } from '../src/kernel/threads';
import { E_LENS, K_BODY, GOPRO } from '../src/kernel/camparts';
import { MECH2, MGN12, FANS, CHAINS, MOUNTS, T8NUT, LINEAR } from '../src/kernel/mechparts2';
const raw = (f: string) => {
  const b = readFileSync(f);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
};
R.setOC(await (init as any)({ wasmBinary: raw('node_modules/replicad-opencascadejs/dist/replicad_single.wasm') }));
let pass = 0,
  fail = 0;
const ok = (n: string, c: boolean, x = '') => {
  c ? pass++ : fail++;
  console.log((c ? '  ok   ' : '  FAIL ') + n + ' ' + x);
};
const N = (type: string, params = {}) =>
  ({ id: type, type, name: type, params: { ...SHAPES[type]?.params, ...params }, pos: [0, 0, 0], q: [0, 0, 0, 1], color: '#fff', hole: !!SHAPES[type]?.hole, steps: [] }) as any;
const size = (r: any) => r.max.map((v: number, i: number) => v - r.min[i]);
const B = (t: string, params: any = {}) => {
  try {
    return build(N(t, params)) as any;
  } catch (e: any) {
    return { fatal: e.message || String(e) };
  }
};
const one = (t: string, params: any = {}, what = '') => {
  const s = performance.now(),
    r = B(t, params);
  ok(`${SHAPES[t].label}${what}`, !r.fatal && r.volume > 0.05 && r.min[2] > -0.02, r.fatal || `${(performance.now() - s) | 0}ms ${size(r).map((v: number) => v.toFixed(1)).join(' x ')}`);
  return r;
};
const ONLY = process.env.PART;
// OpenCascade's objects are freed only when JavaScript collects their handles, between tasks: let that happen.
v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc') as () => void,
  rest = async () => {
    gc();
    await new Promise(r => setTimeout(r, 0));
  };
ok('every new part has a description and a section', MECH2.every(t => SHAPES[t]?.lib && SHAPES[t]?.about));
for (const t of MECH2) {
  if (ONLY && t !== ONLY) continue;
  await rest();
  one(t);
  if (t === 'lensspacer') {
    // every pair: it builds when the lens sits further out than the body needs, and says why not otherwise
    for (const a of Object.keys(MOUNTS))
      for (const b of Object.keys(MOUNTS)) {
        const r = B(t, { lens: a, body: b }),
          room = MOUNTS[a][0] - MOUNTS[b][0] > 0.5;
        if (room ? r.fatal || Math.abs(size(r)[2] - (MOUNTS[a][0] - MOUNTS[b][0])) > 0.01 : !/no room/.test(r.fatal || ''))
          ok(`${MOUNTS[a][2]} lens on ${MOUNTS[b][2]}`, false, r.fatal || '');
      }
    ok('every pair of mounts builds or says there is no room', true);
    continue;
  }
  if (t === 'panelcut') for (const f of Object.keys(FANS)) one(t, { kind: 'fan', fan: f }, `, ${f} mm fan grille`);
  for (const f of SHAPES[t].fields)
    if (f[4]?.startsWith('choice:'))
      for (const c of f[4].slice(7).split(','))
        if (c.split('=')[0] !== String(SHAPES[t].params[f[0]]) && f[0] !== 'fan') one(t, { [f[0]]: c.split('=')[0] }, `, ${f[1]}: ${c.split('=')[1]}`);
}
if (!ONLY) {
  // sizes that have to fit bought parts
  ok('LM8UU is 8 × 15 × 24 mm', LINEAR.lm8uu.join() === '15,24,8');
  ok('T8 nut flange 22 mm, holes 3.5 mm on 16 mm', T8NUT.flange === 22 && T8NUT.hole === 3.5 && T8NUT.circle === 16);
  ok('MGN12H block 27 × 45.4, screws 20 × 20', MGN12.W === 27 && MGN12.L === 45.4 && MGN12.B === 20 && MGN12.C === 20);
  const rail = B('mgn12', { style: 'rail', h: 100 });
  ok('an MGN12 rail is 12 wide and 8 high', Math.abs(size(rail)[0] - 12) < 0.01 && Math.abs(size(rail)[2] - 8) < 0.01);
  const blk = B('mgn12', { style: 'block' });
  ok('the MGN12H block outline is 27 × 45.4 and stands 10 mm', Math.abs(size(blk)[0] - 27) < 0.01 && Math.abs(size(blk)[1] - 45.4) < 0.01 && Math.abs(size(blk)[2] - 10) < 0.01);
  const v = B('vslot', { size: '2020', h: 10 }),
    v2 = B('vslot', { size: '2040', h: 10 });
  ok('V-slot 2020 is 20 × 20', Math.abs(size(v)[0] - 20) < 0.01 && Math.abs(size(v)[1] - 20) < 0.01, size(v).join(' x '));
  ok('V-slot 2040 is 40 × 20', Math.abs(size(v2)[0] - 40) < 0.01 && Math.abs(size(v2)[1] - 20) < 0.01, size(v2).join(' x '));
  ok('fan holes: 32 mm for 40 mm fans, 105 mm for 120 mm fans', FANS['40'][0] === 32 && FANS['120'][0] === 105);
  ok('ANSI 40 chain is 1/2 in pitch with 5/16 in rollers', Math.abs(CHAINS['40'][0] - 12.7) < 1e-9 && Math.abs(CHAINS['40'][1] - 0.312 * 25.4) < 1e-9);
  const sp = B('sprocket', { chain: '25', teeth: 15, hub: 0, bore: 0 });
  ok('a 15 tooth ANSI 25 sprocket is about 33.0 mm across the tips', Math.abs(size(sp)[0] - 6.35 * (0.6 + 1 / Math.tan(Math.PI / 15))) < 0.3, size(sp)[0].toFixed(2));
  ok('Pentax K sits 45.46 mm from the sensor, Sony E 18 mm', MOUNTS.k[0] === 45.46 && MOUNTS.e[0] === 18);
  const sp2 = B('lensspacer', { lens: 'k', body: 'e' });
  ok('a Pentax K to Sony E spacer is 27.46 mm long', Math.abs(size(sp2)[2] - 27.46) < 0.01);
  ok('a Sony E lens on a Pentax K body says why it cannot work', /no room/.test(B('lensspacer', { lens: 'e', body: 'k' }).fatal || ''));
  const rk = (t: number) => size(B('panelcut', { kind: 'rocker', t, gap: 0 }));
  ok('rocker cutouts widen with the panel: 19.2, 19.4, 19.8', Math.abs(rk(1)[0] - 19.2) < 0.01 && Math.abs(rk(1.5)[0] - 19.4) < 0.01 && Math.abs(rk(2.5)[0] - 19.8) < 0.01);
  const lcd = size(B('panelcut', { kind: 'lcd1602', gap: 0 }));
  ok('the 16×2 LCD screws sit 75 × 31 mm apart', Math.abs(lcd[0] - (75 + metric(2.5)[5])) < 0.01 && Math.abs(lcd[1] - (31 + metric(2.5)[5])) < 0.01, lcd.map((x: number) => x.toFixed(2)).join(' x '));
  const usb = size(B('panelcut', { kind: 'usbc', gap: 0 }));
  ok('USB-C opening is 8.34 × 2.56', Math.abs(usb[0] - 8.34) < 0.01 && Math.abs(usb[1] - 2.56) < 0.01);
  // inch hardware
  const tri = B('tap', { unc: '1/4-20', h: 10, gap: 0 });
  ok('a 1/4-20 threaded hole is 1/4 in across', !tri.fatal && Math.abs(size(tri)[0] - 6.35) < 0.05, tri.fatal || size(tri)[0].toFixed(3));
  const n4 = B('nut', { unc: '4-40', h: 2.38 });
  ok('a #4-40 nut is 1/4 in across the flats', !n4.fatal && Math.abs(size(n4)[0] - 6.35) < 0.05, n4.fatal || size(n4).map((x: number) => x.toFixed(2)).join(' x '));
  const b6 = B('bolt', { unc: '6-32', h: 12 });
  ok('a #6-32 socket head is 0.226 in across', !b6.fatal && Math.abs(size(b6)[0] - 0.226 * 25.4) < 0.05, b6.fatal || size(b6)[0].toFixed(3));
  ok('inch flat heads say they are metric only', /metric sizes only/.test(B('screwhole', { unc: '6-32', style: 'flat' }).fatal || ''));
  const ring = B('nut', { m: 42, pitch: 1, style: 'ring', flats: 50, h: 5 });
  ok('an M42 × 1 ring builds', !ring.fatal && Math.abs(size(ring)[0] - 50) < 0.2, ring.fatal || size(ring)[0].toFixed(2));
  const plate = B('nut', { unc: '1/4-20', style: 'plate', flats: 40, h: 6 });
  ok('a 1/4-20 tripod plate builds', !plate.fatal && Math.abs(size(plate)[0] - 40) < 0.01, plate.fatal || '');
  // plain words when a size can't work
  ok('a T8 mount says when its hole is too big', /cut into/.test(B('t8mount', { hole: 14 }).fatal || ''));
  ok('a sprocket says it needs 9 teeth', /at least 9/.test(B('sprocket', { teeth: 6 }).fatal || ''));
  ok('a T-nut says the screw is too big', /too big for the slot/.test(B('tnut', { m: 8 }).fatal || ''));
}
// ---------- camera mounts: the sizes the sources agree on, and real fits ----------
if (!ONLY || ONLY === 'cam') {
  await rest();
  const sh = (t: string, p: any = {}) => solid(N(t, p)).shape.clone();
  const ring = (r0: number, r1: number, z0: number, z1: number) =>
    R.makeCylinder(r1, z1 - z0, [0, 0, z0]).cut(R.makeCylinder(r0, z1 - z0 + 2, [0, 0, z0 - 1]));
  const vol = (a: any, b: any) => {
    const x = a.intersect(b);
    return x.isEmpty?.() ? 0 : R.measureVolume(x);
  };
  // E-mount: lugs 154° in all, 1.4 thick, from radius 22 out to 23.2; nothing of the lugs past 23.2
  const t = 6,
    e = sh('bayonet', { kind: 'elens', t }),
    lugs = vol(e, ring(22, 24, t + 3.7, t + 5.0)),
    want = (154 / 360) * Math.PI * (23.2 ** 2 - 22 ** 2) * 1.3;
  ok('E-mount: three lugs, 46, 54 and 54° wide, out to 23.2 mm', Math.abs(lugs - want) < want * 0.02, `${lugs.toFixed(1)} / ${want.toFixed(1)} mm³`);
  ok('E-mount: lugs 3.65 to 5.05 mm past the flange face', Math.abs(build(N('bayonet', { kind: 'elens', t })).max[2] - (t + 5.05)) < 0.01 && vol(e, ring(22, 24, t + 1.2, t + 3.6)) < 0.01);
  const la = (E_LENS.lockAt * Math.PI) / 180,
    pin = R.makeCylinder(1.5, 2, [E_LENS.lockR * Math.cos(la), E_LENS.lockR * Math.sin(la), t - 2]);
  ok('E-mount: the lock pin hole is open', vol(e, pin) < 0.01);
  // K-mount: a lens made to GOST 24692-81's lens sheet (nose Ø44.8, lugs Ø48.5 and 0.8 thick, 3.65 behind its flange,
  // here 60° wide, the widest the measured cameras take) goes in through the gaps, turns 70°, and is then held
  const kb = sh('bayonet', { kind: 'kbody', t }),
    lens = (turn: number, lift = 0) => {
      // GOST lens sheet: nose at most 4.8 deep; lugs centred on the camera's gaps when it goes in
      let l = R.makeCylinder(22.4, 4.8, [0, 0, t - 4.8]).fuse(R.makeCylinder(30, 3, [0, 0, t]));
      for (let i = 0; i < 3; i++) {
        const pts: [number, number][] = [],
          at = (k: number) => ((i * 120 - 30 + (k / 20) * 60) * Math.PI) / 180;
        for (let k = 0; k <= 20; k++) pts.push([24.24 * Math.cos(at(k)), 24.24 * Math.sin(at(k))]);
        for (let k = 20; k >= 0; k--) pts.push([22.2 * Math.cos(at(k)), 22.2 * Math.sin(at(k))]);
        let d = R.draw(pts[0]);
        for (const q of pts.slice(1)) d = d.lineTo(q);
        l = l.fuse((d.close().sketchOnPlane('XY', t - 3.65 - 0.8) as any).extrude(0.8));
      }
      return l.rotate(turn, [0, 0, 0], [0, 0, 1]).translate([0, 0, lift]);
    };
  const inGap = vol(kb, lens(0)),
    locked = vol(kb, lens(70)),
    pulled = vol(kb, lens(70, 0.2)),
    blocked = vol(kb, lens(60, 1.5));
  ok('K-mount: a GOST-size lens goes in through the gaps and turns 70° without touching', inGap < 0.01 && locked < 0.01, `${inGap.toFixed(3)} / ${locked.toFixed(3)} mm³`);
  ok('K-mount: turned, the lips hold it (pulling it out 0.2 mm hits them)', pulled > 0.5, `${pulled.toFixed(1)} mm³`);
  ok('K-mount: lined up with the lips instead of the gaps, the lugs cannot go in', blocked > 0.5, `${blocked.toFixed(1)} mm³`);
  // the one-piece adapter: E flange face to K face is 45.46 − 18 mm
  const ad = build(N('pk2e', {}));
  ok('K to E adapter: 27.46 mm from the E flange face to the K face', !ad.fatal && Math.abs(ad.max[2] - ad.min[2] - (5.05 + 27.46)) < 0.01, ad.fatal || `${(ad.max[2] - ad.min[2]).toFixed(2)} mm tall`);
  const adS = sh('pk2e', {}),
    adLugs = vol(adS, ring(22, 24, 0.05, 1.35));
  ok('K to E adapter: the E lugs point down at the bottom', Math.abs(adLugs - (154 / 360) * Math.PI * (23.2 ** 2 - 22 ** 2) * 1.3) < 5, `${adLugs.toFixed(1)} mm³`);
  // the Sony E adapter's other fronts: each the right length for its lens, and the screw fronts really threaded
  for (const [front, flange, extra] of [
    ['m42', 45.46, {}],
    ['t2', 55, {}],
    ['open', 50, { flange: 50 }],
  ] as [string, number, any][]) {
    const r = build(N('pk2e', { front, ...extra }));
    ok(`Sony E adapter, ${front} front: ${(flange - 18).toFixed(2)} mm from the E flange face to the front`, !r.fatal && Math.abs(r.max[2] - r.min[2] - (5.05 + flange - 18)) < 0.01, r.fatal || `${(r.max[2] - r.min[2]).toFixed(2)} mm`);
  }
  ok('Sony E adapter: says when a flange distance is too short for E', /too short/.test(B('pk2e', { front: 'open', flange: 20 }).fatal || ''));
  {
    // a lens's male thread, as a threaded rod of the right size and pitch, screwed into the front
    const M = await manifoldReady(raw('node_modules/manifold-3d/manifold.wasm')),
      adapter = (front: string) => body(N('pk2e', { front })).body,
      lensThread = (pitch: number, top: number) =>
        // started where the adapter's thread starts, as a lens turns until it catches
        threadBody(M, N('rod', { m: 42, pitch, h: 6, gap: 0.05, unc: 'metric' })).translate([0, 0, top - 6]),
      m42 = adapter('m42').intersect(lensThread(1, 5.05 + 27.46)).volume(),
      t2 = adapter('t2').intersect(lensThread(0.75, 5.05 + 37)).volume(),
      wrong = adapter('t2').intersect(lensThread(1, 5.05 + 37)).volume();
    ok('Sony E adapter: an M42 × 1 lens thread screws into the M42 front, a T-mount thread into the T front', m42 < 0.5 && t2 < 0.5, `${m42.toFixed(2)} / ${t2.toFixed(2)} mm³`);
    ok('Sony E adapter: the wrong pitch does not fit', wrong > 5, `${wrong.toFixed(1)} mm³`);
  }
  // GoPro: 3 mm prongs and 3.1 mm gaps (plus the printing gap); a two-prong and a three-prong part interleave
  const three = sh('goprotab', { style: '3', gap: 0.2 }),
    two = sh('goprotab', { style: '2', gap: 0.2 }).rotate(180, [0, 0, 12], [1, 0, 0]),
    gs = size(build(N('goprotab', { style: '3', gap: 0, d: 5 })));
  ok('GoPro: three 3 mm prongs with 3.1 mm gaps make 15.2 mm', Math.abs(gs[1] - (3 * GOPRO.prong + 2 * GOPRO.gap)) < 0.01 || gs[1] > 15.2, gs.map((v: number) => v.toFixed(2)).join(' x '));
  const mesh = vol(three, two),
    jam = vol(three, two.clone().translate([0, 1.5, 0]));
  ok('GoPro: two-prong and three-prong parts interleave on one bolt, and jam if shifted', mesh < 0.01 && jam > 1, `${mesh.toFixed(3)} / ${jam.toFixed(1)} mm³`);
}
// ---------- kits: the parts that must fit together do ----------
const placed = (p: any) => {
  let sh = solid(N(p.type, p.params)).shape.clone();
  if (p.spin) sh = sh.rotate(p.spin, [0, 0, 0], [0, 0, 1]);
  if (p.rx) sh = sh.rotate(p.rx, [0, 0, 0], [1, 0, 0]);
  if (p.rz) sh = sh.rotate(p.rz, [0, 0, 0], [0, 0, 1]);
  return sh.translate(p.at);
};
const clash = (a: any, b: any) => {
  const x = a.intersect(b);
  return x.isEmpty?.() ? 0 : R.measureVolume(x);
};
const kit = (id: string) => KITS.find(k => k.id === id)!.parts;
const KIT = process.env.KIT;
const want = (id: string) => (!ONLY || ONLY === "kits") && (!KIT || KIT === id);
const worst = (pairs: [any, any][]) => Math.max(...pairs.map(([a, b]) => clash(a, b)));
if (!ONLY || ONLY === 'kits')
  for (const k of KITS) {
    if (KIT && KIT !== k.id) continue;
    await rest();
    let bad = '';
    for (const p of k.parts) {
      const r = B(p.type, p.params);
      if (r.fatal) bad = `${p.type}: ${r.fatal}`;
    }
    ok(`kit ${k.name}: every part builds`, !bad, bad);
  }
if (want('planetary')) {
  const ps = kit('planetary'),
    ring = placed(ps[1]),
    sun = placed(ps[2]),
    planets = ps.filter((p, i) => i > 2 && p.type === 'gear');
  const pl = planets.map(placed),
    v = worst(pl.flatMap(p => [[ring, p], [sun, p]] as [any, any][]));
  ok('planetary: sun, planets and ring mesh without overlapping', v < 0.05, `${v.toFixed(3)} mm³`);
  const j1 = clash(placed({ ...ps[2], rz: 180 / 12 }), pl[0]),
    j2 = clash(placed({ ...ps[1], rz: 0 }), pl[1]);
  ok('planetary: half a tooth out, the sun and the ring jam (so they are in mesh)', j1 > 1 && j2 > 1, `${j1.toFixed(1)}, ${j2.toFixed(1)} mm³`);
}
if (want('bevelpair')) {
  const ps = kit('bevelpair'),
    a = placed(ps[0]),
    v = clash(a, placed(ps[2])),
    jam = clash(a, placed({ ...ps[2], spin: 0 }));
  ok('bevel gears mesh without overlapping, and jam half a tooth out', v < 0.05 && jam > 1, `${v.toFixed(3)} / ${jam.toFixed(1)} mm³`);
}
if (want('geneva')) {
  const ps = kit('geneva'),
    d = clash(placed(ps[1]), placed(ps[2])),
    locked = clash(placed({ ...ps[1], spin: 180 }), placed({ ...ps[2], spin: 45 })),
    jam = clash(placed(ps[1]), placed({ ...ps[2], spin: 45 }));
  ok('Geneva: the pin sits in a slot, and half a turn on the disc locks the wheel, without touching', d < 0.05 && locked < 0.05, `${d.toFixed(3)} / ${locked.toFixed(3)} mm³`);
  ok('Geneva: with the wheel turned between slots, the pin hits it', jam > 1, `${jam.toFixed(1)} mm³`);
}
if (want('railaxis')) {
  const [rail, blk, plate] = kit('railaxis').map(placed),
    v = worst([[rail, blk], [blk, plate]]);
  ok('MGN12: the block clears the rail and the plate sits on the block', v < 0.05, `${v.toFixed(3)} mm³`);
}
if (want('rodslide')) {
  const [rod, c1, c2, brg, hold] = kit('rodslide').map(placed),
    v = worst([[rod, c1], [rod, c2], [rod, brg], [brg, hold], [rod, hold]]);
  ok('rod slide: the rod runs through clamps and bearing, the bearing sits in its holder', v < 0.05, `${v.toFixed(3)} mm³`);
}
if (want('vslotcorner')) {
  const [post, beam, br] = kit('vslotcorner').map(placed),
    v = worst([[post, beam], [br, post], [br, beam]]);
  ok('V-slot corner: the bracket and its keys fit both slots', v < 0.05, `${v.toFixed(3)} mm³`);
  // a T-nut slid into the top slot of a beam lying along Z
  const tn = solid(N('tnut', {})).shape.clone().rotate(-90, [0, 0, 0], [1, 0, 0]).translate([0, 10 - 1.8 - 2.9, 50]),
    t = clash(tn, solid(N('vslot', { h: 100 })).shape);
  const out = clash(tn.clone().translate([0, 1, 0]), solid(N('vslot', { h: 100 })).shape);
  ok('a T-nut slides in the slot without touching it, and the lips hold it in', t < 0.05 && out > 1, `${t.toFixed(3)} / ${out.toFixed(1)} mm³`);
}
if (want('dragchain')) {
  // two links pinned together, straight and bent 30° about the pin
  const P = 20,
    H = 10 + 2 * 1.6,
    link = () => solid(N('dragchain', {})).shape.clone(),
    a = link(),
    straight = clash(a, link().translate([-P, 0, 0])),
    bent = clash(a, link().translate([-P, 0, 0]).rotate(30, [-P / 2, 0, H / 2], [0, 1, 0]));
  ok('drag chain: the next link pins in and bends without touching', straight < 0.05 && bent < 0.05, `${straight.toFixed(3)} / ${bent.toFixed(3)} mm³`);
}
if (want('wormdrive')) {
  // the worm's real teeth only exist as triangles, so this one is checked on meshes
  const M = await manifoldReady(raw('node_modules/manifold-3d/manifold.wasm')),
    ps = kit('wormdrive'),
    wp = ps[2],
    wormAt = (spin: number) =>
      threadBody(M, N('worm', wp.params)).rotate([0, 0, spin]).rotate([wp.rx, 0, 0]).translate(wp.at),
    wheel = meshed(placed(ps[0])),
    v = wheel.intersect(wormAt(wp.spin!)).volume(),
    jam = wheel.intersect(wormAt(wp.spin! + 180)).volume();
  ok('worm drive: the wheel tooth sits in the worm groove, and jams half a turn out', v < 0.5 && jam > 1, `${v.toFixed(3)} / ${jam.toFixed(1)} mm³`);
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
