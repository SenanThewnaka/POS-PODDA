import { getAuthModule, getFirestoreModule, getDocOfflineFirst } from './firebase.js';
import { esc, validatePin } from './validation.js?v=20261224c';
import { LANGS, getLang, setLang, t, applyDomTranslations } from './i18n.js?v=20270101o';
import { mountFloatingCopilot } from './ai_copilot.js?v=20270101o';
import { saveShopLogo } from './printing.js?v=20261224c';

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

const V = '20270101p';
let swPinFails = 0;
let swPinLockUntil = 0;
const VALID_ROUTES = ['overview', 'pos', 'credit', 'shifts', 'inventory', 'services', 'grn', 'reports', 'insights', 'staff', 'settings', 'plans', 'profile', 'customer-display'];
const ICONS = {
  overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
  pos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M6 20h12M9 10h6"/></svg>',
  credit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
  shifts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  inventory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  grn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  insights: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3 1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3Z"/><path d="M5 3v4M19 17v4M3 5h4M17 19h4"/></svg>',
  staff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  plans: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>'
};

const ROLE_ROUTES = {
  cashier: ['pos', 'credit', 'shifts', 'profile'],
  manager: ['overview', 'pos', 'credit', 'shifts', 'inventory', 'services', 'grn', 'profile'],
  owner: VALID_ROUTES
};

let currentCleanup = null;
let currentProfile = null;
let currentRoute = 'overview';
let deferredInstallPrompt = null;
let sessionUnsub = null;

function getActiveStaff() {
  try { return JSON.parse(sessionStorage.getItem('pospodda_active_staff') || 'null'); } catch { return null; }
}

function setActiveStaff(staff) {
  try {
    if (staff) sessionStorage.setItem('pospodda_active_staff', JSON.stringify(staff));
    else sessionStorage.removeItem('pospodda_active_staff');
  } catch {}
}

function getAllowedRoutes() {
  if (currentProfile && currentProfile.role && currentProfile.role !== 'owner') {
    const p = currentProfile.permissions || {};
    const routes = [];
    if (p.CAN_VIEW_SALES_REPORTS) routes.push('overview');
    if (p.CAN_CHECKOUT) routes.push('pos');
    if (p.CAN_VIEW_CREDIT || p.CAN_SETTLE_CREDIT) routes.push('credit');
    if (p.CAN_MANAGE_SHIFTS) routes.push('shifts');
    if (p.CAN_MANAGE_INVENTORY) routes.push('inventory', 'services');
    if (p.CAN_MANAGE_GRN) routes.push('grn');
    if (p.CAN_VIEW_SALES_REPORTS) routes.push('reports', 'insights');
    const base = routes.length > 0 ? routes : ['pos'];
    if (!base.includes('profile')) base.push('profile');
    return base;
  }
  const staff = getActiveStaff();
  const role = staff ? (staff.role || 'cashier') : 'owner';
  return ROLE_ROUTES[role] || ROLE_ROUTES.owner;
}

function getSubscriptionInfo(profile) {
  const plan = String(profile.plan || profile.currentPlan || 'trial').toLowerCase();
  const status = String(profile.subscriptionStatus || 'active').toLowerCase();
  const toMs = (v) => {
    if (!v) return 0;
    if (typeof v.toDate === 'function') return v.toDate().getTime();
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  let expMs = toMs(profile.expiryDate);
  if (!expMs && (plan === 'trial' || plan === 'free')) {
    const createdMs = toMs(profile.createdAt) || Date.now();
    expMs = createdMs + 14 * 86400000;
  }
  const daysLeft = expMs ? Math.ceil((expMs - Date.now()) / 86400000) : 14;
  const isLifetime = String(profile.billingCycle || '').toLowerCase() === 'lifetime';
  const isExpired = status === 'expired' || status === 'inactive' || (expMs > 0 && Date.now() > expMs && !isLifetime);
  const isRenewalSoon = (plan === 'plus' || plan === 'pro') && !isExpired && expMs > 0 && daysLeft <= 5 && !isLifetime;
  return { plan, status, daysLeft: Math.max(0, daysLeft), isExpired, isRenewalSoon };
}

function isProPlan(profile) {
  const { plan } = getSubscriptionInfo(profile || {});
  return plan === 'pro' || plan === 'trial';
}

function getOrCreateSessionId() {
  const KEY = 'pospodda_device_session_id';
  const gen = () => 'web_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  try {
    let sid = localStorage.getItem(KEY);
    if (!sid) {
      sid = gen();
      localStorage.setItem(KEY, sid);
    }
    return sid;
  } catch {
    try {
      let sid = sessionStorage.getItem('pospodda_session_id');
      if (!sid) {
        sid = gen();
        sessionStorage.setItem('pospodda_session_id', sid);
      }
      return sid;
    } catch {
      return 'web_' + Date.now().toString(36);
    }
  }
}

