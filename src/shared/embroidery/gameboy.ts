// The Game Boy embroidery machines: the Jaguar JN-2000 with its EM-2000 embroidery arm (and the JN-100 and the
// Singer IZEK 1500 for plain stitching), which take their stitches from a Game Boy over the link cable.
//
// Everything here follows Shonumi's hardware notes (https://shonumi.github.io/dandocs.html, "Sewing Machines") and
// how his emulator GBE+ reads the bytes (read for behaviour only; none of its code is used):
//   - a pattern starts with 0x80, 0x80, 0x80, 0x86; between and after patterns, 0x80 asks the machine its status
//   - packets are 128 bytes: the first starts with a header (0xB9, two checksum-seed bytes, 0x00, 0x00, then where
//     the first stitch is, X and Y, 16 bits each), and each ends with a 16-bit sum of its bytes
//   - 0xC1 starts a path of stitches; each stitch is an X byte and a Y byte, a move of 0 to 16 steps, bit 6 giving
//     the direction (set: left for X, down for Y); the machine stitches once per pair
//   - 0xE7 ends a path (the 4 bytes after it are still read as moves: two zero moves are sent)
//   - 0xBE ... 0xBD moves the arm without stitching ("shift"): 16-bit X then Y, more shifts after 0xFF
//   - 0xBB ends a packet that has another after it (which starts 0xB9); the last ends 0xBC, zeros, 0xBF
//   - the embroidery area: X from 0xFED0 (left) to 0xFFFF (right), Y from 0xFE30 (bottom) to 0xFFFF (top)
// Not in the notes, so settings here: how far one step is in millimetres (stitch the calibration square and
// measure it) and which byte of the checksum comes first.

import { Cmd, colorBlocks, type Design } from './design';

export const AREA = { w: 0xffff - 0xfed0, h: 0xffff - 0xfe30 }; // 303 × 463 steps
export const START = [0x80, 0x80, 0x80, 0x86];
export const STATUS = {
  largeHoop: 0x01,
  arm: 0x02,
  smallHoop: 0x04,
  sw: 0x20,
  pedal: 0x40,
  paused: 0x80,
};
export interface GBOptions {
  /** Millimetres per step, measured from the calibration square. */
  step: number;
  /** Checksum byte order: low byte first ('le') or high byte first ('be'). */
  order?: 'le' | 'be';
  /** The checksum seed in the header. */
  seed?: number;
}
export interface GBSession {
  /** Which thread this session sews. */
  thread: number;
  /** Every byte to send, start code included. */
  bytes: number[];
  packets: number;
  stitches: number;
}

/** One stitch byte: a move of −16…16 steps. */
const mx = (d: number) => (d >= 0 ? d : 0x40 | -d);
const my = (d: number) => (d > 0 ? 0x40 | d : -d); // y down: bit 6 set moves down

/** A sentence saying why the design can't go to the machine, or ''. */
export function gbProblem(d: Design, o: GBOptions): string {
  if (!(o.step > 0))
    return 'Stitch the calibration square and type how big it came out, so steps can be turned into millimetres.';
  const pts = d.stitches.filter(s => s.c === Cmd.Stitch);
  if (!pts.length) return 'The design has no stitches.';
  const xs = pts.map(s => s.x / 10 / o.step),
    ys = pts.map(s => s.y / 10 / o.step),
    w = Math.max(...xs) - Math.min(...xs),
    h = Math.max(...ys) - Math.min(...ys);
  if (w > AREA.w || h > AREA.h)
    return `The design is ${((w * o.step) | 0) + 1} × ${((h * o.step) | 0) + 1} mm, and the embroidery arm reaches ${(AREA.w * o.step) | 0} × ${(AREA.h * o.step) | 0} mm. Make it smaller.`;
  return '';
}

/**
 * The design as link-cable sessions, one per thread: the machine sews one colour, you change thread and send the
 * next. The design is centred in the arm's reach.
 */
