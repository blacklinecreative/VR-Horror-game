// Renders a home screen picture.  Usage: node tools/bake_posters.cjs palace|heist|tiny OUT.png [samples] [width]
// Needs Playwright, and THREE_BUILD pointing at the three.js build folder if the CDN cannot be reached.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [name, out, samples = '48', width = '1600'] = process.argv.slice(2), here = __dirname, three = process.env.THREE_BUILD;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => { console.error(e.message); process.exit(1); }); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text()); });
  await p.route('http://localhost/**', (r) => { const u = new URL(r.request().url()).pathname; r.fulfill(u === '/' ? { contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js"}}</script><script type="module" src="/posters.js"></script>' } : { contentType: 'text/javascript', body: fs.readFileSync(path.join(here, path.basename(u))) }); });
  if (three) await p.route('**/cdn.jsdelivr.net/**', (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(three, path.basename(new URL(r.request().url()).pathname))) }));
  await p.goto('http://localhost/'); await p.waitForFunction(() => globalThis.bake); const W = +width;
  const url = await p.evaluate(([n, w, h, s]) => globalThis.bake(n, w, h, s), [name, W, Math.round(W * 0.5625), +samples]); fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await b.close();
})();
