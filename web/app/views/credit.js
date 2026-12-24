import { getFirestoreModule, commitOfflineSafe } from '../firebase.js';
import { printDoc, buildSettlementDoc } from '../printing.js?v=20261224c';
import { sharePdf, openWhatsApp, openSms, formatSettlementText, formatReminderText, buildReminderDoc } from '../sharing.js?v=20261224c';
import { ensureActiveShift } from '../shift_guard.js?v=20261224c';
import { esc, validateText, validatePhone } from '../validation.js?v=20261224c';

export async function renderCredit(container, { profile }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, onSnapshot, doc, setDoc, updateDoc, writeBatch, increment, arrayUnion, Timestamp } = await getFirestoreModule();

  let customers = [];
  let search = '';
  let filter = 'all'; // 'all' | 'owing' | 'settled'

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Digital Naya Potha</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Track customer credit balances, record settlements, and print receipts.</p>
        </div>
        <button type="button" id="cred-add-btn" class="btn btn-primary">+ Add Customer</button>
      </div>

      <div class="app-card app-card--accent" style="padding:18px 20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px;">
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="assets/3d/naya-book.png" alt="Naya Potha" style="width:54px;height:54px;object-fit:contain;">
          <div>
            <div class="kpi-label">Total Outstanding Credit</div>
            <div id="cred-total-due" class="kpi-value" style="color:var(--brand-cerulean);">LKR 0</div>
          </div>
        </div>
        <div class="sub-tabs" style="margin:0;">
          <button type="button" class="sub-tab active" data-f="all">All</button>
          <button type="button" class="sub-tab" data-f="owing">With Balance</button>
          <button type="button" class="sub-tab" data-f="settled">Settled</button>
        </div>
      </div>

      <div style="margin-bottom:16px;">
        <input id="cred-search" class="input" type="search" placeholder="Search customer by name or mobile...">
      </div>

      <div id="cred-list" style="display:grid;gap:10px;">
        <div class="app-card" style="padding:22px;"><div class="skeleton-pulse" style="width:50%;"></div></div>
      </div>
    </div>
    <div id="cred-modal-host"></div>
    <div id="cred-guard-host"></div>
  `;

  const listEl = container.querySelector('#cred-list');
  const totalEl = container.querySelector('#cred-total-due');
  const modalHost = container.querySelector('#cred-modal-host');
  const guardHost = container.querySelector('#cred-guard-host');

  function openAddCustomerModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 14px;">Add Credit Customer</h2>
          <div id="c-form-err"></div>
          <form id="c-form">
            <div class="field">
              <label for="c-name">Customer Name</label>
              <input id="c-name" class="input" type="text" required minlength="2" maxlength="100" placeholder="e.g. Kamal Perera">
            </div>
            <div class="field">
              <label for="c-mob">Mobile Number</label>
              <input id="c-mob" class="input" type="tel" required maxlength="25" placeholder="0771234567 or +61412345678">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="c-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="c-save" class="btn btn-primary">Save Customer</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#c-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#c-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = modalHost.querySelector('#c-save');
      btn.disabled = true;
      try {
        const nameCheck = validateText(modalHost.querySelector('#c-name').value, { label: 'Customer name', required: true, min: 2, max: 100 });
        if (!nameCheck.ok) throw new Error(nameCheck.error);
        const mobCheck = validatePhone(modalHost.querySelector('#c-mob').value, { label: 'Mobile number', required: true });
        if (!mobCheck.ok) throw new Error(mobCheck.error);

        const ref = doc(collection(db, 'users', shopId, 'customers'));
        const { queuedOffline } = await commitOfflineSafe(setDoc(ref, {
          id: ref.id,
          name: nameCheck.value,
          mobile: mobCheck.value,
          currentBalance: 0.0
        }));
        modalHost.innerHTML = '';
        if (window.showAppToast) {
          window.showAppToast(queuedOffline ? 'Customer added offline · will sync.' : 'Customer added to Naya Potha.');
        }
      } catch (err) {
        const errEl = modalHost.querySelector('#c-form-err');
        errEl.innerHTML = '<div class="alert-err"></div>';
        errEl.firstElementChild.textContent = err.message || 'Could not add customer.';
        btn.disabled = false;
      }
    });
  }

  function showSettlementReceipt(cust, paidAmount, remaining) {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card modal-card view-enter">
          <div id="thermal-print-area" class="thermal-paper">
            <div style="text-align:center;font-weight:700;font-size:14px;">${esc(profile.shopName || 'POS Podda')}</div>
            <div style="text-align:center;font-size:11px;">CREDIT SETTLEMENT RECEIPT</div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div>Customer: ${esc(cust.name)}</div>
            <div>Mobile: ${esc(cust.mobile)}</div>
            <div>Date: ${new Date().toLocaleString()}</div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div style="display:flex;justify-content:space-between;font-weight:700;">
              <span>PAID NOW</span><span>LKR ${paidAmount.toLocaleString('en-US')}</span>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span>REMAINING BAL</span><span>LKR ${remaining.toLocaleString('en-US')}</span>
            </div>
            <div style="text-align:center;margin-top:10px;font-size:11px;">Thank you!</div>
          </div>
          <div class="field" style="margin-top:12px;">
            <label for="sr-phone">Customer Mobile (WhatsApp / SMS)</label>
            <input id="sr-phone" class="input" type="tel" maxlength="25" value="${esc(cust.mobile || '')}" placeholder="0771234567 or +61412345678">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" id="sr-wa" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">WhatsApp</button>
            <button type="button" id="sr-sms" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">SMS</button>
            <button type="button" id="sr-pdf" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">PDF Receipt</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" id="sr-print" class="btn btn-primary">Print Receipt</button>
            <button type="button" id="sr-close" class="btn btn-ghost">Done</button>
          </div>
        </div>
      </div>
    `;
    const getPhone = () => modalHost.querySelector('#sr-phone').value.trim();
    const text = formatSettlementText(profile, cust, paidAmount, remaining);
    modalHost.querySelector('#sr-wa').addEventListener('click', () => openWhatsApp(getPhone(), text));
    modalHost.querySelector('#sr-sms').addEventListener('click', () => openSms(getPhone(), text));
    modalHost.querySelector('#sr-pdf').addEventListener('click', () => sharePdf(buildSettlementDoc(profile, cust, paidAmount, remaining), `settlement-${Date.now().toString().slice(-5)}.pdf`, 'Credit Settlement Receipt', text));
    modalHost.querySelector('#sr-print').addEventListener('click', () => printDoc(buildSettlementDoc(profile, cust, paidAmount, remaining)));
    modalHost.querySelector('#sr-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
  }

  function openBalanceModal(cust, mode) {
    const isSettle = mode === 'settle';
    const curBal = Number(cust.currentBalance || 0);
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">${isSettle ? 'Settle Credit Payment' : 'Add Credit Entry'}</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">${esc(cust.name)} · Current Balance: <strong>LKR ${curBal.toLocaleString('en-US')}</strong></p>
          <div id="b-err"></div>
          <form id="b-form">
            <div class="field">
              <label for="b-amt">Amount (LKR)</label>
              <input id="b-amt" class="input" type="number" min="1" step="0.01" required value="${isSettle && curBal > 0 ? curBal : ''}">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="b-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="b-save" class="btn btn-primary">${isSettle ? 'Confirm Payment' : 'Add to Credit'}</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#b-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#b-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const amt = Number(modalHost.querySelector('#b-amt').value || 0);
      if (amt <= 0) return;
      const btn = modalHost.querySelector('#b-save');
      btn.disabled = true;
      try {
        let queuedOffline = false;
        if (isSettle) {
          const activeShift = await ensureActiveShift({ db, shopId, profile, modalHost: guardHost, reason: 'receiving a credit payment' });
          if (!activeShift) {
            btn.disabled = false;
            return;
          }
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', shopId, 'customers', cust.id), {
            currentBalance: increment(-amt)
          });
          batch.update(activeShift.ref, {
            cashInTotal: increment(amt),
            cashTransactions: arrayUnion({
              id: 'tx_' + Date.now(),
              type: 'IN',
              amount: amt,
              reason: `Credit settlement: ${cust.name}`,
              timestamp: Timestamp.now(),
              cashierName: profile.name || 'Owner'
            })
          });
          ({ queuedOffline } = await commitOfflineSafe(batch.commit()));
        } else {
          ({ queuedOffline } = await commitOfflineSafe(updateDoc(doc(db, 'users', shopId, 'customers', cust.id), {
            currentBalance: increment(amt)
          })));
        }
        if (window.showAppToast) {
          const base = isSettle ? 'Payment recorded!' : 'Credit entry added.';
          window.showAppToast(queuedOffline ? `${base} (Offline · will sync.)` : base);
        }
        if (isSettle) {
          showSettlementReceipt(cust, amt, Math.max(0, curBal - amt));
        } else {
          modalHost.innerHTML = '';
        }
      } catch (err) {
        const errEl = modalHost.querySelector('#b-err');
        errEl.innerHTML = '<div class="alert-err"></div>';
        errEl.firstElementChild.textContent = err.message || 'Update failed.';
        btn.disabled = false;
      }
    });
  }

  function renderList() {
    let totalDue = 0;
    customers.forEach((c) => { totalDue += Math.max(0, Number(c.currentBalance || 0)); });
    totalEl.textContent = `LKR ${totalDue.toLocaleString('en-US')}`;

    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      const bal = Number(c.currentBalance || 0);
      if (filter === 'owing' && bal <= 0) return false;
      if (filter === 'settled' && bal > 0) return false;
      if (!q) return true;
      return (c.name || '').toLowerCase().includes(q) || (c.mobile || '').toLowerCase().includes(q);
    });

    if (list.length === 0) {
      listEl.innerHTML = `
        <div class="app-card" style="padding:32px;text-align:center;">
          <img src="assets/3d/naya-book.png" alt="Naya Potha" style="width:72px;height:72px;object-fit:contain;margin-bottom:8px;">
          <div style="font-weight:700;margin-bottom:4px;">${customers.length === 0 ? 'No Credit Customers Yet' : 'No matching customers'}</div>
          <div style="font-size:13px;color:var(--text-muted);">Tap "+ Add Customer" to start your Digital Naya Potha.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = list.map((c) => {
      const bal = Number(c.currentBalance || 0);
      return `
        <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-weight:700;font-size:15px;">${esc(c.name)}</div>
            <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">${esc(c.mobile || 'No phone')}</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <span class="pill-badge ${bal > 0 ? 'pill-badge--warn' : 'pill-badge--ok'}">
              ${bal > 0 ? 'Due: LKR ' + bal.toLocaleString('en-US') : 'Settled'}
            </span>
            ${bal > 0 ? `
              <button type="button" class="btn btn-soft js-cred-wa" data-id="${esc(c.id)}" style="padding:6px 10px;font-size:11.5px;">WhatsApp</button>
              <button type="button" class="btn btn-soft js-cred-sms" data-id="${esc(c.id)}" style="padding:6px 10px;font-size:11.5px;">SMS</button>
              <button type="button" class="btn btn-soft js-cred-pdf" data-id="${esc(c.id)}" style="padding:6px 10px;font-size:11.5px;">PDF</button>
            ` : ''}
            <button type="button" class="btn btn-ghost js-cred-add" data-id="${esc(c.id)}" style="padding:7px 12px;font-size:12px;">+ Credit</button>
            <button type="button" class="btn btn-primary js-cred-settle" data-id="${esc(c.id)}" style="padding:7px 14px;font-size:12px;">Settle</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.js-cred-wa').forEach((b) => {
      b.addEventListener('click', () => {
        const cust = customers.find((x) => x.id === b.dataset.id);
        if (cust) openWhatsApp(cust.mobile, formatReminderText(profile, cust));
      });
    });
    listEl.querySelectorAll('.js-cred-sms').forEach((b) => {
      b.addEventListener('click', () => {
        const cust = customers.find((x) => x.id === b.dataset.id);
        if (cust) openSms(cust.mobile, formatReminderText(profile, cust));
      });
    });
    listEl.querySelectorAll('.js-cred-pdf').forEach((b) => {
      b.addEventListener('click', () => {
        const cust = customers.find((x) => x.id === b.dataset.id);
        if (cust) sharePdf(buildReminderDoc(profile, cust), `credit-${(cust.name || 'statement').replace(/\s+/g, '_')}.pdf`, 'Credit Payment Reminder', formatReminderText(profile, cust));
      });
    });
    listEl.querySelectorAll('.js-cred-add').forEach((b) => {
      b.addEventListener('click', () => {
        const cust = customers.find((x) => x.id === b.dataset.id);
        if (cust) openBalanceModal(cust, 'add');
      });
    });
    listEl.querySelectorAll('.js-cred-settle').forEach((b) => {
      b.addEventListener('click', () => {
        const cust = customers.find((x) => x.id === b.dataset.id);
        if (cust) openBalanceModal(cust, 'settle');
      });
    });
  }

  container.querySelector('#cred-add-btn').addEventListener('click', openAddCustomerModal);
  container.querySelector('#cred-search').addEventListener('input', (e) => { search = e.target.value; renderList(); });
  container.querySelectorAll('.sub-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      container.querySelectorAll('.sub-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      filter = tab.dataset.f;
      renderList();
    });
  });

  const unsub = onSnapshot(collection(db, 'users', shopId, 'customers'), (snap) => {
    customers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderList();
  });

  return () => unsub();
}