async function startPlusSessionLock(profile) {
  if (sessionUnsub) { sessionUnsub(); sessionUnsub = null; }
  const isOwner = !profile.role || profile.role === 'owner';
  if (!isOwner || getSubscriptionInfo(profile).plan !== 'plus') return;

  const { db, doc, updateDoc, onSnapshot, Timestamp } = await getFirestoreModule();
  const { auth, signOut } = await getAuthModule();
  const userRef = doc(db, 'users', profile.uid);
  const mySid = getOrCreateSessionId();
  const devName = 'Web · ' + (navigator.platform || 'Browser');

  try {
    await updateDoc(userRef, {
      activeSessionId: mySid,
      activeDeviceName: devName,
      lastSessionClaimedAt: Timestamp.now()
    });
  } catch (err) {
    console.warn('[session-lock] initial claim failed:', err);
  }

  sessionUnsub = onSnapshot(userRef, (snap) => {
    if (!snap.exists()) return;
    const d = snap.data();
    const host = document.getElementById('more-drawer-host');
    if (!host) return;

    if (!d.activeSessionId || d.activeSessionId === mySid) {
      if (host.querySelector('#sl-takeover')) host.innerHTML = '';
      return;
    }

    ['pos-tour-click-shield', 'pos-tour-spot', 'pos-tour-tip'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.remove();
    });

    const otherDev = esc(d.activeDeviceName || 'another device');
    host.innerHTML = `
      <div class="modal-backdrop" style="z-index:10050;">
        <div class="app-card app-card--accent modal-card view-enter" style="text-align:center;">
          <img src="assets/3d/shield-pay.png" alt="Session Lock" style="width:64px;height:64px;object-fit:contain;margin-bottom:8px;">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 8px;">Active on Another Device</h2>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">
            POS Podda Plus allows 1 active counter at a time. This shop was just opened on <strong>${otherDev}</strong>.
          </p>
          <button type="button" id="sl-takeover" class="btn btn-primary" style="width:100%;margin-bottom:8px;">Take Over Counter Here</button>
          <button type="button" id="sl-signout" class="btn btn-ghost" style="width:100%;">Sign Out</button>
        </div>
      </div>
    `;
    const takeBtn = host.querySelector('#sl-takeover');
    takeBtn.addEventListener('click', async () => {
      takeBtn.disabled = true;
      takeBtn.textContent = 'Taking over...';
      try {
        await updateDoc(userRef, {
          activeSessionId: mySid,
          activeDeviceName: devName,
          lastSessionClaimedAt: Timestamp.now()
        });
        host.innerHTML = '';
        if (window.showAppToast) window.showAppToast('Counter session claimed on this device.');
      } catch (err) {
        console.error('[session-lock] takeover failed:', err);
        takeBtn.disabled = false;
        takeBtn.textContent = 'Take Over Counter Here';
        if (window.showAppToast) {
          window.showAppToast('Could not claim counter session: ' + (err?.message || 'Permission denied'), true);
        }
      }
    });
    host.querySelector('#sl-signout').addEventListener('click', () => signOut(auth));
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('shell-install-btn');
  if (btn) btn.style.display = 'inline-flex';
});

window.addEventListener('pospodda-lang-change', () => {
  if (!currentProfile) return;
  const route = currentRoute || 'overview';
  renderAppShell(currentProfile);
  navigate(route);
});

let _i18nScheduled = false;
let _i18nTranslating = false;
function scheduleDomTranslate() {
  const lang = getLang();
  if (lang === 'en' || _i18nTranslating || _i18nScheduled) return;
  _i18nScheduled = true;
  requestAnimationFrame(() => {
    _i18nScheduled = false;
    const curLang = getLang();
    if (curLang === 'en') return;
    _i18nTranslating = true;
    try {
      if (appEl) applyDomTranslations(appEl, curLang);
      const tourTip = document.getElementById('pos-tour-tip');
      if (tourTip) applyDomTranslations(tourTip, curLang);
    } finally {
      _i18nTranslating = false;
    }
  });
}
if (typeof MutationObserver !== 'undefined' && appEl) {
  const mo = new MutationObserver(() => {
    if (!_i18nTranslating && getLang() !== 'en') scheduleDomTranslate();
  });
  mo.observe(appEl, { childList: true, subtree: true });
}

