import { getFirestoreModule, createSecondaryEmployeeAuth } from '../firebase.js';
import { confirmDialog } from '../ui_dialogs.js?v=20261224c';
import { esc, validateText, validatePin } from '../validation.js?v=20261224c';

const PERMISSION_PRESETS = {
  cashier: {
    CAN_CHECKOUT: true,
    CAN_GIVE_DISCOUNT: false,
    CAN_MANAGE_INVENTORY: true,
    CAN_ADD_PRODUCTS: false,
    CAN_DELETE_PRODUCTS: false,
    CAN_VIEW_COST_PRICE: false,
    CAN_MANAGE_GRN: false,
    CAN_MANAGE_SHIFTS: true,
    CAN_VIEW_SALES_REPORTS: false,
    CAN_VIEW_CREDIT: true,
    CAN_EDIT_CREDITORS: true,
    CAN_SETTLE_CREDIT: true,
    CAN_VIEW_EMPLOYEES: false,
    CAN_ADD_EMPLOYEES: false,
    CAN_EDIT_EMPLOYEES: false,
    CAN_DELETE_EMPLOYEES: false
  },
  manager: {
    CAN_CHECKOUT: true,
    CAN_GIVE_DISCOUNT: true,
    CAN_MANAGE_INVENTORY: true,
    CAN_ADD_PRODUCTS: true,
    CAN_DELETE_PRODUCTS: false,
    CAN_VIEW_COST_PRICE: true,
    CAN_MANAGE_GRN: true,
    CAN_MANAGE_SHIFTS: true,
    CAN_VIEW_SALES_REPORTS: true,
    CAN_VIEW_CREDIT: true,
    CAN_EDIT_CREDITORS: true,
    CAN_SETTLE_CREDIT: true,
    CAN_VIEW_EMPLOYEES: true,
    CAN_ADD_EMPLOYEES: false,
    CAN_EDIT_EMPLOYEES: false,
    CAN_DELETE_EMPLOYEES: false
  }
};

