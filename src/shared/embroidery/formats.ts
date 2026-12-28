// Embroidery machine files. The byte layouts follow pyembroidery (MIT licence, Copyright (c) 2018 the pyembroidery
// authors, https://github.com/EmbroidePy/pyembroidery), which is also what the tests read the files back with.
//
//   DST  Tajima, and nearly every commercial machine        PES  Brother, Babylock, Bernina Deco (PES v1 with PEC)
//   PEC  Brother                                            JEF  Janome, Elna, Kenmore
//   EXP  Melco, Bernina                                     VP3  Husqvarna Viking, Pfaff
//   XXX  Singer                                             U01  Barudan
//
// Not written: Bernina ART (encrypted and compressed, undocumented) and Husqvarna HUS (compressed; only read by
// open tools). For those machines, VP3 or EXP is read by the same machines or their software.

import { Cmd, nearest, normalize, bounds, colorBlocks, type Design, type Stitch } from './design';
import { JEF_CHART, PEC_BLANK, PEC_CHART } from './charts';

class Out {
  b: number[] = [];
  get at() {
    return this.b.length;
  }
  u8(v: number) {
    this.b.push(v & 255);
  }
  i16le(v: number) {
    this.u8(v);
    this.u8(v >> 8);
  }
  i16be(v: number) {
    this.u8(v >> 8);
    this.u8(v);
  }
  i24le(v: number) {
    this.u8(v);
    this.u8(v >> 8);
    this.u8(v >> 16);
  }
  i24be(v: number) {
    this.u8(v >> 16);
    this.u8(v >> 8);
    this.u8(v);
  }
  i32le(v: number) {
    this.i16le(v & 0xffff);
    this.i16le((v >>> 16) & 0xffff);
  }
  i32be(v: number) {
    this.i16be((v >>> 16) & 0xffff);
    this.i16be(v & 0xffff);
  }
  f32le(v: number) {
    const a = new DataView(new ArrayBuffer(4));
    a.setFloat32(0, v, true);
    for (let i = 0; i < 4; i++) this.u8(a.getUint8(i));
  }
  str(s: string) {
    for (const c of new TextEncoder().encode(s)) this.u8(c);
  }
  bytes(a: number[]) {
    for (const v of a) this.u8(v);
  }
  /** Overwrites bytes already written. */
  put(at: number, f: (o: Out) => void) {
    const o = new Out();
    f(o);
    o.b.forEach((v, i) => (this.b[at + i] = v));
  }
  done() {
    return new Uint8Array(this.b);
  }
}
const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s);
/** Moves from one needle position to the next (whole units). */
function* moves(d: Design): Generator<[number, number, Cmd, Stitch]> {
  let x = 0,
    y = 0;
  for (const s of d.stitches) {
    const dx = Math.round(s.x - x),
      dy = Math.round(s.y - y);
    x += dx;
    y += dy;
    yield [dx, dy, s.c, s];
  }
}
const asciiName = (s: string) => s.replace(/[^\x20-\x7e]/g, '_');

