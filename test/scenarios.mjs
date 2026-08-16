/* Shared scenario definitions for the automated harness.
 *
 * Each scenario builds one popup pattern inside the page and marks the element
 * that stopup is expected to judge with id="subject". `gesture: true` means the
 * popup is created by a real click, the way a page's own dialogs are.
 */
export const SCENARIOS = [
  // ---------------------------------------------------------------- commercial
  {
    name: 'newsletter modal',
    expect: 'block',
    build: `
      const back = document.createElement('div');
      back.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99998';
      document.body.appendChild(back);
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'newsletter-popup promo-modal';
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:420px;height:320px;padding:28px';
      box.innerHTML = '<h2>Get 15% off your first order</h2><p>Subscribe to our newsletter for exclusive offers.</p><input type="email" placeholder="Enter your email"><button>Claim my discount</button><span class="close">No thanks</span>';
      document.body.appendChild(box);
      document.body.style.overflow = 'hidden';
    `,
  },
  {
    name: 'full-screen interstitial',
    expect: 'block',
    build: `
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'interstitial-ad';
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;color:#111;padding:40px';
      box.innerHTML = '<div>Advertisement</div><h2>Limited time offer — ends in 00:42</h2><p>Special offer, today only. Shop now and save big.</p><button>Continue to site</button>';
      document.body.appendChild(box);
    `,
  },
  {
    name: 'sticky app-install bar',
    expect: 'block',
    build: `
      const bar = document.createElement('div');
      bar.id = 'subject';
      bar.className = 'smartbanner app-banner';
      bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:90px;z-index:99999;background:#fff;color:#111';
      bar.innerHTML = '<b>Download our app</b><span>faster, better, free</span><button>Get the app</button><span class="close">✕</span>';
      document.body.appendChild(bar);
    `,
  },
  {
    name: 'cookie consent wall',
    expect: 'block',
    build: `
      const bar = document.createElement('div');
      bar.id = 'subject';
      bar.className = 'cookie-consent gdpr-banner';
      bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:150px;z-index:99999;background:#fff;color:#111;padding:16px';
      bar.innerHTML = '<b>We value your privacy</b><p>We and our partners use cookies for personalised ads.</p><button>Accept all</button><button>Reject all</button>';
      document.body.appendChild(bar);
    `,
  },
  {
    name: 'ad-network iframe overlay',
    expect: 'block',
    build: `
      const box = document.createElement('div');
      box.id = 'subject';
      box.style.cssText = 'position:fixed;right:20px;bottom:20px;width:330px;height:280px;z-index:99999;background:#fff';
      box.innerHTML = '<iframe src="https://tpc.googlesyndication.com/stopup-test" style="width:100%;height:100%;border:0"></iframe>';
      document.body.appendChild(box);
    `,
  },
  {
    name: 'exit-intent offer',
    expect: 'block',
    build: `
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'exit-intent-overlay';
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:460px;height:300px;padding:24px';
      box.innerHTML = '<h2>Wait! Before you go</h2><p>Claim your welcome offer — 20% off, limited time.</p><button>Claim my discount</button><a href="#">Maybe later</a>';
      document.body.appendChild(box);
    `,
  },

  // ------------------------------------------------------------- page's own UI
  {
    name: 'login dialog (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const back = document.createElement('div');
      back.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99998';
      document.body.appendChild(back);
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'login-modal auth-dialog';
      box.setAttribute('role', 'dialog');
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:400px;height:300px;padding:24px';
      box.innerHTML = '<h2>Sign in</h2><input placeholder="Email"><input type="password" placeholder="Password"><button>Log in</button><button>Cancel</button>';
      document.body.appendChild(box);
      document.body.style.overflow = 'hidden';
    `,
  },
  {
    name: 'delete confirmation (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'confirm-dialog';
      box.setAttribute('role', 'alertdialog');
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:360px;height:200px;padding:20px';
      box.innerHTML = '<h3>Delete this item?</h3><p>Are you sure? This cannot be undone.</p><button>Cancel</button><button>Delete</button>';
      document.body.appendChild(box);
    `,
  },
  {
    name: 'cart drawer (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const drawer = document.createElement('aside');
      drawer.id = 'subject';
      drawer.className = 'cart-drawer';
      drawer.style.cssText = 'position:fixed;right:0;top:0;bottom:0;width:360px;z-index:99999;background:#fff;color:#111;padding:20px';
      drawer.innerHTML = '<h3>Your cart</h3><p>1 item · subtotal $24.00</p><button>Checkout</button><button>Close</button>';
      document.body.appendChild(drawer);
    `,
  },
  {
    name: 'native <dialog> (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const dialog = document.createElement('dialog');
      dialog.id = 'subject';
      dialog.style.cssText = 'padding:24px;width:360px;height:220px';
      dialog.innerHTML = '<h3>Settings</h3><p>Select a date and confirm your preferences.</p><button>Done</button>';
      document.body.appendChild(dialog);
      dialog.showModal();
    `,
  },
  {
    name: 'search suggestions (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const menu = document.createElement('div');
      menu.id = 'subject';
      menu.className = 'search-autocomplete dropdown';
      menu.style.cssText = 'position:fixed;left:24px;top:60px;width:340px;height:220px;z-index:99999;background:#fff;color:#111;padding:12px';
      menu.innerHTML = '<div>Search results</div><div>filter · sort by</div>';
      document.body.appendChild(menu);
    `,
  },
  {
    name: 'sticky site header',
    expect: 'keep',
    build: `
      const header = document.createElement('header');
      header.id = 'subject';
      header.className = 'site-header nav';
      header.style.cssText = 'position:fixed;left:0;right:0;top:0;height:64px;z-index:900;background:#222;color:#fff';
      header.innerHTML = '<a href="/">Home</a> <a href="/news">News</a> <a href="/about">About</a>';
      document.body.appendChild(header);
    `,
  },
  {
    // Hiding a bare dim sheet on its own leaves the page's dialog floating with
    // nothing behind it; it only ever gets hidden alongside what it belongs to.
    name: 'bare dim backdrop alone',
    expect: 'keep',
    build: `
      const back = document.createElement('div');
      back.id = 'subject';
      back.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99998';
      document.body.appendChild(back);
    `,
  },
  {
    name: 'in-page cookie settings (clicked)',
    expect: 'keep',
    gesture: true,
    build: `
      const box = document.createElement('div');
      box.id = 'subject';
      box.className = 'privacy-settings-dialog';
      box.setAttribute('role', 'dialog');
      box.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;background:#fff;color:#111;width:420px;height:320px;padding:24px';
      box.innerHTML = '<h3>Privacy settings</h3><p>Manage your preferences and save changes.</p><button>Save changes</button><button>Cancel</button>';
      document.body.appendChild(box);
    `,
  },
];
