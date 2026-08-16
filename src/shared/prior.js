/* stopup — the model's prior: feature list, hand-tuned starting weights and the
 * plain-English label used to explain each signal.
 *
 * Loaded both as a content script and via importScripts() in the service
 * worker, so training and inference always agree on what a feature vector
 * means. Learning regularises *towards* these weights rather than towards
 * zero, so a handful of corrections nudges the model instead of wrecking it.
 */
(() => {
  const P = (globalThis.STOPUP_PRIOR = globalThis.STOPUP_PRIOR || {});

  P.FEATURE_NAMES = [
    'fixed', 'zindex', 'area', 'centered', 'backdrop', 'scrollLock',
    'noGesture', 'delayed', 'gestureRecent', 'gestureOnControl',
    'adWords', 'declineText', 'funcWords', 'checkoutWords', 'cookieText', 'ageGate',
    'promoClass', 'funcClass',
    'emailInput', 'passwordInput', 'formFields',
    'adIframe', 'thirdPartyIframe', 'thirdPartyLinks',
    'closeButton', 'ariaModal', 'nativeDialog',
    'imgHeavy', 'shortText', 'countdown', 'edgeStrip', 'covering',
  ];

  P.DEFAULT_WEIGHTS = {
    fixed: 0.6,
    zindex: 0.5,
    area: 0.9,
    centered: 0.3,
    backdrop: 0.7,
    scrollLock: 0.5,
    noGesture: 1.5,
    delayed: 1.0,
    gestureRecent: -2.4,
    gestureOnControl: -1.1,
    adWords: 2.1,
    declineText: 1.5,
    funcWords: -1.9,
    checkoutWords: -2.2,
    cookieText: 1.0,
    ageGate: 0.4,
    promoClass: 1.7,
    funcClass: -1.2,
    emailInput: 1.5,
    passwordInput: -2.6,
    formFields: -0.6,
    adIframe: 2.6,
    thirdPartyIframe: 1.0,
    thirdPartyLinks: 0.5,
    closeButton: 0.3,
    ariaModal: -0.4,
    nativeDialog: -0.7,
    imgHeavy: 0.5,
    shortText: 0.2,
    countdown: 0.8,
    edgeStrip: 0.4,
    covering: 0.6,
  };

  P.DEFAULT_BIAS = -2.6;

  P.FEATURE_LABELS = {
    fixed: 'floats above the page',
    zindex: 'sits on a very high layer',
    area: 'takes over a large area',
    centered: 'centred over the content',
    backdrop: 'dims the page behind it',
    scrollLock: 'locks page scrolling',
    noGesture: 'appeared on its own',
    delayed: 'appeared after a delay',
    gestureRecent: 'appeared right after you clicked',
    gestureOnControl: 'opened from a button you pressed',
    adWords: 'promotional wording',
    declineText: '"no thanks" style opt-out',
    funcWords: 'page functionality wording',
    checkoutWords: 'checkout / payment wording',
    cookieText: 'cookie / consent wording',
    ageGate: 'age gate wording',
    promoClass: 'ad-like class names',
    funcClass: 'UI component class names',
    emailInput: 'asks for your email',
    passwordInput: 'contains a password field',
    formFields: 'contains a real form',
    adIframe: 'embeds a known ad network',
    thirdPartyIframe: 'embeds third-party content',
    thirdPartyLinks: 'links off-site',
    closeButton: 'has a dismiss button',
    ariaModal: 'declared as an accessible dialog',
    nativeDialog: 'native <dialog> element',
    imgHeavy: 'mostly imagery',
    shortText: 'very little text',
    countdown: 'countdown / urgency',
    edgeStrip: 'strip pinned to a screen edge',
    covering: 'covers the whole viewport',
  };
})();