// ---------- DST ----------
function dstRecord(x: number, y: number, c: Cmd): number[] {
  y = -y;
  let b0 = 0,
    b1 = 0,
    b2 = 0;
  if (c === Cmd.Jump) b2 |= 1 << 7;
  if (c === Cmd.Stitch || c === Cmd.Jump) {
    b2 |= 3;
    if (x > 40) ((b2 |= 1 << 2), (x -= 81));
    if (x < -40) ((b2 |= 1 << 3), (x += 81));
    if (x > 13) ((b1 |= 1 << 2), (x -= 27));
    if (x < -13) ((b1 |= 1 << 3), (x += 27));
    if (x > 4) ((b0 |= 1 << 2), (x -= 9));
    if (x < -4) ((b0 |= 1 << 3), (x += 9));
    if (x > 1) ((b1 |= 1 << 0), (x -= 3));
    if (x < -1) ((b1 |= 1 << 1), (x += 3));
    if (x > 0) ((b0 |= 1 << 0), (x -= 1));
    if (x < 0) ((b0 |= 1 << 1), (x += 1));
    if (y > 40) ((b2 |= 1 << 5), (y -= 81));
    if (y < -40) ((b2 |= 1 << 4), (y += 81));
    if (y > 13) ((b1 |= 1 << 5), (y -= 27));
    if (y < -13) ((b1 |= 1 << 4), (y += 27));
    if (y > 4) ((b0 |= 1 << 5), (y -= 9));
    if (y < -4) ((b0 |= 1 << 4), (y += 9));
    if (y > 1) ((b1 |= 1 << 7), (y -= 3));
    if (y < -1) ((b1 |= 1 << 6), (y += 3));
    if (y > 0) ((b0 |= 1 << 7), (y -= 1));
    if (y < 0) ((b0 |= 1 << 6), (y += 1));
    if (x !== 0 || y !== 0) throw new Error('A DST move is longer than 12.1 mm.');
  } else if (c === Cmd.Color) b2 = 0b11000011;
  else if (c === Cmd.End) b2 = 0b11110011;
  return [b0, b1, b2];
}
export function writeDST(d0: Design): Uint8Array {
  const d = normalize(d0, 121, 121),
    o = new Out(),
    [l, t, r, b] = bounds(d),
    last = d.stitches[d.stitches.length - 1];
  o.str(`LA:${pad(asciiName(d.name), 16)}\r`);
  o.str(`ST:${padL(String(d.stitches.length), 7)}\r`);
  o.str(`CO:${padL(String(d.stitches.filter(s => s.c === Cmd.Color).length), 3)}\r`);
  o.str(`+X:${padL(String(Math.abs(r)), 5)}\r`);
  o.str(`-X:${padL(String(Math.abs(l)), 5)}\r`);
  o.str(`+Y:${padL(String(Math.abs(b)), 5)}\r`);
  o.str(`-Y:${padL(String(Math.abs(t)), 5)}\r`);
  const ax = last.x,
    ay = -last.y;
  o.str(`AX:${ax >= 0 ? '+' : '-'}${padL(String(Math.abs(ax)), 5)}\r`);
  o.str(`AY:${ay >= 0 ? '+' : '-'}${padL(String(Math.abs(ay)), 5)}\r`);
  o.str(`MX:+${padL('0', 5)}\r`);
  o.str(`MY:+${padL('0', 5)}\r`);
  o.str(`PD:******\r`);
  o.u8(0x1a);
  while (o.at < 512) o.u8(0x20);
  for (const [dx, dy, c] of moves(d)) {
    if (c === Cmd.Trim) {
      // DST has no trim: three jumps that go nowhere, which machines take as one
      o.bytes(dstRecord(2, 2, Cmd.Jump));
      o.bytes(dstRecord(-4, -4, Cmd.Jump));
      o.bytes(dstRecord(2, 2, Cmd.Jump));
    } else o.bytes(dstRecord(dx, dy, c));
  }
  return o.done();
}

// ---------- EXP ----------
export function writeEXP(d0: Design): Uint8Array {
  const d = normalize(d0, 127, 127),
    o = new Out();
  for (const [dx, dy, c] of moves(d)) {
    if (c === Cmd.Stitch) o.bytes([dx, -dy]);
    else if (c === Cmd.Jump) o.bytes([0x80, 0x04, dx, -dy]);
    else if (c === Cmd.Trim) o.bytes([0x80, 0x80, 0x07, 0x00]);
    else if (c === Cmd.Color) o.bytes([0x80, 0x01, 0x00, 0x00]);
  }
  return o.done();
}