export function gbSessions(d: Design, o: GBOptions): GBSession[] {
  const problem = gbProblem(d, o);
  if (problem) throw new Error(problem);
  const all = d.stitches.filter(s => s.c === Cmd.Stitch),
    sx = (v: number) => Math.round(v / 10 / o.step),
    xs = all.map(s => sx(s.x)),
    ys = all.map(s => sx(s.y)),
    // steps from the area's left and top edges, centred
    offX = Math.round((AREA.w - (Math.max(...xs) - Math.min(...xs))) / 2) - Math.min(...xs),
    offY = Math.round((AREA.h - (Math.max(...ys) - Math.min(...ys))) / 2) - Math.min(...ys);
  return colorBlocks(d)
    .map((blk, thread) => ({ blk, thread }))
    .filter(({ blk }) => blk.stitches.some(s => s.c === Cmd.Stitch))
    .map(({ blk, thread }) => {
      // groups that must stay inside one packet
      const groups: number[][] = [];
      let at: [number, number] | null = null,
        stitches = 0,
        first: [number, number] | null = null,
        inPath = false;
      const moveTo = (x: number, y: number, sew: boolean) => {
        if (!at) {
          at = [x, y];
          first = [x, y];
          groups.push([0xc1]);
          inPath = true;
          return;
        }
        let dx = x - at[0],
          dy = y - at[1];
        if (sew) {
          if (!inPath) {
            groups.push([0xc1]);
            inPath = true;
          }
          // long stitches become several, at most 16 steps each way
          const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 16));
          let px = at[0],
            py = at[1];
          for (let i = 1; i <= n; i++) {
            const tx = at[0] + Math.round((dx * i) / n),
              ty = at[1] + Math.round((dy * i) / n);
            groups.push([mx(tx - px), my(ty - py)]);
            stitches++;
            px = tx;
            py = ty;
          }
        } else {
          if (!dx && !dy) return;
          if (inPath) {
            groups.push([0xe7, 0, 0, 0, 0]);
            inPath = false;
          }
          // shifts of at most 64 steps each way, so no shift byte looks like a control code
          const sh: number[] = [0xbe];
          while (dx || dy) {
            const ex = Math.max(-64, Math.min(64, dx)),
              ey = Math.max(-64, Math.min(64, dy)),
              vx = ex < 0 ? 0x10000 + ex : ex,
              vy = ey > 0 ? 0x10000 - ey : -ey;
            if (sh.length > 1) sh.push(0xff);
            sh.push(vx & 255, vx >> 8, vy & 255, vy >> 8);
            dx -= ex;
            dy -= ey;
          }
          sh.push(0xbd);
          groups.push(sh);
        }
        at = [x, y];
      };
      for (const s of blk.stitches) {
        if (s.c !== Cmd.Stitch && s.c !== Cmd.Jump) continue;
        moveTo(sx(s.x) + offX, sx(s.y) + offY, s.c === Cmd.Stitch);
      }
      if (inPath) groups.push([0xe7, 0, 0, 0, 0]);
      // the header: where the first stitch is, in the machine's absolute numbers
      const [fx, fy] = first!,
        X = 0xfed0 + fx,
        Y = 0xffff - fy,
        seed = (o.seed ?? 0) & 0xffff,
        header = [0xb9, seed & 255, seed >> 8, 0, 0, X & 255, X >> 8, Y & 255, Y >> 8];
      // packets: the stream cut into 128-byte packets, as the Game Boy does (a stitch or a shift may be split
      // across two; the machine carries on where it left off)
      const data = groups.flat(),
        packets: number[][] = [];
      let k = 0;
      for (let n = 0; ; n++) {
        const head = n === 0 ? header : [0xb9],
          cap = 128 - 2 - head.length; // bytes for data and the end code(s)
        if (data.length - k <= cap - 2) {
          const p = [...head, ...data.slice(k), 0xbc];
          while (p.length < 125) p.push(0);
          p.push(0xbf);
          packets.push(p);
          break;
        }
        packets.push([...head, ...data.slice(k, k + cap - 1), 0xbb]);
        k += cap - 1;
      }
      const bytes = [...START];
      for (const p of packets) {
        let sum = 0;
        for (const v of p) sum = (sum + v) & 0xffff;
        bytes.push(...p, ...(o.order === 'be' ? [sum >> 8, sum & 255] : [sum & 255, sum >> 8]));
      }
      return { thread, bytes, packets: packets.length, stitches };
    });
}

