# stopup

A Chromium extension that blocks the popups that sell you things and leaves alone the popups the
page actually needs — login dialogs, cart drawers, confirmations, date pickers.

It ships with a hand-tuned model that already does a decent job, and it gets better by trial and
error: every block is announced with an **Undo** button, every undo is a training example, and the
model retrains on the spot.

---

## Install (unpacked, ~30 seconds)

1. `chrome://extensions` → turn on **Developer mode** (top right)
2. **Load unpacked** → select this repository folder
3. Pin the stopup icon so you can see the badge count

To test on the bundled playground page from `file://`, also open stopup's entry under
`chrome://extensions` → **Details** → enable **Allow access to file URLs**.

## Try it

Open `test/playground.html` in the browser. It fires one popup pattern per button:

- **Pink cards** should get blocked (newsletter modal, interstitial, app-install bar, cookie wall,
  ad-network iframe, pop-under, notification nag).
- **Green cards** must be left alone (login dialog, delete confirmation, cart drawer, native
  `<dialog>`, search suggestions, a new tab you actually asked for).

Then go loose on real sites. That is the part that matters.

## The training loop

| You see | You do | stopup learns |
| --- | --- | --- |
| It blocked something that belonged to the page | Click **Undo** on the toast, or press `Alt+Shift+U` | A "not an ad" example, plus an allow-rule for that exact element on that site |
| It missed an ad popup | Press `Alt+Shift+P` and click the popup | An "is an ad" example, plus a block-rule for that element on that site |
| It got it right | Click **Good block** (or just carry on) | A positive example — weak if you ignored it, strong if you confirmed it |

Corrections land immediately: a rule takes effect the next time the element appears, and the model
retrains within a second. The popup's **What it has learned** panel shows which signals have moved
away from the defaults and how well the model now agrees with your corrections.

Extension popup controls:

- **Auto / Off here / Allow popups** per site
- **Aggressiveness** — the confidence needed to block (default 0.60, "balanced")
- Toggles for cookie banners, pop-up windows, notification nags, the toast, and learning itself
- **Forget rules for this site** and **Reset learning** when you want a clean slate

## How it decides

Two different mechanisms, because there are two different kinds of popup:

**In-page overlays** (modals, interstitials, sticky bars). DOM mutations and periodic sweeps produce
candidates, a geometry gate throws out anything not actually floating over the page, then ~32
features are extracted and scored by a logistic-regression model. The strongest signal is causality:

- `gestureRecent` / `gestureOnControl` (**strong keep**) — it appeared right after you clicked. The
  page's own dialogs almost always do; ads run on their own schedule.
- `adWords`, `promoClass`, `adIframe`, `emailInput`, `declineText` (**block**) — discount copy,
  `promo`/`newsletter`/`interstitial` class names, a known ad network embedded, an email capture
  field, a "no thanks" opt-out.
- `passwordInput`, `checkoutWords`, `funcWords`, `funcClass` (**strong keep**) — password fields,
  card/checkout wording, cart and settings UI.
- `noGesture`, `delayed`, `backdrop`, `scrollLock`, `covering` (**block**) — showed up by itself,
  after a delay, dimming the page and freezing scrolling.

Blocking hides the element and its backdrop, and releases the scroll lock the modal left behind.

**Pop-up windows** are handled in the page's own JavaScript context (`src/page/hook.js`): a
`window.open` with no user activation at all, a sized third-party window (the pop-under shape), or a
known ad host gets a harmless stub instead of a window. A `window.open` from your click still works.
Notification permission prompts fired without a click are answered `default` instead of nagging you.

Every decision is explainable: the toast and the popup list both show the top contributing signals
and the confidence, because a linear model over named features has no hidden reasoning.

## Learning, concretely

Examples are stored locally (`chrome.storage.local`, capped at 600, newest wins). Training is SGD on
logistic regression, regularised **towards the shipped prior** rather than towards zero — so a few
corrections nudge the model and one stray click cannot wreck it. Per-site rules are exact-match
overrides on an element signature (tag + id + stable classes + a hash of its text), checked before
scoring, so a correction on a site sticks even when the score is borderline.

Nothing leaves your machine. No network calls, no analytics, no remote list.

## Layout

```
manifest.json                  MV3 manifest
src/shared/prior.js            feature list, prior weights, plain-English labels (shared by both sides)
src/content/util.js            DOM helpers, element signatures
src/content/features.js        feature extraction — the heuristics live here
src/content/model.js           scoring + explanations
src/content/detector.js        candidate discovery, gesture tracking, blocking/undo
src/content/ui.js              the undo toast (shadow DOM)
src/content/picker.js          Alt+Shift+P "you missed one" picker
src/content/main.js            settings, messaging, page-world bridge
src/page/hook.js               window.open / notification hooks (MAIN world)
src/background/service-worker.js  storage, per-site rules, stats, the trainer
src/popup/                     extension popup UI
test/playground.html           manual test page, one button per popup pattern
test/run-tests.mjs             14 overlay scenarios + 2 window.open scenarios
test/run-learning-test.mjs     end-to-end check of the correction → retrain → rule loop
```

## Automated tests

They drive a real Chromium with the extension loaded (Playwright required; the headless *shell*
cannot load extensions, so the tests use the full Chromium build):

```bash
npm i -D playwright        # or: NODE_PATH=/path/to/global/node_modules
node test/run-tests.mjs          # 16/16 — blocks the ads, keeps the page UI
node test/run-learning-test.mjs  # 9/9  — undo trains the model and writes a rule
HEADED=1 node test/run-tests.mjs # watch it happen
```

## Known limits

- Only the top frame is scanned; overlays rendered inside a third-party iframe are judged as a whole
  iframe, not element by element.
- Element signatures use text and class names, so a site that randomises both on every load will
  need the model rather than rules to catch it (that is what the model is for).
- Cookie banners are blocked by default. They are not commercials, so there is a switch for them.
- A popup that appears within ~1.2s of your click is assumed to be yours. Sites that trigger ads
  from your first click on the page will need a correction or two.