function cleanupView() {
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }
}

function renderAppShell(profile) {
  const shopName = esc(profile.shopName || 'POS Podda');
  const sub = getSubscriptionInfo(profile);
  const plan = sub.plan.toUpperCase();
  const isOwner = !profile.role || profile.role === 'owner';
  const staff = getActiveStaff();
  const allowed = getAllowedRoutes();
  const canNav = (r) => allowed.includes(r);
  const lang = getLang();
  const langSwitcherHtml = (cls = 'shell-lang-btn') => `
    <div role="group" aria-label="Language" style="display:inline-flex;border:1px solid var(--border-medium);border-radius:9px;overflow:hidden;">
      ${LANGS.map((l) => `<button type="button" class="${cls} btn ${l.code === lang ? 'btn-primary' : 'btn-ghost'}" data-lang="${l.code}" style="border-radius:0;padding:5px 8px;font-size:11px;border:none;">${esc(l.label)}</button>`).join('')}
    </div>
  `;
  const counterLabel = isOwner ? (staff ? `${staff.name} (${staff.role})` : 'Owner') : `${profile.name || 'Staff'} (${profile.role})`;
  const isLifetime = String(profile.billingCycle || '').toLowerCase() === 'lifetime';
  const planMeta = !isOwner ? '' : (isLifetime ? ' · Lifetime' : (sub.isExpired ? ' · Expired' : ((sub.plan === 'trial' || sub.plan === 'plus' || sub.plan === 'pro') && profile.expiryDate ? ` · ${sub.daysLeft}d left` : '')));

  appEl.innerHTML = `
    <div class="app-shell">
      <aside class="app-sidebar">
        <a href="/" class="brand" style="padding:4px 6px;">
          <span class="brand-mark"><img src="icons/Icon-192.png" alt="POS Podda"></span>
          <span>POS Podda</span>
        </a>

        <div class="shop-pill-card">
          <div class="shop-pill-name">${shopName}</div>
          <div class="shop-pill-plan">PLAN: ${plan}${planMeta}</div>
        </div>

        ${isOwner ? `
          <button type="button" id="shell-switch-btn" class="btn btn-soft" style="width:100%;padding:8px 10px;font-size:12px;justify-content:space-between;">
            <span>Counter: <strong>${esc(counterLabel)}</strong></span>
            <span>Switch</span>
          </button>
        ` : `
          <div class="app-card" style="padding:8px 10px;font-size:12px;text-align:center;">
            STAFF: <strong>${esc(counterLabel)}</strong>
          </div>
        `}

        <div id="shell-offline-pill" style="display:${navigator.onLine ? 'none' : 'block'};background:#FEF3C7;color:#92400E;border-radius:8px;padding:6px 10px;font-size:11.5px;font-weight:700;text-align:center;">
          ${esc(t('nav.offline', lang))}
        </div>

        <nav class="sidebar-nav" aria-label="App Navigation" style="overflow-y:auto;">
          <div class="nav-group-label">${esc(t('nav.daily', lang))}</div>
          ${canNav('overview') ? `<button type="button" class="nav-item active" data-route="overview">${ICONS.overview}<span>${esc(t('nav.overview', lang))}</span></button>` : ''}
          ${canNav('pos') ? `<button type="button" class="nav-item" data-route="pos">${ICONS.pos}<span>${esc(t('nav.pos', lang))}</span></button>` : ''}
          ${canNav('credit') ? `<button type="button" class="nav-item" data-route="credit">${ICONS.credit}<span>${esc(t('nav.credit', lang))}</span></button>` : ''}
          ${canNav('shifts') ? `<button type="button" class="nav-item" data-route="shifts">${ICONS.shifts}<span>${esc(t('nav.shifts', lang))}</span></button>` : ''}

          ${canNav('inventory') || canNav('services') || canNav('grn') ? `<div class="nav-group-label">${esc(t('nav.stock', lang))}</div>` : ''}
          ${canNav('inventory') ? `<button type="button" class="nav-item" data-route="inventory">${ICONS.inventory}<span>${esc(t('nav.inventory', lang))}</span></button>` : ''}
          ${canNav('services') ? `<button type="button" class="nav-item" data-route="services">${ICONS.services}<span>${esc(t('nav.services', lang))}</span></button>` : ''}
          ${canNav('grn') ? `<button type="button" class="nav-item" data-route="grn">${ICONS.grn}<span>${esc(t('nav.grn', lang))}${!isProPlan(profile) ? ' <span class="pill-badge" style="font-size:9.5px;padding:1px 5px;margin-left:4px;">PRO</span>' : ''}</span></button>` : ''}

          ${canNav('reports') || canNav('insights') || canNav('staff') || canNav('settings') || canNav('plans') || canNav('profile') ? `<div class="nav-group-label">${esc(t('nav.business', lang))}</div>` : ''}
          ${canNav('reports') ? `<button type="button" class="nav-item" data-route="reports">${ICONS.reports}<span>${esc(t('nav.reports', lang))}</span></button>` : ''}
          ${canNav('insights') ? `<button type="button" class="nav-item" data-route="insights">${ICONS.insights}<span>${esc(t('nav.insights', lang))}${!isProPlan(profile) ? ' <span class="pill-badge" style="font-size:9.5px;padding:1px 5px;margin-left:4px;">PRO</span>' : ''}</span></button>` : ''}
          ${canNav('staff') ? `<button type="button" class="nav-item" data-route="staff">${ICONS.staff}<span>${esc(t('nav.staff', lang))}${!isProPlan(profile) ? ' <span class="pill-badge" style="font-size:9.5px;padding:1px 5px;margin-left:4px;">PRO</span>' : ''}</span></button>` : ''}
          ${canNav('settings') ? `<button type="button" class="nav-item" data-route="settings">${ICONS.settings}<span>${esc(t('nav.settings', lang))}</span></button>` : ''}
          ${canNav('plans') ? `<button type="button" class="nav-item" data-route="plans">${ICONS.plans}<span>${esc(t('nav.plans', lang))}</span></button>` : ''}
          ${canNav('profile') ? `<button type="button" class="nav-item" data-route="profile">${ICONS.profile}<span>${esc(t('nav.profile', lang))}</span></button>` : ''}
        </nav>

        <button type="button" id="shell-install-btn" class="btn btn-primary" style="display:${deferredInstallPrompt ? 'inline-flex' : 'none'};width:100%;padding:8px 10px;font-size:12px;">${esc(t('nav.install', lang))}</button>

        <div style="display:flex;justify-content:center;">${langSwitcherHtml()}</div>

        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="shell-theme-btn" class="theme-toggle" aria-label="Toggle color theme">${themeIconHtml()}</button>
          <button type="button" id="shell-signout-btn" class="btn btn-ghost" style="flex:1;padding:9px 12px;font-size:12.5px;">${esc(t('nav.signOut', lang))}</button>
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
          <div style="display:flex;gap:6px;align-items:center;">
            ${langSwitcherHtml('mob-lang-btn')}
            <button type="button" id="mob-theme-btn" class="theme-toggle" style="width:34px;height:34px;">${themeIconHtml()}</button>
            <button type="button" id="mob-signout-btn" class="btn btn-ghost" style="padding:6px 10px;font-size:12px;">${esc(t('nav.signOut', lang))}</button>
          </div>
        </header>

        <main class="app-main">
          ${isOwner && !sub.isExpired && (sub.plan === 'trial' || sub.isRenewalSoon) ? `
            <div class="app-card" style="padding:10px 14px;margin-bottom:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:rgba(44,107,138,.08);">
              <span style="font-size:12.5px;font-weight:600;">${sub.plan === 'trial' ? `14-Day Free Trial · <strong>${sub.daysLeft} day(s) left</strong>` : `Your ${plan} plan expires in <strong>${sub.daysLeft} day(s)</strong>`}</span>
              <button type="button" id="trial-upgrade-btn" class="btn btn-primary" style="padding:5px 12px;font-size:11.5px;">${sub.plan === 'trial' ? 'Upgrade Plan' : 'Renew Now'}</button>
            </div>
          ` : ''}
          <div id="app-view-host"></div>
        </main>
      </div>

      <nav class="app-bottom-nav" aria-label="Mobile Navigation">
        <button type="button" class="nav-item" data-route="pos">${esc(t('nav.posShort', lang))}</button>
        <button type="button" class="nav-item" data-route="credit">${esc(t('nav.creditShort', lang))}</button>
        <button type="button" class="nav-item" data-route="inventory">${esc(t('nav.stockShort', lang))}</button>
        <button type="button" class="nav-item" id="mob-more-btn">${esc(t('nav.more', lang))}</button>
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
  const upgBtn = document.getElementById('trial-upgrade-btn');
  if (upgBtn) upgBtn.addEventListener('click', () => navigate('plans'));

  const instBtn = document.getElementById('shell-install-btn');
  if (instBtn) {
    instBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      instBtn.style.display = 'none';
    });
  }

  window.addEventListener('online', () => {
    const p = document.getElementById('shell-offline-pill');
    if (p) p.style.display = 'none';
    if (window.showAppToast) window.showAppToast('Back online · Syncing any offline sales...');
  });
  window.addEventListener('offline', () => {
    const p = document.getElementById('shell-offline-pill');
    if (p) p.style.display = 'block';
    if (window.showAppToast) window.showAppToast('Offline mode · You can keep billing; sales will sync automatically.');
  });

  const swBtn = document.getElementById('shell-switch-btn');
  if (swBtn) swBtn.addEventListener('click', openSwitchModal);

  document.querySelectorAll('.shell-lang-btn, .mob-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = setLang(btn.dataset.lang);
      window.dispatchEvent(new CustomEvent('pospodda-lang-change', { detail: next }));
    });
  });

  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });

  document.getElementById('mob-more-btn').addEventListener('click', () => {
    const host = document.getElementById('more-drawer-host');
    host.innerHTML = `
      <div class="modal-backdrop" id="more-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-family:var(--font-display);font-size:17px;">${esc(t('nav.allFeatures', lang))}</strong>
            <button type="button" id="more-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">${esc(t('nav.close', lang))}</button>
          </div>
          <div class="more-drawer-grid">
            <button type="button" class="btn btn-ghost js-more-nav" data-r="overview">${esc(t('nav.overview', lang))}</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="services">${esc(t('nav.services', lang))}</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="shifts">${esc(t('nav.shifts', lang))}</button>
            <button type="button" class="btn btn-ghost js-more-nav" data-r="grn">${esc(t('nav.grn', lang))}</button>
            ${canNav('reports') ? `<button type="button" class="btn btn-ghost js-more-nav" data-r="reports">${esc(t('nav.reports', lang))}</button>` : ''}
            ${canNav('insights') ? `<button type="button" class="btn btn-ghost js-more-nav" data-r="insights">${esc(t('nav.insights', lang))}</button>` : ''}
            ${canNav('staff') ? `<button type="button" class="btn btn-ghost js-more-nav" data-r="staff">${esc(t('nav.staff', lang))}</button>` : ''}
            ${canNav('settings') ? `<button type="button" class="btn btn-ghost js-more-nav" data-r="settings">${esc(t('nav.settings', lang))}</button>` : ''}
            ${canNav('profile') ? `<button type="button" class="btn btn-ghost js-more-nav" data-r="profile">${esc(t('nav.profile', lang))}</button>` : ''}
            ${canNav('plans') ? `<button type="button" class="btn btn-primary js-more-nav" data-r="plans">${esc(t('nav.plans', lang))}</button>` : ''}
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

  mountFloatingCopilot({
    profile,
    isPro: isProPlan(profile),
    getRoute: () => currentRoute,
    navigate,
    onRefreshProfile: () => refreshProfileAndBoot(profile.uid)
  });
}