// ---------- JEF ----------
export function writeJEF(d0: Design, date = new Date()): Uint8Array {
  const d = normalize(d0, 127, 127),
    o = new Out(),
    chart = JEF_CHART.slice(),
    palette: number[] = [];
  let lastIndex = -1,
    lastRgb = -1;
  for (const th of d.threads) {
    let i = nearest(th.rgb, chart);
    if (i === lastIndex && th.rgb !== lastRgb) {
      // two different threads landing on one chart colour: take the next nearest for the second
      const keep = chart[i];
      chart[i] = null;
      i = nearest(th.rgb, chart);
      chart[lastIndex] = keep;
    }
    palette.push(i);
    lastIndex = i;
    lastRgb = th.rgb;
  }
  const colors = palette.length,
    p2 = (n: number) => String(n).padStart(2, '0'),
    stamp = `${date.getFullYear()}${p2(date.getMonth() + 1)}${p2(date.getDate())}${p2(date.getHours())}${p2(date.getMinutes())}${p2(date.getSeconds())}`;
  o.i32le(0x74 + colors * 8);
  o.i32le(0x14);
  o.str(stamp);
  o.u8(0);
  o.u8(0);
  o.i32le(colors);
  let points = 1;
  for (const s of d.stitches) {
    if (s.c === Cmd.Stitch) points += 1;
    else if (s.c === Cmd.Jump || s.c === Cmd.Color) points += 2;
    else if (s.c === Cmd.End) break;
  }
  o.i32le(points);
  const [l, t, r, b] = bounds(d),
    w = Math.round(r - l),
    h = Math.round(b - t);
  o.i32le(w < 500 && h < 500 ? 1 : w < 1260 && h < 1100 ? 3 : w < 1400 && h < 2000 ? 2 : w < 2000 && h < 2000 ? 4 : 0);
  const hw = Math.round(w / 2),
    hh = Math.round(h / 2);
  o.i32le(hw);
  o.i32le(hh);
  o.i32le(hw);
  o.i32le(hh);
  const edge = (x: number, y: number) => {
    const ok = Math.min(x, y) >= 0;
    for (const v of [x, y, x, y]) o.i32le(ok ? v : -1);
  };
  edge(550 - hw, 550 - hh);
  edge(250 - hw, 250 - hh);
  edge(700 - hw, 1000 - hh);
  edge(700 - hw, 1000 - hh);
  for (const p of palette) o.i32le(p);
  for (let i = 0; i < colors; i++) o.i32le(0x0d);
  for (const [dx, dy, c] of moves(d)) {
    if (c === Cmd.Stitch) o.bytes([dx, -dy]);
    else if (c === Cmd.Color) o.bytes([0x80, 0x01, dx, -dy]);
    else if (c === Cmd.Jump) o.bytes([0x80, 0x02, dx, -dy]);
    else if (c === Cmd.End) break;
  }
  o.bytes([0x80, 0x10]);
  return o.done();
}

