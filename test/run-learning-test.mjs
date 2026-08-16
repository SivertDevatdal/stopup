/* stopup — checks the trial-and-error loop, not just the first guess.
 *
 * 1. stopup blocks a modal.
 * 2. You hit Undo (the Alt+Shift+U path).
 * 3. That must file a training example, retrain the model, and write an
 *    "allow" rule for this site.
 * 4. On reload the very same modal must survive.
 *
 *   NODE_PATH=/opt/node22/lib/node_modules node test/run-learning-test.mjs
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is required: npm i -D playwright  (or set NODE_PATH to a global install)');
  process.exit(2);
}

const PAGE_HTML = `<!DOCTYPE html><html><head><title>host</title></head><body>
  <main><h1>Article</h1><p id="filler"></p></main>
  <script>document.getElementById('filler').textContent = 'Lorem ipsum. '.repeat(80);</script>
</body></html>`;

const MODAL = `
  const box = document.createElement('div');
  box.id = 'subject';
  box.className = 'members-modal';
  box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:420px;height:300px;padding:24px';
  box.innerHTML = '<h2>Join our community today</h2><p>Become a member and unlock full access.</p><input type="email" placeholder="Enter your email"><button>Join now</button>';
  document.body.appendChild(box);
`;

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stopup-learn-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: !process.env.HEADED,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
  });
  await context.route('https://shop.example.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: PAGE_HTML })
  );

  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });

  const page = await context.newPage();
  await page.goto('https://shop.example.test/', { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  await page.evaluate((body) => new Function(body)(), MODAL);
  await page.waitForTimeout(1400);

  const blocked = () =>
    page.evaluate(() => {
      const el = document.getElementById('subject');
      return !!el && el.hasAttribute('data-stopup-blocked');
    });

  check('modal is blocked on first sight', await blocked());

  // The user disagrees: same path as Alt+Shift+U.
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.sendMessage(tab.id, { type: 'undoLast' });
  });
  await page.waitForTimeout(400);
  check('undo restores the element', !(await blocked()));

  await page.waitForTimeout(1600); // training is debounced
  const store = await worker.evaluate(() =>
    chrome.storage.local.get(['examples', 'model', 'rules', 'stats'])
  );

  check('a training example was recorded', (store.examples || []).length >= 1,
    `${(store.examples || []).length} example(s)`);
  check('the example is labelled "not an ad"', (store.examples || []).some((e) => e.y === 0));
  check('the model retrained', (store.model || {}).trained >= 1,
    `trained on ${(store.model || {}).trained}`);

  const priorWeights = await worker.evaluate(() => globalThis.STOPUP_PRIOR.DEFAULT_WEIGHTS);
  const moved = Object.keys(priorWeights).filter(
    (k) => Math.abs((store.model.weights[k] || 0) - priorWeights[k]) > 0.01
  );
  check('weights moved away from the prior', moved.length > 0, moved.slice(0, 4).join(', '));

  const host = Object.keys(store.rules || {})[0];
  const allowCount = host ? Object.keys(store.rules[host].allow || {}).length : 0;
  check('an allow-rule was written for this site', allowCount >= 1, host || '');
  check('restore was counted in stats', (store.stats || {}).restored >= 1);

  // Same page, same modal: the rule must catch it before scoring.
  await page.goto('https://shop.example.test/', { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  await page.evaluate((body) => new Function(body)(), MODAL);
  await page.waitForTimeout(1600);
  check('the same modal survives after being taught', !(await blocked()));

  await context.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
