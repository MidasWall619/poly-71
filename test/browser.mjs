import { chromium } from 'playwright-core';
import http from 'http';
import { readFileSync, existsSync } from 'fs';
import { extname } from 'path';
const T = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
export async function open(size = { width: 1440, height: 860 }, opts = {}) {
  const srv = http
    .createServer((q, r) => {
      let p = (process.env.DIST || 'dist') + decodeURIComponent(q.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      if (!existsSync(p)) {
        r.writeHead(404);
        return r.end();
      }
      r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' });
      r.end(readFileSync(p));
    })
    .listen(0);
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
      ...(opts.args || []),
    ],
  });
  const { args: _a, ...ctx } = opts;
  const c = await b.newContext({ viewport: size, acceptDownloads: true, ...ctx });
  // the TEST-ONLY part-data fixture (see test/partfixture.ts): the app itself assumes nothing, so the suites fill the library first
  if (!opts.noFixture && existsSync('test/fixtures/partdata.test.json'))
    await c.addInitScript(
      lib => {
        try {
          if (!localStorage.getItem('kk.partdata')) localStorage.setItem('kk.partdata', lib);
        } catch {}
      },
      readFileSync('test/fixtures/partdata.test.json', 'utf8'),
    );
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PAGE ' + e.message));
  p.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning')
      if (!/GPU stall|GL Driver|swiftshader|geometry engine, so it/i.test(m.text()))
        errs.push(m.type() + ' ' + m.text());
  });
  await p.goto('http://localhost:' + srv.address().port + '/');
  await p
    .waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 60000 })
    .catch(e => errs.push('NOT READY'));
  const settle = async (ms = 250) => {
    await p.waitForTimeout(60);
    await p.evaluate(() => cub.S.settled());
    await p.waitForTimeout(ms);
  };
  return {
    p,
    errs,
    settle,
    c,
    shot: n => p.screenshot({ path: 'test/out/' + n + '.png' }),
    close: async () => {
      await b.close();
      srv.close();
    },
  };
}
