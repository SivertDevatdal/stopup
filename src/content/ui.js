/* stopup — on-page UI (shadow DOM so page CSS can never touch it).
 *
 * The toast is the whole point of the "trial and error" design: every block is
 * visible and one click away from being undone, and the undo is what teaches
 * the model.
 */
(() => {
  const S = globalThis.STOPUP;

  let hostEl = null;
  let root = null;
  let stack = null;

  const CSS = `
  :host { all: initial; }
  .stack {
    position: fixed; left: 16px; bottom: 16px; z-index: 2147483647;
    display: flex; flex-direction: column-reverse; gap: 8px;
    font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    pointer-events: none;
  }
  .toast {
    pointer-events: auto;
    width: 300px; box-sizing: border-box;
    background: #14131a; color: #f2f0f7;
    border: 1px solid #2e2b3d; border-left: 3px solid #7c5cff;
    border-radius: 10px; padding: 10px 12px;
    box-shadow: 0 8px 28px rgba(0,0,0,.38);
    animation: in .18s ease-out;
  }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .toast.leaving { opacity: 0; transform: translateY(6px); transition: .18s ease-in; }
  .title { font-weight: 600; display: flex; align-items: center; gap: 6px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #7c5cff; flex: none; }
  .why { color: #a9a4bd; margin-top: 3px; font-size: 12px; }
  .quote {
    color: #cfc9e6; margin-top: 4px; font-size: 12px; font-style: italic;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .row { display: flex; gap: 6px; margin-top: 9px; flex-wrap: wrap; }
  button {
    font: inherit; font-size: 12px; cursor: pointer;
    border-radius: 6px; padding: 4px 9px; border: 1px solid #3a3650;
    background: #221f2e; color: #e8e5f5;
  }
  button:hover { background: #2c2840; }
  button.primary { background: #7c5cff; border-color: #7c5cff; color: #fff; }
  button.primary:hover { background: #8f74ff; }
  button.ghost { background: transparent; border-color: transparent; color: #9b95b5; }
  .hint { color: #6f6a85; font-size: 11px; margin-top: 6px; }
  `;

  function ensureRoot() {
    if (root && hostEl && hostEl.isConnected) return;
    hostEl = document.createElement('div');
    hostEl.setAttribute('data-stopup-ui', '');
    hostEl.style.cssText = 'all:initial;position:static;';
    root = hostEl.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    stack = document.createElement('div');
    stack.className = 'stack';
    root.append(style, stack);
    (document.body || document.documentElement).appendChild(hostEl);
  }

  function dismiss(node) {
    if (!node || !node.isConnected) return;
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 200);
  }

  /**
   * @param {{title:string, why?:string, quote?:string, hint?:string,
   *          actions?:Array<{label:string, kind?:string, onClick:Function}>,
   *          timeout?:number}} opts
   */
  S.toast = (opts) => {
    if (!S.settings || S.settings.showToast === false) return null;
    ensureRoot();

    const node = document.createElement('div');
    node.className = 'toast';

    const title = document.createElement('div');
    title.className = 'title';
    const dot = document.createElement('span');
    dot.className = 'dot';
    title.append(dot, document.createTextNode(opts.title));
    node.appendChild(title);

    if (opts.why) {
      const why = document.createElement('div');
      why.className = 'why';
      why.textContent = opts.why;
      node.appendChild(why);
    }
    if (opts.quote) {
      const quote = document.createElement('div');
      quote.className = 'quote';
      quote.textContent = '“' + opts.quote + '”';
      node.appendChild(quote);
    }

    const row = document.createElement('div');
    row.className = 'row';
    for (const action of opts.actions || []) {
      const button = document.createElement('button');
      button.textContent = action.label;
      if (action.kind) button.className = action.kind;
      button.addEventListener('click', () => {
        try {
          action.onClick();
        } finally {
          dismiss(node);
        }
      });
      row.appendChild(button);
    }
    if (row.childElementCount) node.appendChild(row);

    if (opts.hint) {
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = opts.hint;
      node.appendChild(hint);
    }

    stack.appendChild(node);
    while (stack.childElementCount > 4) dismiss(stack.firstElementChild);

    const timeout = opts.timeout == null ? 9000 : opts.timeout;
    if (timeout > 0) {
      const timer = setTimeout(() => {
        dismiss(node);
        if (opts.onTimeout) opts.onTimeout();
      }, timeout);
      node.addEventListener('mouseenter', () => clearTimeout(timer), { once: true });
    }
    return node;
  };
})();
