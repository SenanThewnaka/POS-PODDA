import { getAuthModule, getFunctionsModule } from '/app/firebase.js';

const root = document.getElementById('admin-root');
const toastContainer = document.getElementById('admin-toast-container');

const state = {
  user: null,
  isAdmin: false,
  accessDeniedReason: '',
  tab: 'overview',
  loading: false,
  dashboard: null,
  users: [],
  usersTotal: 0,
  userFilters: {
    search: '',
    planFilter: 'all',
    statusFilter: 'all',
    roleFilter: 'owners',
  },
  payments: [],
  paymentStatusFilter: 'all',
  trials: [],
  auditLogs: [],
  drawer: null, // { loading, data, uid }
  packageModal: null, // { user, submitting }
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLkr(amount) {
  const num = Number(amount || 0);
  return `LKR ${num.toLocaleString('en-LK', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function showToast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `admin-toast admin-toast--${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4000);
}

async function callAdmin(name, payload = {}) {
  const { functions, httpsCallable } = await getFunctionsModule();
  const fn = httpsCallable(functions, name);
  const res = await fn(payload);
  return res.data;
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('pospodda_theme', next);
  render();
}

function planBadge(plan) {
  const p = String(plan || 'trial').toLowerCase();
  const cls = p === 'pro' ? 'pill-pro' : p === 'plus' ? 'pill-plus' : p === 'trial' ? 'pill-trial' : 'pill-free';
  return `<span class="pill ${cls}">${escapeHtml(p)}</span>`;
}

function statusBadge(status) {
  const s = String(status || 'active').toLowerCase();
  const cls =
    s === 'active' || s === 'completed' || s === 'succeeded'
      ? 'pill-active'
      : s === 'open' || s === 'pending' || s === 'trial'
        ? 'pill-open'
        : 'pill-expired';
  return `<span class="pill ${cls}">${escapeHtml(s)}</span>`;
}

function renderSignIn() {
  root.innerHTML = `
    <div class="admin-auth-wrap">
      <div class="admin-auth-card">
        <img src="/icons/Icon-192.png" alt="POS Podda" style="width:52px;height:52px;border-radius:12px;margin-bottom:14px;">
        <h1>POS Podda Admin</h1>
        <p class="admin-auth-subtitle">Sign in with your platform administrator account.</p>
        <form id="admin-login-form" class="admin-form">
          <div class="admin-field">
            <label for="admin-email">Admin Email</label>
            <input id="admin-email" class="admin-input" type="email" required autocomplete="email" placeholder="admin@pospodda.app">
          </div>
          <div class="admin-field">
            <label for="admin-password">Password</label>
            <input id="admin-password" class="admin-input" type="password" required autocomplete="current-password" placeholder="••••••••">
          </div>
          <div id="admin-login-error" style="color:var(--accent-red);font-size:13px;display:none;"></div>
          <button type="submit" class="admin-btn admin-btn-primary" id="admin-login-submit">Sign In</button>
        </form>
      </div>
    </div>
  `;

  const form = document.getElementById('admin-login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value;
    const errBox = document.getElementById('admin-login-error');
    const btn = document.getElementById('admin-login-submit');

    errBox.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const { auth, signInWithEmailAndPassword } = await getAuthModule();
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      errBox.textContent = err?.message || 'Sign in failed.';
      errBox.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

function renderAccessDenied() {
  const email = state.user?.email || '(no email)';
  const uid = state.user?.uid || '';
  root.innerHTML = `
    <div class="admin-auth-wrap">
      <div class="admin-auth-card" style="max-width:540px;">
        <img src="/icons/Icon-192.png" alt="POS Podda" style="width:52px;height:52px;border-radius:12px;margin-bottom:14px;">
        <h2>Admin Access Required</h2>
        <p class="admin-auth-subtitle">
          Signed in as <strong>${escapeHtml(email)}</strong>, but this account does not have platform admin privileges.
        </p>
        ${state.accessDeniedReason ? `<div style="color:var(--accent-red);font-size:12.5px;margin-bottom:12px;">${escapeHtml(state.accessDeniedReason)}</div>` : ''}
        <div class="admin-code-box">
          <div><strong>UID:</strong> ${escapeHtml(uid)}</div>
          <div style="margin-top:8px;"><strong>Grant access via CLI:</strong></div>
          <div>node functions/scripts/set_admin_claim.js ${escapeHtml(email)}</div>
        </div>
        <p style="font-size:12.5px;color:var(--text-muted);margin:8px 0 18px;">
          Or add this verified email to <code>ADMIN_EMAILS</code> in Cloud Functions environment config, then sign out and sign back in.
        </p>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" class="admin-btn admin-btn-primary" id="retry-admin-btn">Retry</button>
          <button type="button" class="admin-btn admin-btn-ghost" id="denied-signout-btn">Sign Out</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('retry-admin-btn').addEventListener('click', async () => {
    if (state.user) {
      await state.user.getIdToken(true);
    }
    await loadInitialAdmin();
  });

  document.getElementById('denied-signout-btn').addEventListener('click', async () => {
    const { auth, signOut } = await getAuthModule();
    await signOut(auth);
  });
}

function renderOverviewTab() {
  const d = state.dashboard;
  if (!d) return `<div class="panel-card"><div class="panel-card-body">Loading overview...</div></div>`;
  const m = d.metrics;
  const totalPlans = Math.max(1, m.planCounts.pro + m.planCounts.plus + m.planCounts.trial + m.planCounts.free);
  const pct = (n) => ((n / totalPlans) * 100).toFixed(1);

  return `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Shops (Owners)</div>
        <div class="kpi-value">${m.totalOwners}</div>
        <div class="kpi-sub">${m.totalStaff} staff · ${m.deletedUsers} deleted</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Paid</div>
        <div class="kpi-value">${m.activePaidCount}</div>
        <div class="kpi-sub">Pro: ${m.planCounts.pro} · Plus: ${m.planCounts.plus}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Trials</div>
        <div class="kpi-value">${m.activeTrialCount}</div>
        <div class="kpi-sub">Total trial owners: ${m.planCounts.trial}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Expired / Inactive</div>
        <div class="kpi-value">${m.expiredCount}</div>
        <div class="kpi-sub">Suspended: ${m.suspendedUsers}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Confirmed Revenue</div>
        <div class="kpi-value">${escapeHtml(formatLkr(m.totalRevenueLkr))}</div>
        <div class="kpi-sub">${m.completedPaymentsCount} paid · ${m.pendingPaymentsCount} open</div>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Plan Distribution (Active Shop Owners)</h3>
      </div>
      <div class="panel-card-body">
        <div class="plan-dist-bar">
          <div style="width:${pct(m.planCounts.pro)}%;background:var(--brand-cerulean);" title="Pro"></div>
          <div style="width:${pct(m.planCounts.plus)}%;background:var(--brand-teal);" title="Plus"></div>
          <div style="width:${pct(m.planCounts.trial)}%;background:var(--accent-amber);" title="Trial"></div>
          <div style="width:${pct(m.planCounts.free)}%;background:var(--border-medium);" title="Free"></div>
        </div>
        <div class="plan-dist-legend">
          <span><strong>Pro:</strong> ${m.planCounts.pro}</span>
          <span><strong>Plus:</strong> ${m.planCounts.plus}</span>
          <span><strong>Trial:</strong> ${m.planCounts.trial}</span>
          <span><strong>Free:</strong> ${m.planCounts.free}</span>
        </div>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Expiring Soon (Next 7 Days)</h3>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Shop</th>
              <th>Owner</th>
              <th>Plan</th>
              <th>Expiry</th>
              <th>Days Left</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${
              m.expiringSoon.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">No subscriptions expiring in the next 7 days.</td></tr>`
                : m.expiringSoon
                    .map(
                      (u) => `
                  <tr>
                    <td><strong>${escapeHtml(u.shopName || '—')}</strong><div class="mono" style="color:var(--text-muted);">${escapeHtml(u.shopCode || '')}</div></td>
                    <td>${escapeHtml(u.name || '—')}<div class="mono" style="color:var(--text-muted);">${escapeHtml(u.email)}</div></td>
                    <td>${planBadge(u.plan)}</td>
                    <td>${formatDate(u.expiryDate)}</td>
                    <td><strong>${u.daysLeft}d</strong></td>
                    <td>
                      <button class="admin-btn admin-btn-primary admin-btn-sm" data-action="change-plan" data-uid="${escapeHtml(u.uid)}">Extend / Change</button>
                    </td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Recent Payments</h3>
        <button class="admin-btn admin-btn-ghost admin-btn-sm" data-nav="payments">View All</button>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Plan</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            ${
              d.recentCheckouts.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:20px;">No checkout records yet.</td></tr>`
                : d.recentCheckouts
                    .map(
                      (p) => `
                  <tr>
                    <td class="mono">${escapeHtml(p.checkoutId)}</td>
                    <td>${escapeHtml(p.customerName || '—')}<div class="mono" style="color:var(--text-muted);">${escapeHtml(p.customerEmail)}</div></td>
                    <td>${planBadge(p.tier)} <span class="mono">${escapeHtml(p.cycleKey)}</span></td>
                    <td><strong>${escapeHtml(formatLkr(p.amountLkr))}</strong></td>
                    <td>${statusBadge(p.activatedAt ? 'completed' : p.status)}</td>
                    <td>${formatDateTime(p.createdAt)}</td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderUsersTab() {
  const f = state.userFilters;
  return `
    <div class="filter-bar">
      <input id="user-search-input" class="admin-input" type="search" placeholder="Search shop name, owner email, phone, shop code, UID..." value="${escapeHtml(f.search)}">
      <select id="user-role-filter" class="admin-select">
        <option value="owners" ${f.roleFilter === 'owners' ? 'selected' : ''}>Shop Owners</option>
        <option value="all" ${f.roleFilter === 'all' ? 'selected' : ''}>All Users (Incl. Staff)</option>
      </select>
      <select id="user-plan-filter" class="admin-select">
        <option value="all" ${f.planFilter === 'all' ? 'selected' : ''}>All Plans</option>
        <option value="pro" ${f.planFilter === 'pro' ? 'selected' : ''}>Pro</option>
        <option value="plus" ${f.planFilter === 'plus' ? 'selected' : ''}>Plus</option>
        <option value="trial" ${f.planFilter === 'trial' ? 'selected' : ''}>Trial</option>
        <option value="free" ${f.planFilter === 'free' ? 'selected' : ''}>Free</option>
      </select>
      <select id="user-status-filter" class="admin-select">
        <option value="all" ${f.statusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
        <option value="active" ${f.statusFilter === 'active' ? 'selected' : ''}>Active</option>
        <option value="expired" ${f.statusFilter === 'expired' ? 'selected' : ''}>Expired</option>
        <option value="suspended" ${f.statusFilter === 'suspended' ? 'selected' : ''}>Suspended</option>
        <option value="deleted" ${f.statusFilter === 'deleted' ? 'selected' : ''}>Deleted</option>
      </select>
      <button id="user-filter-apply" class="admin-btn admin-btn-primary">Search</button>
    </div>

    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Shops &amp; Users (${state.usersTotal})</h3>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Shop / Name</th>
              <th>Email / Phone</th>
              <th>Role / Code</th>
              <th>Package</th>
              <th>Status</th>
              <th>Expiry</th>
              <th>Staff</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.users.length === 0
                ? `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">No matching users found.</td></tr>`
                : state.users
                    .map(
                      (u) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(u.shopName || u.name || 'Unnamed')}</strong>
                      <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(u.name || '')}</div>
                    </td>
                    <td>
                      <div class="mono">${escapeHtml(u.email)}</div>
                      <div class="mono" style="color:var(--text-muted);">${escapeHtml(u.mobile || u.shopMobile || '—')}</div>
                    </td>
                    <td>
                      <span class="mono">${escapeHtml(u.role)}</span>
                      ${u.shopCode ? `<div class="mono" style="color:var(--brand-cerulean);">${escapeHtml(u.shopCode)}</div>` : ''}
                    </td>
                    <td>
                      ${planBadge(u.plan)}
                      <div class="mono" style="color:var(--text-muted);margin-top:2px;">${escapeHtml(u.billingCycle)}</div>
                    </td>
                    <td>${statusBadge(u.effectiveStatus)}</td>
                    <td>${formatDate(u.expiryDate)}</td>
                    <td>${u.staffCount !== undefined ? u.staffCount : '—'}</td>
                    <td style="white-space:nowrap;">
                      <button class="admin-btn admin-btn-primary admin-btn-sm" data-action="change-plan" data-uid="${escapeHtml(u.uid)}">Change Plan</button>
                      <button class="admin-btn admin-btn-ghost admin-btn-sm" data-action="view-shop" data-uid="${escapeHtml(u.role === 'owner' ? u.uid : u.shopId)}">Details</button>
                    </td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderPaymentsTab() {
  return `
    <div class="filter-bar">
      <select id="payment-status-filter" class="admin-select">
        <option value="all" ${state.paymentStatusFilter === 'all' ? 'selected' : ''}>All Payments</option>
        <option value="completed" ${state.paymentStatusFilter === 'completed' ? 'selected' : ''}>Completed</option>
        <option value="open" ${state.paymentStatusFilter === 'open' ? 'selected' : ''}>Open / Pending</option>
        <option value="failed" ${state.paymentStatusFilter === 'failed' ? 'selected' : ''}>Failed / Canceled</option>
      </select>
    </div>

    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Subscription Checkouts (${state.payments.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Plan / Cycle</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Payment ID</th>
              <th>Created</th>
              <th>Activated</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.payments.length === 0
                ? `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">No payment records found.</td></tr>`
                : state.payments
                    .map(
                      (p) => `
                  <tr>
                    <td class="mono">${escapeHtml(p.checkoutId)}</td>
                    <td>
                      <strong>${escapeHtml(p.customerName || '—')}</strong>
                      <div class="mono" style="color:var(--text-muted);">${escapeHtml(p.customerEmail)}</div>
                    </td>
                    <td>${planBadge(p.tier)} <span class="mono">${escapeHtml(p.cycleKey)}</span></td>
                    <td><strong>${escapeHtml(formatLkr(p.amountLkr))}</strong></td>
                    <td>${statusBadge(p.activatedAt ? 'completed' : p.status)}</td>
                    <td class="mono">${escapeHtml(p.paymentId || '—')}</td>
                    <td>${formatDateTime(p.createdAt)}</td>
                    <td>${formatDateTime(p.activatedAt)}</td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderTrialsTab() {
  return `
    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Trial History (${state.trials.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>UID</th>
              <th>Trial Used</th>
              <th>Account Deleted</th>
              <th>Trial Expiry</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.trials.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">No trial records found.</td></tr>`
                : state.trials
                    .map(
                      (t) => `
                  <tr>
                    <td class="mono">${escapeHtml(t.email)}</td>
                    <td class="mono">${escapeHtml(t.uid)}</td>
                    <td>${t.hasUsedTrial ? 'Yes' : 'No'}</td>
                    <td>${t.accountDeleted ? 'Yes' : 'No'}</td>
                    <td>${formatDateTime(t.trialExpiryDate)}</td>
                    <td>
                      <button class="admin-btn admin-btn-danger admin-btn-sm" data-action="reset-trial" data-email="${escapeHtml(t.email)}">Reset Trial</button>
                    </td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderAuditLogsTab() {
  return `
    <div class="panel-card">
      <div class="panel-card-head">
        <h3>Admin Audit Logs (${state.auditLogs.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Admin</th>
              <th>Action</th>
              <th>Target</th>
              <th>Change</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            ${
              state.auditLogs.length === 0
                ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">No audit logs recorded yet.</td></tr>`
                : state.auditLogs
                    .map(
                      (l) => `
                  <tr>
                    <td>${formatDateTime(l.timestamp)}</td>
                    <td class="mono">${escapeHtml(l.adminEmail || l.adminUid)}</td>
                    <td><span class="pill pill-plus">${escapeHtml(l.action)}</span></td>
                    <td class="mono">${escapeHtml(l.targetEmail || l.targetUid || '—')}</td>
                    <td class="mono" style="max-width:280px;white-space:normal;">
                      ${l.before ? `<div><strong>From:</strong> ${escapeHtml(JSON.stringify(l.before))}</div>` : ''}
                      ${l.after ? `<div><strong>To:</strong> ${escapeHtml(JSON.stringify(l.after))}</div>` : ''}
                    </td>
                    <td>${escapeHtml(l.reason || '—')}</td>
                  </tr>
                `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderDrawer() {
  if (!state.drawer) return '';
  if (state.drawer.loading) {
    return `
      <div class="admin-drawer-backdrop" id="drawer-backdrop">
        <div class="admin-drawer">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <h3 style="margin:0;font-family:var(--font-display);">Shop Details</h3>
            <button class="admin-btn admin-btn-ghost admin-btn-sm" id="close-drawer-btn">Close</button>
          </div>
          <p style="color:var(--text-muted);margin-top:20px;">Loading shop data...</p>
        </div>
      </div>
    `;
  }

  const d = state.drawer.data;
  if (!d || !d.owner) return '';
  const o = d.owner;

  return `
    <div class="admin-drawer-backdrop" id="drawer-backdrop">
      <div class="admin-drawer">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div>
            <h3 style="margin:0;font-family:var(--font-display);">${escapeHtml(o.shopName || o.name || 'Shop')}</h3>
            <div class="mono" style="color:var(--text-muted);margin-top:4px;">UID: ${escapeHtml(o.uid)}</div>
          </div>
          <button class="admin-btn admin-btn-ghost admin-btn-sm" id="close-drawer-btn">Close</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0;">
          ${planBadge(o.plan)}
          ${statusBadge(o.effectiveStatus)}
          <span class="pill pill-free">${escapeHtml(o.billingCycle)}</span>
        </div>

        <div style="font-size:13px;line-height:1.6;margin-bottom:14px;">
          <div><strong>Owner:</strong> ${escapeHtml(o.name)} (${escapeHtml(o.email)})</div>
          <div><strong>Phone:</strong> ${escapeHtml(o.mobile || o.shopMobile || '—')}</div>
          <div><strong>Shop Code:</strong> <span class="mono">${escapeHtml(o.shopCode || '—')}</span></div>
          <div><strong>Address:</strong> ${escapeHtml(o.shopAddress || '—')}</div>
          <div><strong>Expiry Date:</strong> ${formatDateTime(o.expiryDate)}</div>
          <div><strong>Active Device:</strong> ${escapeHtml(o.activeDeviceName || 'None')} ${o.lastSessionClaimedAt ? `(${formatDateTime(o.lastSessionClaimedAt)})` : ''}</div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;">
          <button class="admin-btn admin-btn-primary admin-btn-sm" id="drawer-change-plan-btn">Change Package</button>
          <button class="admin-btn admin-btn-ghost admin-btn-sm" id="drawer-clear-session-btn">Clear Device Session</button>
          <button class="admin-btn ${o.isActive ? 'admin-btn-danger' : 'admin-btn-primary'} admin-btn-sm" id="drawer-toggle-status-btn">
            ${o.isActive ? 'Suspend Account' : 'Reactivate Account'}
          </button>
        </div>

        <div class="detail-grid">
          <div class="detail-stat"><div class="detail-stat-label">Products</div><div class="detail-stat-val">${d.counts.products}</div></div>
          <div class="detail-stat"><div class="detail-stat-label">Customers</div><div class="detail-stat-val">${d.counts.customers}</div></div>
          <div class="detail-stat"><div class="detail-stat-label">Sales</div><div class="detail-stat-val">${d.counts.sales}</div></div>
          <div class="detail-stat"><div class="detail-stat-label">Shifts</div><div class="detail-stat-val">${d.counts.shifts}</div></div>
        </div>

        <h4 style="margin:18px 0 8px;font-family:var(--font-display);">Staff Members (${d.staff.length})</h4>
        <div class="table-wrap">
          <table class="admin-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>
              ${
                d.staff.length === 0
                  ? `<tr><td colspan="4" style="color:var(--text-muted);">No staff accounts.</td></tr>`
                  : d.staff.map((s) => `
                    <tr>
                      <td>${escapeHtml(s.name)}</td>
                      <td class="mono">${escapeHtml(s.email)}</td>
                      <td class="mono">${escapeHtml(s.role)}</td>
                      <td>${statusBadge(s.effectiveStatus)}</td>
                    </tr>
                  `).join('')
              }
            </tbody>
          </table>
        </div>

        <h4 style="margin:18px 0 8px;font-family:var(--font-display);">Payment History (${d.payments.length})</h4>
        <div class="table-wrap">
          <table class="admin-table">
            <thead><tr><th>Order</th><th>Plan</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              ${
                d.payments.length === 0
                  ? `<tr><td colspan="5" style="color:var(--text-muted);">No payments recorded.</td></tr>`
                  : d.payments.map((p) => `
                    <tr>
                      <td class="mono">${escapeHtml(p.checkoutId)}</td>
                      <td>${planBadge(p.tier)}</td>
                      <td>${escapeHtml(formatLkr(p.amountLkr))}</td>
                      <td>${statusBadge(p.activatedAt ? 'completed' : p.status)}</td>
                      <td>${formatDate(p.createdAt)}</td>
                    </tr>
                  `).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function renderPackageModal() {
  if (!state.packageModal) return '';
  const u = state.packageModal.user;
  const submitting = state.packageModal.submitting;
  const defaultDate = u.expiryDate
    ? new Date(u.expiryDate).toISOString().slice(0, 10)
    : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  return `
    <div class="admin-modal-backdrop" id="pkg-modal-backdrop">
      <div class="admin-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 style="margin:0;font-family:var(--font-display);">Change Package</h3>
          <button class="admin-btn admin-btn-ghost admin-btn-sm" id="pkg-close-btn">Cancel</button>
        </div>

        <div style="background:var(--bg-deep);padding:10px 12px;border-radius:var(--radius-sm);margin-bottom:16px;font-size:13px;">
          <strong>${escapeHtml(u.shopName || u.name || 'Shop')}</strong>
          <div class="mono" style="color:var(--text-muted);">${escapeHtml(u.email)} · Current: ${escapeHtml(u.plan)} (${escapeHtml(u.subscriptionStatus)})</div>
        </div>

        <form id="pkg-update-form" class="admin-form">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div class="admin-field">
              <label for="pkg-plan">Package / Plan</label>
              <select id="pkg-plan" class="admin-select">
                <option value="pro" ${u.plan === 'pro' ? 'selected' : ''}>Pro</option>
                <option value="plus" ${u.plan === 'plus' ? 'selected' : ''}>Plus (+)</option>
                <option value="trial" ${u.plan === 'trial' ? 'selected' : ''}>Trial</option>
                <option value="free" ${u.plan === 'free' ? 'selected' : ''}>Free</option>
              </select>
            </div>
            <div class="admin-field">
              <label for="pkg-status">Subscription Status</label>
              <select id="pkg-status" class="admin-select">
                <option value="active" ${u.subscriptionStatus === 'active' ? 'selected' : ''}>Active</option>
                <option value="trial" ${u.subscriptionStatus === 'trial' ? 'selected' : ''}>Trial</option>
                <option value="expired" ${u.subscriptionStatus === 'expired' ? 'selected' : ''}>Expired</option>
                <option value="inactive" ${u.subscriptionStatus === 'inactive' ? 'selected' : ''}>Inactive</option>
              </select>
            </div>
          </div>

          <div class="admin-field">
            <label for="pkg-cycle">Billing Cycle</label>
            <select id="pkg-cycle" class="admin-select">
              <option value="monthly" ${u.billingCycle === 'monthly' ? 'selected' : ''}>Monthly</option>
              <option value="quarterly" ${u.billingCycle === 'quarterly' ? 'selected' : ''}>Quarterly (3 Months)</option>
              <option value="semi_annual" ${u.billingCycle === 'semi_annual' ? 'selected' : ''}>Semi-Annual (6 Months)</option>
              <option value="yearly" ${u.billingCycle === 'yearly' ? 'selected' : ''}>Yearly (12 Months)</option>
              <option value="lifetime" ${u.billingCycle === 'lifetime' ? 'selected' : ''}>Lifetime</option>
              <option value="trial" ${u.billingCycle === 'trial' ? 'selected' : ''}>Trial</option>
            </select>
          </div>

          <div class="admin-field">
            <label for="pkg-expiry-mode">Expiry Mode</label>
            <select id="pkg-expiry-mode" class="admin-select">
              <option value="add_days" selected>Set Days From Today</option>
              <option value="extend_current">Extend Current Expiry By Days</option>
              <option value="exact">Exact Expiry Date</option>
              <option value="clear">Clear Expiry (Free / Expired Only)</option>
            </select>
          </div>

          <div class="admin-field" id="pkg-days-wrap">
            <label for="pkg-days">Duration (Days)</label>
            <input id="pkg-days" class="admin-input" type="number" min="1" max="3650" value="30">
            <div class="preset-pills">
              <button type="button" class="preset-pill" data-days="14">+14d</button>
              <button type="button" class="preset-pill" data-days="30">+30d</button>
              <button type="button" class="preset-pill" data-days="90">+90d</button>
              <button type="button" class="preset-pill" data-days="180">+180d</button>
              <button type="button" class="preset-pill" data-days="365">+365d</button>
            </div>
          </div>

          <div class="admin-field" id="pkg-date-wrap" style="display:none;">
            <label for="pkg-exact-date">Exact Expiry Date</label>
            <input id="pkg-exact-date" class="admin-input" type="date" value="${defaultDate}">
          </div>

          <div class="admin-field">
            <label for="pkg-reason">Reason / Note (logged to audit trail)</label>
            <input id="pkg-reason" class="admin-input" type="text" maxlength="300" placeholder="e.g. Bank transfer verified / Promo extension">
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
            <button type="submit" class="admin-btn admin-btn-primary" ${submitting ? 'disabled' : ''}>
              ${submitting ? 'Saving...' : 'Save Package'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderDashboardShell() {
  const tabTitles = {
    overview: 'Platform Overview',
    users: 'Shops & Users',
    payments: 'Payments & Checkouts',
    trials: 'Trial History',
    audit: 'Admin Audit Logs',
  };

  let bodyHtml = '';
  if (state.tab === 'overview') bodyHtml = renderOverviewTab();
  else if (state.tab === 'users') bodyHtml = renderUsersTab();
  else if (state.tab === 'payments') bodyHtml = renderPaymentsTab();
  else if (state.tab === 'trials') bodyHtml = renderTrialsTab();
  else if (state.tab === 'audit') bodyHtml = renderAuditLogsTab();

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  root.innerHTML = `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="admin-brand">
          <img src="/icons/Icon-192.png" alt="POS Podda">
          <div>
            <div class="admin-brand-title">POS Podda</div>
            <div class="admin-brand-tag">ADMIN CONSOLE</div>
          </div>
        </div>
        <nav class="admin-nav">
          <button class="admin-nav-btn ${state.tab === 'overview' ? 'active' : ''}" data-nav="overview">Overview</button>
          <button class="admin-nav-btn ${state.tab === 'users' ? 'active' : ''}" data-nav="users">Shops &amp; Users</button>
          <button class="admin-nav-btn ${state.tab === 'payments' ? 'active' : ''}" data-nav="payments">Payments</button>
          <button class="admin-nav-btn ${state.tab === 'trials' ? 'active' : ''}" data-nav="trials">Trials</button>
          <button class="admin-nav-btn ${state.tab === 'audit' ? 'active' : ''}" data-nav="audit">Audit Logs</button>
        </nav>
      </aside>

      <div class="admin-main">
        <header class="admin-topbar">
          <h1 class="admin-topbar-title">${tabTitles[state.tab] || 'Admin'}</h1>
          <div class="admin-topbar-actions">
            <span class="admin-email-badge">${escapeHtml(state.user?.email || '')}</span>
            <button type="button" class="admin-btn admin-btn-ghost admin-btn-sm" id="refresh-tab-btn" ${state.loading ? 'disabled' : ''}>
              ${state.loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <button type="button" class="admin-btn admin-btn-ghost admin-btn-sm" id="theme-toggle-btn">
              ${isDark ? 'Light Mode' : 'Dark Mode'}
            </button>
            <button type="button" class="admin-btn admin-btn-ghost admin-btn-sm" id="signout-btn">Sign Out</button>
          </div>
        </header>
        <main class="admin-content">
          ${bodyHtml}
        </main>
      </div>
    </div>
    ${renderDrawer()}
    ${renderPackageModal()}
  `;

  bindShellEvents();
}

function bindShellEvents() {
  root.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-nav')));
  });

  document.getElementById('refresh-tab-btn')?.addEventListener('click', () => refreshCurrentTab());
  document.getElementById('theme-toggle-btn')?.addEventListener('click', toggleTheme);
  document.getElementById('signout-btn')?.addEventListener('click', async () => {
    const { auth, signOut } = await getAuthModule();
    await signOut(auth);
  });

  // Users filters
  const searchInput = document.getElementById('user-search-input');
  const applyBtn = document.getElementById('user-filter-apply');
  if (applyBtn) {
    const runFilter = () => {
      state.userFilters.search = searchInput.value.trim();
      state.userFilters.roleFilter = document.getElementById('user-role-filter').value;
      state.userFilters.planFilter = document.getElementById('user-plan-filter').value;
      state.userFilters.statusFilter = document.getElementById('user-status-filter').value;
      loadUsers();
    };
    applyBtn.addEventListener('click', runFilter);
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runFilter();
    });
    document.getElementById('user-role-filter')?.addEventListener('change', runFilter);
    document.getElementById('user-plan-filter')?.addEventListener('change', runFilter);
    document.getElementById('user-status-filter')?.addEventListener('change', runFilter);
  }

  // Payments filter
  document.getElementById('payment-status-filter')?.addEventListener('change', (e) => {
    state.paymentStatusFilter = e.target.value;
    loadPayments();
  });

  // Table row actions
  root.querySelectorAll('[data-action="change-plan"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-uid');
      openPackageModalByUid(uid);
    });
  });

  root.querySelectorAll('[data-action="view-shop"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openShopDrawer(btn.getAttribute('data-uid'));
    });
  });

  root.querySelectorAll('[data-action="reset-trial"]').forEach((btn) => {
    btn.addEventListener('click', () => handleResetTrial(btn.getAttribute('data-email')));
  });

  // Drawer events
  document.getElementById('close-drawer-btn')?.addEventListener('click', () => {
    state.drawer = null;
    render();
  });
  document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'drawer-backdrop') {
      state.drawer = null;
      render();
    }
  });
  document.getElementById('drawer-change-plan-btn')?.addEventListener('click', () => {
    if (state.drawer?.data?.owner) {
      state.packageModal = { user: state.drawer.data.owner, submitting: false };
      render();
    }
  });
  document.getElementById('drawer-clear-session-btn')?.addEventListener('click', () => {
    if (state.drawer?.data?.owner) handleClearSession(state.drawer.data.owner.uid);
  });
  document.getElementById('drawer-toggle-status-btn')?.addEventListener('click', () => {
    if (state.drawer?.data?.owner) {
      const o = state.drawer.data.owner;
      handleToggleStatus(o.uid, !o.isActive);
    }
  });

  // Package Modal events
  document.getElementById('pkg-close-btn')?.addEventListener('click', () => {
    state.packageModal = null;
    render();
  });
  document.getElementById('pkg-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'pkg-modal-backdrop') {
      state.packageModal = null;
      render();
    }
  });

  const modeSelect = document.getElementById('pkg-expiry-mode');
  if (modeSelect) {
    const syncModeFields = () => {
      const mode = modeSelect.value;
      document.getElementById('pkg-days-wrap').style.display =
        mode === 'add_days' || mode === 'extend_current' ? 'block' : 'none';
      document.getElementById('pkg-date-wrap').style.display = mode === 'exact' ? 'block' : 'none';
    };
    modeSelect.addEventListener('change', syncModeFields);
    syncModeFields();
  }

  root.querySelectorAll('.preset-pill[data-days]').forEach((pill) => {
    pill.addEventListener('click', () => {
      const input = document.getElementById('pkg-days');
      if (input) input.value = pill.getAttribute('data-days');
    });
  });

  document.getElementById('pkg-update-form')?.addEventListener('submit', handlePackageSubmit);
}

function openPackageModalByUid(uid) {
  let user = state.users.find((u) => u.uid === uid);
  if (!user && state.dashboard?.metrics?.expiringSoon) {
    user = state.dashboard.metrics.expiringSoon.find((u) => u.uid === uid);
  }
  if (!user && state.drawer?.data?.owner?.uid === uid) {
    user = state.drawer.data.owner;
  }
  if (!user) {
    showToast('User record not loaded.', 'error');
    return;
  }
  state.packageModal = { user, submitting: false };
  render();
}

async function handlePackageSubmit(e) {
  e.preventDefault();
  if (!state.packageModal || state.packageModal.submitting) return;

  const u = state.packageModal.user;
  const plan = document.getElementById('pkg-plan').value;
  const subscriptionStatus = document.getElementById('pkg-status').value;
  const billingCycle = document.getElementById('pkg-cycle').value;
  const expiryMode = document.getElementById('pkg-expiry-mode').value;
  const durationDays = Number(document.getElementById('pkg-days').value || 30);
  const exactDateVal = document.getElementById('pkg-exact-date').value;
  const reason = document.getElementById('pkg-reason').value.trim();

  const payload = {
    uid: u.uid,
    plan,
    subscriptionStatus,
    billingCycle,
    expiryMode,
    durationDays,
    expiryDate: expiryMode === 'exact' && exactDateVal ? `${exactDateVal}T23:59:59.000Z` : null,
    reason,
  };

  state.packageModal.submitting = true;
  render();

  try {
    await callAdmin('adminUpdateSubscription', payload);
    state.packageModal = null;
    showToast(`Updated ${u.shopName || u.email} to ${plan.toUpperCase()} (${subscriptionStatus}).`);
    await refreshCurrentTab();
    if (state.drawer && state.drawer.uid === u.uid) {
      await openShopDrawer(u.uid);
    }
  } catch (err) {
    if (state.packageModal) state.packageModal.submitting = false;
    render();
    showToast(err?.message || 'Failed to update subscription.', 'error');
  }
}

async function openShopDrawer(uid) {
  state.drawer = { loading: true, uid, data: null };
  render();
  try {
    const data = await callAdmin('adminGetShopDetails', { uid });
    state.drawer = { loading: false, uid, data };
    render();
  } catch (err) {
    state.drawer = null;
    render();
    showToast(err?.message || 'Failed to load shop details.', 'error');
  }
}

async function handleClearSession(uid) {
  const reason = window.prompt('Optional reason for clearing active device session:', 'Support request') ?? null;
  if (reason === null) return;
  try {
    await callAdmin('adminClearDeviceSession', { uid, reason });
    showToast('Active device session cleared.');
    await openShopDrawer(uid);
  } catch (err) {
    showToast(err?.message || 'Failed to clear device session.', 'error');
  }
}

async function handleToggleStatus(uid, nextActive) {
  const verb = nextActive ? 'reactivate' : 'suspend';
  const reason = window.prompt(`Reason to ${verb} this account:`, '') ?? null;
  if (reason === null) return;
  try {
    await callAdmin('adminToggleUserStatus', { uid, isActive: nextActive, disableAuth: true, reason });
    showToast(`Account ${nextActive ? 'reactivated' : 'suspended'}.`);
    await refreshCurrentTab();
    if (state.drawer?.uid === uid) await openShopDrawer(uid);
  } catch (err) {
    showToast(err?.message || `Failed to ${verb} account.`, 'error');
  }
}

async function handleResetTrial(email) {
  if (!window.confirm(`Reset trial history for ${email}? They will be able to claim a new 14-day trial.`)) return;
  try {
    await callAdmin('adminDeleteTrialRecord', { email, reason: 'Admin manual trial reset' });
    showToast(`Trial history reset for ${email}.`);
    await loadTrials();
  } catch (err) {
    showToast(err?.message || 'Failed to reset trial.', 'error');
  }
}

async function loadDashboard() {
  state.loading = true;
  render();
  try {
    state.dashboard = await callAdmin('adminGetDashboard');
    state.isAdmin = true;
  } finally {
    state.loading = false;
    render();
  }
}

async function loadUsers() {
  state.loading = true;
  render();
  try {
    const res = await callAdmin('adminListUsers', state.userFilters);
    state.users = res.users || [];
    state.usersTotal = res.totalMatched || state.users.length;
  } catch (err) {
    showToast(err?.message || 'Failed to load users.', 'error');
  } finally {
    state.loading = false;
    render();
  }
}

async function loadPayments() {
  state.loading = true;
  render();
  try {
    const res = await callAdmin('adminListPayments', { statusFilter: state.paymentStatusFilter });
    state.payments = res.payments || [];
  } catch (err) {
    showToast(err?.message || 'Failed to load payments.', 'error');
  } finally {
    state.loading = false;
    render();
  }
}

async function loadTrials() {
  state.loading = true;
  render();
  try {
    const res = await callAdmin('adminListTrials', {});
    state.trials = res.trials || [];
  } catch (err) {
    showToast(err?.message || 'Failed to load trials.', 'error');
  } finally {
    state.loading = false;
    render();
  }
}

async function loadAuditLogs() {
  state.loading = true;
  render();
  try {
    const res = await callAdmin('adminListAuditLogs', {});
    state.auditLogs = res.logs || [];
  } catch (err) {
    showToast(err?.message || 'Failed to load audit logs.', 'error');
  } finally {
    state.loading = false;
    render();
  }
}

async function switchTab(tab) {
  state.tab = tab;
  await refreshCurrentTab();
}

async function refreshCurrentTab() {
  if (state.tab === 'overview') return loadDashboard();
  if (state.tab === 'users') return loadUsers();
  if (state.tab === 'payments') return loadPayments();
  if (state.tab === 'trials') return loadTrials();
  if (state.tab === 'audit') return loadAuditLogs();
}

async function loadInitialAdmin() {
  state.accessDeniedReason = '';
  try {
    await loadDashboard();
  } catch (err) {
    const code = err?.code || '';
    if (code === 'functions/permission-denied' || code === 'permission-denied' || code === 'functions/unauthenticated') {
      state.isAdmin = false;
      state.accessDeniedReason = err.message || 'Permission denied.';
      render();
    } else {
      showToast(err?.message || 'Failed to connect to admin backend.', 'error');
      state.isAdmin = false;
      state.accessDeniedReason = err?.message || 'Error loading admin dashboard.';
      render();
    }
  }
}

function render() {
  if (!state.user) {
    renderSignIn();
    return;
  }
  if (!state.isAdmin) {
    renderAccessDenied();
    return;
  }
  renderDashboardShell();
}

async function boot() {
  const { auth, onAuthStateChanged } = await getAuthModule();
  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    state.isAdmin = false;
    if (!user) {
      render();
      return;
    }
    await loadInitialAdmin();
  });
}

boot();
