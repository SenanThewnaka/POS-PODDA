import { getFirestoreModule } from '../firebase.js';
import { printDoc, browserPrint, buildSaleDoc } from '../printing.js?v=20261224e';
import { sharePdf, downloadPdf, openWhatsApp, openSms, formatSaleText, exportCsv } from '../sharing.js?v=20261224e';
import { confirmDialog } from '../ui_dialogs.js?v=20261224c';
import { esc, validateText } from '../validation.js?v=20261224c';
import { computeSriLankaPnL, buildPnLPdfDoc, buildPnLCsvRows, fmtAccounting } from '../pnl_accounting.js?v=20270101a';

function toDate(v) {
  if (!v) return new Date();
  if (typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

const EXP_CATS = ['Rent', 'Utilities', 'Salaries', 'Transport', 'Packaging', 'Maintenance', 'Marketing', 'Other'];

export async function renderReports(container, { profile, isPro = true, navigate }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, orderBy, limit, onSnapshot, doc, setDoc, writeBatch, increment, Timestamp } = await getFirestoreModule();

  let range = 'today'; // 'today' | '7d' | '30d' | 'all'
  let subTab = isPro ? 'pnl' : 'sales'; // 'pnl' | 'products' | 'sales' | 'expenses'
  let sortMode = 'profit'; // 'profit' | 'qty'
  let saleQuery = '';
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
          <button type="button" id="rep-export-csv" class="btn btn-soft">Export CSV</button>
          <button type="button" id="rep-mask-btn" class="btn btn-ghost">Mask Margins</button>
          <button type="button" id="rep-add-exp" class="btn btn-primary">+ Add Expense</button>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin-bottom:18px;">
        <div class="sub-tabs" style="margin:0;">
          <button type="button" class="sub-tab ${subTab === 'pnl' ? 'active' : ''} js-tab" data-t="pnl">Profit &amp; Loss${!isPro ? ' (PRO)' : ''}</button>
          <button type="button" class="sub-tab ${subTab === 'products' ? 'active' : ''} js-tab" data-t="products">Product P&amp;L${!isPro ? ' (PRO)' : ''}</button>
          <button type="button" class="sub-tab ${subTab === 'sales' ? 'active' : ''} js-tab" data-t="sales">Sales History</button>
          <button type="button" class="sub-tab ${subTab === 'expenses' ? 'active' : ''} js-tab" data-t="expenses">Expenses</button>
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
          <div id="exp-err"></div>
          <form id="exp-form">
            <div class="field"><label for="e-title">Expense Title</label><input id="e-title" class="input" required minlength="2" maxlength="120" placeholder="e.g. Shop Electricity Bill"></div>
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
      const saveBtn = modalHost.querySelector('#e-save');
      const errEl = modalHost.querySelector('#exp-err');
      errEl.innerHTML = '';
      saveBtn.disabled = true;
      try {
        const titleCheck = validateText(modalHost.querySelector('#e-title').value, { label: 'Expense title', required: true, min: 2, max: 120 });
        if (!titleCheck.ok) throw new Error(titleCheck.error);
        const amount = Number(modalHost.querySelector('#e-amt').value || 0);
        if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid expense amount.');

        const ref = doc(collection(db, 'shops', shopId, 'expenses'));
        await setDoc(ref, {
          id: ref.id,
          title: titleCheck.value,
          category: modalHost.querySelector('#e-cat').value,
          amount,
          paymentMethod: 'CASH',
          date: Timestamp.now(),
          recordedById: profile.uid,
          recordedByName: profile.name || 'Owner'
        });
        modalHost.innerHTML = '';
        if (window.showAppToast) window.showAppToast('Expense recorded.');
      } catch (err) {
        errEl.innerHTML = `<div class="alert-err">${esc(err && err.message ? err.message : 'Could not save expense.')}</div>`;
        saveBtn.disabled = false;
      }
    });
  }

  function render() {
    const fSales = filterByRange(sales, 'createdAt').filter((s) => s.status !== 'voided');
    const fExps = filterByRange(expenses, 'date');
    const fGrns = filterByRange(grns, 'receivedAt');
    const maskCls = maskMargins ? 'masked-val' : '';

    if (!isPro && (subTab === 'pnl' || subTab === 'products')) {
      bodyEl.innerHTML = `
        <div class="app-card app-card--accent" style="padding:30px;text-align:center;max-width:520px;margin:16px auto;">
          <img src="assets/3d/shield-pay.png" alt="POS Podda Pro" style="width:66px;height:66px;object-fit:contain;margin-bottom:10px;">
          <span class="pill-badge" style="margin-bottom:8px;">POS PODDA PRO</span>
          <h2 style="font-family:var(--font-display);margin:6px 0 8px;">Profit &amp; Loss Analytics</h2>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">Net Profit &amp; Loss and Product Margin analytics are Pro features. Sales History (reprint/void) and Expenses remain included in Plus.</p>
          <button type="button" id="rep-pro-upg" class="btn btn-primary">Upgrade to Pro</button>
        </div>
      `;
      bodyEl.querySelector('#rep-pro-upg').addEventListener('click', () => { if (navigate) navigate('plans'); });
      return;
    }

    if (subTab === 'pnl') {
      const pnl = computeSriLankaPnL({ sales: fSales, expenses: fExps, grns: fGrns, range });
      const maxBar = Math.max(1, pnl.totalCollected);

      const expRowHtml = (x) => `
        <tr style="border-bottom:1px solid var(--border-subtle);">
          <td style="padding:6px 4px 6px 24px;color:var(--text-muted);">${esc(x.category)}</td>
          <td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(x.amount, { deduct: true })}</td>
        </tr>`;

      bodyEl.innerHTML = `
        <div class="kpi-grid">
          <div class="app-card app-card--accent kpi-card">
            <span class="kpi-label">Net Revenue (excl. VAT)</span>
            <span class="kpi-value" style="color:var(--brand-cerulean);">LKR ${pnl.netRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span class="kpi-sub">${pnl.billCount} completed bills</span>
          </div>
          <div class="app-card kpi-card">
            <span class="kpi-label">Cost of Sales (COGS)</span>
            <span class="kpi-value ${maskCls}">LKR ${pnl.cogs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span class="kpi-sub">Gross Margin: ${pnl.grossMarginPct.toFixed(1)}%</span>
          </div>
          <div class="app-card kpi-card">
            <span class="kpi-label">Operating Expenses</span>
            <span class="kpi-value">LKR ${pnl.totalOperatingExpenses.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span class="kpi-sub">${pnl.expenseCount} expense entries</span>
          </div>
          <div class="app-card app-card--accent kpi-card">
            <span class="kpi-label">${pnl.netProfitBeforeTax >= 0 ? 'Net Profit' : 'Net Loss'} Before Tax</span>
            <span class="kpi-value ${maskCls}" style="color:${pnl.netProfitBeforeTax >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)'};">LKR ${fmtAccounting(pnl.netProfitBeforeTax)}</span>
            <span class="kpi-sub">Net Margin: ${pnl.netMarginPct.toFixed(1)}%</span>
          </div>
        </div>

        <div class="app-card app-card--accent" style="padding:22px;margin-bottom:16px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;">
            <div>
              <h2 style="font-family:var(--font-display);font-size:18px;margin:0;">Statement of Profit or Loss</h2>
              <p style="margin:2px 0 0;font-size:12.5px;color:var(--text-muted);">
                ${esc(profile.shopName || 'POS Podda')} · ${esc(pnl.periodLabel)} · SLFRS for SMEs (Sri Lanka)
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="pnl-dl-pdf" class="btn btn-primary" style="padding:8px 14px;font-size:12.5px;">Download PDF</button>
              <button type="button" id="pnl-dl-csv" class="btn btn-soft" style="padding:8px 14px;font-size:12.5px;">Download CSV</button>
              <button type="button" id="pnl-print-a4" class="btn btn-ghost" style="padding:8px 14px;font-size:12.5px;">Print A4</button>
            </div>
          </div>

          <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:13.5px;">
              <thead>
                <tr style="border-bottom:2px solid var(--border-subtle);text-align:left;">
                  <th style="padding:8px 4px;font-family:var(--font-mono);font-size:11.5px;color:var(--text-muted);">DESCRIPTION</th>
                  <th style="padding:8px 4px;text-align:right;font-family:var(--font-mono);font-size:11.5px;color:var(--text-muted);">LKR</th>
                </tr>
              </thead>
              <tbody>
                <tr><td colspan="2" style="padding:10px 4px 4px;font-weight:700;">Revenue</td></tr>
                <tr style="border-bottom:1px solid var(--border-subtle);">
                  <td style="padding:6px 4px 6px 16px;">Gross Sales (${pnl.billCount} bills)</td>
                  <td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.grossSales)}</td>
                </tr>
                <tr style="border-bottom:1px solid var(--border-subtle);">
                  <td style="padding:6px 4px 6px 16px;color:var(--text-muted);">Less: Sales Discounts</td>
                  <td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.salesDiscounts, { deduct: true })}</td>
                </tr>
                <tr style="border-bottom:1px solid var(--border-subtle);font-weight:700;">
                  <td style="padding:8px 4px;">Net Revenue (Turnover)</td>
                  <td style="padding:8px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.netRevenue)}</td>
                </tr>
                <tr style="border-bottom:1px solid var(--border-subtle);">
                  <td style="padding:8px 4px;color:var(--text-muted);">Less: Cost of Sales (COGS)</td>
                  <td class="${maskCls}" style="padding:8px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.cogs, { deduct: true })}</td>
                </tr>
                <tr style="border-bottom:2px solid var(--border-subtle);font-weight:700;">
                  <td style="padding:8px 4px;">Gross Profit (${pnl.grossMarginPct.toFixed(1)}%)</td>
                  <td class="${maskCls}" style="padding:8px 4px;text-align:right;font-family:var(--font-mono);color:var(--brand-cerulean);">${fmtAccounting(pnl.grossProfit)}</td>
                </tr>

                <tr><td colspan="2" style="padding:12px 4px 4px;font-weight:700;">Less: Operating Expenses</td></tr>
                <tr><td colspan="2" style="padding:4px 4px 2px 12px;font-size:12.5px;font-weight:600;color:var(--text-muted);">Administrative Expenses</td></tr>
                ${pnl.adminExpenses.items.length
                  ? pnl.adminExpenses.items.map(expRowHtml).join('')
                  : '<tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:6px 4px 6px 24px;color:var(--text-muted);">None recorded</td><td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">0.00</td></tr>'}
                <tr style="border-bottom:1px solid var(--border-subtle);font-weight:600;">
                  <td style="padding:6px 4px 6px 12px;">Subtotal Administrative Expenses</td>
                  <td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.adminExpenses.total, { deduct: true })}</td>
                </tr>

                <tr><td colspan="2" style="padding:8px 4px 2px 12px;font-size:12.5px;font-weight:600;color:var(--text-muted);">Selling &amp; Distribution Expenses</td></tr>
                ${pnl.sellingExpenses.items.length
                  ? pnl.sellingExpenses.items.map(expRowHtml).join('')
                  : '<tr style="border-bottom:1px solid var(--border-subtle);"><td style="padding:6px 4px 6px 24px;color:var(--text-muted);">None recorded</td><td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">0.00</td></tr>'}
                <tr style="border-bottom:1px solid var(--border-subtle);font-weight:600;">
                  <td style="padding:6px 4px 6px 12px;">Subtotal Selling &amp; Distribution Expenses</td>
                  <td style="padding:6px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.sellingExpenses.total, { deduct: true })}</td>
                </tr>

                <tr style="border-bottom:2px solid var(--border-subtle);font-weight:700;">
                  <td style="padding:8px 4px;">Total Operating Expenses</td>
                  <td style="padding:8px 4px;text-align:right;font-family:var(--font-mono);">${fmtAccounting(pnl.totalOperatingExpenses, { deduct: true })}</td>
                </tr>

                <tr style="border-bottom:3px double var(--text-primary);font-weight:800;font-size:15px;">
                  <td style="padding:10px 4px;">${pnl.netProfitBeforeTax >= 0 ? 'Net Profit' : 'Net Loss'} Before Tax (${pnl.netMarginPct.toFixed(1)}%)</td>
                  <td class="${maskCls}" style="padding:10px 4px;text-align:right;font-family:var(--font-mono);color:${pnl.netProfitBeforeTax >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)'};">${fmtAccounting(pnl.netProfitBeforeTax)}</td>
                </tr>

                <tr>
                  <td style="padding:10px 4px 4px;font-size:12.5px;color:var(--text-muted);">Memo: Output VAT Collected (Payable to IRD · excluded from Revenue)</td>
                  <td style="padding:10px 4px 4px;text-align:right;font-family:var(--font-mono);font-size:12.5px;color:var(--text-muted);">${fmtAccounting(pnl.outputVat)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:16px;">
          <div class="app-card" style="padding:22px;display:grid;gap:14px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="assets/3d/analytics-chart.png" alt="Analytics" style="width:44px;height:44px;object-fit:contain;">
              <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Payment Channel Breakdown (incl. VAT)</h2>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Cash Sales</span><strong style="font-family:var(--font-mono);">LKR ${pnl.cashSales.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((pnl.cashSales / maxBar) * 100)}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Card Sales</span><strong style="font-family:var(--font-mono);">LKR ${pnl.cardSales.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((pnl.cardSales / maxBar) * 100)}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>LankaQR Sales</span><strong style="font-family:var(--font-mono);">LKR ${pnl.qrSales.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((pnl.qrSales / maxBar) * 100)}%;"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;"><span>Credit (Naya Potha)</span><strong style="font-family:var(--font-mono);">LKR ${pnl.creditSales.toLocaleString('en-US')}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((pnl.creditSales / maxBar) * 100)}%;"></div></div>
            </div>
          </div>

          <div class="app-card" style="padding:22px;display:grid;gap:12px;align-content:start;">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="assets/3d/barcode-box.png" alt="Stock Purchases" style="width:44px;height:44px;object-fit:contain;">
              <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Stock Purchases (GRN &amp; Quick Buy)</h2>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;border-bottom:1px solid var(--border-subtle);">
              <span style="color:var(--text-muted);">Total Purchased (${pnl.grnCount} deliveries)</span>
              <strong style="font-family:var(--font-mono);">LKR ${pnl.grnTotal.toLocaleString('en-US')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;border-bottom:1px solid var(--border-subtle);">
              <span style="color:var(--text-muted);">Cash Paid to Suppliers</span>
              <strong style="font-family:var(--font-mono);color:var(--accent-emerald);">LKR ${pnl.grnPaid.toLocaleString('en-US')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:13.5px;padding:8px 0;">
              <span style="color:var(--text-muted);">Unpaid Supplier Credit</span>
              <strong style="font-family:var(--font-mono);color:${pnl.grnOwed > 0 ? 'var(--accent-amber)' : 'var(--text-primary)'};">LKR ${pnl.grnOwed.toLocaleString('en-US')}</strong>
            </div>
          </div>
        </div>
      `;

      bodyEl.querySelector('#pnl-dl-pdf').addEventListener('click', () => {
        downloadPdf(buildPnLPdfDoc(profile, pnl), `profit-and-loss-${range}.pdf`);
      });
      bodyEl.querySelector('#pnl-dl-csv').addEventListener('click', () => {
        const csv = buildPnLCsvRows(profile, pnl);
        exportCsv(`profit-and-loss-${range}.csv`, csv.headers, csv.rows);
      });
      bodyEl.querySelector('#pnl-print-a4').addEventListener('click', () => {
        browserPrint(buildPnLPdfDoc(profile, pnl), { paper: 'a4', printLogo: true });
      });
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
      const allInRange = filterByRange(sales, 'createdAt');
      const sq = saleQuery.trim().toLowerCase();
      const filteredSales = sq
        ? allInRange.filter((s) =>
            (s.invoiceNumber || '').toLowerCase().includes(sq) ||
            (s.paymentMethod || '').toLowerCase().includes(sq) ||
            (s.cashierName || '').toLowerCase().includes(sq)
          )
        : allInRange;

      let listWrap = bodyEl.querySelector('#rep-sales-list');
      if (!listWrap) {
        bodyEl.innerHTML = `
          <div style="margin-bottom:12px;">
            <input id="rep-sale-q" class="input" type="search" value="${esc(saleQuery)}" placeholder="Search by invoice #, cashier, or payment method..." style="max-width:340px;">
          </div>
          <div id="rep-sales-list"></div>
        `;
        const sqIn = bodyEl.querySelector('#rep-sale-q');
        sqIn.addEventListener('input', () => { saleQuery = sqIn.value; render(); });
        listWrap = bodyEl.querySelector('#rep-sales-list');
      }

      listWrap.innerHTML = filteredSales.length === 0
        ? '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">No sales found in this period.</div>'
        : `<div style="display:grid;gap:10px;">${filteredSales.map((s) => {
            const isVoid = s.status === 'voided';
            return `
              <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;opacity:${isVoid ? 0.65 : 1};">
                <div>
                  <strong style="font-family:var(--font-mono);">${esc(s.invoiceNumber || s.id.slice(0, 6))}</strong>
                  <span class="pill-badge" style="margin-left:6px;">${esc(s.paymentMethod || 'Cash')}</span>
                  ${isVoid ? '<span class="pill-badge pill-badge--err" style="margin-left:6px;">VOIDED</span>' : ''}
                  <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${toDate(s.createdAt).toLocaleString()} · ${(s.items || []).length} items · ${esc(s.cashierName || 'Owner')}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                  <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);margin-right:4px;">LKR ${Number(s.totalAmount || 0).toLocaleString('en-US')}</strong>
                  <button type="button" class="btn btn-soft js-s-reprint" data-id="${esc(s.id)}" style="padding:6px 10px;font-size:11.5px;">Reprint</button>
                  <button type="button" class="btn btn-soft js-s-share" data-id="${esc(s.id)}" style="padding:6px 10px;font-size:11.5px;">Share</button>
                  ${!isVoid ? `<button type="button" class="btn btn-soft js-s-void" data-id="${esc(s.id)}" style="padding:6px 10px;font-size:11.5px;color:#DC2626;">Void</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}</div>`;

      listWrap.querySelectorAll('.js-s-reprint').forEach((b) => {
        b.addEventListener('click', () => {
          const s = sales.find((x) => x.id === b.dataset.id);
          if (s) printDoc(buildSaleDoc(profile, s));
        });
      });

      listWrap.querySelectorAll('.js-s-share').forEach((b) => {
        b.addEventListener('click', () => {
          const s = sales.find((x) => x.id === b.dataset.id);
          if (!s) return;
          modalHost.innerHTML = `
            <div class="modal-backdrop">
              <div class="app-card app-card--accent modal-card view-enter" role="dialog" aria-modal="true">
                <h2 style="font-family:var(--font-display);font-size:18px;margin:0 0 10px;">Share ${esc(s.invoiceNumber || 'Bill')}</h2>
                <div class="field">
                  <label for="sh-phone">Customer Mobile (optional)</label>
                  <input id="sh-phone" class="input" type="tel" maxlength="25" placeholder="0771234567 or +61412345678">
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:12px;">
                  <button type="button" id="sh-wa" class="btn btn-soft">WhatsApp</button>
                  <button type="button" id="sh-sms" class="btn btn-soft">SMS</button>
                  <button type="button" id="sh-pdf" class="btn btn-primary">PDF Bill</button>
                </div>
                <button type="button" id="sh-close" class="btn btn-ghost" style="width:100%;">Close</button>
              </div>
            </div>
          `;
          const ph = () => modalHost.querySelector('#sh-phone').value.trim();
          const txt = formatSaleText(profile, s);
          modalHost.querySelector('#sh-wa').addEventListener('click', () => openWhatsApp(ph(), txt));
          modalHost.querySelector('#sh-sms').addEventListener('click', () => openSms(ph(), txt));
          modalHost.querySelector('#sh-pdf').addEventListener('click', () => sharePdf(buildSaleDoc(profile, s), `${s.invoiceNumber || s.id}.pdf`, 'POS Podda Receipt', txt));
          modalHost.querySelector('#sh-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
        });
      });

      listWrap.querySelectorAll('.js-s-void').forEach((b) => {
        b.addEventListener('click', async () => {
          const s = sales.find((x) => x.id === b.dataset.id);
          if (!s || s.status === 'voided') return;
          const ok = await confirmDialog({
            title: `Void Bill ${s.invoiceNumber || s.id}?`,
            message: 'This will restore product and service stock and reverse the credit balance if applicable.',
            confirmText: 'Void Bill',
            danger: true
          });
          if (!ok) return;
          b.disabled = true;
          b.textContent = 'Voiding...';
          try {
            const batch = writeBatch(db);
            batch.update(doc(db, 'shops', shopId, 'sales', s.id), {
              status: 'voided',
              voidedAt: Timestamp.now()
            });
            const restores = new Map();
            (s.items || []).forEach((it) => {
              const q = Number(it.quantity || 0);
              if (it.productId && it.unit !== 'service' && q > 0) {
                restores.set(it.productId, (restores.get(it.productId) || 0) + q);
              }
              (it.linkedStockUsed || []).forEach((l) => {
                const lq = Number(l.quantity || 0) * q;
                if (l.productId && lq > 0) {
                  restores.set(l.productId, (restores.get(l.productId) || 0) + lq);
                }
              });
            });
            restores.forEach((qty, pid) => {
              batch.update(doc(db, 'users', shopId, 'products', pid), { currentStock: increment(qty) });
            });
            if (String(s.paymentMethod || '').toUpperCase() === 'CREDIT' && s.customerId) {
              batch.update(doc(db, 'users', shopId, 'customers', s.customerId), {
                currentBalance: increment(-Number(s.totalAmount || 0))
              });
            }
            await batch.commit();
            if (window.showAppToast) window.showAppToast(`Bill ${s.invoiceNumber || ''} voided and stock restored.`);
          } catch (err) {
            if (window.showAppToast) window.showAppToast(err?.message || 'Could not void bill.', true);
            b.disabled = false;
            b.textContent = 'Void';
          }
        });
      });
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
  container.querySelector('#rep-export-csv').addEventListener('click', () => {
    const fSales = filterByRange(sales, 'createdAt').filter((s) => s.status !== 'voided');
    const fExps = filterByRange(expenses, 'date');
    const fGrns = filterByRange(grns, 'receivedAt');
    if (subTab === 'sales') {
      exportCsv(`sales-${range}.csv`, ['Invoice', 'Date', 'Payment', 'Cashier', 'Status', 'Subtotal', 'Discount', 'VAT', 'Total'],
        filterByRange(sales, 'createdAt').map((s) => [s.invoiceNumber || s.id, toDate(s.createdAt).toISOString(), s.paymentMethod || '', s.cashierName || '', s.status || 'completed', s.subtotal || 0, s.discount || 0, s.vatAmount || 0, s.totalAmount || 0]));
    } else if (subTab === 'expenses') {
      exportCsv(`expenses-${range}.csv`, ['Title', 'Category', 'Date', 'Amount'],
        fExps.map((e) => [e.title, e.category, toDate(e.date).toISOString(), e.amount || 0]));
    } else if (subTab === 'products') {
      const pMap = new Map();
      fSales.forEach((s) => (s.items || []).forEach((it) => {
        const key = it.productId || it.name;
        const prev = pMap.get(key) || { name: it.name, qty: 0, rev: 0, cogs: 0 };
        prev.qty += Number(it.quantity || 0);
        prev.rev += Number(it.total || 0);
        prev.cogs += Number(it.costPrice || 0) * Number(it.quantity || 0);
        pMap.set(key, prev);
      }));
      exportCsv(`product-pnl-${range}.csv`, ['Product', 'Qty Sold', 'Revenue', 'COGS', 'Profit'],
        Array.from(pMap.values()).map((r) => [r.name, r.qty, r.rev, r.cogs, r.rev - r.cogs]));
    } else {
      const pnl = computeSriLankaPnL({ sales: fSales, expenses: fExps, grns: fGrns, range });
      const csv = buildPnLCsvRows(profile, pnl);
      exportCsv(`profit-and-loss-${range}.csv`, csv.headers, csv.rows);
    }
  });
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