// ---------- PEC (and PES, which carries a PEC part) ----------
function pecValue(o: Out, v: number, long = false, flag = 0) {
  if (!long && v > -64 && v < 63) o.u8(v & 0x7f);
  else {
    let x = v & 0x0fff;
    x |= 0x8000;
    x |= flag << 8;
    o.u8(x >> 8);
    o.u8(x);
  }
}
/** Thread indices in the PEC chart, each distinct thread getting its own chart entry. */
function pecPalette(d: Design): number[] {
  const chart = PEC_CHART.slice(),
    lookup: ([number] | null)[] = chart.map(() => null),
    seen = new Set<number>();
  for (const th of d.threads) {
    if (seen.has(th.rgb)) continue;
    seen.add(th.rgb);
    const i = nearest(th.rgb, chart);
    if (i < 0) break;
    chart[i] = null;
    lookup[i] = [th.rgb];
  }
  return d.threads.map(th => nearest(th.rgb, lookup));
}
function pecGraphic(stitches: Stitch[], ext: [number, number, number, number], buffer: number): number[] {
  const g = PEC_BLANK.slice(),
    stride = 6,
    gw = stride * 8,
    gh = g.length / stride,
    dw = ext[2] - ext[0] || 1,
    dh = ext[3] - ext[1] || 1,
    scale = Math.min((gw - buffer) / dw, (gh - buffer) / dh),
    tx = -((ext[2] + ext[0]) / 2) * scale + gw / 2,
    ty = -((ext[3] + ext[1]) / 2) * scale + gh / 2;
  for (const s of stitches) {
    const x = Math.floor(s.x * scale + tx),
      y = Math.floor(s.y * scale + ty),
      i = y * stride + Math.trunc(x / 8);
    if (i >= 0 && i < g.length) g[i] |= 1 << (((x % 8) + 8) % 8);
  }
  return g;
}
function writePec(o: Out, d: Design) {
  const ext = bounds(d),
    idx = pecPalette(d);
  o.str(`LA:${pad(asciiName(d.name).slice(0, 8), 16)}\r`);
  o.bytes([0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0xff, 0x00]);
  o.u8(48 / 8);
  o.u8(38);
  if (idx.length) {
    o.bytes(new Array(12).fill(0x20));
    if (idx.length - 1 >= 255) throw new Error('A PEC file holds at most 255 colour changes.');
    o.u8(idx.length - 1);
    o.bytes(idx);
  } else o.bytes([0x20, 0x20, 0x20, 0x20, 0x64, 0x20, 0x00, 0x20, 0x00, 0x20, 0x20, 0x20, 0xff]);
  for (let i = idx.length; i < 463; i++) o.u8(0x20);
  // the stitch block
  const start = o.at;
  o.bytes([0, 0]);
  o.i24le(0);
  o.bytes([0x31, 0xff, 0xf0]);
  o.i16le(Math.round(ext[2] - ext[0]));
  o.i16le(Math.round(ext[3] - ext[1]));
  o.i16le(0x1e0);
  o.i16le(0x1b0);
  let colorTwo = true,
    jumping = true,
    init = true;
  for (const [dx, dy, c] of moves(d)) {
    if (c === Cmd.Stitch) {
      if (jumping) {
        if (dx !== 0 && dy !== 0) (pecValue(o, 0), pecValue(o, 0));
        jumping = false;
      }
      pecValue(o, dx);
      pecValue(o, dy);
    } else if (c === Cmd.Jump) {
      jumping = true;
      const flag = init ? 0x10 : 0x20;
      pecValue(o, dx, true, flag);
      pecValue(o, dy, true, flag);
    } else if (c === Cmd.Color) {
      if (jumping) {
        pecValue(o, 0);
        pecValue(o, 0);
        jumping = false;
      }
      o.bytes([0xfe, 0xb0, colorTwo ? 2 : 1]);
      colorTwo = !colorTwo;
    } else if (c === Cmd.End) {
      o.u8(0xff);
      break;
    }
    init = false;
  }
  const len = o.at - start;
  o.put(start + 2, x => x.i24le(len));
  // the previews: the whole design, then each colour
  o.bytes(
    pecGraphic(
      d.stitches.filter(s => s.c === Cmd.Stitch),
      ext,
      4,
    ),
  );
  for (const blk of colorBlocks(d))
    o.bytes(
      pecGraphic(
        blk.stitches.filter(s => s.c === Cmd.Stitch),
        ext,
        5,
      ),
    );
}
export function writePEC(d0: Design): Uint8Array {
  const d = normalize(d0, 2047, 2047),
    o = new Out();
  o.str('#PEC0001');
  writePec(o, d);
  return o.done();
}
export function writePES(d0: Design): Uint8Array {
  const d = normalize(d0, 2047, 2047),
    o = new Out(),
    ext = bounds(d),
    cx = (ext[2] + ext[0]) / 2,
    cy = (ext[3] + ext[1]) / 2,
    left = ext[0] - cx,
    top = ext[1] - cy,
    right = ext[2] - cx,
    bottom = ext[3] - cy;
  o.str('#PES0001');
  const pecAt = o.at;
  o.i32le(0);
  const any = d.stitches.length > 1;
  o.i16le(1);
  o.i16le(1);
  o.i16le(any ? 1 : 0);
  o.i16le(any ? 0xffff : 0);
  o.i16le(0);
  if (any) {
    const s16 = (s: string) => (o.i16le(s.length), o.str(s));
    s16('CEmbOne');
    // the sewing-segment header
    const width = right - left,
      height = bottom - top;
    for (let i = 0; i < 8; i++) o.i16le(0);
    o.f32le(1);
    o.f32le(0);
    o.f32le(0);
    o.f32le(1);
    o.f32le(350 + 1300 / 2 - width / 2);
    o.f32le(100 + height + 1800 / 2 - height / 2);
    o.i16le(1);
    o.i16le(0);
    o.i16le(0);
    o.i16le(Math.trunc(width));
    o.i16le(Math.trunc(height));
    o.bytes([0, 0, 0, 0, 0, 0, 0, 0]);
    const sectionsAt = o.at;
    o.i16le(0);
    o.i16le(0xffff);
    o.i16le(0);
    s16('CSewSeg');
    // segments: runs of stitches and the jumps between them, each with its thread's chart number
    const ax = left + cx,
      ay = bottom + cy,
      chart = PEC_CHART;
    let k = 0,
      code = nearest(d.threads[0]?.rgb ?? 0, chart),
      sx = 0,
      sy = 0,
      section = 0,
      prev = -1,
      flag = -1;
    const log: [number, number][] = [];
    // command blocks: consecutive stitches with the same command
    const blocks: Stitch[][] = [];
    for (const s of d.stitches) {
      const lastB = blocks[blocks.length - 1];
      if (lastB && lastB[0].c === s.c) lastB.push(s);
      else blocks.push([s]);
    }
    for (const blk of blocks) {
      const c = blk[0].c;
      let pts: [number, number][] = [],
        f = 0;
      if (c === Cmd.Jump) {
        const lp = blk[blk.length - 1];
        pts = [
          [sx - ax, sy - ay],
          [lp.x - ax, lp.y - ay],
        ];
        f = 1;
      } else if (c === Cmd.Color) {
        k++;
        code = nearest(d.threads[k]?.rgb ?? 0, chart);
        continue;
      } else if (c === Cmd.Stitch) {
        for (const s of blk) {
          sx = s.x;
          sy = s.y;
          pts.push([sx - ax, sy - ay]);
        }
        f = 0;
      } else continue;
      if (flag !== -1) o.i16le(0x8003);
      flag = f;
      if (prev !== code) {
        log.push([section, code]);
        prev = code;
      }
      o.i16le(f);
      o.i16le(code);
      o.i16le(pts.length);
      for (const [px, py] of pts) {
        o.i16le(Math.trunc(px));
        o.i16le(Math.trunc(py));
      }
      section++;
    }
    o.i16le(log.length);
    for (const [s, c] of log) {
      o.i16le(s);
      o.i16le(c);
    }
    o.put(sectionsAt, x => x.i16le(section));
    o.i16le(0);
    o.i16le(0);
  }
  const at = o.at;
  o.put(pecAt, x => x.i32le(at));
  writePec(o, d);
  return o.done();
}