async function openSwitchModal() {
  if (!currentProfile) return;
  const shopId = currentProfile.shopId || currentProfile.uid;
  const host = document.getElementById('more-drawer-host');
  if (!host) return;
  const { db, collection, getDocs } = await getFirestoreModule();
  const snap = await getDocs(collection(db, 'shops', shopId, 'roles'));
  const staffList = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => (d.type === 'staff' || d.pin) && d.active !== false);
  const ownerPin = localStorage.getItem(`pospodda_owner_pin_${shopId}`) || '0000';

  host.innerHTML = `
    <div class="modal-backdrop">
      <div class="app-card app-card--accent modal-card view-enter">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="font-family:var(--font-display);font-size:19px;margin:0;">Switch Counter User</h2>
          <button type="button" id="sw-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
        </div>
        <div class="field">
          <label for="sw-user">Select Account</label>
          <select id="sw-user" class="input">
            <option value="__owner__">Owner (Full Access)</option>
            ${staffList.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.role || 'cashier')})</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="sw-pin">Enter PIN</label>
          <input id="sw-pin" class="input" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" placeholder="Enter 4-6 digit PIN">
        </div>
        <div id="sw-err"></div>
        <button type="button" id="sw-go" class="btn btn-primary" style="width:100%;">Unlock Counter</button>
      </div>
    </div>
  `;
  host.querySelector('#sw-close').addEventListener('click', () => { host.innerHTML = ''; });
  host.querySelector('#sw-go').addEventListener('click', () => {
    const errEl = host.querySelector('#sw-err');
    const now = Date.now();
    if (now < swPinLockUntil) {
      const secs = Math.ceil((swPinLockUntil - now) / 1000);
      errEl.innerHTML = `<div class="alert-err">Too many failed PIN attempts. Try again in ${secs}s.</div>`;
      return;
    }
    const val = host.querySelector('#sw-user').value;
    const pinCheck = validatePin(host.querySelector('#sw-pin').value);
    if (!pinCheck.ok) {
      errEl.innerHTML = `<div class="alert-err">${esc(pinCheck.error)}</div>`;
      return;
    }
    const pin = pinCheck.value;
    const failPin = (msg) => {
      swPinFails += 1;
      if (swPinFails >= 5) {
        swPinLockUntil = Date.now() + 30000;
        swPinFails = 0;
        errEl.innerHTML = '<div class="alert-err">Too many failed PIN attempts. Locked for 30s.</div>';
      } else {
        errEl.innerHTML = `<div class="alert-err">${esc(msg)}</div>`;
      }
    };
    if (val === '__owner__') {
      if (pin !== ownerPin) {
        failPin('Incorrect Owner PIN.');
        return;
      }
      setActiveStaff(null);
    } else {
      const st = staffList.find((x) => x.id === val);
      if (!st || pin !== String(st.pin || '')) {
        failPin('Incorrect Staff PIN.');
        return;
      }
      setActiveStaff({ id: st.id, name: st.name, role: st.role || 'cashier' });
    }
    swPinFails = 0;
    swPinLockUntil = 0;
    host.innerHTML = '';
    renderAppShell(currentProfile);
    navigate(getAllowedRoutes()[0]);
  });
}

