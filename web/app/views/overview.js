import { getFirestoreModule } from '../firebase.js';
import { isServiceItem } from '../service_utils.js';
import { shouldAutoStartTour, openWelcomeTour } from '../tour.js?v=20261230d';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toDateObj(val) {
  if (!val) return null;
  if (typeof val.toDate === 'function') return val.toDate();
  if (typeof val === 'number') return new Date(val);
  return new Date(val);
}

export async function renderOverview(container, { profile, navigate }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, where, getDocs, limit, orderBy } = await getFirestoreModule();

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px;">
        <div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:600;">SHOP DASHBOARD</div>
          <h1 style="font-family:var(--font-display);font-size:26px;margin:2px 0 0;">Welcome, ${esc(profile.name || profile.shopName || 'Owner')}</h1>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" id="ov-tour-btn" class="btn btn-soft" style="padding:6px 12px;font-size:12px;">Quick Tour</button>
          <button type="button" id="ov-shift-pill" class="pill-badge" style="cursor:pointer;">Checking shift...</button>
        </div>
      </div>

      <div id="ov-checklist"></div>

      <div class="kpi-grid">
        <button type="button" class="app-card app-card--accent app-card--interactive kpi-card js-ov-nav" data-r="reports" style="text-align:left;">
          <span class="kpi-label">Today's Sales</span>
          <span id="ov-sales-val" class="kpi-value">LKR —</span>
          <span class="kpi-sub">Tap for Reports &amp; P&amp;L</span>
        </button>
        <button type="button" class="app-card app-card--interactive kpi-card js-ov-nav" data-r="pos" style="text-align:left;">
          <span class="kpi-label">Today's Bills</span>
          <span id="ov-bills-val" class="kpi-value">—</span>
          <span class="kpi-sub">Tap to open POS Counter</span>
        </button>
        <button type="button" class="app-card app-card--interactive kpi-card js-ov-nav" data-r="credit" style="text-align:left;">
          <span class="kpi-label">Credit Receivable</span>
          <span id="ov-credit-val" class="kpi-value">LKR —</span>
          <span class="kpi-sub">Digital Naya Potha</span>
        </button>
        <button type="button" class="app-card app-card--interactive kpi-card js-ov-nav" data-r="inventory" style="text-align:left;">
          <span class="kpi-label">Low Stock Alerts</span>
          <span id="ov-low-val" class="kpi-value">—</span>
          <span class="kpi-sub">Tap to manage stock</span>
        </button>
      </div>

      <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);font-weight:600;margin-bottom:10px;">QUICK ACTIONS</div>
      <div class="quick-grid">
        <button type="button" class="app-card app-card--interactive quick-tile js-ov-nav" data-r="pos">
          <img src="assets/3d/pos-terminal.png" alt="POS Counter">
          <div>
            <div style="font-family:var(--font-display);font-weight:700;font-size:15px;">Open POS Counter</div>
            <div style="font-size:12.5px;color:var(--text-muted);">Fast barcode billing &amp; 58mm print</div>
          </div>
        </button>
        <button type="button" class="app-card app-card--interactive quick-tile js-ov-nav" data-r="credit">
          <img src="assets/3d/naya-book.png" alt="Naya Potha">
          <div>
            <div style="font-family:var(--font-display);font-weight:700;font-size:15px;">Naya Potha Credit</div>
            <div style="font-size:12.5px;color:var(--text-muted);">Track balances &amp; settle bills</div>
          </div>
        </button>
        <button type="button" class="app-card app-card--interactive quick-tile js-ov-nav" data-r="grn">
          <img src="assets/3d/barcode-box.png" alt="Receive Stock GRN">
          <div>
            <div style="font-family:var(--font-display);font-weight:700;font-size:15px;">Receive Stock (GRN)</div>
            <div style="font-size:12.5px;color:var(--text-muted);">Suppliers, costs &amp; stock batches</div>
          </div>
        </button>
        <button type="button" class="app-card app-card--interactive quick-tile js-ov-nav" data-r="reports">
          <img src="assets/3d/analytics-chart.png" alt="Profit and Loss">
          <div>
            <div style="font-family:var(--font-display);font-weight:700;font-size:15px;">Profit &amp; Loss</div>
            <div style="font-size:12.5px;color:var(--text-muted);">Live margins, sales &amp; expenses</div>
          </div>
        </button>
      </div>

      <div class="app-card" style="padding:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Recent Sales</h2>
          <button type="button" class="btn btn-ghost js-ov-nav" data-r="reports" style="padding:6px 12px;font-size:12px;">View All</button>
        </div>
        <div id="ov-recent-sales" style="display:grid;gap:8px;font-size:13.5px;color:var(--text-muted);">Loading recent activity...</div>
      </div>
    </div>
  `;

  container.querySelectorAll('.js-ov-nav').forEach((b) => {
    b.addEventListener('click', () => navigate(b.dataset.r));
  });
  container.querySelector('#ov-shift-pill').addEventListener('click', () => navigate('shifts'));
  container.querySelector('#ov-tour-btn').addEventListener('click', () => openWelcomeTour({ shopId, navigate }));

  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    let permError = null;
    const catchPerm = (e) => { if (!permError) permError = e; return { docs: [] }; };
    const [salesSnap, custSnap, prodSnap, shiftSnap, anyShiftSnap] = await Promise.all([
      getDocs(query(collection(db, 'shops', shopId, 'sales'), orderBy('createdAt', 'desc'), limit(40))).catch(catchPerm),
      getDocs(collection(db, 'users', shopId, 'customers')).catch(catchPerm),
      getDocs(query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true))).catch(catchPerm),
      getDocs(query(collection(db, 'shops', shopId, 'shifts'), where('isOpen', '==', true), limit(1))).catch(catchPerm),
      getDocs(query(collection(db, 'shops', shopId, 'shifts'), limit(1))).catch(catchPerm)
    ]);

    let todaySales = 0;
    let todayBills = 0;
    const recent = [];
    salesSnap.docs.forEach((d) => {
      const s = d.data();
      const dt = toDateObj(s.createdAt);
      if (dt && dt >= startOfDay && s.status !== 'voided') {
        todaySales += Number(s.totalAmount || 0);
        todayBills += 1;
      }
      if (recent.length < 5) recent.push({ id: d.id, ...s, dt });
    });

    let totalCredit = 0;
    custSnap.docs.forEach((d) => {
      totalCredit += Math.max(0, Number(d.data().currentBalance || 0));
    });

    let lowStock = 0;
    prodSnap.docs.forEach((d) => {
      const p = d.data();
      if (!isServiceItem(p) && Number(p.currentStock || 0) <= Number(p.lowStockThreshold ?? 5)) {
        lowStock += 1;
      }
    });

    const salesEl = container.querySelector('#ov-sales-val');
    const billsEl = container.querySelector('#ov-bills-val');
    const credEl = container.querySelector('#ov-credit-val');
    const lowEl = container.querySelector('#ov-low-val');
    const pillEl = container.querySelector('#ov-shift-pill');
    const recEl = container.querySelector('#ov-recent-sales');

    if (salesEl) salesEl.textContent = `LKR ${todaySales.toLocaleString('en-US')}`;
    if (billsEl) billsEl.textContent = String(todayBills);
    if (credEl) credEl.textContent = `LKR ${totalCredit.toLocaleString('en-US')}`;
    if (lowEl) {
      lowEl.textContent = String(lowStock);
      if (lowStock > 0) lowEl.style.color = 'var(--accent-red)';
    }

    if (pillEl) {
      if (shiftSnap.docs.length > 0) {
        pillEl.className = 'pill-badge pill-badge--ok';
        pillEl.textContent = 'Shift Open · Tap to Manage';
      } else {
        pillEl.className = 'pill-badge pill-badge--warn';
        pillEl.textContent = 'No Open Shift · Tap to Open';
      }
    }

    if (recEl) {
      if (recent.length === 0) {
        recEl.innerHTML = '<div>No sales recorded yet. Open POS Counter to make your first sale.</div>';
      } else {
        recEl.innerHTML = recent.map((s) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:var(--bg-deep);">
            <div>
              <strong style="color:var(--text-primary);font-family:var(--font-mono);font-size:12.5px;">${esc(s.invoiceNumber || s.id.slice(0, 6))}</strong>
              <span class="pill-badge" style="margin-left:8px;">${esc(s.paymentMethod || 'Cash')}</span>
            </div>
            <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);">LKR ${Number(s.totalAmount || 0).toLocaleString('en-US')}</strong>
          </div>
        `).join('');
      }
    }

    const DISMISS_KEY = `pospodda_checklist_dismissed_v1_${shopId}`;
    const hasPrintOrLogo = Boolean(profile.shopLogo || localStorage.getItem('pospodda_logo_v1') || localStorage.getItem('pospodda_print_v1'));
    const steps = [
      { label: 'Add your first product or service', done: prodSnap.docs.length > 0, route: 'inventory' },
      { label: 'Open your first cash shift', done: anyShiftSnap.docs.length > 0, route: 'shifts' },
      { label: 'Complete your first POS sale', done: salesSnap.docs.length > 0, route: 'pos' },
      { label: 'Customize receipt logo & printer', done: hasPrintOrLogo, route: 'settings' }
    ];
    const doneCount = steps.filter((s) => s.done).length;
    const ckEl = container.querySelector('#ov-checklist');
    if (permError && ckEl) {
      ckEl.innerHTML = `
        <div class="alert-err" style="margin-bottom:20px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <span>Could not load shop data: ${esc(permError?.message || 'Permission denied')}.</span>
          <button type="button" class="btn btn-soft" style="padding:6px 12px;font-size:12px;" onclick="location.reload()">Refresh</button>
        </div>
      `;
    } else if (ckEl && doneCount < steps.length && !localStorage.getItem(DISMISS_KEY)) {
      ckEl.innerHTML = `
        <div class="app-card app-card--accent" style="padding:18px 20px;margin-bottom:20px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">GETTING STARTED · ${doneCount}/${steps.length} DONE</div>
              <div style="font-family:var(--font-display);font-size:17px;font-weight:700;">Set Up Your Shop in 4 Quick Steps</div>
            </div>
            <button type="button" id="ck-dismiss" class="btn btn-ghost" style="padding:5px 10px;font-size:11.5px;">Dismiss</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;">
            ${steps.map((s) => `
              <button type="button" class="btn ${s.done ? 'btn-soft' : 'btn-ghost'} js-ck-go" data-r="${s.route}" style="justify-content:flex-start;text-align:left;padding:10px 12px;font-size:12.5px;opacity:${s.done ? 0.72 : 1};">
                <span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:99px;margin-right:8px;font-size:11px;font-weight:700;background:${s.done ? 'var(--accent-emerald)' : 'var(--bg-deep)'};color:${s.done ? '#fff' : 'var(--text-muted)'};">${s.done ? '✓' : '→'}</span>
                <span style="${s.done ? 'text-decoration:line-through;' : ''}">${s.label}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      ckEl.querySelectorAll('.js-ck-go').forEach((b) => {
        b.addEventListener('click', () => navigate(b.dataset.r));
      });
      ckEl.querySelector('#ck-dismiss').addEventListener('click', () => {
        try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
        ckEl.innerHTML = '';
      });
    }

    if (!permError && salesSnap.docs.length === 0 && prodSnap.docs.length === 0 && shouldAutoStartTour(shopId)) {
      openWelcomeTour({ shopId, navigate });
    }
  } catch (e) {}
}