// ---------- VP3 ----------
function vp3s16(o: Out, s: string) {
  o.i16be(s.length * 2);
  for (const ch of s) o.i16be(ch.charCodeAt(0));
}
function vp3s8(o: Out, s: string) {
  const b = new TextEncoder().encode(s);
  o.i16be(b.length);
  o.bytes([...b]);
}
function vp3Patch(o: Out, at: number) {
  const n = o.at - at - 4;
  o.put(at, x => x.i32be(n));
}
export function writeVP3(d0: Design): Uint8Array {
  const d = normalize(d0, 255, 3200),
    o = new Out(),
    ext = bounds(d);
  o.str('%vsm%');
  o.u8(0);
  vp3s16(o, 'Produced by     Software Ltd');
  o.bytes([0, 2, 0]);
  const fileAt = o.at;
  o.i32be(0);
  vp3s16(o, '');
  const blocks = colorBlocks(d);
  // pyembroidery's blocks end with the colour change; ours start after it: same stitches, same positions
  o.i32be(Math.trunc(ext[2] * 100));
  o.i32be(Math.trunc(ext[1] * -100));
  o.i32be(Math.trunc(ext[0] * 100));
  o.i32be(Math.trunc(ext[3] * -100));
  o.i32be(d.stitches.filter(s => s.c !== Cmd.End).length);
  o.u8(0);
  o.u8(blocks.length);
  o.u8(12);
  o.u8(0);
  o.u8(1);
  // the one design block
  o.bytes([0, 3, 0]);
  const designAt = o.at;
  o.i32be(0);
  const width = ext[2] - ext[0],
    height = ext[3] - ext[1],
    hw = width / 2,
    hh = height / 2,
    cx = ext[2] - hw,
    cy = ext[3] - hh;
  o.i32be(Math.trunc(cx) * 100);
  o.i32be(Math.trunc(cy) * -100);
  o.bytes([0, 0, 0]);
  o.i32be(Math.trunc(hw) * -100);
  o.i32be(Math.trunc(hw) * 100);
  o.i32be(Math.trunc(hh) * -100);
  o.i32be(Math.trunc(hh) * 100);
  o.i32be(Math.trunc(width) * 100);
  o.i32be(Math.trunc(height) * 100);
  vp3s16(o, '');
  o.bytes([0x64, 0x64]);
  o.i32be(4096);
  o.i32be(0);
  o.i32be(0);
  o.i32be(4096);
  o.str('xxPP');
  o.bytes([1, 0]);
  vp3s16(o, 'Produced by     Software Ltd');
  o.i16be(blocks.length);
  // where each colour starts: the needle's place at the colour change before it (0, 0 for the first)
  const starts: [number, number][] = [[0, 0]];
  for (const s of d.stitches) if (s.c === Cmd.Color) starts.push([s.x, s.y]);
  blocks.forEach((blk, bi) => {
    const st = blk.stitches;
    o.bytes([0, 5, 0]);
    const blkAt = o.at;
    o.i32be(0);
    const [fx, fy] = starts[bi],
      lx = st.length ? st[st.length - 1].x : bi ? fx : 0,
      ly = st.length ? st[st.length - 1].y : bi ? fy : 0;
    o.i32be(Math.trunc(fx - cx) * 100);
    o.i32be(Math.trunc(-(fy - cy)) * 100);
    o.bytes([1, 0]);
    o.i24be(blk.thread.rgb);
    o.bytes([0, 0, 0, 5, 0x28]);
    vp3s8(o, '');
    vp3s8(o, blk.thread.name || '#' + blk.thread.rgb.toString(16).padStart(6, '0'));
    vp3s8(o, '');
    o.i32be(Math.trunc(lx - fx) * 100);
    o.i32be(Math.trunc(-(ly - fy)) * 100);
    // the stitches
    o.bytes([0, 1, 0]);
    const stAt = o.at;
    o.i32be(0);
    o.bytes([0x0a, 0xf6, 0x00]);
    let x = fx,
      y = fy;
    for (const s of st) {
      if (s.c === Cmd.End || s.c === Cmd.Trim) {
        o.bytes([0x80, 0x03]);
        if (s.c === Cmd.End) break;
        continue;
      }
      if (s.c !== Cmd.Stitch) continue;
      const dx = Math.trunc(s.x - x),
        dy = Math.trunc(s.y - y);
      x += dx;
      y += dy;
      if (dx >= -127 && dx <= 127 && dy >= -127 && dy <= 127) o.bytes([dx, dy]);
      else {
        o.bytes([0x80, 0x01]);
        o.i16be(dx);
        o.i16be(dy);
        o.bytes([0x80, 0x02]);
      }
    }
    vp3Patch(o, stAt);
    o.u8(0);
    vp3Patch(o, blkAt);
  });
  vp3Patch(o, designAt);
  vp3Patch(o, fileAt);
  return o.done();
}

