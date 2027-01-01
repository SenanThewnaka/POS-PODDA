import { getFirestoreModule } from '../firebase.js';
import { printDoc, buildZReportDoc } from '../printing.js?v=20261224c';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toDate(v) {
  if (!v) return new Date();
  if (typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

export async function renderShifts(container, { profile }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, orderBy, limit, onSnapshot, doc, setDoc, updateDoc, increment, arrayUnion, Timestamp } = await getFirestoreModule();

  let shifts = [];

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Cash Shifts &amp; Z-Reports</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Open your register, record cash in/out, and close with Z-Reports.</p>
        </div>
      </div>

      <div id="shift-active-box" style="margin-bottom:22px;">
        <div class="app-card" style="padding:24px;"><div class="skeleton-pulse" style="width:45%;"></div></div>
      </div>

      <h2 style="font-family:var(--font-display);font-size:18px;margin:0 0 12px;">Shift History</h2>
      <div id="shift-history" style="display:grid;gap:10px;"></div>
    </div>
    <div id="shift-modal-host"></div>
  `;

  const activeBox = container.querySelector('#shift-active-box');
  const histEl = container.querySelector('#shift-history');
  const modalHost = container.querySelector('#shift-modal-host');

  function showZReportModal(sh) {
    const expected = Number(sh.openingFloat || 0) + Number(sh.cashSales || 0) + Number(sh.cashInTotal || 0) - Number(sh.cashOutTotal || 0);
    const actual = sh.actualCash != null ? Number(sh.actualCash) : expected;
    const diff = actual - expected;

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card modal-card view-enter">
          <div id="thermal-print-area" class="thermal-paper">
            <div style="text-align:center;font-weight:700;font-size:14px;">${esc(profile.shopName || 'POS Podda')}</div>
            <div style="text-align:center;font-size:11px;">Z-REPORT · SHIFT SUMMARY</div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div>Cashier: ${esc(sh.cashierName || 'Owner')}</div>
            <div>Opened: ${toDate(sh.openedAt).toLocaleString()}</div>
            ${sh.closedAt ? `<div>Closed: ${toDate(sh.closedAt).toLocaleString()}</div>` : ''}
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div style="display:flex;justify-content:space-between;"><span>Opening Float</span><span>${Number(sh.openingFloat || 0).toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Cash Sales</span><span>${Number(sh.cashSales || 0).toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Card Sales</span><span>${Number(sh.cardSales || 0).toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>LankaQR Sales</span><span>${Number(sh.qrSales || 0).toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Credit Sales</span><span>${Number(sh.creditSales || 0).toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Cash In / Out</span><span>+${Number(sh.cashInTotal || 0)} / -${Number(sh.cashOutTotal || 0)}</span></div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div style="display:flex;justify-content:space-between;font-weight:700;"><span>Expected Cash</span><span>LKR ${expected.toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;font-weight:700;"><span>Actual Cash</span><span>LKR ${actual.toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Variance</span><span>LKR ${diff.toLocaleString('en-US')}</span></div>
            <div style="display:flex;justify-content:space-between;margin-top:6px;"><span>Total Sales (${sh.transactionCount || 0} bills)</span><span>LKR ${Number(sh.totalSales || 0).toLocaleString('en-US')}</span></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px;">
            <button type="button" id="zr-print" class="btn btn-primary">Print Z-Report</button>
            <button type="button" id="zr-close" class="btn btn-ghost">Close</button>
          </div>
        </div>
      </div>
    `;
    modalHost.querySelector('#zr-print').addEventListener('click', () => printDoc(buildZReportDoc(profile, sh, toDate)));
    modalHost.querySelector('#zr-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
  }

  function openNewShiftModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 12px;">Open New Register Shift</h2>
          <form id="os-form">
            <div class="field">
              <label for="os-float">Opening Cash Float (LKR)</label>
              <input id="os-float" class="input" type="number" min="0" step="1" required value="0">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="os-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="os-save" class="btn btn-primary">Open Shift</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#os-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#os-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = modalHost.querySelector('#os-save');
      btn.disabled = true;
      const ref = doc(collection(db, 'shops', shopId, 'shifts'));
      await setDoc(ref, {
        id: ref.id,
        shopId,
        cashierId: profile.uid,
        cashierName: profile.name || 'Owner',
        openedAt: Timestamp.now(),
        closedAt: null,
        isOpen: true,
        openingFloat: Number(modalHost.querySelector('#os-float').value || 0),
        cashSales: 0,
        cardSales: 0,
        qrSales: 0,
        creditSales: 0,
        totalSales: 0,
        transactionCount: 0,
        cashInTotal: 0,
        cashOutTotal: 0,
        cashTransactions: [],
        actualCash: null
      });
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast('Register shift opened.');
    });
  }

  function openCashDrawerModal(sh, type) {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 12px;">Cash ${type === 'IN' ? 'In (Add)' : 'Out (Payout)'}</h2>
          <form id="cd-form">
            <div class="field">
              <label for="cd-amt">Amount (LKR)</label>
              <input id="cd-amt" class="input" type="number" min="1" step="1" required>
            </div>
            <div class="field">
              <label for="cd-reason">Reason</label>
              <input id="cd-reason" class="input" type="text" required placeholder="e.g. Change coins or Tea expenses">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="cd-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="cd-save" class="btn btn-primary">Record Cash ${type}</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#cd-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#cd-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const amt = Number(modalHost.querySelector('#cd-amt').value || 0);
      const reason = modalHost.querySelector('#cd-reason').value.trim();
      const btn = modalHost.querySelector('#cd-save');
      btn.disabled = true;
      await updateDoc(doc(db, 'shops', shopId, 'shifts', sh.id), {
        [type === 'IN' ? 'cashInTotal' : 'cashOutTotal']: increment(amt),
        cashTransactions: arrayUnion({
          id: 'tx_' + Date.now(),
          type,
          amount: amt,
          reason,
          timestamp: Timestamp.now(),
          cashierName: profile.name || 'Owner'
        })
      });
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast(`Cash ${type} recorded.`);
    });
  }

  function openCloseShiftModal(sh) {
    const expected = Number(sh.openingFloat || 0) + Number(sh.cashSales || 0) + Number(sh.cashInTotal || 0) - Number(sh.cashOutTotal || 0);
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Close Shift &amp; Count Cash</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">Expected Drawer Cash: <strong>LKR ${expected.toLocaleString('en-US')}</strong></p>
          <form id="cs-form">
            <div class="field">
              <label for="cs-actual">Counted Actual Cash (LKR)</label>
              <input id="cs-actual" class="input" type="number" min="0" step="1" required value="${expected}">
            </div>
            <div id="cs-var" class="pill-badge pill-badge--ok" style="margin-bottom:14px;">Balanced (LKR 0)</div>
            <div class="field">
              <label for="cs-notes">Notes (Optional)</label>
              <input id="cs-notes" class="input" type="text" placeholder="Any shift remarks">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="cs-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="cs-save" class="btn btn-primary">Close &amp; Z-Report</button>
            </div>
          </form>
        </div>
      </div>
    `;
    const actualIn = modalHost.querySelector('#cs-actual');
    const varEl = modalHost.querySelector('#cs-var');
    actualIn.addEventListener('input', () => {
      const diff = Number(actualIn.value || 0) - expected;
      if (Math.abs(diff) < 0.01) {
        varEl.className = 'pill-badge pill-badge--ok';
        varEl.textContent = 'Balanced (LKR 0)';
      } else if (diff > 0) {
        varEl.className = 'pill-badge pill-badge--warn';
        varEl.textContent = `Over by LKR ${diff.toLocaleString('en-US')}`;
      } else {
        varEl.className = 'pill-badge pill-badge--err';
        varEl.textContent = `Short by LKR ${Math.abs(diff).toLocaleString('en-US')}`;
      }
    });
    modalHost.querySelector('#cs-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#cs-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const actual = Number(actualIn.value || 0);
      const notes = modalHost.querySelector('#cs-notes').value.trim();
      const btn = modalHost.querySelector('#cs-save');
      btn.disabled = true;
      await updateDoc(doc(db, 'shops', shopId, 'shifts', sh.id), {
        isOpen: false,
        closedAt: Timestamp.now(),
        actualCash: actual,
        notes: notes || null
      });
      if (window.showAppToast) window.showAppToast('Shift closed!');
      showZReportModal({ ...sh, isOpen: false, closedAt: new Date(), actualCash: actual });
    });
  }

  function render() {
    const openShift = shifts.find((s) => s.isOpen);
    if (!openShift) {
      activeBox.innerHTML = `
        <div class="app-card app-card--accent" style="padding:28px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px;">
          <div style="display:flex;align-items:center;gap:16px;">
            <img src="assets/3d/thermal-receipt.png" alt="Open Shift" style="width:66px;height:66px;object-fit:contain;">
            <div>
              <span class="pill-badge pill-badge--warn">Register Closed</span>
              <h2 style="font-family:var(--font-display);font-size:20px;margin:8px 0 4px;">No Active Shift</h2>
              <p style="margin:0;font-size:13.5px;color:var(--text-muted);">Open a shift with your starting float to track cash drawer totals.</p>
            </div>
          </div>
          <button type="button" id="btn-open-shift" class="btn btn-primary">Open Register Shift</button>
        </div>
      `;
      activeBox.querySelector('#btn-open-shift').addEventListener('click', openNewShiftModal);
    } else {
      const expected = Number(openShift.openingFloat || 0) + Number(openShift.cashSales || 0) + Number(openShift.cashInTotal || 0) - Number(openShift.cashOutTotal || 0);
      const over24h = (Date.now() - toDate(openShift.openedAt).getTime()) > 24 * 3600 * 1000;
      activeBox.innerHTML = `
        <div class="app-card app-card--accent" style="padding:24px;">
          ${over24h ? '<div class="alert-err" style="margin-bottom:14px;">This shift has been open for over 24 hours. Please close it to generate your Z-Report and start a fresh shift.</div>' : ''}
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
            <div>
              <span class="pill-badge pill-badge--ok">Shift Open · ${esc(openShift.cashierName || 'Owner')}</span>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);margin-top:6px;">Opened ${toDate(openShift.openedAt).toLocaleString()}</div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <button type="button" id="btn-cash-in" class="btn btn-ghost">+ Cash In</button>
              <button type="button" id="btn-cash-out" class="btn btn-ghost">- Cash Out</button>
              <button type="button" id="btn-close-shift" class="btn btn-primary">Close Shift</button>
            </div>
          </div>
          <div class="kpi-grid" style="margin:0;">
            <div class="app-card" style="padding:14px;background:var(--bg-deep);">
              <span class="kpi-label">Expected Drawer</span>
              <span class="kpi-value" style="font-size:20px;color:var(--brand-cerulean);">LKR ${expected.toLocaleString('en-US')}</span>
            </div>
            <div class="app-card" style="padding:14px;background:var(--bg-deep);">
              <span class="kpi-label">Total Sales (${openShift.transactionCount || 0})</span>
              <span class="kpi-value" style="font-size:20px;">LKR ${Number(openShift.totalSales || 0).toLocaleString('en-US')}</span>
            </div>
            <div class="app-card" style="padding:14px;background:var(--bg-deep);">
              <span class="kpi-label">Opening Float</span>
              <span class="kpi-value" style="font-size:20px;">LKR ${Number(openShift.openingFloat || 0).toLocaleString('en-US')}</span>
            </div>
          </div>
        </div>
      `;
      activeBox.querySelector('#btn-cash-in').addEventListener('click', () => openCashDrawerModal(openShift, 'IN'));
      activeBox.querySelector('#btn-cash-out').addEventListener('click', () => openCashDrawerModal(openShift, 'OUT'));
      activeBox.querySelector('#btn-close-shift').addEventListener('click', () => openCloseShiftModal(openShift));
    }

    const closed = shifts.filter((s) => !s.isOpen);
    if (closed.length === 0) {
      histEl.innerHTML = '<div class="app-card" style="padding:20px;color:var(--text-muted);font-size:13.5px;">No closed shifts recorded yet.</div>';
    } else {
      histEl.innerHTML = closed.map((sh) => `
        <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-weight:700;font-size:14.5px;">${esc(sh.cashierName || 'Owner')} · ${toDate(sh.openedAt).toLocaleDateString()}</div>
            <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">${sh.transactionCount || 0} bills · Actual Cash: LKR ${Number(sh.actualCash || 0).toLocaleString('en-US')}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);">LKR ${Number(sh.totalSales || 0).toLocaleString('en-US')}</strong>
            <button type="button" class="btn btn-ghost js-zr-view" data-id="${esc(sh.id)}" style="padding:7px 12px;font-size:12px;">Z-Report</button>
          </div>
        </div>
      `).join('');

      histEl.querySelectorAll('.js-zr-view').forEach((b) => {
        b.addEventListener('click', () => {
          const sh = shifts.find((x) => x.id === b.dataset.id);
          if (sh) showZReportModal(sh);
        });
      });
    }
  }

  const q = query(collection(db, 'shops', shopId, 'shifts'), orderBy('openedAt', 'desc'), limit(25));
  const unsub = onSnapshot(q, (snap) => {
    shifts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });

  return () => unsub();
}
