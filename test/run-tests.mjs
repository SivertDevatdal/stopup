/* stopup — automated check of the classifier against known-good / known-bad popups.
 *
 *   node test/run-tests.mjs           # headless
 *   HEADED=1 node test/run-tests.mjs  # watch it happen
 *
 * Needs Playwright's Chromium. On this machine:
 *   NODE_PATH=/opt/node22/lib/node_modules node test/run-tests.mjs
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { SCENARIOS } from './scenarios.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// CommonJS resolution so a globally installed playwright (NODE_PATH) works too.
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is required: npm i -D playwright  (or set NODE_PATH to a global install)');
  process.exit(2);
}

const PAGE_HTML = `<!DOCTYPE html><html><head><title>host page</title></head>
<body style="font-family:sans-serif">
  <main><h1>An ordinary article</h1><p id="filler"></p></main>
  <button id="trigger">Open dialog</button>
  <button id="opener">Open window</button>
  <script>
    document.getElementById('filler').textContent = 'Lorem ipsum dolor sit amet. '.repeat(80);
    window.__result = null;
    document.getElementById('opener').addEventListener('click', () => {
      const w = window.open('https://example.com/?legit', '_blank');
      window.__result = !!(w && w.closed === false);
    });
  </script>
</body></html>`;

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stopup-profile-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    // The headless *shell* cannot load extensions; the full Chromium build in
    // new-headless mode can.
    channel: 'chromium',
    headless: !process.env.HEADED,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
  });

  // Serve the host page without a real server.
  await context.route('https://news.example.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: PAGE_HTML })
  );
  await context.route('https://tpc.googlesyndication.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<b>ad</b>' })
  );

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  console.log('extension service worker:', worker.url());

  const results = [];
  const page = await context.newPage();

  for (const scenario of SCENARIOS) {
    await page.goto('https://news.example.test/', { waitUntil: 'load' });
    // Give the content script time to load settings, and let `delayed` build up.
    await page.waitForTimeout(2000);

    if (scenario.gesture) {
      await page.evaluate((body) => {
        document.getElementById('trigger').onclick = new Function(body);
      }, scenario.build);
      await page.click('#trigger');
    } else {
      await page.evaluate((body) => new Function(body)(), scenario.build);
    }

    await page.waitForTimeout(1400);
    const verdict = await page.evaluate(() => {
      const el = document.getElementById('subject');
      if (!el) return 'missing';
      return el.hasAttribute('data-stopup-blocked') || el.closest('[data-stopup-blocked]')
        ? 'block'
        : 'keep';
    });

    const ok = verdict === scenario.expect;
    results.push({ name: scenario.name, expect: scenario.expect, got: verdict, ok });
    console.log(`${ok ? '  PASS' : '  FAIL'}  ${scenario.name.padEnd(32)} expected ${scenario.expect}, got ${verdict}`);
  }

  // ------------------------------------------------------------ window.open
  await page.goto('https://news.example.test/', { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const autoOpened = await page.evaluate(() => {
    const w = window.open('https://example.com/?popunder', '_blank', 'width=800,height=600,toolbar=no');
    return !!(w && w.closed === false);
  });
  results.push({
    name: 'pop-under without a click',
    expect: 'block',
    got: autoOpened ? 'keep' : 'block',
    ok: !autoOpened,
  });
  console.log(`${!autoOpened ? '  PASS' : '  FAIL'}  ${'pop-under without a click'.padEnd(32)} expected block, got ${autoOpened ? 'keep' : 'block'}`);

  await page.goto('https://news.example.test/', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.click('#opener');
  await page.waitForTimeout(500);
  const legitOpened = await page.evaluate(() => window.__result);
  results.push({
    name: 'window.open from your click',
    expect: 'keep',
    got: legitOpened ? 'keep' : 'block',
    ok: !!legitOpened,
  });
  console.log(`${legitOpened ? '  PASS' : '  FAIL'}  ${'window.open from your click'.padEnd(32)} expected keep, got ${legitOpened ? 'keep' : 'block'}`);

  await context.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('failing: ' + failed.map((f) => f.name).join(', '));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