// ---------- XXX ----------
export function writeXXX(d0: Design): Uint8Array {
  const d = normalize(d0, 124, 124),
    o = new Out(),
    st = d.stitches,
    [l, t, r, b] = bounds(d),
    last = st[st.length - 1];
  for (let i = 0; i < 0x17; i++) o.u8(0);
  o.i32le(st.length - 1);
  for (let i = 0; i < 0x0c; i++) o.u8(0);
  o.i32le(d.threads.length);
  o.i16le(0);
  o.i16le(Math.trunc(r - l));
  o.i16le(Math.trunc(b - t));
  o.i16le(Math.trunc(last.x));
  o.i16le(Math.trunc(-last.y));
  o.i16le(Math.trunc(-l));
  o.i16le(Math.trunc(b));
  for (let i = 0; i < 0x42; i++) o.u8(0);
  o.i16le(0);
  o.i16le(0);
  for (let i = 0; i < 0x73; i++) o.u8(0);
  o.i16le(0x20);
  for (let i = 0; i < 8; i++) o.u8(0);
  const endAt = o.at;
  o.i32le(0);
  for (const [dx, dy, c] of moves(d)) {
    if (c === Cmd.Color) o.bytes([0x7f, 0x08, dx, -dy]);
    else if (c === Cmd.End) break;
    else if (c === Cmd.Stitch) {
      if (dx > -124 && dx < 124 && dy > -124 && dy < 124) o.bytes([dx, -dy]);
      else {
        o.u8(0x7d);
        o.i16le(dx);
        o.i16le(-dy);
      }
    } else if (c === Cmd.Trim) o.bytes([0x7f, 0x03, dx, -dy]);
    else if (c === Cmd.Jump) o.bytes([0x7f, 0x01, dx, -dy]);
  }
  const end = o.at;
  o.put(endAt, x => x.i32le(end));
  o.bytes([0x7f, 0x7f, 0x02, 0x14]);
  o.u8(0);
  o.u8(0);
  for (const th of d.threads) o.bytes([0, (th.rgb >> 16) & 255, (th.rgb >> 8) & 255, th.rgb & 255]);
  for (let i = 0; i < 21 - d.threads.length; i++) o.i32le(0);
  o.i32le(0xffffff00);
  o.u8(0);
  o.u8(1);
  return o.done();
}

