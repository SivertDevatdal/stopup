/* stopup — candidate discovery, scoring and blocking.
 *
 * Flow: DOM mutations and periodic sweeps produce candidate overlays -> a
 * geometry gate throws out anything that isn't actually floating over the page
 * -> features.js describes it -> model.js scores it -> anything above the
 * threshold gets hidden, with a toast offering an undo.
 */
(() => {
  const S = globalThis.STOPUP;

  const decided = new WeakSet();
  const seenAt = new WeakMap();
  const attempts = new WeakMap();
  const pending = new Set();

  let sheetInstalled = false;
  let sweepTimer = null;
  let flushTimer = null;
  let idCounter = 0;

  S.blocks = [];
  S.gesture = null;

  // ---------------------------------------------------------------- gestures
  const CONTROL = 'a,button,summary,label,input,select,[role="button"],[role="link"],[role="menuitem"],[onclick],[tabindex]';

  function noteGesture(e) {
    if (!e.isTrusted) return;
    const target = e.target;
    let onControl = false;
    try {
      onControl = !!(target && target.closest && target.closest(CONTROL));
    } catch {
      /* ignore */
    }
    S.gesture = { t: S.now(), onControl };
  }

  for (const type of ['pointerdown', 'mousedown', 'click', 'keydown', 'touchstart', 'submit']) {
    document.addEventListener(type, noteGesture, { capture: true, passive: true });
  }

  // ------------------------------------------------------------------ hiding
  function installSheet() {
    if (sheetInstalled) return;
    const style = document.createElement('style');
    style.setAttribute('data-stopup-ui', '');
    style.textContent = `
      [data-stopup-blocked] { display: none !important; }
      html[data-stopup-unlock], body[data-stopup-unlock] {
        overflow: visible !important;
        overflow-y: auto !important;
      }
      body[data-stopup-unlock-pos] { position: static !important; top: auto !important; }
    `;
    (document.head || document.documentElement).appendChild(style);
    sheetInstalled = true;
  }

  function scrollLocked() {
    const html = document.documentElement;
    const body = document.body;
    if (!body) return false;
    const hs = getComputedStyle(html);
    const bs = getComputedStyle(body);
    return (
      hs.overflow === 'hidden' ||
      hs.overflowY === 'hidden' ||
      bs.overflow === 'hidden' ||
      bs.overflowY === 'hidden' ||
      bs.position === 'fixed'
    );
  }

  function unlockScroll() {
    const html = document.documentElement;
    const body = document.body;
    if (!body) return () => {};
    const hadHtml = html.hasAttribute('data-stopup-unlock');
    const hadBody = body.hasAttribute('data-stopup-unlock');
    const hadPos = body.hasAttribute('data-stopup-unlock-pos');
    html.setAttribute('data-stopup-unlock', '');
    body.setAttribute('data-stopup-unlock', '');
    if (getComputedStyle(body).position === 'fixed') body.setAttribute('data-stopup-unlock-pos', '');
    return () => {
      if (!hadHtml) html.removeAttribute('data-stopup-unlock');
      if (!hadBody) body.removeAttribute('data-stopup-unlock');
      if (!hadPos) body.removeAttribute('data-stopup-unlock-pos');
    };
  }

  /** Full-screen dim layers next to the popup are part of the same thing. */
  function findBackdrops(el) {
    const vp = S.viewport();
    const found = [];
    const scan = [];
    if (el.parentElement) scan.push(...el.parentElement.children);
    if (document.body) scan.push(...document.body.children);
    for (const node of scan) {
      if (node === el || node.nodeType !== 1 || el.contains(node) || node.contains(el)) continue;
      if (node.hasAttribute('data-stopup-ui') || node.hasAttribute('data-stopup-blocked')) continue;
      const cs = getComputedStyle(node);
      if (cs.position !== 'fixed' || cs.display === 'none') continue;
      const r = S.rect(node);
      if (!r || r.width < vp.w * 0.9 || r.height < vp.h * 0.9) continue;
      if (S.textOf(node, 100).length > 40) continue; // has real content, leave it
      found.push(node);
    }
    return found;
  }

  function hide(el) {
    el.setAttribute('data-stopup-blocked', '');
    return () => el.removeAttribute('data-stopup-blocked');
  }

  // ------------------------------------------------------------------ blocking
  function block(el, features, p, opts = {}) {
    installSheet();

    const undoFns = [hide(el)];
    for (const backdrop of findBackdrops(el)) undoFns.push(hide(backdrop));
    if (scrollLocked()) undoFns.push(unlockScroll());

    const record = {
      id: ++idCounter,
      el,
      sig: S.signature(el),
      p,
      features,
      manual: !!opts.manual,
      rule: !!opts.rule,
      label: S.describe(el),
      reasons: S.explain(features),
      time: Date.now(),
      undone: false,
      restore() {
        if (record.undone) return;
        record.undone = true;
        for (const fn of undoFns) {
          try {
            fn();
          } catch {
            /* ignore */
          }
        }
      },
    };
    decided.add(el);
    pending.delete(el);
    S.blocks.push(record);
    if (S.blocks.length > 50) S.blocks.shift();

    S.send({
      type: 'blocked',
      host: S.host,
      label: record.label,
      p,
      manual: record.manual,
    });

    if (!opts.silent) showBlockToast(record);

    // No complaint after a while: file a weak positive so the model slowly
    // gains confidence in the patterns it is already getting right.
    if (!opts.rule) {
      setTimeout(() => {
        if (!record.undone && S.settings.learn) {
          S.feedback(record, 1, opts.manual ? 1 : 0.25);
        }
      }, 20000);
    }
    return record;
  }

  function showBlockToast(record) {
    const why = record.rule
      ? 'matched a rule you set for this site'
      : record.reasons
          .filter((r) => r.contribution > 0)
          .slice(0, 3)
          .map((r) => r.label)
          .join(' · ');

    S.toast({
      title: record.manual ? 'Blocked and remembered' : 'Popup blocked',
      why: why || 'looked like an ad',
      quote: record.label && record.label.length > 3 ? record.label.slice(0, 70) : '',
      actions: [
        {
          label: 'Undo — this was part of the page',
          kind: 'primary',
          onClick: () => S.undo(record, { teach: true, rule: true }),
        },
        { label: 'Good block', kind: 'ghost', onClick: () => S.feedback(record, 1, 1, true) },
      ],
      hint: 'Alt+Shift+U undoes the last block · Alt+Shift+P blocks one it missed',
    });
  }

  S.undo = (record, { teach = true, rule = false } = {}) => {
    if (!record) return;
    record.restore();
    if (teach) S.feedback(record, 0, 1, rule);
    S.send({ type: 'unblocked', host: S.host });
    S.toast({
      title: 'Restored',
      why: rule ? "stopup will leave this one alone here from now on" : 'stopup will weigh this pattern lower',
      timeout: 4000,
    });
  };

  S.undoLast = () => {
    for (let i = S.blocks.length - 1; i >= 0; i--) {
      if (!S.blocks[i].undone) return S.undo(S.blocks[i], { teach: true, rule: true });
    }
    S.toast({ title: 'Nothing to undo on this page', timeout: 3000 });
  };

  S.undoAll = () => {
    let n = 0;
    for (const record of S.blocks) {
      if (!record.undone) {
        record.restore();
        S.feedback(record, 0, 1, true);
        n++;
      }
    }
    S.toast({ title: n ? `Restored ${n} element${n > 1 ? 's' : ''}` : 'Nothing to restore', timeout: 4000 });
    return n;
  };

  /** Called by the picker: user pointed at something stopup missed. */
  S.blockManually = (el) => {
    const features = S.extract(el, {
      seen: seenAt.get(el) || S.now(),
      gesture: S.gesture,
      scrollLocked: scrollLocked(),
    });
    const { p } = S.score(features);
    const record = block(el, features, p, { manual: true });
    S.feedback(record, 1, 1, true);
    return record;
  };

  /** Send a labelled example (and optionally a hard per-site rule) upstream. */
  S.feedback = (record, y, weight = 1, addRule = false) => {
    if (!S.settings.learn && !addRule) return;
    S.send({
      type: 'feedback',
      example: {
        f: record.features,
        y,
        w: weight,
        host: S.host,
        sig: record.sig,
        label: record.label,
        t: Date.now(),
      },
      rule: addRule ? { host: S.host, sig: record.sig, action: y ? 'block' : 'allow' } : null,
    });
  };

  // ------------------------------------------------------------- candidates
  function isOurs(el) {
    return el.hasAttribute && (el.hasAttribute('data-stopup-ui') || el.hasAttribute('data-stopup-blocked'));
  }

  function geometryGate(el) {
    if (!S.isVisible(el)) return false;
    const cs = getComputedStyle(el);
    const positioned = cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute';
    const isDialog =
      el.tagName === 'DIALOG' ||
      el.getAttribute('role') === 'dialog' ||
      el.getAttribute('role') === 'alertdialog' ||
      el.getAttribute('aria-modal') === 'true';
    if (!positioned && !isDialog) return false;

    const r = S.rect(el);
    const vp = S.viewport();
    const area = (Math.min(r.width, vp.w) * Math.min(r.height, vp.h)) / (vp.w * vp.h);
    const z = S.zIndexOf(el);
    if (area >= 0.05) return true;
    if (z >= 500 && area >= 0.015) return true;
    return false;
  }

  /**
   * A content-free full-screen sheet is furniture, not a popup: hiding it on its
   * own just leaves the real dialog floating with nothing behind it. When the
   * thing it belongs to is blocked, findBackdrops() takes it along anyway.
   */
  function isBareBackdrop(el) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed') return false;
    const r = S.rect(el);
    const vp = S.viewport();
    if (!r || r.width < vp.w * 0.9 || r.height < vp.h * 0.9) return false;
    if (S.textOf(el, 100).length > 40) return false;
    return !el.querySelector('iframe, img, video, canvas, input, button, a[href]');
  }

  /** Never touch the page's own content wrapper. */
  function isPageChrome(el) {
    if (el === document.body || el === document.documentElement) return true;
    const main = document.querySelector('main, [role="main"], article');
    if (main && el.contains(main)) return true;
    const vp = S.viewport();
    const r = S.rect(el);
    if (r && r.width * r.height > vp.w * vp.h * 0.98 && S.textOf(el, 4000).length > 2500) return true;
    return false;
  }

  function evaluate(el) {
    if (decided.has(el) || !el.isConnected || isOurs(el)) return;
    if (el.closest && el.closest('[data-stopup-blocked]')) return;
    if (!seenAt.has(el)) seenAt.set(el, S.now());

    const tries = (attempts.get(el) || 0) + 1;
    attempts.set(el, tries);

    if (!geometryGate(el)) {
      if (tries > 25) decided.add(el);
      return;
    }
    if (isPageChrome(el) || isBareBackdrop(el)) {
      decided.add(el);
      return;
    }

    const sig = S.signature(el);
    const rules = (S.rules && S.rules[S.host]) || null;
    if (rules && rules.allow && rules.allow[sig]) {
      decided.add(el);
      S.log('allowed by rule', sig);
      return;
    }

    const features = S.extract(el, {
      seen: seenAt.get(el),
      gesture: S.gesture,
      scrollLocked: scrollLocked(),
    });

    if (rules && rules.block && rules.block[sig]) {
      block(el, features, 1, { rule: true, silent: !S.settings.toastOnRuleBlock });
      return;
    }

    if (!S.settings.blockCookieBanners && features.cookieText && !features.adWords) {
      decided.add(el);
      return;
    }

    const { p } = S.score(features);
    S.log('scored', p.toFixed(3), sig, features);

    if (p >= S.settings.threshold) {
      block(el, features, p);
    } else if (tries > 25) {
      decided.add(el);
    }
  }

  function flush() {
    flushTimer = null;
    if (!S.active()) return;
    const batch = Array.from(pending);
    pending.clear();
    for (const el of batch) {
      try {
        evaluate(el);
      } catch (err) {
        S.log('evaluate failed', err);
      }
      // Keep watching things that were not visible yet; ads often fade in.
      if (!decided.has(el) && el.isConnected && (attempts.get(el) || 0) <= 25) pending.add(el);
    }
  }

  function schedule() {
    if (flushTimer) return;
    flushTimer = setTimeout(flush, 250);
  }

  function consider(node) {
    if (node.nodeType !== 1 || isOurs(node) || decided.has(node)) return;
    if (!seenAt.has(node)) seenAt.set(node, S.now());
    pending.add(node);
  }

  function sweep() {
    if (!document.body) return;
    let budget = 800;
    const push = (el) => {
      if (budget-- <= 0) return;
      consider(el);
    };
    for (const child of document.body.children) {
      push(child);
      for (const grand of child.children) push(grand);
    }
    for (const el of document.querySelectorAll(
      'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], iframe'
    )) {
      push(el);
    }
    schedule();
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) consider(node);
      } else if (record.target) {
        consider(record.target);
      }
    }
    schedule();
  });

  S.startDetector = () => {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'open', 'aria-modal'],
    });

    const start = Date.now();
    sweep();
    sweepTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      sweep();
      if (Date.now() - start > 60000) {
        clearInterval(sweepTimer);
        sweepTimer = setInterval(sweep, 4000);
      }
    }, 1000);

    document.addEventListener('readystatechange', sweep);
    window.addEventListener('load', () => setTimeout(sweep, 500));
  };

  S.stopDetector = () => {
    observer.disconnect();
    if (sweepTimer) clearInterval(sweepTimer);
    sweepTimer = null;
  };
})();
