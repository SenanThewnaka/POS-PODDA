import { getFirestoreModule, commitOfflineSafe, getDocsOfflineFirst } from './firebase.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toMs(v) {
  if (!v) return Date.now();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : Date.now();
}

function buildNewShiftData({ id, shopId, profile, activeStaff, openingFloat, Timestamp }) {
  return {
    id,
    shopId,
    cashierId: activeStaff ? activeStaff.id : profile.uid,
    cashierName: activeStaff ? activeStaff.name : (profile.name || 'Owner'),
    openedAt: Timestamp.now(),
    closedAt: null,
    isOpen: true,
    openingFloat: Number(openingFloat || 0),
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
  };
}

export async function ensureActiveShift({ db, shopId, profile, activeStaff = null, modalHost, reason = 'continuing' }) {
  const { collection, query, where, limit, doc, setDoc, updateDoc, Timestamp } = await getFirestoreModule();
  const snap = await getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'shifts'), where('isOpen', '==', true), limit(1)));

  if (snap.docs.length === 0) {
    return new Promise((resolve) => {
      modalHost.innerHTML = `
        <div class="modal-backdrop">
          <div class="app-card app-card--accent modal-card view-enter">
            <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Open Register Shift Required</h2>
            <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">Before ${esc(reason)}, please open your cash register shift.</p>
            <div id="sg-err"></div>
            <form id="sg-open-form">
              <div class="field">
                <label for="sg-float">Opening Cash Float (LKR)</label>
                <input id="sg-float" class="input" type="number" min="0" step="1" required value="0">
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <button type="button" id="sg-cancel" class="btn btn-ghost">Cancel</button>
                <button type="submit" id="sg-go" class="btn btn-primary">Open Shift &amp; Continue</button>
              </div>
            </form>
          </div>
        </div>
      `;
      modalHost.querySelector('#sg-cancel').addEventListener('click', () => {
        modalHost.innerHTML = '';
        resolve(null);
      });
      modalHost.querySelector('#sg-open-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = modalHost.querySelector('#sg-go');
        btn.disabled = true;
        btn.textContent = 'Opening...';
        try {
          const ref = doc(collection(db, 'shops', shopId, 'shifts'));
          const data = buildNewShiftData({
            id: ref.id,
            shopId,
            profile,
            activeStaff,
            openingFloat: modalHost.querySelector('#sg-float').value,
            Timestamp
          });
          const { queuedOffline } = await commitOfflineSafe(setDoc(ref, data));
          modalHost.innerHTML = '';
          if (window.showAppToast) {
            window.showAppToast(queuedOffline ? 'Register shift opened (offline — will sync).' : 'Register shift opened.');
          }
          resolve({ id: ref.id, ref, data });
        } catch (err) {
          const errEl = modalHost.querySelector('#sg-err');
          errEl.innerHTML = '<div class="alert-err"></div>';
          errEl.firstElementChild.textContent = err?.message || 'Could not open shift.';
          btn.disabled = false;
          btn.textContent = 'Open Shift & Continue';
        }
      });
    });
  }

  const existingDoc = snap.docs[0];
  const sh = existingDoc.data();
  const ageMs = Date.now() - toMs(sh.openedAt);
  if (ageMs <= 24 * 60 * 60 * 1000) {
    return { id: existingDoc.id, ref: existingDoc.ref, data: sh };
  }

  const hoursOpen = Math.floor(ageMs / 3600000);
  const expectedCash = Number(sh.openingFloat || 0) + Number(sh.cashSales || 0) + Number(sh.cashInTotal || 0) - Number(sh.cashOutTotal || 0);

  return new Promise((resolve) => {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Shift Open Over 24 Hours</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">
            Opened <strong>${hoursOpen}h ago</strong> · Expected Drawer Cash: <strong>LKR ${expectedCash.toLocaleString('en-US')}</strong>.
            Close the old shift and start a fresh one, or keep using it.
          </p>
          <div id="sg-24-err"></div>
          <form id="sg-24-form">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="sg-actual">Actual Cash (Old Shift)</label>
                <input id="sg-actual" class="input" type="number" min="0" step="1" required value="${expectedCash}">
              </div>
              <div class="field">
                <label for="sg-new-float">Opening Float (New Shift)</label>
                <input id="sg-new-float" class="input" type="number" min="0" step="1" required value="0">
              </div>
            </div>
            <button type="submit" id="sg-rollover" class="btn btn-primary" style="width:100%;margin-bottom:8px;">Close Old &amp; Open New Shift</button>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="sg-keep" class="btn btn-soft">Keep Using Current Shift</button>
              <button type="button" id="sg-24-cancel" class="btn btn-ghost">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#sg-24-cancel').addEventListener('click', () => {
      modalHost.innerHTML = '';
      resolve(null);
    });
    modalHost.querySelector('#sg-keep').addEventListener('click', () => {
      modalHost.innerHTML = '';
      resolve({ id: existingDoc.id, ref: existingDoc.ref, data: sh });
    });
    modalHost.querySelector('#sg-24-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = modalHost.querySelector('#sg-rollover');
      btn.disabled = true;
      btn.textContent = 'Closing & Opening...';
      try {
        const actualCash = Number(modalHost.querySelector('#sg-actual').value || 0);
        await commitOfflineSafe(updateDoc(existingDoc.ref, {
          isOpen: false,
          closedAt: Timestamp.now(),
          actualCash,
          expectedCash,
          variance: actualCash - expectedCash
        }));
        const newRef = doc(collection(db, 'shops', shopId, 'shifts'));
        const newData = buildNewShiftData({
          id: newRef.id,
          shopId,
          profile,
          activeStaff,
          openingFloat: modalHost.querySelector('#sg-new-float').value,
          Timestamp
        });
        const { queuedOffline } = await commitOfflineSafe(setDoc(newRef, newData));
        modalHost.innerHTML = '';
        if (window.showAppToast) {
          window.showAppToast(queuedOffline ? 'Old shift closed and new shift opened (offline — will sync).' : 'Old shift closed and new shift opened.');
        }
        resolve({ id: newRef.id, ref: newRef, data: newData });
      } catch (err) {
        const errEl = modalHost.querySelector('#sg-24-err');
        errEl.innerHTML = '<div class="alert-err"></div>';
        errEl.firstElementChild.textContent = err?.message || 'Could not rollover shift.';
        btn.disabled = false;
        btn.textContent = 'Close Old & Open New Shift';
      }
    });
  });
}
