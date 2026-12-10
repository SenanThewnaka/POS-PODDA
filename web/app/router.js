import { getAuthModule, getFirestoreModule } from './firebase.js';

const root = document.documentElement;
const appEl = document.getElementById('app');

function getTheme() {
  return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function themeIconHtml() {
  return getTheme() === 'dark'
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}

function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  localStorage.setItem('pospodda_theme', next);
}

window.showAppToast = function (msg, isError = false) {
  const prev = document.getElementById('app-toast-el');
  if (prev) prev.remove();
  const el = document.createElement('div');
  el.id = 'app-toast-el';
  el.className = 'app-toast' + (isError ? ' is-err' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 3200);
};

window.posPlayBeep = function (isSuccess) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!window._posAudioCtx) window._posAudioCtx = new AudioCtx();
    const ctx = window._posAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = isSuccess ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(isSuccess ? 1760 : 320, ctx.currentTime);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (isSuccess ? 0.085 : 0.22));
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + (isSuccess ? 0.085 : 0.22));
  } catch (e) {}
};

const V = '20261210e';
const VALID_ROUTES = ['overview', 'pos', 'credit', 'shifts', 'inventory', 'services', 'grn', 'reports', 'settings', 'plans'];
const ICONS = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
  pos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M6 20h12M9 10h6"/></svg>',
  credit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
  shifts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  inventory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  grn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  plans: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>'
};

let currentCleanup = null;
let currentProfile = null;
let currentRoute = 'overview';

function cleanupView() {
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }
}

function renderAppShell(profile) {
  const shopName = (profile.shopName || 'POS Podda').replace(/</g, '&lt;');
  const plan = (profile.plan || 'trial').toUpperCase();

  appEl.innerHTML = `
    <div class="app-shell">
      <aside class="app-sidebar">
        <a href="/" class="brand" style="padding:4px 6px;">
          <span class="brand-mark"><img src="icons/Icon-192.png" alt="POS Podda"></span>
          <span>POS Podda</span>
        </a>

        <div class="shop-pill-card">
          <div class="shop-pill-name">${shopName}</div>
          <div class="shop-pill-plan">PLAN: ${plan}</div>
        </div>

        <nav class="sidebar-nav" aria-label="App Navigation" style="overflow-y:auto;">
          <div class="nav-group-label">Daily Counter</div>
          <button type="button" class="nav-item active" data-route="overview">${ICONS.overview}<span>Overview</span></button>
          <button type="button" class="nav-item" data-route="pos">${ICONS.pos}<span>POS Counter</span></button>
          <button type="button" class="nav-item" data-route="credit">${ICONS.credit}<span>Naya Potha</span></button>
          <button type="button" class="nav-item" data-route="shifts">${ICONS.shifts}<span>Shifts &amp; Z-Report</span></button>

          <div class="nav-group-label">Stock &amp; Supply</div>
          <button type="button" class="nav-item" data-route="inventory">${ICONS.inventory}<span>Inventory &amp; Stock</span></button>
          <button type="button" class="nav-item" data-route="services">${ICONS.services}<span>Services</span></button>
          <button type="button" class="nav-item" data-route="grn">${ICONS.grn}<span>Suppliers &amp; GRN</span></button>

          <div class="nav-group-label">Business</div>
          <button type="button" class="nav-item" data-route="reports">${ICONS.reports}<span>Reports &amp; P&amp;L</span></button>
          <button type="button" class="nav-item" data-route="settings">${ICONS.settings}<span>Shop Settings</span></button>
          <button type="button" class="nav-item" data-route="plans">${ICONS.plans}<span>Plans &amp; Billing</span></button>
        </nav>

        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="shell-theme-btn" class="theme-toggle" aria-label="Toggle color theme">${themeIconHtml()}</button>
          <button type="button" id="shell-signout-btn" class="btn btn-ghost" style="flex:1;padding:9px 12px;font-size:12.5px;">Sign Out</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;font-size:11px;color:var(--text-muted);padding-top:4px;">
          <a href="/about" target="_blank" rel="noopener">About</a> ·
          <a href="/terms" target="_blank" rel="noopener">Terms</a> ·
          <a href="/privacy" target="_blank" rel="noopener">Privacy</a> ·
          <a href="/refund" target="_blank" rel="noopener">Refund</a>
        </div>
      </aside>

      <div style="min-width:0;">
        <header class="app-mobile-bar">
          <button type="button" id="mob-home-btn" style="background:none;border:none;padding:0;display:flex;align-items:center;gap:8px;color:inherit;cursor:pointer;">
            <span class="brand-mark" style="width:28px;height:28px;"><img src="icons/Icon-192.png" alt="POS Podda"></span>
            <strong style="font-family:var(--font-display);font-size:15px;">${shopName}</strong>
          </button>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="mob-theme-btn" class="theme-toggle" style="width:34px;height:34px;">${themeIconHtml()}</button>
            <button type="button" id="mob-signout-btn" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Sign Out</button>
          </div>
        </header>

        <main id="app-view-host" class="app-main"></main>
      </div>

      <nav class="app-bottom-nav" aria-label="Mobile Navigation">
        <button type="button" class="nav-item" data-route="pos">POS</button>
        <button type="button" class="nav-item" data-route="credit">Credit</button>
        <button type="button" class="nav-item" data-route="inventory">Stock</button>
        <button type="button" class="nav-item" id="mob-more-btn">More</button>
      </nav>
    </div>
    <div id="more-drawer-host"></div>
  `;

  async function handleSignOut() {
    const { auth, signOut } = await getAuthModule();
    await signOut(auth);
  }

  function syncThemeIcons() {
    const html = themeIconHtml();
    const s = document.getElementById('shell-theme-btn');
    const m = document.getElementById('mob-theme-btn');
    if (s) s.innerHTML = html;
    if (m) m.innerHTML = html;
  }

  document.getElementById('shell-theme-btn').addEventListener('click', () => { toggleTheme(); syncThemeIcons(); });
  document.getElementById('mob-theme-btn').addEventListener('click', () => { toggleTheme(); syncThemeIcons(); });
  document.getElementById('shell-signout-btn').addEventListener('click', handleSignOut);
  document.getElementById('mob-signout-btn').addEventListener('click', handleSignOut);
  document.getElementById('mob-home-btn').addEventListener('click', () => navigate('overview'));

  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  document.getElementById('mob-more-btn').addEventListener('click', () => {
    const host = document.getElementById('more-drawer-host');
    host.innerHTML = `
      <div class="modal-backdrop" id="more-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-family:var(--font-display);font-size:17px;">All Features</strong>
            <button type="button" id="more-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
          </div>
          <div class="more-drawer-grid">
            <button type="button" class="btn btn-ghost js-more-nav" data-r="overview">Overview</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="services">Services</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="shifts">Shifts &amp; Z-Report</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="grn">Suppliers &amp; GRN</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="reports">Reports &amp; P&amp;L</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="settings">Shop Settings</button>
            <button type="button" class="btn btn-primary js-more-nav" data-r="plans">Plans &amp; Billing</button>
          </div>
        </div>
      </div>
    `;
    host.querySelector('#more-close').addEventListener('click', () => { host.innerHTML = ''; });
    host.querySelector('#more-backdrop').addEventListener('click', (e) => { if (e.target.id === 'more-backdrop') host.innerHTML = ''; });
    host.querySelectorAll('.js-more-nav').forEach((b) => {
      b.addEventListener('click', () => {
        host.innerHTML = '';
        navigate(b.dataset.r);
      });
    });
  });
}