export async function renderStaff(container, { profile, openSwitchModal, onRefreshProfile }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, where, onSnapshot, doc, setDoc, updateDoc, deleteDoc, Timestamp } = await getFirestoreModule();
  const OWNER_PIN_KEY = `pospodda_owner_pin_${shopId}`;

  let employees = [];
  let pinStaff = [];
  let currentShopCode = String(profile.shopCode || '').toLowerCase();

  function getOwnerPin() {
    return localStorage.getItem(OWNER_PIN_KEY) || '0000';
  }

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Staff &amp; Employee Logins</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Create standalone Staff Logins (own phone/PC, Flutter-compatible) or Shared Counter PINs.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="stf-switch-btn" class="btn btn-ghost">Switch User / Lock</button>
          <button type="button" id="emp-add-btn" class="btn btn-primary">+ Create Employee Login</button>
        </div>
      </div>

      <div class="app-card app-card--accent" style="padding:18px 20px;margin-bottom:18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div>
          <div style="font-weight:700;font-size:15px;">Shop Code (Unique &amp; Read-Only)</div>
          <div style="font-size:12.5px;color:var(--text-muted);">Employees sign in on their own phone or PC using <strong>Staff Login</strong> with this Shop Code + Username + Password.</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <code id="shop-code-val" style="font-family:var(--font-mono);font-size:16px;font-weight:700;letter-spacing:1px;background:var(--bg-deep);border:1px solid var(--border-medium);padding:8px 14px;border-radius:10px;">${esc(currentShopCode || 'generating...')}</code>
          <button type="button" id="shop-code-copy" class="btn btn-soft">Copy Code</button>
        </div>
      </div>

      <h2 style="font-family:var(--font-display);font-size:17px;margin:0 0 10px;">Employee Accounts (Own Device · Web &amp; Mobile App)</h2>
      <div id="emp-list" style="display:grid;gap:10px;margin-bottom:24px;">
        <div class="app-card" style="padding:22px;"><div class="skeleton-pulse" style="width:45%;"></div></div>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <h2 style="font-family:var(--font-display);font-size:17px;margin:0;">Shared Counter PINs (Single Device)</h2>
        <button type="button" id="stf-add-btn" class="btn btn-soft">+ Add Counter PIN</button>
      </div>

      <div class="app-card" style="padding:16px 18px;margin-bottom:14px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
        <div>
          <div style="font-weight:700;font-size:14.5px;">Owner Unlock PIN</div>
          <div style="font-size:12px;color:var(--text-muted);">Required to switch back from Cashier/Manager PIN mode to Owner mode (default: <code style="font-family:var(--font-mono);">0000</code>).</div>
        </div>
        <form id="owner-pin-form" style="display:flex;gap:8px;align-items:center;">
          <input id="owner-pin-in" class="input" type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" minlength="4" autocomplete="off" value="${esc(getOwnerPin())}" style="width:120px;font-family:var(--font-mono);">
          <button type="submit" class="btn btn-soft">Save PIN</button>
        </form>
      </div>

      <div id="stf-list" style="display:grid;gap:10px;"></div>
    </div>
    <div id="stf-modal-host"></div>
  `;

  const empListEl = container.querySelector('#emp-list');
  const listEl = container.querySelector('#stf-list');
  const modalHost = container.querySelector('#stf-modal-host');

  function generateShopCode() {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    const arr = new Uint8Array(6);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
    else for (let i = 0; i < 6; i++) arr[i] = Math.floor(Math.random() * 256);
    return Array.from(arr, (b) => chars[b % chars.length]).join('');
  }

  if (!currentShopCode) {
    const generated = generateShopCode();
    updateDoc(doc(db, 'users', profile.uid), { shopCode: generated })
      .then(() => {
        currentShopCode = generated;
        const codeEl = container.querySelector('#shop-code-val');
        if (codeEl) codeEl.textContent = generated;
        if (onRefreshProfile) onRefreshProfile();
      })
      .catch(() => {});
  }

  container.querySelector('#shop-code-copy').addEventListener('click', async () => {
    if (!currentShopCode) return;
    try {
      await navigator.clipboard.writeText(currentShopCode);
      if (window.showAppToast) window.showAppToast(`Shop Code "${currentShopCode}" copied!`);
    } catch {
      if (window.showAppToast) window.showAppToast(`Shop Code: ${currentShopCode}`);
    }
  });

  container.querySelector('#owner-pin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const pinCheck = validatePin(container.querySelector('#owner-pin-in').value);
    if (!pinCheck.ok) {
      if (window.showAppToast) window.showAppToast(pinCheck.error, true);
      return;
    }
    localStorage.setItem(OWNER_PIN_KEY, pinCheck.value);
    if (window.showAppToast) window.showAppToast('Owner unlock PIN updated.');
  });

  container.querySelector('#stf-switch-btn').addEventListener('click', () => {
    if (typeof openSwitchModal === 'function') openSwitchModal();
  });

  function openCreateEmployeeModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Create Employee Login</h2>
          <p style="margin:0 0 14px;font-size:12.5px;color:var(--text-muted);">Works on both the Web App (Staff Login) and the POS Podda mobile app.</p>
          <div id="emp-err">${!currentShopCode ? '<div class="alert-err">Please save a Shop Code above first before creating employee logins.</div>' : ''}</div>
          <form id="emp-form">
            <div class="field">
              <label for="emp-name">Full Name</label>
              <input id="emp-name" class="input" type="text" required minlength="2" maxlength="100" placeholder="e.g. Kasun Perera">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="emp-user">Username</label>
                <input id="emp-user" class="input" type="text" required maxlength="50" placeholder="kasun" style="text-transform:lowercase;">
              </div>
              <div class="field">
                <label for="emp-role">Role Preset</label>
                <select id="emp-role" class="input">
                  <option value="cashier">Cashier (POS + Credit + Shifts)</option>
                  <option value="manager">Manager (+ Inventory + GRN + Reports)</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label for="emp-pass">Password (min 6 characters)</label>
              <input id="emp-pass" class="input" type="password" minlength="6" autocomplete="new-password" required placeholder="At least 6 characters">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="emp-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="emp-save" class="btn btn-primary" ${!currentShopCode ? 'disabled' : ''}>Create Login</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#emp-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#emp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentShopCode) return;
      const errEl = modalHost.querySelector('#emp-err');
      errEl.innerHTML = '';
      const btn = modalHost.querySelector('#emp-save');
      btn.disabled = true;
      btn.textContent = 'Creating...';
      try {
        const nameCheck = validateText(modalHost.querySelector('#emp-name').value, { label: 'Full name', required: true, min: 2, max: 100 });
        if (!nameCheck.ok) throw new Error(nameCheck.error);
        const name = nameCheck.value;
        const username = modalHost.querySelector('#emp-user').value.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
        const role = modalHost.querySelector('#emp-role').value;
        const pass = modalHost.querySelector('#emp-pass').value;
        if (!username) throw new Error('Enter a valid username.');
        if (pass.length < 6) throw new Error('Password must be at least 6 characters.');
        const syntheticEmail = `${username}@${currentShopCode}.sme`;
        const empUid = await createSecondaryEmployeeAuth(syntheticEmail, pass);
        await setDoc(doc(db, 'users', empUid), {
          uid: empUid,
          email: syntheticEmail,
          name,
          username,
          role,
          shopId,
          shopName: profile.shopName || 'POS Podda',
          shopCode: currentShopCode,
          permissions: PERMISSION_PRESETS[role] || PERMISSION_PRESETS.cashier,
          isActive: true,
          isDeleted: false
        });
        modalHost.innerHTML = '';
        if (window.showAppToast) window.showAppToast(`Employee "${name}" created! Login: ${username} / ${currentShopCode}`);
      } catch (err) {
        errEl.innerHTML = '<div class="alert-err"></div>';
        errEl.firstElementChild.textContent = (err?.message || 'Could not create employee.').replace(/Firebase:\s*/i, '');
        btn.disabled = false;
        btn.textContent = 'Create Login';
      }
    });
  }

  function openAddPinModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 14px;">Add Counter PIN</h2>
          <div id="stf-err"></div>
          <form id="stf-form">
            <div class="field">
              <label for="stf-name">Staff Name</label>
              <input id="stf-name" class="input" type="text" required minlength="2" maxlength="100" placeholder="e.g. Kasun Perera">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="stf-role">Role</label>
                <select id="stf-role" class="input">
                  <option value="cashier">Cashier (POS + Naya Potha + Shifts)</option>
                  <option value="manager">Manager (+ Inventory + GRN)</option>
                </select>
              </div>
              <div class="field">
                <label for="stf-pin">4-6 Digit PIN</label>
                <input id="stf-pin" class="input" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" required placeholder="1234">
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="stf-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="stf-save" class="btn btn-primary">Save PIN</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#stf-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#stf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = modalHost.querySelector('#stf-save');
      btn.disabled = true;
      try {
        const nameCheck = validateText(modalHost.querySelector('#stf-name').value, { label: 'Staff name', required: true, min: 2, max: 100 });
        if (!nameCheck.ok) throw new Error(nameCheck.error);
        const pinCheck = validatePin(modalHost.querySelector('#stf-pin').value);
        if (!pinCheck.ok) throw new Error(pinCheck.error);

        const ref = doc(collection(db, 'shops', shopId, 'roles'));
        await setDoc(ref, {
          id: ref.id,
          type: 'staff',
          name: nameCheck.value,
          role: modalHost.querySelector('#stf-role').value,
          pin: pinCheck.value,
          active: true,
          createdAt: Timestamp.now()
        });
        modalHost.innerHTML = '';
        if (window.showAppToast) window.showAppToast('Counter PIN added.');
      } catch (err) {
        const errEl = modalHost.querySelector('#stf-err');
        errEl.innerHTML = '<div class="alert-err"></div>';
        errEl.firstElementChild.textContent = err?.message || 'Could not save PIN.';
        btn.disabled = false;
      }
    });
  }

  function renderEmployees() {
    if (employees.length === 0) {
      empListEl.innerHTML = `
        <div class="app-card" style="padding:24px;text-align:center;">
          <div style="font-weight:700;margin-bottom:4px;">No Employee Logins Yet</div>
          <div style="font-size:13px;color:var(--text-muted);">Set a Shop Code above, then tap "+ Create Employee Login" so staff can sign in on their own devices.</div>
        </div>
      `;
      return;
    }

    empListEl.innerHTML = employees.map((e) => `
      <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:15px;">${esc(e.name)}</strong>
            <span class="pill-badge">${esc((e.role || 'cashier').toUpperCase())}</span>
            <span class="pill-badge ${e.isActive !== false ? 'pill-badge--ok' : 'pill-badge--err'}">${e.isActive !== false ? 'ACTIVE' : 'DISABLED'}</span>
          </div>
          <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);margin-top:3px;">
            Username: ${esc(e.username || (e.email || '').split('@')[0])} · Shop Code: ${esc(e.shopCode || currentShopCode)}
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-soft js-emp-toggle" data-id="${esc(e.id)}" style="padding:6px 12px;font-size:12px;">${e.isActive !== false ? 'Disable' : 'Enable'}</button>
        </div>
      </div>
    `).join('');

    empListEl.querySelectorAll('.js-emp-toggle').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = employees.find((x) => x.id === b.dataset.id);
        if (!item) return;
        await updateDoc(doc(db, 'users', item.id), { isActive: item.isActive === false });
      });
    });
  }

  function renderPinList() {
    if (pinStaff.length === 0) {
      listEl.innerHTML = '<div class="app-card" style="padding:18px;text-align:center;color:var(--text-muted);font-size:13px;">No shared counter PINs yet.</div>';
      return;
    }

    listEl.innerHTML = pinStaff.map((s) => `
      <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;">
            <strong style="font-size:15px;">${esc(s.name)}</strong>
            <span class="pill-badge">${esc((s.role || 'cashier').toUpperCase())}</span>
            <span class="pill-badge ${s.active !== false ? 'pill-badge--ok' : 'pill-badge--err'}">${s.active !== false ? 'ACTIVE' : 'DISABLED'}</span>
          </div>
          <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);margin-top:3px;">PIN: ••••</div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-soft js-stf-toggle" data-id="${esc(s.id)}" style="padding:6px 12px;font-size:12px;">${s.active !== false ? 'Disable' : 'Enable'}</button>
          <button type="button" class="btn btn-soft js-stf-del" data-id="${esc(s.id)}" style="padding:6px 12px;font-size:12px;color:#DC2626;">Remove</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('.js-stf-toggle').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = pinStaff.find((x) => x.id === b.dataset.id);
        if (!item) return;
        await updateDoc(doc(db, 'shops', shopId, 'roles', item.id), { active: item.active === false });
      });
    });

    listEl.querySelectorAll('.js-stf-del').forEach((b) => {
      b.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Remove Counter PIN?',
          message: 'This staff member will no longer be able to unlock the shared counter with this PIN.',
          confirmText: 'Remove',
          danger: true
        });
        if (!ok) return;
        await deleteDoc(doc(db, 'shops', shopId, 'roles', b.dataset.id));
      });
    });
  }

  container.querySelector('#emp-add-btn').addEventListener('click', openCreateEmployeeModal);
  container.querySelector('#stf-add-btn').addEventListener('click', openAddPinModal);

  const u1 = onSnapshot(query(collection(db, 'users'), where('shopId', '==', shopId)), (snap) => {
    employees = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.role !== 'owner' && d.isDeleted !== true);
    renderEmployees();
  });

  const u2 = onSnapshot(collection(db, 'shops', shopId, 'roles'), (snap) => {
    pinStaff = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.type === 'staff' || d.pin);
    renderPinList();
  });

  return () => { u1(); u2(); };
}
