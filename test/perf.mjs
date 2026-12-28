// Speed and memory on slow hardware: the built app with the CPU slowed 4x (roughly a low-end laptop).
// Reports time until the app is usable, what it downloads to start, and memory after each main section opens.
// Run after `npm run build`: node test/perf.mjs   (THROTTLE=6 for an even slower machine)
import { chromium } from 'playwright-core';
import http from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { extname } from 'path';
import { execFileSync } from 'child_process';

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};
const server = http
  .createServer((req, res) => {
    let p = 'dist' + decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    if (!existsSync(p) || statSync(p).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(readFileSync(p));
  })
  .listen(0);
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
    '--enable-precise-memory-info',
  ],
});
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.THROTTLE || 4) });
await cdp.send('Performance.enable');

let bytes = 0;
const loaded = [];
page.on('response', async r => {
  const len = (await r.body().catch(() => Buffer.alloc(0))).length;
  bytes += len;
  loaded.push([r.url().split('/').pop(), len]);
});

/** Memory of the page and its workers, in MB, after a garbage collection. */
async function memory() {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  // everything the browser holds for the app: its processes' resident memory (Linux only)
  let rss = 0;
  try {
    for (const l of execFileSync('ps', ['-eo', 'rss=,args=']).toString().split('\n'))
      if (/chrome|chromium/.test(l) && !/crashpad/.test(l)) rss += +l.trim().split(/\s+/)[0] || 0;
  } catch {}
  return {
    scriptHeapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1),
    allProcessesMB: Math.round(rss / 1024),
    domNodes: m.Nodes,
  };
}
const mb = b => (b / 1e6).toFixed(1) + ' MB';

const t0 = Date.now();
await page.goto(`http://localhost:${port}/`);
const marks = {};
const poll = setInterval(async () => {
  const s = await page.evaluate(() => ({ ui: !!window.cub, kernel: !!window.cub?.S?.ready })).catch(() => ({}));
  for (const k of ['ui', 'kernel']) if (s[k] && !marks[k]) marks[k] = Date.now() - t0;
}, 100);
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 180000 });
const ready = Date.now() - t0;
clearInterval(poll);
console.log('script running at', marks.ui, 'ms; geometry engine ready at', marks.kernel, 'ms');
const startBytes = bytes;
console.log(
  `ready in ${(ready / 1000).toFixed(1)} s at ${process.env.THROTTLE || 4}x slower CPU; downloaded ${mb(startBytes)} in ${loaded.length} files`,
);
for (const [n, l] of loaded.sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  ${mb(l).padStart(9)}  ${n}`);
console.log('memory at start:', await memory());

// a second launch: the same design, as when someone opens the app again
const t1 = Date.now();
await page.reload();
await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 180000 });
console.log(`second launch ready in ${((Date.now() - t1) / 1000).toFixed(1)} s`);

await page.click('[data-a="circuit"]');
await page.waitForSelector('.circ .pal button', { timeout: 120000 });
console.log(`circuit section: +${mb(bytes - startBytes)}`, await memory());

await page.click('#bar [data-a="books"]');
await page.waitForSelector('dialog.books[open]', { timeout: 60000 });
console.log('books window:', await memory());

await browser.close();
server.close();