async function navigate(route, opts = {}) {
  const safeRoute = VALID_ROUTES.includes(route) ? route : 'overview';
  currentRoute = safeRoute;
  if (window.location.hash !== '#' + safeRoute) {
    window.history.replaceState(null, '', '#' + safeRoute);
  }

  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === safeRoute);
  });

  const host = document.getElementById('app-view-host');
  if (!host || !currentProfile) return;

  cleanupView();
  host.innerHTML = '<div class="app-card" style="padding:24px;"><div class="skeleton-pulse" style="width:45%;margin-bottom:10px;"></div><div class="skeleton-pulse" style="width:70%;"></div></div>';

  try {
    const viewMap = {
      overview: () => import(`./views/overview.js?v=${V}`).then((m) => m.renderOverview(host, { profile: currentProfile, navigate })),
      pos: () => import(`./views/pos.js?v=${V}`).then((m) => m.renderPos(host, { profile: currentProfile, navigate })),
      credit: () => import(`./views/credit.js?v=${V}`).then((m) => m.renderCredit(host, { profile: currentProfile })),
      shifts: () => import(`./views/shifts.js?v=${V}`).then((m) => m.renderShifts(host, { profile: currentProfile })),
      inventory: () => import(`./views/inventory.js?v=${V}`).then((m) => m.renderInventory(host, { profile: currentProfile, initialFilter: opts.initialFilter || 'all', openAction: opts.openAction || null })),
      services: () => import(`./views/inventory.js?v=${V}`).then((m) => m.renderInventory(host, { profile: currentProfile, initialFilter: 'service', openAction: opts.openAction || null })),
      grn: () => import(`./views/grn.js?v=${V}`).then((m) => m.renderGrn(host, { profile: currentProfile })),
      reports: () => import(`./views/reports.js?v=${V}`).then((m) => m.renderReports(host, { profile: currentProfile })),
      settings: () => import(`./views/settings.js?v=${V}`).then((m) => m.renderSettings(host, { profile: currentProfile, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) })),
      plans: () => import(`./views/plans.js?v=${V}`).then((m) => m.renderPlans(host, { profile: currentProfile, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) }))
    };
    currentCleanup = await viewMap[safeRoute]();
  } catch (err) {
    host.innerHTML = '<div class="alert-err">Could not load this view. Please check your connection and try again.</div>';
  }
}

async function refreshProfileAndBoot(uid) {
  const { db, doc, getDoc } = await getFirestoreModule();
  const snap = await getDoc(doc(db, 'users', uid));
  if (snap.exists()) {
    currentProfile = { uid, ...snap.data() };
    renderAppShell(currentProfile);
    const hashRoute = (window.location.hash || '').replace('#', '');
    await navigate(VALID_ROUTES.includes(hashRoute) ? hashRoute : currentRoute);
    return true;
  }
  return false;
}

async function boot() {
  try {
    const { auth, onAuthStateChanged, signOut } = await getAuthModule();
    onAuthStateChanged(auth, async (user) => {
      cleanupView();
      currentProfile = null;

      if (!user) {
        const mod = await import('./views/login.js');
        mod.renderLogin(appEl, { onThemeToggle: toggleTheme, themeIconHtml });
        return;
      }

      const found = await refreshProfileAndBoot(user.uid);
      if (!found) {
        const mod = await import('./views/setup.js');
        mod.renderSetup(appEl, {
          user,
          onComplete: (profileData) => {
            currentProfile = profileData;
            renderAppShell(currentProfile);
            navigate('overview');
          },
          onSignOut: () => signOut(auth)
        });
      }
    });
  } catch (err) {
    appEl.innerHTML = `
      <div class="app-skeleton-wrap">
        <div class="app-skeleton-card">
          <div class="alert-err">Connection error while starting POS Podda. Please check your internet and retry.</div>
          <button type="button" class="btn btn-primary" onclick="location.reload()">Retry</button>
        </div>
      </div>
    `;
  }
}

boot();
