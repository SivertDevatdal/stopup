/* stopup — "you missed one" picker.
 *
 * Point at whatever stopup failed to catch and click it. That single click both
 * removes it now and files a strong training example plus a per-site rule, so
 * the same thing is caught before it paints next time.
 */
(() => {
  const S = globalThis.STOPUP;

  let active = false;
  let hostEl = null;
  let box = null;
  let hint = null;
  let current = null;

  const CSS = `
  :host { all: initial; }
  .box {
    position: fixed; pointer-events: none; z-index: 2147483647;
    border: 2px solid #7c5cff; background: rgba(124,92,255,.18);
    border-radius: 4px; transition: all .05s linear;
  }
  .hint {
    position: fixed; left: 50%; top: 16px; transform: translateX(-50%);
    z-index: 2147483647; pointer-events: none;
    background: #14131a; color: #f2f0f7; border: 1px solid #2e2b3d;
    border-radius: 999px; padding: 7px 14px;
    font: 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    box-shadow: 0 8px 28px rgba(0,0,0,.38);
  }
  `;

  function ensure() {
    if (hostEl && hostEl.isConnected) return;
    hostEl = document.createElement('div');
    hostEl.setAttribute('data-stopup-ui', '');
    const root = hostEl.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    box = document.createElement('div');
    box.className = 'box';
    hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Click the popup to block it · Esc to cancel';
    root.append(style, box, hint);
    (document.body || document.documentElement).appendChild(hostEl);
  }

  /** Grow the selection to the outermost node that still looks like the popup. */
  function bestTarget(el) {
    let best = el;
    let node = el;
    const vp = S.viewport();
    for (let i = 0; i < 8 && node && node.parentElement; i++) {
      node = node.parentElement;
      if (node === document.body || node === document.documentElement) break;
      const r = S.rect(node);
      if (!r) break;
      const covers = (r.width * r.height) / (vp.w * vp.h);
      if (covers > 0.95) break;
      const cs = getComputedStyle(node);
      const positioned = cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky';
      const grewALot = r.width * r.height > 3 * Math.max(1, S.rect(best).width * S.rect(best).height);
      if (positioned || !grewALot) best = node;
      if (positioned && S.zIndexOf(node) > 0) break;
    }
    return best;
  }

  function elementAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el || el.hasAttribute('data-stopup-ui')) return null;
    return el;
  }

  function onMove(e) {
    const el = elementAt(e.clientX, e.clientY);
    if (!el) return;
    current = bestTarget(el);
    const r = S.rect(current);
    if (!r) return;
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  }

  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const el = current || bestTarget(elementAt(e.clientX, e.clientY) || document.body);
    stop();
    if (el && el !== document.body && el !== document.documentElement) {
      S.blockManually(el);
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      stop();
    }
  }

  function stop() {
    if (!active) return;
    active = false;
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    if (hostEl) hostEl.remove();
    hostEl = null;
    current = null;
  }

  S.startPicker = () => {
    if (active) return stop();
    active = true;
    ensure();
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  };

  S.stopPicker = stop;
})();
