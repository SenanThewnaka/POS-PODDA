import { getFirestoreModule } from '../firebase.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toDate(v) {
  if (!v) return new Date();
  if (typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

const EXP_CATS = ['Rent', 'Utilities', 'Salaries', 'Transport', 'Packaging', 'Maintenance', 'Marketing', 'Other'];

export async function renderReports(container, { profile }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, orderBy, limit, onSnapshot, doc, setDoc, Timestamp } = await getFirestoreModule();

  let range = 'today'; // 'today' | '7d' | '30d' | 'all'
  let subTab = 'pnl'; // 'pnl' | 'products' | 'sales' | 'expenses'
  let sortMode = 'profit'; // 'profit' | 'qty'
  let maskMargins = false;
  let sales = [];
  let expenses = [];
  let grns = [];

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Reports, Product P&amp;L &amp; Expenses</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Track revenue, product-level margins, stock purchases, and net profit.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="rep-mask-btn" class="btn btn-ghost">Mask Margins</button>
          <button type="button" id="rep-add-exp" class="btn btn-primary">+ Add Expense</button>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin-bottom:18px;">
        <div class="sub-tabs" style="margin:0;">
          <button type="button" class="sub-tab active js-tab" data-t="pnl">Profit &amp; Loss</button>
          <button type="button" class="sub-tab js-tab" data-t="products">Product P&amp;L</button>
          <button type="button" class="sub-tab js-tab" data-t="sales">Sales History</button>
          <button type="button" class="sub-tab js-tab" data-t="expenses">Expenses</button>
        </div>
        <div class="sub-tabs" style="margin:0;">
          <button type="button" class="sub-tab active js-rng" data-r="today">Today</button>
          <button type="button" class="sub-tab js-rng" data-r="7d">7 Days</button>
          <button type="button" class="sub-tab js-rng" data-r="30d">30 Days</button>
          <button type="button" class="sub-tab js-rng" data-r="all">All</button>
        </div>
      </div>

      <div id="rep-body">
        <div class="app-card" style="padding:24px;"><div class="skeleton-pulse" style="width:50%;"></div></div>
      </div>
    </div>
    <div id="rep-modal-host"></div>
  `;

  const bodyEl = container.querySelector('#rep-body');
  const modalHost = container.querySelector('#rep-modal-host');

  function filterByRange(list, dateKey) {
    if (range === 'all') return list;
    const now = new Date();
    const cutoff = new Date();
    if (range === 'today') cutoff.setHours(0, 0, 0, 0);
    else if (range === '7d') cutoff.setDate(now.getDate() - 7);
    else if (range === '30d') cutoff.setDate(now.getDate() - 30);
    return list.filter((x) => toDate(x[dateKey]) >= cutoff);
  }

  function openExpenseModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 14px;">Record Business Expense</h2>
          <form id="exp-form">
            <div class="field"><label for="e-title">Expense Title</label><input id="e-title" class="input" required placeholder="e.g. Shop Electricity Bill"></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="e-cat">Category</label>
                <select id="e-cat" class="input">${EXP_CATS.map((c) => `<option value="${c}">${c}</option>`).join('')}</select>
              </div>
              <div class="field">
                <label for="e-amt">Amount (LKR)</label>
                <input id="e-amt" class="input" type="number" min="1" step="1" required>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="e-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="e-save" class="btn btn-primary">Save Expense</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#e-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#exp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      modalHost.querySelector('#e-save').disabled = true;
      const ref = doc(collection(db, 'shops', shopId, 'expenses'));
      await setDoc(ref, {
        id: ref.id,
        title: modalHost.querySelector('#e-title').value.trim(),
        category: modalHost.querySelector('#e-cat').value,
        amount: Number(modalHost.querySelector('#e-amt').value || 0),
        paymentMethod: 'CASH',
        date: Timestamp.now(),
        recordedById: profile.uid,
        recordedByName: profile.name || 'Owner'
      });
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast('Expense recorded.');
    });
  }

  function render() {
    const fSales = filterByRange(sales, 'createdAt').filter((s) => s.status !== 'voided');
    const fExps = filterByRange(expenses, 'date');
    const fGrns = filterByRange(grns, 'receivedAt');
    const maskCls = maskMargins ? 'masked-val' : '';

    if (subTab === 'pnl') {
      let revenue = 0, cogs = 0, cashT = 0, cardT = 0, credT = 0;
      fSales.forEach((s) => {
        const amt = Number(s.totalAmount || 0);
        revenue += amt;
        const pm = (s.paymentMethod || 'Cash').toLowerCase();
        if (pm === 'card') cardT += amt;
        else if (pm === 'credit') credT += amt;
        else cashT += amt;

        (s.items || []).forEach((it) => {
          cogs += Number(it.costPrice || 0) * Number(it.quantity || 1);
        });
      });
      const totalExp = fExps.reduce((a, x) => a + Number(x.amount || 0), 0);
      const grossProfit = revenue - cogs;
      const netProfit = grossProfit - totalExp;
      const maxBar = Math.max(1, revenue);

      const grnTotal = fGrns.reduce((a, g) => a + Number(g.totalCost || 0), 0);
      const grnPaid = fGrns.reduce((a, g) => a + Number(g.amountPaid ?? g.totalCost ?? 0), 0);
      const grnOwed = Math.max(0, grnTotal - grnPaid);

      bodyEl.innerHTML = `
        <div class="kpi-grid">
          <div class="app-card app-card--accent kpi-card">
            <span class="kpi-label">Gross Revenue</span>
            <span class="kpi-value" style="color:var(--brand-cerulean);">LKR ${revenue.toLocaleString('en-US')}</span>
            <span class="kpi-sub">${fSales.length} completed bills</span>
          </div>
          <div class="app-card kpi-card">
            <span class="kpi-label">Cost of Goods (COGS)</span>
            <span class="kpi-value ${maskCls}">LKR ${Math.round(cogs).toLocaleString('en-US')}</span>
            <span class="kpi-sub">Weighted product &amp; service cost</span>
          </div>
          <div class="app-card kpi-card">
            <span class="kpi-label">Operating Expenses</span>
            <span class="kpi-value">LKR ${totalExp.toLocaleString('en-US')}</span>
            <span class="kpi-sub">${fExps.length} expense entries</span>
          </div>
          <div class="app-card app-card--accent kpi-card">
            <span class="kpi-label">Net Profit</span>
            <span class="kpi-value ${maskCls}" style="color:${netProfit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)'};">LKR ${Math.round(netProfit).toLocaleString('en-US')}</span>
            <span class="kpi-sub">Gross Profit - Expenses</span>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:16px;">
          <div class="app-card" style="padding:22px;display:grid;gap:14px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="assets/3d/analytics-chart.png" alt="Analytics" style="width:44px;height:44px;object-fit:contain;">
              <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Payment Channel Breakdown</h2>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Cash Sales</span><strong style="font-family:var(--font-mono);">LKR ${cashT.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((cashT / maxBar) * 100)}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Card Sales</span><strong style="font-family:var(--font-mono);">LKR ${cardT.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((cardT / maxBar) * 100)}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Credit (Naya Potha)</span><strong style="font-family:var(--font-mono);">LKR ${credT.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((credT / maxBar) * 100)}%;"></div></div>
            </div>
          </div>

          <div class="app-card" style="padding:22px;display:grid;gap:12px;align-content:start;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="assets/3d/barcode-box.png" alt="Stock Purchases" style="width:44px;height:44px;object-fit:contain;">
              <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Stock Purchases (GRN &amp; Quick Buy)</h2>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;border-bottom:1px solid var(--border-subtle);">
              <span style="color:var(--text-muted);">Total Purchased (${fGrns.length} deliveries)</span>
              <strong style="font-family:var(--font-mono);">LKR ${grnTotal.toLocaleString('en-US')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;border-bottom:1px solid var(--border-subtle);">
              <span style="color:var(--text-muted);">Cash Paid to Suppliers</span>
              <strong style="font-family:var(--font-mono);color:var(--accent-emerald);">LKR ${grnPaid.toLocaleString('en-US')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;">
              <span style="color:var(--text-muted);">Unpaid Supplier Credit</span>
              <strong style="font-family:var(--font-mono);color:${grnOwed > 0 ? 'var(--accent-amber)' : 'var(--text-primary)'};">LKR ${grnOwed.toLocaleString('en-US')}</strong>
            </div>
          </div>
        </div>
      `;
      return;
    }

    if (subTab === 'products') {
      const map = new Map();
      fSales.forEach((s) => {
        (s.items || []).forEach((it) => {
          const key = it.productId || it.name || 'item';
          const qty = Number(it.quantity || 1);
          const rev = Number(it.total ?? (Number(it.price || 0) * qty));
          const cogs = Number(it.costPrice || 0) * qty;
          const prev = map.get(key) || { name: it.name || 'Item', unit: it.unit || '', qty: 0, rev: 0, cogs: 0 };
          prev.qty = Number((prev.qty + qty).toFixed(3));
          prev.rev += rev;
          prev.cogs += cogs;
          map.set(key, prev);
        });
      });

      const list = Array.from(map.values()).map((r) => {
        const profit = r.rev - r.cogs;
        const marginPct = r.rev > 0 ? (profit / r.rev) * 100 : 0;
        return { ...r, profit, marginPct };
      });
      list.sort((a, b) => sortMode === 'qty' ? b.qty - a.qty : b.profit - a.profit);

      if (list.length === 0) {
        bodyEl.innerHTML = '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">No product or service sales in this period.</div>';
        return;
      }

      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <div class="sub-tabs" style="margin:0;">
            <button type="button" class="sub-tab ${sortMode === 'profit' ? 'active' : ''} js-psort" data-s="profit">Top Profit</button>
            <button type="button" class="sub-tab ${sortMode === 'qty' ? 'active' : ''} js-psort" data-s="qty">Most Sold</button>
          </div>
        </div>
        <div style="display:grid;gap:10px;">
          ${list.map((r) => `
            <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
              <div>
                <strong style="font-size:15px;">${esc(r.name)}</strong>
                <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">
                  Sold: ${r.qty} ${esc(r.unit)} · Revenue: LKR ${Math.round(r.rev).toLocaleString('en-US')} · COGS: <span class="${maskCls}">LKR ${Math.round(r.cogs).toLocaleString('en-US')}</span>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:10px;">
                <span class="pill-badge ${r.profit >= 0 ? 'pill-badge--ok' : 'pill-badge--err'} ${maskCls}">${r.marginPct.toFixed(1)}% margin</span>
                <strong class="${maskCls}" style="font-family:var(--font-mono);color:${r.profit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)'};">
                  Profit: LKR ${Math.round(r.profit).toLocaleString('en-US')}
                </strong>
              </div>
            </div>
          `).join('')}
        </div>
      `;

      bodyEl.querySelectorAll('.js-psort').forEach((b) => {
        b.addEventListener('click', () => { sortMode = b.dataset.s; render(); });
      });
      return;
    }

    if (subTab === 'sales') {
      if (fSales.length === 0) {
        bodyEl.innerHTML = '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">No sales found in this period.</div>';
        return;
      }
      bodyEl.innerHTML = `<div style="display:grid;gap:10px;">${fSales.map((s) => `
        <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <strong style="font-family:var(--font-mono);">${esc(s.invoiceNumber || s.id.slice(0, 6))}</strong>
            <span class="pill-badge" style="margin-left:8px;">${esc(s.paymentMethod || 'Cash')}</span>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${toDate(s.createdAt).toLocaleString()} · ${(s.items || []).length} items</div>
          </div>
          <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);">LKR ${Number(s.totalAmount || 0).toLocaleString('en-US')}</strong>
        </div>
      `).join('')}</div>`;
      return;
    }

    if (fExps.length === 0) {
      bodyEl.innerHTML = '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">No expenses recorded in this period.</div>';
      return;
    }
    bodyEl.innerHTML = `<div style="display:grid;gap:10px;">${fExps.map((e) => `
      <div class="app-card" style="padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <strong style="font-size:14.5px;">${esc(e.title)}</strong>
          <span class="pill-badge" style="margin-left:8px;">${esc(e.category)}</span>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${toDate(e.date).toLocaleDateString()}</div>
        </div>
        <strong style="font-family:var(--font-mono);color:var(--accent-red);">- LKR ${Number(e.amount || 0).toLocaleString('en-US')}</strong>
      </div>
    `).join('')}</div>`;
  }

  container.querySelector('#rep-add-exp').addEventListener('click', openExpenseModal);
  const maskBtn = container.querySelector('#rep-mask-btn');
  maskBtn.addEventListener('click', () => {
    maskMargins = !maskMargins;
    maskBtn.textContent = maskMargins ? 'Show Margins' : 'Mask Margins';
    render();
  });

  container.querySelectorAll('.js-tab').forEach((b) => {
    b.addEventListener('click', () => {
      container.querySelectorAll('.js-tab').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      subTab = b.dataset.t;
      render();
    });
  });

  container.querySelectorAll('.js-rng').forEach((b) => {
    b.addEventListener('click', () => {
      container.querySelectorAll('.js-rng').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      range = b.dataset.r;
      render();
    });
  });

  const u1 = onSnapshot(query(collection(db, 'shops', shopId, 'sales'), orderBy('createdAt', 'desc'), limit(200)), (snap) => {
    sales = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });
  const u2 = onSnapshot(query(collection(db, 'shops', shopId, 'expenses'), orderBy('date', 'desc'), limit(100)), (snap) => {
    expenses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });
  const u3 = onSnapshot(query(collection(db, 'shops', shopId, 'grn'), orderBy('receivedAt', 'desc'), limit(200)), (snap) => {
    grns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });

  return () => { u1(); u2(); u3(); };
}
