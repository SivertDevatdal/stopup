/* stopup — shared helpers for the content-script world.
 * All content scripts run in the same isolated world and share globalThis.STOPUP. */
(() => {
  const S = (globalThis.STOPUP = globalThis.STOPUP || {});

  S.now = () => performance.now();

  /** Registration time of the page, used to tell "appeared late" from "was always there". */
  S.pageStart = S.now();

  S.clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

  S.registrableHost = (host) => {
    // Good enough for grouping rules per site; no PSL, so "co.uk" style domains
    // keep one extra label, which only makes rules slightly narrower.
    const parts = String(host || '').split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    const twoLevelTlds = ['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'];
    if (parts.length >= 3 && twoLevelTlds.includes(parts[parts.length - 2])) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  };

  S.host = S.registrableHost(location.hostname);

  S.isThirdParty = (url) => {
    try {
      const u = new URL(url, location.href);
      if (!/^https?:$/.test(u.protocol)) return false;
      return S.registrableHost(u.hostname) !== S.host;
    } catch {
      return false;
    }
  };

  /** Visible text of an element, cheap and capped. */
  S.textOf = (el, cap = 4000) => {
    const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    return t.length > cap ? t.slice(0, cap) : t;
  };

  S.classId = (el) => {
    let s = '';
    let node = el;
    for (let i = 0; i < 3 && node && node.nodeType === 1; i++) {
      s += ' ' + (node.id || '') + ' ' + (typeof node.className === 'string' ? node.className : '');
      node = node.parentElement;
    }
    return s.toLowerCase();
  };

  /**
   * A stable-ish identity for an element so rules survive reloads.
   * Uses tag + id + non-random class tokens + a hash of the first bit of text.
   */
  S.signature = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id && !/\d{4,}/.test(el.id) ? '#' + el.id : '';
    const classes = (typeof el.className === 'string' ? el.className : '')
      .split(/\s+/)
      .filter((c) => c && c.length < 30 && !/^[a-z]?[0-9a-f]{6,}$/i.test(c) && !/\d{4,}/.test(c))
      .slice(0, 4)
      .map((c) => '.' + c)
      .join('');
    const text = S.textOf(el, 120).toLowerCase();
    return `${tag}${id}${classes}|${S.hash(text)}`;
  };

  S.hash = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };

  /** Short human label for the blocked-items list in the popup UI. */
  S.describe = (el) => {
    const text = S.textOf(el, 80);
    if (text) return text;
    const iframe = el.tagName === 'IFRAME' ? el : el.querySelector('iframe[src]');
    if (iframe && iframe.getAttribute('src')) {
      try {
        return '[iframe] ' + new URL(iframe.src, location.href).hostname;
      } catch {
        /* ignore */
      }
    }
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '');
  };

  S.rect = (el) => {
    try {
      return el.getBoundingClientRect();
    } catch {
      return null;
    }
  };

  S.viewport = () => ({
    w: Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1),
    h: Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1),
  });

  S.isVisible = (el) => {
    if (!el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    if (parseFloat(cs.opacity) < 0.05) return false;
    const r = S.rect(el);
    if (!r || r.width < 40 || r.height < 24) return false;
    const vp = S.viewport();
    if (r.bottom < 0 || r.top > vp.h || r.right < 0 || r.left > vp.w) return false;
    return true;
  };

  S.zIndexOf = (el) => {
    let node = el;
    let best = 0;
    for (let i = 0; i < 6 && node && node.nodeType === 1; i++) {
      const z = parseInt(getComputedStyle(node).zIndex, 10);
      if (Number.isFinite(z)) best = Math.max(best, z);
      node = node.parentElement;
    }
    return best;
  };

  S.log = (...args) => {
    if (S.settings && S.settings.debug) console.log('%c[stopup]', 'color:#7c5cff', ...args);
  };
})();