async function navigate(route, opts = {}) {
  const allowed = getAllowedRoutes();
  let safeRoute = VALID_ROUTES.includes(route) ? route : allowed[0];
  if (!allowed.includes(safeRoute)) safeRoute = allowed[0];
  currentRoute = safeRoute;
  if (window.location.hash !== '#' + safeRoute) {
    window.history.replaceState(null, '', '#' + safeRoute);
  }

  document.querySelectorAll('.shell-lang-btn, .mob-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = setLang(btn.dataset.lang);
      window.dispatchEvent(new CustomEvent('pospodda-lang-change', { detail: next }));
    });
  });

  document.querySelectorAll('[data-route]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === safeRoute);
  });

  const host = document.getElementById('app-view-host');
  if (!host || !currentProfile) return;

  cleanupView();

  const sub = getSubscriptionInfo(currentProfile);
  if (sub.isExpired && safeRoute !== 'plans' && safeRoute !== 'settings' && safeRoute !== 'profile') {
    host.innerHTML = `
      <div class="app-card app-card--accent" style="padding:32px;text-align:center;max-width:520px;margin:24px auto;">
        <img src="assets/3d/shield-pay.png" alt="Subscription Expired" style="width:72px;height:72px;object-fit:contain;margin-bottom:10px;">
        <h2 style="font-family:var(--font-display);margin:0 0 8px;">Your Trial / Plan Has Expired</h2>
        <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">Upgrade to POS Podda Plus or Pro via PayHere or HNB Bank Transfer to continue ringing up sales and managing your shop.</p>
        <button type="button" id="exp-go-plans" class="btn btn-primary">View Plans &amp; Upgrade</button>
      </div>
    `;
    host.querySelector('#exp-go-plans').addEventListener('click', () => navigate('plans'));
    return;
  }

  host.innerHTML = '<div class="app-card" style="padding:24px;"><div class="skeleton-pulse" style="width:45%;margin-bottom:10px;"></div><div class="skeleton-pulse" style="width:70%;"></div></div>';

  const activeStaff = getActiveStaff();
  const isPro = isProPlan(currentProfile);
  if (safeRoute === 'staff' && !isPro) {
    host.innerHTML = `
      <div class="app-card app-card--accent" style="padding:32px;text-align:center;max-width:520px;margin:24px auto;">
        <img src="assets/3d/shield-pay.png" alt="POS Podda Pro" style="width:72px;height:72px;object-fit:contain;margin-bottom:10px;">
        <span class="pill-badge" style="margin-bottom:8px;">POS PODDA PRO</span>
        <h2 style="font-family:var(--font-display);margin:6px 0 8px;">Staff &amp; Employee Roles</h2>
        <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">Multi-cashier logins, permission locks, and shared counter PINs are included in POS Podda Pro.</p>
        <button type="button" id="pro-go-plans" class="btn btn-primary">Upgrade to Pro</button>
      </div>
    `;
    host.querySelector('#pro-go-plans').addEventListener('click', () => navigate('plans'));
    return;
  }

  if (safeRoute === 'grn' && !isPro) {
    host.innerHTML = `
      <div class="app-card app-card--accent" style="padding:32px;text-align:center;max-width:520px;margin:24px auto;">
        <img src="assets/3d/barcode-box.png" alt="POS Podda Pro" style="width:72px;height:72px;object-fit:contain;margin-bottom:10px;">
        <span class="pill-badge" style="margin-bottom:8px;">POS PODDA PRO</span>
        <h2 style="font-family:var(--font-display);margin:6px 0 8px;">Suppliers &amp; GRN Management</h2>
        <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">Supplier profiles, payable tracking, and GRN stock receiving are included in POS Podda Pro.</p>
        <button type="button" id="pro-go-plans" class="btn btn-primary">Upgrade to Pro</button>
      </div>
    `;
    host.querySelector('#pro-go-plans').addEventListener('click', () => navigate('plans'));
    return;
  }

  try {
    const viewMap = {
      overview: () => import(`./views/overview.js?v=${V}`).then((m) => m.renderOverview(host, { profile: currentProfile, navigate })),
      pos: () => import(`./views/pos.js?v=${V}`).then((m) => m.renderPos(host, { profile: currentProfile, navigate, activeStaff })),
      credit: () => import(`./views/credit.js?v=${V}`).then((m) => m.renderCredit(host, { profile: currentProfile })),
      shifts: () => import(`./views/shifts.js?v=${V}`).then((m) => m.renderShifts(host, { profile: currentProfile })),
      inventory: () => import(`./views/inventory.js?v=${V}`).then((m) => m.renderInventory(host, { profile: currentProfile, initialFilter: opts.initialFilter || 'all', openAction: opts.openAction || null, activeStaff })),
      services: () => import(`./views/inventory.js?v=${V}`).then((m) => m.renderInventory(host, { profile: currentProfile, initialFilter: 'service', openAction: opts.openAction || null, activeStaff })),
      grn: () => import(`./views/grn.js?v=${V}`).then((m) => m.renderGrn(host, { profile: currentProfile })),
      reports: () => import(`./views/reports.js?v=${V}`).then((m) => m.renderReports(host, { profile: currentProfile, isPro, navigate })),
      insights: () => import(`./views/insights.js?v=${V}`).then((m) => m.renderInsights(host, { profile: currentProfile, isPro, navigate })),
      'customer-display': () => import(`./views/customer_display.js?v=${V}`).then((m) => m.renderCustomerDisplay(host, { profile: currentProfile })),
      staff: () => import(`./views/staff.js?v=${V}`).then((m) => m.renderStaff(host, { profile: currentProfile, openSwitchModal, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) })),
      settings: () => import(`./views/settings.js?v=${V}`).then((m) => m.renderSettings(host, { profile: currentProfile, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) })),
      plans: () => import(`./views/plans.js?v=${V}`).then((m) => m.renderPlans(host, { profile: currentProfile, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) })),
      profile: () => import(`./views/profile.js?v=${V}`).then((m) => m.renderProfile(host, { profile: currentProfile, onRefreshProfile: () => refreshProfileAndBoot(currentProfile.uid) }))
    };
    currentCleanup = await viewMap[safeRoute]();
    scheduleDomTranslate();
  } catch (err) {
    console.error('[router] failed to load view:', safeRoute, err);
    host.innerHTML = '<div class="alert-err">Could not load this view. Please check your connection and try again.</div>';
  }
}

