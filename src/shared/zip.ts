// A small zip reader, for the bundles model sites hand out and for 3MF files (which are zips inside).
export interface Entry {
  name: string;
  size: number;
  data(): Promise<ArrayBuffer>;
}
/** True if the bytes start like a zip file. */
export const isZip = (b: ArrayBuffer) => b.byteLength > 30 && new DataView(b).getUint32(0, true) === 0x04034b50;
const LIMIT = 900e6;
/** Every file in a zip. Refuses damaged zips and ones that would unpack to more than 900 MB. */
export function unzip(b: ArrayBuffer): Entry[] {
  const d = new DataView(b),
    bad = () => new Error("That zip is damaged or isn't a zip.");
  let e = b.byteLength - 22;
  for (const lo = Math.max(0, e - 65600); e >= lo && d.getUint32(e, true) !== 0x06054b50; e--);
  if (e < 0 || b.byteLength < 22 || d.getUint32(e, true) !== 0x06054b50) throw bad();
  const n = d.getUint16(e + 10, true);
  let o = d.getUint32(e + 16, true),
    total = 0;
  const out: Entry[] = [],
    utf = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (o + 46 > b.byteLength || d.getUint32(o, true) !== 0x02014b50) throw bad();
    const how = d.getUint16(o + 10, true),
      packed = d.getUint32(o + 20, true),
      size = d.getUint32(o + 24, true),
      nl = d.getUint16(o + 28, true),
      at = d.getUint32(o + 42, true),
      name = utf.decode(new Uint8Array(b, o + 46, nl));
    o += 46 + nl + d.getUint16(o + 30, true) + d.getUint16(o + 32, true);
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\._)/.test(name)) continue;
    total += size;
    out.push({
      name,
      size,
      data: async () => {
        if (size > LIMIT || total > LIMIT * 4) throw new Error('That zip unpacks to something too big to open here.');
        if (at + 30 > b.byteLength || d.getUint32(at, true) !== 0x04034b50) throw bad();
        const s = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true),
          raw = b.slice(s, s + packed);
        if (how === 0) return raw;
        if (how !== 8) throw new Error("That zip is packed in a way this app can't read.");
        const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),
          buf = new Uint8Array(size);
        let k = 0;
        for (;;) {
          const { done, value } = await r.read();
          if (done) break;
          if (k + value.length > size) {
            void r.cancel();
            throw bad();
          }
          buf.set(value, k);
          k += value.length;
        }
        if (k !== size) throw bad();
        return buf.buffer;
      },
    });
  }
  return out;
}

// ---------- writing: plain stored entries, which every unzip tool opens ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
/** A zip file of the given files (stored, not compressed). */
export function zip(files: { name: string; data: Uint8Array | string }[]): Uint8Array {
  const enc = new TextEncoder(),
    parts: Uint8Array[] = [],
    cen: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data,
      name = enc.encode(f.name),
      crc = crc32(data),
      h = new Uint8Array(30 + name.length),
      dv = new DataView(h.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length),
      cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, off, true);
    c.set(name, 46);
    parts.push(h, data);
    cen.push(c);
    off += h.length + data.length;
  }
  const cl = cen.reduce((a, b) => a + b.length, 0),
    end = new Uint8Array(22),
    ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cl, true);
  ev.setUint32(16, off, true);
  const out = new Uint8Array(off + cl + 22);
  let p = 0;
  for (const x of [...parts, ...cen, end]) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}
