/* stopup — popup UI. Talks to the background for stored state and to the active
 * tab's content script for what happened on this page. */

const $ = (id) => document.getElementById(id);

let state = null;
let pageState = null;
let activeTab = null;

const send = (msg) => chrome.runtime.sendMessage(msg);

async function toTab(msg) {
  if (!activeTab || activeTab.id == null) return null;
  try {
    return await chrome.tabs.sendMessage(activeTab.id, msg);
  } catch {
    return null; // no content script here (chrome:// pages, PDF viewer, store)
  }
}

function thresholdWord(v) {
  if (v <= 0.4) return 'aggressive';
  if (v <= 0.55) return 'keen';
  if (v <= 0.7) return 'balanced';
  if (v <= 0.8) return 'cautious';
  return 'very cautious';
}

function renderBlocks() {
  const list = $('blocks');
  list.textContent = '';
  const blocks = (pageState && pageState.blocks) || [];
  if (!blocks.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = pageState ? 'Nothing blocked here yet.' : 'stopup does not run on this page.';
    list.appendChild(li);
    return;
  }
  for (const block of [...blocks].reverse()) {
    const li = document.createElement('li');
    if (block.undone) li.className = 'undone';

    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = block.label || '(no text)';
    li.appendChild(label);

    const why = document.createElement('span');
    why.className = 'why';
    why.textContent = block.rule
      ? 'rule you set for this site'
      : block.manual
        ? 'you blocked this one'
        : block.reasons
            .filter((r) => r.contribution > 0)
            .slice(0, 2)
            .map((r) => r.label)
            .join(' · ') || 'ad-like';
    li.appendChild(why);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const score = document.createElement('span');
    score.className = 'score';
    score.textContent = 'confidence ' + Math.round(block.p * 100) + '%';
    meta.appendChild(score);

    if (!block.undone) {
      const undo = document.createElement('button');
      undo.textContent = 'Undo & allow here';
      undo.addEventListener('click', async () => {
        await toTab({ type: 'undo', id: block.id, rule: true });
        await refresh();
      });
      meta.appendChild(undo);
    }
    li.appendChild(meta);
    list.appendChild(li);
  }
}

function renderLearned() {
  const model = state.model || {};
  const weights = model.weights || {};
  const prior = state.prior || {};
  const list = $('weights');
  list.textContent = '';

  const rows = Object.keys(prior)
    .map((name) => ({
      name,
      delta: (weights[name] || 0) - prior[name],
      label: (state.labels && state.labels[name]) || name,
    }))
    .filter((row) => Math.abs(row.delta) > 0.04)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 8);

  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = 'Still on the built-in defaults — correct a few blocks to shape it.';
    list.appendChild(li);
  }
  for (const row of rows) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = row.label;
    const value = document.createElement('b');
    value.className = row.delta > 0 ? 'up' : 'down';
    value.textContent = (row.delta > 0 ? '+' : '') + row.delta.toFixed(2);
    li.append(name, value);
    list.appendChild(li);
  }

  const fit = typeof model.fit === 'number' ? Math.round(model.fit * 100) : null;
  $('fit').textContent = model.trained
    ? `Trained on ${model.trained} correction${model.trained > 1 ? 's' : ''}` +
      (fit != null ? ` · agrees with ${fit}% of them` : '')
    : 'No corrections recorded yet.';
}

function renderSiteMode() {
  const mode = (pageState && pageState.mode) || 'auto';
  for (const button of $('siteMode').querySelectorAll('button')) {
    button.classList.toggle('on', button.dataset.mode === mode);
  }
}

function renderSettings() {
  const s = state.settings;
  $('enabled').checked = !!s.enabled;
  $('threshold').value = (1 - s.threshold).toFixed(2);
  $('thresholdLabel').textContent = thresholdWord(s.threshold);
  for (const key of [
    'blockCookieBanners',
    'blockWindowOpen',
    'blockNotificationPrompts',
    'showToast',
    'learn',
    'debug',
  ]) {
    $(key).checked = !!s[key];
  }
}

function render() {
  $('site').textContent = pageState ? pageState.host : hostOf(activeTab) || 'this page';
  $('pageCount').textContent = pageState ? pageState.blocks.filter((b) => !b.undone).length : 0;
  $('totalCount').textContent = (state.stats && state.stats.blocked) || 0;
  $('trainedCount').textContent = state.exampleCount || 0;
  renderSettings();
  renderSiteMode();
  renderBlocks();
  renderLearned();
}

function hostOf(tab) {
  try {
    return new URL(tab.url).hostname;
  } catch {
    return '';
  }
}

async function refresh() {
  [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state = await send({ type: 'getData' });
  pageState = await toTab({ type: 'getPageState' });
  render();
}

async function updateSettings(patch) {
  const result = await send({ type: 'setSettings', settings: patch });
  state.settings = result.settings;
  renderSettings();
}

// ------------------------------------------------------------------- events
$('enabled').addEventListener('change', (e) => updateSettings({ enabled: e.target.checked }));

$('threshold').addEventListener('input', (e) => {
  $('thresholdLabel').textContent = thresholdWord(1 - parseFloat(e.target.value));
});
$('threshold').addEventListener('change', (e) =>
  updateSettings({ threshold: Number((1 - parseFloat(e.target.value)).toFixed(2)) })
);

for (const key of [
  'blockCookieBanners',
  'blockWindowOpen',
  'blockNotificationPrompts',
  'showToast',
  'learn',
  'debug',
]) {
  $(key).addEventListener('change', (e) => updateSettings({ [key]: e.target.checked }));
}

$('siteMode').addEventListener('click', async (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const host = (pageState && pageState.host) || hostOf(activeTab);
  if (!host) return;
  await send({ type: 'setSiteMode', host, mode: button.dataset.mode });
  if (pageState) pageState.mode = button.dataset.mode;
  renderSiteMode();
});

$('pick').addEventListener('click', async () => {
  await toTab({ type: 'startPicker' });
  window.close();
});

$('restoreAll').addEventListener('click', async () => {
  await toTab({ type: 'undoAll' });
  await refresh();
});

$('toggleLearned').addEventListener('click', () => {
  const panel = $('learned');
  panel.classList.toggle('hidden');
  $('toggleLearned').textContent = panel.classList.contains('hidden') ? 'show' : 'hide';
});

$('clearSiteRules').addEventListener('click', async () => {
  const host = (pageState && pageState.host) || hostOf(activeTab);
  await send({ type: 'clearRules', host });
  await refresh();
});

$('reset').addEventListener('click', async () => {
  await send({ type: 'resetModel' });
  await refresh();
});

refresh();