async function refreshProfileAndBoot(uid) {
  const { db, doc } = await getFirestoreModule();
  const snap = await getDocOfflineFirst(doc(db, 'users', uid));
  if (snap.exists()) {
    let data = { uid, ...snap.data() };
    if (data.isActive === false || data.isDeleted === true) {
      const { auth, signOut } = await getAuthModule();
      await signOut(auth);
      if (window.showAppToast) window.showAppToast('This staff account has been deactivated.', true);
      return false;
    }
    if (data.role && data.role !== 'owner' && data.shopId && data.shopId !== uid) {
      try {
        const ownerSnap = await getDocOfflineFirst(doc(db, 'users', data.shopId));
        if (ownerSnap.exists()) {
          const o = ownerSnap.data();
          data = {
            ...data,
            shopName: o.shopName || data.shopName,
            shopAddress: o.shopAddress || data.shopAddress,
            shopMobile: o.shopMobile || data.shopMobile,
            invoiceFooterMessage: o.invoiceFooterMessage || data.invoiceFooterMessage,
            isVatRegistered: o.isVatRegistered,
            vatPercentage: o.vatPercentage,
            vatNumber: o.vatNumber,
            plan: o.plan || data.plan,
            currentPlan: o.currentPlan || data.currentPlan,
            subscriptionStatus: o.subscriptionStatus || data.subscriptionStatus,
            expiryDate: o.expiryDate || data.expiryDate,
            lankaQrPayload: o.lankaQrPayload || null,
            lankaQrMerchantName: o.lankaQrMerchantName || null,
            lankaQrImage: o.lankaQrImage || null,
            shopLogo: o.shopLogo || null
          };
        }
      } catch {}
    }
    currentProfile = data;
    saveShopLogo(data.shopLogo || '');
    renderAppShell(currentProfile);
    startPlusSessionLock(currentProfile);
    const hashRoute = (window.location.hash || '').replace('#', '');
    await navigate(VALID_ROUTES.includes(hashRoute) ? hashRoute : getAllowedRoutes()[0]);
    return true;
  }
  return false;
}

