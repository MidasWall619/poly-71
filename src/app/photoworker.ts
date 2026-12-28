// Photos to a solid, off the main thread: the photos are read and made smaller here, then the whole scan runs
// (see ../shared/photo/scan.ts). Messages out: { progress: [what, 0 to 1] }, then { done } or { error }.
import { scan, type ScanOptions } from '../shared/photo/scan';
import { stl } from '../shared/photo/carve';
import type { RGBA } from '../shared/photo/image';

const post = (m: any, t: Transferable[] = []) => (self as any).postMessage(m, t);

/** The focal length a JPEG says it was taken with, as on a 35 mm camera (EXIF tag 0xA405), or null. */
export function focal35(buf: ArrayBuffer): number | null {
  const d = new DataView(buf);
  if (d.byteLength < 4 || d.getUint16(0) !== 0xffd8) return null;
  let o = 2;
  while (o + 4 < d.byteLength) {
    const marker = d.getUint16(o),
      len = d.getUint16(o + 2);
    if (marker === 0xffe1 && d.getUint32(o + 4) === 0x45786966) {
      const t = o + 10,
        le = d.getUint16(t) === 0x4949,
        u16 = (p: number) => d.getUint16(t + p, le),
        u32 = (p: number) => d.getUint32(t + p, le);
      const ifd = (p: number, tag: number): number | null => {
        if (t + p + 2 > d.byteLength) return null;
        const n = u16(p);
        for (let i = 0; i < n; i++) {
          const e = p + 2 + i * 12;
          if (u16(e) === tag) return u16(e + 2) === 3 ? u16(e + 8) : u32(e + 8);
        }
        return null;
      };
      const ifd0 = u32(4),
        exif = ifd(ifd0, 0x8769);
      if (exif === null) return null;
      const f = ifd(exif, 0xa405);
      return f && f > 0 ? f : null;
    }
    if ((marker & 0xff00) !== 0xff00) return null;
    o += 2 + len;
  }
  return null;
}

/** A photo, read and made no bigger than `most` pixels across its long side, turned to lie the way most do. */
async function read(buf: ArrayBuffer, most: number, wide: boolean): Promise<RGBA> {
  const bmp = await createImageBitmap(new Blob([buf]), { imageOrientation: 'from-image' } as any),
    turn = bmp.width > bmp.height !== wide,
    k = Math.min(1, most / Math.max(bmp.width, bmp.height)),
    w = Math.round((turn ? bmp.height : bmp.width) * k),
    h = Math.round((turn ? bmp.width : bmp.height) * k),
    c = new OffscreenCanvas(w, h),
    g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  if (turn) {
    g.translate(w, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(bmp, 0, 0, h, w);
  } else g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const im = g.getImageData(0, 0, w, h);
  return { w, h, data: im.data };
}

self.onmessage = async ({ data }: MessageEvent<{ files: ArrayBuffer[]; o: ScanOptions; most: number }>) => {
  try {
    const { files, o } = data;
    // which way round most photos are
    const sizes = await Promise.all(
      files.map(async f => {
        const b = await createImageBitmap(new Blob([f]), { imageOrientation: 'from-image' } as any),
          s = [b.width, b.height];
        b.close();
        return s;
      }),
    );
    const wide = sizes.filter(([w, h]) => w >= h).length * 2 >= sizes.length;
    const photos: RGBA[] = [];
    for (let i = 0; i < files.length; i++) {
      post({ progress: ['Reading the photos', i / files.length] });
      photos.push(await read(files[i], data.most, wide));
    }
    // the photos' own record of their focal length, turned to pixels (from the diagonal of a 35 mm frame)
    let focal: number | undefined;
    if (o.mode === 'free') {
      const f35 = files.map(focal35).find(f => f);
      if (f35) focal = (f35 / Math.hypot(36, 24)) * Math.hypot(photos[0].w, photos[0].h);
    }
    const r = scan(photos, { ...o, focal: o.focal ?? focal }, (what, f) => post({ progress: [what, f] }));
    const file = stl(r.mesh, 'FurForm photo scan');
    post({ done: { stl: file, report: r.report } }, [file]);
  } catch (e: any) {
    post({ error: e?.message ?? String(e) });
  }
};
