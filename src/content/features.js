/* stopup — feature extraction.
 *
 * Every candidate overlay is turned into a small vector of numbers in [0,1].
 * The classifier (model.js) is a plain linear model over this vector, which
 * means every decision stays explainable: the popup UI can show exactly which
 * signals pushed a block over the line.
 *
 * The single most useful signal is `gestureRecent`: dialogs that belong to the
 * page almost always appear because you clicked something. Ads appear on their
 * own schedule.
 */
(() => {
  const S = globalThis.STOPUP;

  const rx = (words) => new RegExp('(?:' + words.join('|') + ')', 'i');

  const AD_TEXT = rx([
    'subscribe', 'newsletter', 'sign up for our', 'join our (?:list|community)',
    '\\d{1,3}\\s?% ?off', 'discount', 'coupon', 'promo code', 'special offer',
    'limited time', 'act now', 'today only', 'free shipping', 'best deal',
    'save (?:big|now|\\$|\\d)', 'buy now', 'shop now', 'order now',
    'download (?:our|the) app', 'get the app', 'install (?:our|the) app',
    'continue in (?:the )?app', 'open in app',
    'start (?:your )?free trial', 'claim (?:your|my)', 'unlock (?:access|full)',
    'upgrade to (?:pro|premium|plus)', 'become a member', 'go ad.?free',
    'advertisement', 'sponsored', 'you may (?:also )?like', 'recommended for you',
    'win a', 'giveaway', 'spin (?:to|the)', 'exclusive offer',
    'enter your email', 'get \\d+% ', 'first order', 'welcome offer',
    'allow notifications', 'enable notifications', 'turn on notifications',
    'whitelist', 'disable (?:your )?ad ?block', 'turn off (?:your )?ad ?block',
  ]);

  const DECLINE_TEXT = rx([
    'no thanks', 'no,? thank', 'maybe later', 'not now', 'not interested',
    "i(?:'| a)?m not interested", 'remind me later', 'skip (?:this|for now|ad)',
    'continue to (?:site|article)', 'close ad', 'dismiss',
  ]);

  const FUNC_TEXT = rx([
    'log ?in', 'sign ?in', 'sign ?out', 'log ?out', 'forgot (?:your )?password',
    'two.?factor', 'verification code', 'reset password', 'create account',
    'your (?:cart|basket|order|account|profile|booking)', 'checkout',
    'shipping address', 'payment method', 'card number', 'confirm (?:your )?order',
    'are you sure', 'this cannot be undone', 'delete', 'discard changes',
    'unsaved changes', 'confirm', 'cancel', 'save changes',
    'select (?:a )?(?:date|time|seat|size|option|file)', 'upload',
    'share this', 'copy link', 'add to (?:calendar|playlist|list)',
    'search results', 'filter', 'sort by', 'settings', 'preferences',
    'edit profile', 'terms of service', 'privacy settings',
  ]);

  const CHECKOUT_TEXT = rx([
    'cvv', 'expiry date', 'card number', 'billing address', 'order summary',
    'subtotal', 'place order', 'pay now', 'apple pay', 'google pay',
  ]);

  const COOKIE_TEXT = rx([
    'cookie', 'cookies', 'consent', 'gdpr', 'we (?:and our partners )?use',
    'your privacy', 'legitimate interest', 'manage (?:your )?preferences',
    'accept all', 'reject all', 'personalis?ed ads',
  ]);

  const AGE_TEXT = rx([
    'are you (?:over|at least) \\d{2}', 'confirm your age', 'age verification',
    'must be \\d{2}', 'enter your (?:date of )?birth',
  ]);

  const PROMO_CLASS = rx([
    'promo', 'newsletter', 'subscribe', 'signup-modal', 'popup', 'pop-up',
    'popover-ad', 'interstitial', 'lightbox', 'overlay-ad', 'welcome-mat',
    'exit-intent', 'exitintent', 'optin', 'opt-in', 'leadgen', 'lead-gen',
    'banner', 'advert', 'adslot', 'ad-slot', 'ad-container', 'ad-wrapper',
    'ad-unit', 'adunit', 'sponsor', 'takeover', 'paywall', 'metered',
    'notification-prompt', 'push-prompt', 'app-banner', 'smartbanner',
    'sticky-footer', 'floating-cta', 'gdpr', 'cookie', 'consent', 'cmp',
    'onetrust', 'osano', 'quantcast', 'didomi', 'trustarc',
  ]);

  const FUNC_CLASS = rx([
    'menu', 'dropdown', 'tooltip', 'nav', 'header', 'search', 'autocomplete',
    'combobox', 'listbox', 'datepicker', 'date-picker', 'calendar',
    'cart-drawer', 'minicart', 'mini-cart', 'checkout', 'login', 'signin',
    'auth', 'account', 'profile', 'confirm', 'alert-dialog', 'toast',
    'snackbar', 'wizard', 'stepper', 'settings', 'editor', 'player-controls',
  ]);

  const AD_HOSTS = rx([
    'doubleclick\\.net', 'googlesyndication\\.com', 'googleadservices\\.com',
    'adservice\\.google', '2mdn\\.net', 'adnxs\\.com', 'adsrvr\\.org',
    'rubiconproject\\.com', 'pubmatic\\.com', 'openx\\.net', 'criteo\\.',
    'taboola\\.com', 'outbrain\\.com', 'mgid\\.com', 'revcontent\\.com',
    'zergnet\\.com', 'media\\.net', 'amazon-adsystem\\.com', 'adform\\.net',
    'smartadserver\\.com', 'teads\\.tv', 'sharethrough\\.com', 'inmobi\\.com',
    'popads\\.net', 'popcash\\.net', 'propellerads\\.com', 'exoclick\\.com',
    'juicyads\\.com', 'trafficjunky\\.', 'adsterra\\.', 'hilltopads\\.',
    'onesignal\\.com', 'pushcrew\\.com', 'sumo\\.com', 'privy\\.com',
    'klaviyo\\.com', 'mailmunch\\.co', 'optinmonster\\.com', 'sleeknote\\.com',
  ]);

  const COUNTDOWN = /\b\d{1,2}\s*:\s*[0-5]\d\b|\bends? in\b|\bexpires? in\b|\bhurry\b/i;

  // Feature list, prior weights and labels live in src/shared/prior.js so the
  // trainer in the service worker sees exactly the same definitions.
  const P = globalThis.STOPUP_PRIOR;
  S.FEATURE_NAMES = P.FEATURE_NAMES;
  S.DEFAULT_WEIGHTS = P.DEFAULT_WEIGHTS;
  S.DEFAULT_BIAS = P.DEFAULT_BIAS;
  S.FEATURE_LABELS = P.FEATURE_LABELS;

  /**
   * @param {Element} el
   * @param {{seen:number, gesture:{t:number,onControl:boolean}|null, scrollLocked:boolean}} ctx
   */
  S.extract = (el, ctx) => {
    const f = Object.create(null);
    for (const name of S.FEATURE_NAMES) f[name] = 0;

    const cs = getComputedStyle(el);
    const r = S.rect(el);
    const vp = S.viewport();
    if (!r) return f;

    // --- geometry -------------------------------------------------------
    f.fixed = cs.position === 'fixed' || cs.position === 'sticky' ? 1 : 0;
    f.zindex = S.clamp(S.zIndexOf(el) / 10000);
    const area = (Math.min(r.width, vp.w) * Math.min(r.height, vp.h)) / (vp.w * vp.h);
    f.area = S.clamp(area);
    f.covering = area > 0.75 ? 1 : 0;

    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    f.centered =
      Math.abs(cx - vp.w / 2) < vp.w * 0.18 && Math.abs(cy - vp.h / 2) < vp.h * 0.25 ? 1 : 0;

    const wideStrip = r.width > vp.w * 0.8 && r.height < vp.h * 0.35;
    const nearEdge = r.top < 4 || r.bottom > vp.h - 4;
    f.edgeStrip = f.fixed && wideStrip && nearEdge ? 1 : 0;

    // A dim layer: either the element itself is a translucent full-screen sheet,
    // or it sits next to one.
    f.backdrop = hasBackdrop(el, cs, r, vp) ? 1 : 0;
    f.scrollLock = ctx.scrollLocked ? 1 : 0;

    // --- timing / causality ---------------------------------------------
    const g = ctx.gesture;
    const sinceGesture = g ? ctx.seen - g.t : Infinity;
    f.gestureRecent = sinceGesture < 1200 ? 1 : sinceGesture < 2500 ? 0.4 : 0;
    f.gestureOnControl = g && g.onControl && sinceGesture < 1500 ? 1 : 0;
    f.noGesture = sinceGesture > 2500 ? 1 : 0;
    const sinceLoad = ctx.seen - S.pageStart;
    f.delayed = sinceLoad > 1500 && sinceGesture > 2500 ? S.clamp(sinceLoad / 8000, 0.4, 1) : 0;

    // --- content ---------------------------------------------------------
    const text = S.textOf(el, 3000);
    const cls = S.classId(el);

    f.adWords = AD_TEXT.test(text) ? 1 : 0;
    f.declineText = DECLINE_TEXT.test(text) ? 1 : 0;
    f.funcWords = FUNC_TEXT.test(text) ? 1 : 0;
    f.checkoutWords = CHECKOUT_TEXT.test(text) ? 1 : 0;
    f.cookieText = COOKIE_TEXT.test(text) ? 1 : 0;
    f.ageGate = AGE_TEXT.test(text) ? 1 : 0;
    f.countdown = COUNTDOWN.test(text) ? 1 : 0;
    f.shortText = text.length < 160 ? 1 : 0;

    f.promoClass = PROMO_CLASS.test(cls) ? 1 : 0;
    f.funcClass = FUNC_CLASS.test(cls) ? 1 : 0;

    const inputs = el.querySelectorAll('input, select, textarea');
    let email = 0;
    let password = 0;
    for (const input of inputs) {
      const type = (input.getAttribute('type') || '').toLowerCase();
      const name = ((input.name || '') + ' ' + (input.id || '') + ' ' + (input.placeholder || '')).toLowerCase();
      if (type === 'password') password = 1;
      if (type === 'email' || /e-?mail/.test(name)) email = 1;
    }
    f.emailInput = email;
    f.passwordInput = password;
    f.formFields = S.clamp(inputs.length / 4);

    const iframes = el.querySelectorAll('iframe[src]');
    for (const frame of iframes) {
      const src = frame.getAttribute('src') || '';
      if (AD_HOSTS.test(src)) f.adIframe = 1;
      if (S.isThirdParty(src)) f.thirdPartyIframe = 1;
    }
    if (el.tagName === 'IFRAME') {
      const src = el.getAttribute('src') || '';
      if (AD_HOSTS.test(src)) f.adIframe = 1;
      if (S.isThirdParty(src)) f.thirdPartyIframe = 1;
    }
    // Scripts inside the subtree are another giveaway for injected ad markup.
    if (!f.adIframe) {
      for (const script of el.querySelectorAll('script[src]')) {
        if (AD_HOSTS.test(script.getAttribute('src') || '')) {
          f.adIframe = 1;
          break;
        }
      }
    }

    const links = el.querySelectorAll('a[href]');
    let outbound = 0;
    for (const a of links) if (S.isThirdParty(a.getAttribute('href') || '')) outbound++;
    f.thirdPartyLinks = links.length ? S.clamp(outbound / Math.max(2, links.length)) : 0;

    f.closeButton = hasCloseControl(el) ? 1 : 0;

    const role = (el.getAttribute('role') || '').toLowerCase();
    f.ariaModal =
      role === 'dialog' || role === 'alertdialog' || el.getAttribute('aria-modal') === 'true' ? 1 : 0;
    f.nativeDialog = el.tagName === 'DIALOG' ? 1 : 0;

    let imgArea = 0;
    for (const img of el.querySelectorAll('img, picture, video')) {
      const ir = S.rect(img);
      if (ir) imgArea += ir.width * ir.height;
    }
    const own = Math.max(1, r.width * r.height);
    f.imgHeavy = S.clamp(imgArea / own) > 0.5 ? 1 : 0;

    return f;
  };

  function hasBackdrop(el, cs, r, vp) {
    const translucent = (style) => {
      const bg = style.backgroundColor || '';
      const m = bg.match(/rgba?\(([^)]+)\)/);
      if (!m) return false;
      const parts = m[1].split(',').map((n) => parseFloat(n));
      const alpha = parts.length > 3 ? parts[3] : 1;
      return alpha > 0.15 && alpha < 0.95;
    };
    if (cs.position === 'fixed' && r.width > vp.w * 0.9 && r.height > vp.h * 0.9 && translucent(cs)) {
      return true;
    }
    // Sibling / parent overlay sheet.
    const candidates = [el.previousElementSibling, el.nextElementSibling, el.parentElement];
    for (const node of candidates) {
      if (!node || node.nodeType !== 1 || node === document.body) continue;
      const s = getComputedStyle(node);
      const nr = S.rect(node);
      if (!nr) continue;
      if (s.position === 'fixed' && nr.width > vp.w * 0.9 && nr.height > vp.h * 0.9 && translucent(s)) {
        return true;
      }
    }
    return false;
  }

  function hasCloseControl(el) {
    const nodes = el.querySelectorAll(
      'button, a, span, div, i, svg, [role="button"], [aria-label], [class*="close" i], [id*="close" i]'
    );
    let checked = 0;
    for (const node of nodes) {
      if (++checked > 300) break;
      const label = (
        (node.getAttribute('aria-label') || '') +
        ' ' +
        (node.getAttribute('title') || '') +
        ' ' +
        (typeof node.className === 'string' ? node.className : '') +
        ' ' +
        (node.id || '')
      ).toLowerCase();
      if (/close|dismiss|hide|cancel|cross|times/.test(label)) return true;
      const txt = (node.textContent || '').trim();
      if (txt.length <= 2 && /[×✕✖x✗X]/.test(txt)) return true;
    }
    return false;
  }
})();