async function bootVerifiedUser(user, onSignOut) {
  const found = await refreshProfileAndBoot(user.uid);
  if (!found) {
    const mod = await import(`./views/setup.js?v=${V}`);
    mod.renderSetup(appEl, {
      user,
      onComplete: (profileData) => {
        currentProfile = profileData;
        renderAppShell(currentProfile);
        startPlusSessionLock(currentProfile);
        navigate('overview');
      },
      onSignOut
    });
  }
}

async function boot() {
  try {
    const { auth, onAuthStateChanged, signOut } = await getAuthModule();
    onAuthStateChanged(auth, async (user) => {
      cleanupView();
      if (sessionUnsub) { sessionUnsub(); sessionUnsub = null; }
      currentProfile = null;

      try {
        if (!user) {
          const mod = await import(`./views/login.js?v=${V}`);
          mod.renderLogin(appEl, { onThemeToggle: toggleTheme, themeIconHtml });
          return;
        }

        const isStaffEmail = (user.email || '').toLowerCase().endsWith('.sme');
        if (!isStaffEmail && !user.emailVerified) {
          const createdMs = user.metadata && user.metadata.creationTime ? new Date(user.metadata.creationTime).getTime() : 0;
          const isBrandNew = createdMs > 0 && (Date.now() - createdMs) < 120000;
          let isLegacyVerified = false;
          if (!isBrandNew) {
            try {
              const { db, doc, getDoc } = await getFirestoreModule();
              const snap = await Promise.race([
                getDoc(doc(db, 'users', user.uid)),
                new Promise((resolve) => setTimeout(() => resolve(null), 3000))
              ]);
              if (snap && snap.exists() && snap.data().isVerified === true) isLegacyVerified = true;
            } catch {}
          }
          if (!isLegacyVerified) {
            const mod = await import(`./views/verify.js?v=${V}`);
            currentCleanup = mod.renderVerifyEmail(appEl, {
              user,
              onVerified: () => bootVerifiedUser(user, () => signOut(auth)),
              onSignOut: () => signOut(auth)
            });
            return;
          }
        }

        await bootVerifiedUser(user, () => signOut(auth));
      } catch (err) {
        appEl.innerHTML = `
          <div class="app-skeleton-wrap">
            <div class="app-skeleton-card">
              <div class="alert-err">${esc(err && err.message ? err.message : 'Could not load your account.')}</div>
              <div style="display:flex;gap:8px;justify-content:center;">
                <button type="button" class="btn btn-primary" onclick="location.reload()">Retry</button>
                <button type="button" id="err-signout" class="btn btn-ghost">Sign Out</button>
              </div>
            </div>
          </div>
        `;
        const so = document.getElementById('err-signout');
        if (so) so.addEventListener('click', () => signOut(auth));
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