// ---------- U01 ----------
export function writeU01(d0: Design): Uint8Array {
  const d = normalize(d0, 127, 127),
    o = new Out(),
    st = d.stitches;
  for (let i = 0; i < 0x80; i++) o.u8(0x30);
  const [l, t, r, b] = bounds(d);
  o.i16le(Math.trunc(l));
  o.i16le(-Math.trunc(b));
  o.i16le(Math.trunc(r));
  o.i16le(-Math.trunc(t));
  o.i32le(0);
  o.i32le(st.length + 1);
  const last = st[st.length - 1];
  o.i16le(Math.trunc(last.x));
  o.i16le(-Math.trunc(last.y));
  while (o.at < 0x100) o.u8(0);
  let needle = 1;
  for (const [dx, dy, c] of moves(d)) {
    let cmd = 0x80;
    if (dy >= 0) cmd |= 0x40;
    if (dx <= 0) cmd |= 0x20;
    const ax = Math.abs(dx),
      ay = Math.abs(dy);
    if (c === Cmd.Stitch) o.bytes([cmd, ay, ax]);
    else if (c === Cmd.Jump) o.bytes([cmd | 0x01, ay, ax]);
    else if (c === Cmd.Trim) o.bytes([cmd | 0x07, ay, ax]);
    else if (c === Cmd.Color) {
      // Barudan machines change thread by needle number
      needle = needle >= 15 ? 1 : needle + 1;
      o.bytes([(cmd | 0x08) + needle, ay, ax]);
    } else if (c === Cmd.End) break;
  }
  o.bytes([0xf8, 0, 0]);
  return o.done();
}

export interface Format {
  ext: string;
  name: string;
  /** Machines that read it. */
  for: string;
  write: (d: Design) => Uint8Array;
}
export const FORMATS: Format[] = [
  {
    ext: 'dst',
    name: 'Tajima DST',
    for: 'Tajima and most commercial machines; read by nearly every brand',
    write: writeDST,
  },
  { ext: 'pes', name: 'Brother PES', for: 'Brother, Babylock, Bernina Deco', write: writePES },
  { ext: 'pec', name: 'Brother PEC', for: 'older Brother machines', write: writePEC },
  { ext: 'jef', name: 'Janome JEF', for: 'Janome, Elna, Kenmore', write: d => writeJEF(d) },
  { ext: 'exp', name: 'Melco EXP', for: 'Melco, Bernina', write: writeEXP },
  { ext: 'vp3', name: 'Husqvarna VP3', for: 'Husqvarna Viking, Pfaff', write: writeVP3 },
  { ext: 'xxx', name: 'Singer XXX', for: 'Singer (Futura and others)', write: writeXXX },
  { ext: 'u01', name: 'Barudan U01', for: 'Barudan', write: writeU01 },
];
