// Makes public/kernel/starter-meshes.bin: the finished meshes of the design a new user starts with, so the first
// launch opens without building the mascot (about 14 seconds on an ordinary laptop).
// Run with `npm run starter-meshes` after changing anything in src/kernel or src/shared; the app ignores a pack made
// by a different build, so forgetting only costs speed, never correctness.
import { chromium } from 'playwright-core';
import http from 'http';
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, statSync } from 'fs';
import { extname } from 'path';
import { encodePack, type PackEntry } from '../../src/kernel/meshcache';

execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' });
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};
const server = http
  .createServer((req, res) => {
    let p = 'dist' + decodeURIComponent(req.url!.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    if (!existsSync(p) || statSync(p).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
  })
  .listen(0);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage();
await page.goto(`http://localhost:${(server.address() as any).port}/`);
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 300000 });
// every entry the kernel stored while building the starter design
const raw: { key: string; built: any }[] = await page.evaluate(
  () =>
    new Promise(resolve => {
      const req = indexedDB.open('kittykad-meshes', 1);
      req.onsuccess = () => {
        const out: any[] = [];
        const cur = req.result.transaction('built').objectStore('built').openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) return resolve(out);
          if (typeof c.value.built === 'object')
            out.push({
              key: String(c.key),
              built: {
                ...c.value.built,
                pos: [...c.value.built.pos],
                nor: [...c.value.built.nor],
                idx: [...c.value.built.idx],
                lines: [...c.value.built.lines],
              },
            });
          c.continue();
        };
      };
    }),
);
await browser.close();
server.close();
const build = raw[0]?.key.split('|')[0];
if (!build) throw new Error('The starter design stored no meshes.');
const entries: PackEntry[] = raw.map(r => ({
  key: r.key.slice(build.length + 1),
  built: {
    ...r.built,
    pos: new Float32Array(r.built.pos),
    nor: new Float32Array(r.built.nor),
    idx: new Uint32Array(r.built.idx),
    lines: new Float32Array(r.built.lines),
  },
}));
const bin = encodePack(build, entries);
writeFileSync('public/kernel/starter-meshes.bin', bin);
execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' }); // so dist carries the new pack
console.log(`starter-meshes.bin: ${entries.length} parts, ${(bin.length / 1e6).toFixed(1)} MB, kernel build ${build}`);