/** The calibration square: a run of stitches round a square 100 steps a side, centred, as one session. */
export function gbCalibration(o: Omit<GBOptions, 'step'>): GBSession {
  const n = 100,
    d: Design = {
      name: 'calibration',
      threads: [{ rgb: 0, name: '' }],
      stitches: [
        { x: 0, y: 0, c: Cmd.Jump },
        ...[
          [n, 0],
          [n, n],
          [0, n],
          [0, 0],
        ].map(([x, y]) => ({ x: x * 10, y: y * 10, c: Cmd.Stitch })),
      ],
    };
  return gbSessions(d, { ...o, step: 1 })[0];
}

/**
 * Reads a session back the way the machine does (from the notes): the stitched positions, in steps from the area's
 * left and top edges. Used to check what is sent.
 */
export function gbDecode(bytes: number[]): {
  stitches: [number, number][];
  moves: [number, number][];
  checksums: boolean;
  packets: number;
} {
  let i = 0;
  for (const b of START) if (bytes[i++] !== b) throw new Error('No start code.');
  let ok = true,
    packets = 0,
    x = 0,
    y = 0;
  const data: number[] = [];
  for (;;) {
    const p = bytes.slice(i, i + 128);
    if (p.length < 128) throw new Error('A packet is short.');
    i += 128;
    let sum = 0;
    for (const b of p.slice(0, 126)) sum = (sum + b) & 0xffff;
    if (!((p[126] === (sum & 255) && p[127] === sum >> 8) || (p[127] === (sum & 255) && p[126] === sum >> 8)))
      ok = false;
    if (p[0] !== 0xb9) throw new Error('A packet does not start with 0xB9.');
    let k = 1;
    if (packets === 0) {
      x = (p[5] | (p[6] << 8)) - 0xfed0;
      y = 0xffff - (p[7] | (p[8] << 8));
      k = 9;
    }
    packets++;
    if (p[125] === 0xbb) {
      data.push(...p.slice(k, 125));
      continue;
    }
    if (p[125] !== 0xbf) throw new Error('A packet ends without 0xBB or 0xBF.');
    const end = p.lastIndexOf(0xbc, 124);
    if (end < k) throw new Error('The last packet has no 0xBC.');
    data.push(...p.slice(k, end));
    break;
  }
  const out: [number, number][] = [],
    moves: [number, number][] = [];
  let pend: number | null = null;
  for (let k = 0; k < data.length; k++) {
    const b = data[k];
    if (b >= 0xc1 && b <= 0xc4) {
      pend = null;
      continue;
    }
    if (b === 0xc7 || b === 0xe7 || b === 0xf7) {
      for (let j = 1; j <= 4; j++)
        if (data[k + j] !== 0) throw new Error('Bytes after a path end should be zero moves here.');
      k += 4;
      pend = null;
      continue;
    }
    if (b === 0xbe) {
      k++;
      for (;;) {
        const vx = data[k] | (data[k + 1] << 8),
          vy = data[k + 2] | (data[k + 3] << 8);
        x += vx >= 0xff00 ? -(0x10000 - vx) : vx & 0xff;
        y += vy >= 0xff00 ? 0x10000 - vy : -(vy & 0xff);
        k += 4;
        if (data[k] === 0xff) {
          k++;
          continue;
        }
        if (data[k] !== 0xbd) throw new Error('A shift is not closed.');
        break;
      }
      continue;
    }
    if ((b & 0x3f) > 16 || b > 0x50) throw new Error(`0x${b.toString(16)} is not a move.`);
    if (pend === null) pend = b;
    else {
      const mx = pend & 0x40 ? -(pend - 0x40) : pend,
        my = b & 0x40 ? b - 0x40 : -b;
      x += mx;
      y += my;
      out.push([x, y]);
      moves.push([mx, my]);
      pend = null;
    }
  }
  if (pend !== null) throw new Error('A move has an X and no Y.');
  return { stitches: out, moves, checksums: ok, packets };
}
