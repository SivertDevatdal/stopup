/* stopup — background: storage, per-site rules, stats, and the trainer.
 *
 * The model is logistic regression trained by SGD on the examples your
 * corrections produce. Weights are regularised towards the hand-tuned prior in
 * src/shared/prior.js, so the extension is useful on install and drifts towards
 * your judgement as you correct it — without one odd click flipping everything.
 */
importScripts('/src/shared/prior.js');

const P = globalThis.STOPUP_PRIOR;

const DEFAULT_SETTINGS = {
  enabled: true,
  threshold: 0.6,
  learn: true,
  showToast: true,
  toastOnRuleBlock: false,
  blockCookieBanners: true,
  blockWindowOpen: true,
  blockNotificationPrompts: true,
  debug: false,
};

const MAX_EXAMPLES = 600;
const TRAIN = { lr: 0.08, epochs: 30, l2: 0.03 };

const tabCounts = new Map();
let trainTimer = null;

// ------------------------------------------------------------------ storage
async function get(keys) {
  return chrome.storage.local.get(keys);
}

async function set(obj) {
  return chrome.storage.local.set(obj);
}

async function getSettings() {
  const { settings } = await get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

chrome.runtime.onInstalled.addListener(async () => {
  const store = await get(['settings', 'model', 'examples', 'rules', 'siteModes', 'stats']);
  await set({
    settings: { ...DEFAULT_SETTINGS, ...(store.settings || {}) },
    model: store.model || { weights: { ...P.DEFAULT_WEIGHTS }, bias: P.DEFAULT_BIAS, trained: 0 },
    examples: store.examples || [],
    rules: store.rules || {},
    siteModes: store.siteModes || {},
    stats: store.stats || { blocked: 0, restored: 0, byHost: {} },
  });
  chrome.action.setBadgeBackgroundColor({ color: '#7c5cff' });
});

// ------------------------------------------------------------------ training
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function predict(weights, bias, f) {
  let z = bias;
  for (const name of P.FEATURE_NAMES) z += (weights[name] || 0) * (f[name] || 0);
  return sigmoid(z);
}

/**
 * @param {Array<{f:Object, y:number, w:number}>} examples
 * @returns {{weights:Object, bias:number, trained:number, fit:number}}
 */
function train(examples) {
  const weights = { ...P.DEFAULT_WEIGHTS };
  let bias = P.DEFAULT_BIAS;
  if (!examples.length) return { weights, bias, trained: 0, fit: 1 };

  const order = examples.map((_, i) => i);
  for (let epoch = 0; epoch < TRAIN.epochs; epoch++) {
    // Deterministic shuffle keeps repeated trainings on the same data stable.
    for (let i = order.length - 1; i > 0; i--) {
      const j = (i * 1103515245 + epoch * 12345) % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const idx of order) {
      const ex = examples[idx];
      const weight = typeof ex.w === 'number' ? ex.w : 1;
      const p = predict(weights, bias, ex.f);
      const g = (p - ex.y) * weight;
      for (const name of P.FEATURE_NAMES) {
        const x = ex.f[name] || 0;
        const pull = TRAIN.l2 * (weights[name] - P.DEFAULT_WEIGHTS[name]);
        weights[name] -= TRAIN.lr * (g * x + pull);
      }
      bias -= TRAIN.lr * g;
    }
  }

  // How well the model now agrees with your corrections.
  let correct = 0;
  for (const ex of examples) {
    const p = predict(weights, bias, ex.f);
    if ((p >= 0.5 ? 1 : 0) === ex.y) correct++;
  }
  return { weights, bias, trained: examples.length, fit: correct / examples.length };
}

function scheduleTraining() {
  if (trainTimer) clearTimeout(trainTimer);
  trainTimer = setTimeout(retrain, 600);
}

async function retrain() {
  trainTimer = null;
  const { examples } = await get('examples');
  const model = train(examples || []);
  model.updatedAt = Date.now();
  await set({ model });
  return model;
}

// ------------------------------------------------------------------- rules
async function addRule({ host, sig, action }) {
  if (!host || !sig) return;
  const { rules } = await get('rules');
  const all = rules || {};
  const site = all[host] || { block: {}, allow: {} };
  site.block = site.block || {};
  site.allow = site.allow || {};
  if (action === 'block') {
    site.block[sig] = Date.now();
    delete site.allow[sig];
  } else {
    site.allow[sig] = Date.now();
    delete site.block[sig];
  }
  all[host] = site;
  await set({ rules: all });
}

async function addExample(example) {
  const settings = await getSettings();
  if (!settings.learn) return;
  const { examples } = await get('examples');
  const list = examples || [];

  // A fresh correction on the same element replaces the older opinion.
  const dupe = list.findIndex((e) => e.host === example.host && e.sig === example.sig && e.w >= example.w);
  if (dupe >= 0) list.splice(dupe, 1);

  list.push(example);
  while (list.length > MAX_EXAMPLES) list.shift();
  await set({ examples: list });
  scheduleTraining();
}

// ------------------------------------------------------------------- stats
async function bumpStats(field, host) {
  const { stats } = await get('stats');
  const s = stats || { blocked: 0, restored: 0, byHost: {} };
  s[field] = (s[field] || 0) + 1;
  if (host) {
    s.byHost = s.byHost || {};
    s.byHost[host] = (s.byHost[host] || 0) + 1;
  }
  await set({ stats: s });
}

function bumpBadge(tabId) {
  if (tabId == null) return;
  const n = (tabCounts.get(tabId) || 0) + 1;
  tabCounts.set(tabId, n);
  chrome.action.setBadgeText({ tabId, text: String(n) }).catch(() => {});
}

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading' && info.url) {
    tabCounts.delete(tabId);
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((tabId) => tabCounts.delete(tabId));

// ---------------------------------------------------------------- messaging
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  (async () => {
    const tabId = sender.tab ? sender.tab.id : null;
    switch (msg && msg.type) {
      case 'blocked':
        bumpBadge(tabId);
        await bumpStats('blocked', msg.host);
        respond({ ok: true });
        break;

      case 'unblocked':
        await bumpStats('restored', msg.host);
        respond({ ok: true });
        break;

      case 'feedback':
        if (msg.example) await addExample(msg.example);
        if (msg.rule) await addRule(msg.rule);
        respond({ ok: true });
        break;

      case 'openUrl':
        if (msg.url) {
          try {
            await chrome.tabs.create({ url: new URL(msg.url, sender.url).href, active: true });
          } catch {
            /* invalid url */
          }
        }
        respond({ ok: true });
        break;

      case 'setSiteMode': {
        const { siteModes } = await get('siteModes');
        const modes = siteModes || {};
        if (msg.mode === 'auto') delete modes[msg.host];
        else modes[msg.host] = msg.mode;
        await set({ siteModes: modes });
        respond({ ok: true });
        break;
      }

      case 'setSettings': {
        const settings = { ...(await getSettings()), ...(msg.settings || {}) };
        await set({ settings });
        respond({ ok: true, settings });
        break;
      }

      case 'getData': {
        const store = await get(['settings', 'model', 'examples', 'rules', 'siteModes', 'stats']);
        respond({
          settings: { ...DEFAULT_SETTINGS, ...(store.settings || {}) },
          model: store.model || { weights: { ...P.DEFAULT_WEIGHTS }, bias: P.DEFAULT_BIAS },
          exampleCount: (store.examples || []).length,
          rules: store.rules || {},
          siteModes: store.siteModes || {},
          stats: store.stats || { blocked: 0, restored: 0, byHost: {} },
          labels: P.FEATURE_LABELS,
          featureNames: P.FEATURE_NAMES,
          prior: P.DEFAULT_WEIGHTS,
        });
        break;
      }

      case 'retrain':
        respond({ ok: true, model: await retrain() });
        break;

      case 'resetModel':
        await set({
          examples: [],
          model: { weights: { ...P.DEFAULT_WEIGHTS }, bias: P.DEFAULT_BIAS, trained: 0 },
        });
        respond({ ok: true });
        break;

      case 'clearRules': {
        if (msg.host) {
          const { rules } = await get('rules');
          const all = rules || {};
          delete all[msg.host];
          await set({ rules: all });
        } else {
          await set({ rules: {} });
        }
        respond({ ok: true });
        break;
      }

      case 'exportData': {
        const store = await get(['settings', 'model', 'examples', 'rules', 'siteModes', 'stats']);
        respond({ ok: true, data: store });
        break;
      }

      default:
        respond({ ok: false });
    }
  })();
  return true; // async respond
});

// ---------------------------------------------------------------- commands
chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  const type = command === 'undo-last' ? 'undoLast' : command === 'pick-element' ? 'startPicker' : null;
  if (!type) return;
  chrome.tabs.sendMessage(tab.id, { type }).catch(() => {});
});
