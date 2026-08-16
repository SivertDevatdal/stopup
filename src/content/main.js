/* stopup — content-script bootstrap: settings, messaging, page-world bridge. */
(() => {
  const S = globalThis.STOPUP;

  S.DEFAULT_SETTINGS = {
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

  S.settings = { ...S.DEFAULT_SETTINGS };
  S.rules = {};
  S.siteModes = {};

  S.siteMode = () => S.siteModes[S.host] || 'auto';
  S.active = () => S.settings.enabled && S.siteMode() !== 'off';

  S.send = (msg) => {
    try {
      chrome.runtime.sendMessage(msg).catch(() => {});
    } catch {
      /* extension reloaded */
    }
  };

  function pushConfigToPage() {
    window.dispatchEvent(
      new CustomEvent('stopup:config', {
        detail: JSON.stringify({
          enabled: S.active(),
          blockWindowOpen: S.settings.blockWindowOpen,
          blockNotificationPrompts: S.settings.blockNotificationPrompts,
          allowHere: S.siteMode() === 'allow-popups',
        }),
      })
    );
  }

  function applyStore(store) {
    if (store.settings) S.settings = { ...S.DEFAULT_SETTINGS, ...store.settings };
    if (store.model && store.model.weights) {
      S.model = {
        weights: { ...S.DEFAULT_WEIGHTS, ...store.model.weights },
        bias: typeof store.model.bias === 'number' ? store.model.bias : S.DEFAULT_BIAS,
      };
    }
    if (store.rules) S.rules = store.rules;
    if (store.siteModes) S.siteModes = store.siteModes;
    pushConfigToPage();
    syncDetector();
  }

  let started = false;
  function syncDetector() {
    if (S.active() && !started) {
      started = true;
      S.startDetector();
    } else if (!S.active() && started) {
      started = false;
      S.stopDetector();
    }
  }

  // ------------------------------------------------- blocked pop-up windows
  window.addEventListener('stopup:open-blocked', (e) => {
    let detail = {};
    try {
      detail = JSON.parse(e.detail);
    } catch {
      return;
    }
    S.send({ type: 'blocked', host: S.host, label: detail.url || detail.kind, p: 1, window: true });

    const actions = [];
    if (detail.kind === 'window.open' && detail.url) {
      actions.push({
        label: 'Open it anyway',
        kind: 'primary',
        onClick: () => S.send({ type: 'openUrl', url: detail.url }),
      });
    }
    actions.push({
      label: 'Allow popups on this site',
      onClick: () => S.send({ type: 'setSiteMode', host: S.host, mode: 'allow-popups' }),
    });

    S.toast({
      title: detail.kind === 'notification' ? 'Notification nag blocked' : 'Popup window blocked',
      why: detail.reason,
      quote: (detail.url || '').slice(0, 70),
      actions,
    });
  });

  // ------------------------------------------------------------- messaging
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    switch (msg && msg.type) {
      case 'getPageState':
        respond({
          host: S.host,
          mode: S.siteMode(),
          active: S.active(),
          blocks: S.blocks.map((b) => ({
            id: b.id,
            label: b.label,
            p: b.p,
            undone: b.undone,
            manual: b.manual,
            rule: b.rule,
            reasons: b.reasons.map((r) => ({ label: r.label, contribution: r.contribution })),
          })),
        });
        return true;
      case 'undo': {
        const record = S.blocks.find((b) => b.id === msg.id);
        S.undo(record, { teach: true, rule: !!msg.rule });
        respond({ ok: !!record });
        return true;
      }
      case 'undoLast':
        S.undoLast();
        respond({ ok: true });
        return true;
      case 'undoAll':
        respond({ ok: true, n: S.undoAll() });
        return true;
      case 'startPicker':
        S.startPicker();
        respond({ ok: true });
        return true;
      default:
        return false;
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const store = {};
    for (const [key, change] of Object.entries(changes)) store[key] = change.newValue;
    applyStore(store);
  });

  chrome.storage.local.get(['settings', 'model', 'rules', 'siteModes'], (store) => {
    applyStore(store || {});
    S.log('ready on', S.host, S.settings, S.model);
  });
})();
