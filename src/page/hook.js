/* stopup — page-world hook (MAIN world).
 *
 * Content scripts live in an isolated world, so they cannot see the page's own
 * window.open. This tiny shim runs in the page itself and stops the classic
 * ad tricks: pop-unders and new windows opened with no user interaction at all,
 * plus drive-by notification permission nags.
 *
 * Anything you actually clicked keeps working: a real user gesture is the
 * default pass.
 */
(() => {
  const config = {
    enabled: true,
    blockWindowOpen: true,
    blockNotificationPrompts: true,
    allowHere: false,
  };

  const AD_HOSTS =
    /(doubleclick\.net|googlesyndication\.com|popads\.net|popcash\.net|propellerads\.com|exoclick\.com|adsterra\.|hilltopads\.|juicyads\.com|trafficjunky\.|zeroredirect|clickadu|adcash|onclickads|mgid\.com|taboola\.com|outbrain\.com|revcontent\.com)/i;

  let allowNextOpen = 0;

  window.addEventListener('stopup:config', (e) => {
    try {
      Object.assign(config, JSON.parse(e.detail));
    } catch {
      /* ignore */
    }
  });

  window.addEventListener('stopup:allow-open', () => {
    allowNextOpen = Date.now();
  });

  const report = (kind, url, reason) => {
    window.dispatchEvent(
      new CustomEvent('stopup:open-blocked', {
        detail: JSON.stringify({ kind, url: String(url || ''), reason }),
      })
    );
  };

  // ------------------------------------------------------------- window.open
  const nativeOpen = window.open;

  /** Enough of a Window to keep naive callers from throwing. */
  function fakeWindow() {
    const noop = () => {};
    const doc = { write: noop, writeln: noop, open: noop, close: noop, body: null };
    return {
      closed: true,
      opener: null,
      name: '',
      document: doc,
      location: { href: '', assign: noop, replace: noop, reload: noop, toString: () => '' },
      focus: noop,
      blur: noop,
      close: noop,
      postMessage: noop,
      moveTo: noop,
      resizeTo: noop,
      print: noop,
      alert: noop,
      addEventListener: noop,
      removeEventListener: noop,
    };
  }

  function activated() {
    try {
      return !!(navigator.userActivation && navigator.userActivation.isActive);
    } catch {
      return true; // older engines: don't get in the way
    }
  }

  window.open = function (url, name, features) {
    if (!config.enabled || !config.blockWindowOpen || config.allowHere) {
      return nativeOpen.apply(window, arguments);
    }
    if (Date.now() - allowNextOpen < 4000) {
      allowNextOpen = 0;
      return nativeOpen.apply(window, arguments);
    }

    const target = String(url || '');
    if (AD_HOSTS.test(target)) {
      report('window.open', target, 'known ad network');
      return fakeWindow();
    }
    if (!activated()) {
      report('window.open', target, 'opened without any click from you');
      return fakeWindow();
    }
    // A gesture happened, but sized-window + third-party is the pop-under shape.
    const sized = typeof features === 'string' && /width=|height=|toolbar=no|menubar=no/i.test(features);
    let thirdParty = false;
    try {
      const u = new URL(target, location.href);
      thirdParty = u.hostname && u.hostname !== location.hostname;
    } catch {
      /* relative or about:blank */
    }
    if (sized && thirdParty) {
      report('window.open', target, 'sized pop-under window');
      return fakeWindow();
    }
    return nativeOpen.apply(window, arguments);
  };
  try {
    window.open.toString = () => 'function open() { [native code] }';
  } catch {
    /* ignore */
  }

  // ------------------------------------------------- notification permission
  if (window.Notification && Notification.requestPermission) {
    const nativeRequest = Notification.requestPermission.bind(Notification);
    Notification.requestPermission = function (cb) {
      if (config.enabled && config.blockNotificationPrompts && !config.allowHere && !activated()) {
        report('notification', location.href, 'notification prompt with no click from you');
        if (typeof cb === 'function') cb('default');
        return Promise.resolve('default');
      }
      return nativeRequest(cb);
    };
  }
})();
