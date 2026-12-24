import { getFirestoreModule } from '../firebase.js';
import { isServiceItem } from '../service_utils.js';
import { esc, validateText, validatePhone } from '../validation.js?v=20261224c';

function toDate(v) {
  if (!v) return new Date();
  if (typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

export async function renderGrn(container, { profile }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, where, orderBy, limit, onSnapshot, getDocs, doc, setDoc, writeBatch, increment, Timestamp } = await getFirestoreModule();

  let tab = 'grn';
  let grns = [];
  let suppliers = [];

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Suppliers &amp; Stock Receiving (GRN)</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Every Quick Buy &amp; GRN appears here—track supplier credit and record payments.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="grn-add-sup-btn" class="btn btn-ghost">+ Add Supplier</button>
          <button type="button" id="grn-new-btn" class="btn btn-primary">+ Receive Stock (GRN)</button>
        </div>
      </div>

      <div class="sub-tabs">
        <button type="button" class="sub-tab active" data-t="grn">GRN &amp; Quick Buy History</button>
        <button type="button" class="sub-tab" data-t="suppliers">Suppliers &amp; Payables</button>
      </div>

      <div id="grn-content" style="display:grid;gap:10px;">
        <div class="app-card" style="padding:22px;"><div class="skeleton-pulse" style="width:45%;"></div></div>
      </div>
    </div>
    <div id="grn-modal-host"></div>
  `;

  const contentEl = container.querySelector('#grn-content');
  const modalHost = container.querySelector('#grn-modal-host');

  function openAddSupplierModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 14px;">Add Supplier</h2>
          <div id="sup-err"></div>
          <form id="sup-form">
            <div class="field"><label for="s-name">Contact Name</label><input id="s-name" class="input" required minlength="2" maxlength="100" placeholder="e.g. Nimal Silva"></div>
            <div class="field"><label for="s-comp">Company Name</label><input id="s-comp" class="input" maxlength="100" placeholder="e.g. Lanka Distributors"></div>
            <div class="field"><label for="s-phone">Phone</label><input id="s-phone" class="input" type="tel" maxlength="25" placeholder="0771234567 or +61412345678"></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="sup-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="sup-save" class="btn btn-primary">Save Supplier</button>
            </div>
          </form>
        </div>
      </div>
    `;
    modalHost.querySelector('#sup-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#sup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = modalHost.querySelector('#sup-save');
      const errEl = modalHost.querySelector('#sup-err');
      errEl.innerHTML = '';
      saveBtn.disabled = true;
      try {
        const nameCheck = validateText(modalHost.querySelector('#s-name').value, { label: 'Contact name', required: true, min: 2, max: 100 });
        if (!nameCheck.ok) throw new Error(nameCheck.error);
        const compCheck = validateText(modalHost.querySelector('#s-comp').value, { label: 'Company name', required: false, max: 100 });
        if (!compCheck.ok) throw new Error(compCheck.error);
        const phoneCheck = validatePhone(modalHost.querySelector('#s-phone').value, { label: 'Phone number', required: false });
        if (!phoneCheck.ok) throw new Error(phoneCheck.error);

        const ref = doc(collection(db, 'shops', shopId, 'suppliers'));
        await setDoc(ref, {
          id: ref.id,
          name: nameCheck.value,
          companyName: compCheck.value || null,
          phone: phoneCheck.value || null,
          isActive: true,
          createdAt: Timestamp.now()
        });
        modalHost.innerHTML = '';
        if (window.showAppToast) window.showAppToast('Supplier added.');
      } catch (err) {
        errEl.innerHTML = `<div class="alert-err">${esc(err && err.message ? err.message : 'Could not add supplier.')}</div>`;
        saveBtn.disabled = false;
      }
    });
  }

  function openPaySupplierModal({ supplierId, supplierName, unpaidGrns, totalOwed }) {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Pay Supplier</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">${esc(supplierName)} · Balance Due: <strong>LKR ${totalOwed.toLocaleString('en-US')}</strong></p>
          <form id="sp-form">
            <div class="field">
              <label for="sp-amt">Amount Paying Now (LKR)</label>
              <input id="sp-amt" class="input" type="number" min="1" max="${totalOwed}" step="0.01" required value="${totalOwed}">
            </div>
            <div class="field">
              <label for="sp-note">Reference / Note (Optional)</label>
              <input id="sp-note" class="input" placeholder="e.g. Paid cash to lorry driver">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
              <button type="button" id="sp-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="sp-save" class="btn btn-primary">Record Payment</button>
            </div>
          </form>
        </div>
      </div>
    `;

    modalHost.querySelector('#sp-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#sp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      modalHost.querySelector('#sp-save').disabled = true;
      let remainingPay = Math.max(0, Number(modalHost.querySelector('#sp-amt').value || 0));
      const note = modalHost.querySelector('#sp-note').value.trim();
      const batch = writeBatch(db);

      const sortedUnpaid = [...unpaidGrns].sort((a, b) => toDate(a.receivedAt) - toDate(b.receivedAt));
      for (const g of sortedUnpaid) {
        if (remainingPay <= 0) break;
        const total = Number(g.totalCost || 0);
        const already = Number(g.amountPaid ?? 0);
        const due = Math.max(0, total - already);
        if (due <= 0) continue;
        const apply = Math.min(due, remainingPay);
        const nextPaid = Number((already + apply).toFixed(2));
        remainingPay = Number((remainingPay - apply).toFixed(2));
        batch.update(doc(db, 'shops', shopId, 'grn', g.id), {
          amountPaid: nextPaid,
          paymentStatus: nextPaid >= total - 0.01 ? 'PAID' : 'PARTIAL'
        });
      }

      const payRef = doc(collection(db, 'shops', shopId, 'supplier_payments'));
      batch.set(payRef, {
        id: payRef.id,
        shopId,
        supplierId: supplierId || null,
        supplierName,
        amount: Number(modalHost.querySelector('#sp-amt').value || 0),
        notes: note || null,
        paidAt: Timestamp.now(),
        paidById: profile.uid,
        paidByName: profile.name || 'Owner'
      });

      await batch.commit();
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast('Supplier payment recorded!');
    });
  }

  async function openNewGrnModal() {
    const prodSnap = await getDocs(query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true)));
    const allProds = prodSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !isServiceItem(p));
    if (allProds.length === 0) {
      if (window.showAppToast) window.showAppToast('Add at least one physical product in Inventory first.', true);
      return;
    }

    function getPackChoices(prod) {
      const unit = prod.baseUnit || (prod.stockType === 'weight' ? 'kg' : 'pcs');
      return [...(prod.buyingOptions || []), { name: `Loose (1 ${unit})`, quantityInBaseUnit: 1 }];
    }

    const firstPacks = getPackChoices(allProds[0]);
    const rows = [{
      productId: allProds[0].id,
      packMult: firstPacks[0].quantityInBaseUnit,
      packsQty: 1,
      rowTotalCost: Number(allProds[0].costPrice || 0) * firstPacks[0].quantityInBaseUnit,
      sell: Number(allProds[0].sellingPrice || 0)
    }];

    const supOpts = '<option value="">Walk-in / Direct Supplier</option>' +
      suppliers.map((s) => `<option value="${esc(s.id)}">${esc(s.companyName || s.name)}</option>`).join('');

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:600px;">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 14px;">Receive Stock (New GRN)</h2>
          <form id="grn-form">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field"><label for="g-sup">Supplier</label><select id="g-sup" class="input">${supOpts}</select></div>
              <div class="field"><label for="g-inv">Supplier Invoice #</label><input id="g-inv" class="input" placeholder="Optional"></div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="g-pay-status">Payment Status</label>
                <select id="g-pay-status" class="input">
                  <option value="PAID">Paid Cash</option>
                  <option value="CREDIT">Credit (Pay Later)</option>
                  <option value="PARTIAL">Partial Payment</option>
                </select>
              </div>
              <div id="g-paid-wrap" class="field" style="display:none;">
                <label for="g-paid-amt">Amount Paid Now (LKR)</label>
                <input id="g-paid-amt" class="input" type="number" min="0" step="0.01" value="0">
              </div>
            </div>

            <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);margin:4px 0 8px;">ITEMS RECEIVED (AUTO-CONVERTS PACKS TO BASE STOCK)</div>
            <div id="grn-rows" style="display:grid;gap:10px;max-height:220px;overflow-y:auto;margin-bottom:12px;"></div>

            <button type="button" id="grn-add-row" class="btn btn-ghost" style="width:100%;margin-bottom:14px;">+ Add Another Item</button>

            <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-radius:12px;background:var(--bg-deep);margin-bottom:14px;">
              <span style="font-weight:700;">Total GRN Cost</span>
              <strong id="grn-total-val" style="font-family:var(--font-display);font-size:18px;color:var(--brand-cerulean);">LKR 0</strong>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="grn-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="grn-save" class="btn btn-primary">Save GRN &amp; Update Stock</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const payStatSel = modalHost.querySelector('#g-pay-status');
    const paidWrap = modalHost.querySelector('#g-paid-wrap');
    payStatSel.addEventListener('change', () => {
      paidWrap.style.display = payStatSel.value === 'PARTIAL' ? 'flex' : 'none';
    });

    const rowsBox = modalHost.querySelector('#grn-rows');
    function updateSum() {
      const sum = rows.reduce((a, x) => a + Number(x.rowTotalCost || 0), 0);
      modalHost.querySelector('#grn-total-val').textContent = `LKR ${sum.toLocaleString('en-US')}`;
    }

    function renderRows() {
      rowsBox.innerHTML = rows.map((r, i) => {
        const prod = allProds.find((x) => x.id === r.productId) || allProds[0];
        const unit = prod.baseUnit || (prod.stockType === 'weight' ? 'kg' : 'pcs');
        const packs = getPackChoices(prod);
        const addedBase = Number((r.packsQty * r.packMult).toFixed(3));
        const unitCost = addedBase > 0 ? (r.rowTotalCost / addedBase).toFixed(2) : '0.00';

        return `
          <div style="padding:10px;border-radius:12px;background:var(--bg-deep);display:grid;gap:8px;">
            <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;">
              <select class="input js-r-prod" data-i="${i}">
                ${allProds.map((p) => `<option value="${esc(p.id)}" ${p.id === r.productId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
              </select>
              <select class="input js-r-pack" data-i="${i}">
                ${packs.map((pk) => `<option value="${pk.quantityInBaseUnit}" ${pk.quantityInBaseUnit === r.packMult ? 'selected' : ''}>${esc(pk.name)}</option>`).join('')}
              </select>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
              <div class="field" style="margin:0;"><label style="font-size:11px;">Packs Qty</label><input class="input js-r-qty" data-i="${i}" type="number" min="0.01" step="0.01" value="${r.packsQty}"></div>
              <div class="field" style="margin:0;"><label style="font-size:11px;">Total Cost (LKR)</label><input class="input js-r-cost" data-i="${i}" type="number" min="0" step="0.01" value="${r.rowTotalCost}"></div>
              <div class="field" style="margin:0;"><label style="font-size:11px;">Sell / ${esc(unit)}</label><input class="input js-r-sell" data-i="${i}" type="number" min="0" step="0.01" value="${r.sell}"></div>
            </div>
            <div class="js-r-hint" data-i="${i}" style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);">
              Adds +${addedBase} ${esc(unit)} · Unit Cost: LKR ${unitCost} / ${esc(unit)}
            </div>
          </div>
        `;
      }).join('');

      updateSum();

      rowsBox.querySelectorAll('.js-r-prod').forEach((el) => {
        el.addEventListener('change', () => {
          const i = Number(el.dataset.i);
          const p = allProds.find((x) => x.id === el.value);
          if (p) {
            const pks = getPackChoices(p);
            rows[i].productId = p.id;
            rows[i].packMult = pks[0].quantityInBaseUnit;
            rows[i].rowTotalCost = Number(p.costPrice || 0) * pks[0].quantityInBaseUnit * rows[i].packsQty;
            rows[i].sell = Number(p.sellingPrice || 0);
            renderRows();
          }
        });
      });

      rowsBox.querySelectorAll('.js-r-pack').forEach((el) => {
        el.addEventListener('change', () => {
          const i = Number(el.dataset.i);
          rows[i].packMult = Number(el.value || 1);
          renderRows();
        });
      });

      function refreshHint(i) {
        const r = rows[i];
        const prod = allProds.find((x) => x.id === r.productId);
        const unit = prod?.baseUnit || (prod?.stockType === 'weight' ? 'kg' : 'pcs');
        const addedBase = Number((r.packsQty * r.packMult).toFixed(3));
        const unitCost = addedBase > 0 ? (r.rowTotalCost / addedBase).toFixed(2) : '0.00';
        const hint = rowsBox.querySelector(`.js-r-hint[data-i="${i}"]`);
        if (hint) hint.textContent = `Adds +${addedBase} ${unit} · Unit Cost: LKR ${unitCost} / ${unit}`;
        updateSum();
      }

      rowsBox.querySelectorAll('.js-r-qty').forEach((el) => el.addEventListener('input', () => {
        const i = Number(el.dataset.i);
        rows[i].packsQty = Math.max(0.01, Number(el.value || 1));
        refreshHint(i);
      }));
      rowsBox.querySelectorAll('.js-r-cost').forEach((el) => el.addEventListener('input', () => {
        const i = Number(el.dataset.i);
        rows[i].rowTotalCost = Math.max(0, Number(el.value || 0));
        refreshHint(i);
      }));
      rowsBox.querySelectorAll('.js-r-sell').forEach((el) => el.addEventListener('input', () => {
        rows[Number(el.dataset.i)].sell = Math.max(0, Number(el.value || 0));
      }));
    }

    renderRows();
    modalHost.querySelector('#grn-add-row').addEventListener('click', () => {
      const p0 = allProds[0];
      const pk0 = getPackChoices(p0)[0];
      rows.push({ productId: p0.id, packMult: pk0.quantityInBaseUnit, packsQty: 1, rowTotalCost: Number(p0.costPrice || 0) * pk0.quantityInBaseUnit, sell: Number(p0.sellingPrice || 0) });
      renderRows();
    });
    modalHost.querySelector('#grn-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#grn-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      modalHost.querySelector('#grn-save').disabled = true;
      const supId = modalHost.querySelector('#g-sup').value;
      const sup = suppliers.find((s) => s.id === supId);
      const inv = modalHost.querySelector('#g-inv').value.trim();

      const grnItems = rows.map((r) => {
        const p = allProds.find((x) => x.id === r.productId);
        const baseQty = Number((r.packsQty * r.packMult).toFixed(3));
        const unitCost = baseQty > 0 ? Number((r.rowTotalCost / baseQty).toFixed(2)) : 0;
        return {
          productId: r.productId,
          productName: p ? p.name : 'Item',
          quantity: baseQty,
          unitCostPrice: unitCost,
          sellingPrice: r.sell,
          subTotal: r.rowTotalCost
        };
      });

      const total = grnItems.reduce((a, x) => a + x.subTotal, 0);
      const pStat = payStatSel.value;
      const amtPaid = pStat === 'PAID' ? total : (pStat === 'CREDIT' ? 0 : Math.min(total, Number(modalHost.querySelector('#g-paid-amt').value || 0)));
      const finalStat = amtPaid >= total - 0.01 ? 'PAID' : (amtPaid > 0 ? 'PARTIAL' : 'CREDIT');

      const batch = writeBatch(db);
      const grnRef = doc(collection(db, 'shops', shopId, 'grn'));
      batch.set(grnRef, {
        id: grnRef.id,
        shopId,
        grnNumber: 'GRN-' + Date.now().toString().slice(-6),
        supplierId: supId || null,
        supplierName: sup ? (sup.companyName || sup.name) : 'Direct',
        invoiceNumber: inv || null,
        receivedAt: Timestamp.now(),
        items: grnItems,
        totalCost: total,
        paymentStatus: finalStat,
        amountPaid: amtPaid,
        receivedById: profile.uid,
        receivedByName: profile.name || 'Owner'
      });

      const stockDelta = new Map();
      const latestPrices = new Map();
      grnItems.forEach((it) => {
        stockDelta.set(it.productId, (stockDelta.get(it.productId) || 0) + it.quantity);
        latestPrices.set(it.productId, { costPrice: it.unitCostPrice, sellingPrice: it.sellingPrice });
      });

      stockDelta.forEach((qty, pid) => {
        const lp = latestPrices.get(pid);
        batch.update(doc(db, 'users', shopId, 'products', pid), {
          currentStock: increment(qty),
          costPrice: lp.costPrice,
          sellingPrice: lp.sellingPrice
        });
      });

      await batch.commit();
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast('GRN saved and stock updated!');
    });
  }

  function render() {
    if (tab === 'suppliers') {
      if (suppliers.length === 0) {
        contentEl.innerHTML = '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">No suppliers added yet. Click "+ Add Supplier" above or add one directly inside Quick Buy.</div>';
        return;
      }
      contentEl.innerHTML = suppliers.map((s) => {
        const supGrns = grns.filter((g) => g.supplierId === s.id);
        const unpaid = supGrns.filter((g) => Number(g.totalCost || 0) - Number(g.amountPaid ?? g.totalCost ?? 0) > 0.01);
        const owed = unpaid.reduce((sum, g) => sum + Math.max(0, Number(g.totalCost || 0) - Number(g.amountPaid ?? g.totalCost ?? 0)), 0);

        return `
          <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <div style="font-weight:700;font-size:15px;">${esc(s.companyName || s.name)}</div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">${esc(s.name)} · ${esc(s.phone || 'No phone')} · ${supGrns.length} deliveries</div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="pill-badge ${owed > 0 ? 'pill-badge--warn' : 'pill-badge--ok'}">
                ${owed > 0 ? `Owed: LKR ${owed.toLocaleString('en-US')}` : 'Settled'}
              </span>
              ${owed > 0 ? `<button type="button" class="btn btn-primary js-pay-sup" data-id="${esc(s.id)}" style="padding:7px 14px;font-size:12px;">Pay Supplier</button>` : ''}
            </div>
          </div>
        `;
      }).join('');

      contentEl.querySelectorAll('.js-pay-sup').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = suppliers.find((x) => x.id === btn.dataset.id);
          if (!s) return;
          const unpaid = grns.filter((g) => g.supplierId === s.id && Number(g.totalCost || 0) - Number(g.amountPaid ?? g.totalCost ?? 0) > 0.01);
          const owed = unpaid.reduce((sum, g) => sum + Math.max(0, Number(g.totalCost || 0) - Number(g.amountPaid ?? g.totalCost ?? 0)), 0);
          openPaySupplierModal({ supplierId: s.id, supplierName: s.companyName || s.name, unpaidGrns: unpaid, totalOwed: owed });
        });
      });
      return;
    }

    if (grns.length === 0) {
      contentEl.innerHTML = `
        <div class="app-card" style="padding:32px;text-align:center;">
          <img src="assets/3d/barcode-box.png" alt="GRN" style="width:74px;height:74px;object-fit:contain;margin-bottom:8px;">
          <div style="font-weight:700;margin-bottom:4px;">No Stock Deliveries (GRN) Yet</div>
          <div style="font-size:13px;color:var(--text-muted);">Use Quick Buy on any item or tap "+ Receive Stock (GRN)" above.</div>
        </div>
      `;
      return;
    }

    contentEl.innerHTML = grns.map((g) => {
      const total = Number(g.totalCost || 0);
      const paid = Number(g.amountPaid ?? total);
      const due = Math.max(0, total - paid);
      const status = due <= 0.01 ? 'PAID' : (paid > 0 ? 'PARTIAL' : 'CREDIT');
      const badgeCls = status === 'PAID' ? 'pill-badge--ok' : (status === 'CREDIT' ? 'pill-badge--err' : 'pill-badge--warn');

      return `
        <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:14.5px;font-family:var(--font-mono);">${esc(g.grnNumber)} · ${esc(g.supplierName || 'Direct')}</strong>
              <span class="pill-badge ${badgeCls}">${status}${due > 0.01 ? ` · Due LKR ${due.toLocaleString('en-US')}` : ''}</span>
            </div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">${(g.items || []).map((i) => `${esc(i.productName)} (${i.quantity})`).join(', ')} · ${toDate(g.receivedAt).toLocaleDateString()}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);">LKR ${total.toLocaleString('en-US')}</strong>
            ${due > 0.01 ? `<button type="button" class="btn btn-primary js-pay-grn" data-id="${esc(g.id)}" style="padding:6px 12px;font-size:12px;">Pay Due</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    contentEl.querySelectorAll('.js-pay-grn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = grns.find((x) => x.id === btn.dataset.id);
        if (!g) return;
        const due = Math.max(0, Number(g.totalCost || 0) - Number(g.amountPaid ?? g.totalCost ?? 0));
        openPaySupplierModal({ supplierId: g.supplierId || null, supplierName: g.supplierName || 'Direct', unpaidGrns: [g], totalOwed: due });
      });
    });
  }

  container.querySelector('#grn-add-sup-btn').addEventListener('click', openAddSupplierModal);
  container.querySelector('#grn-new-btn').addEventListener('click', openNewGrnModal);
  container.querySelectorAll('.sub-tab').forEach((b) => {
    b.addEventListener('click', () => {
      container.querySelectorAll('.sub-tab').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      tab = b.dataset.t;
      render();
    });
  });

  const u1 = onSnapshot(query(collection(db, 'shops', shopId, 'grn'), orderBy('receivedAt', 'desc'), limit(50)), (snap) => {
    grns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });
  const u2 = onSnapshot(collection(db, 'shops', shopId, 'suppliers'), (snap) => {
    suppliers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  });

  return () => { u1(); u2(); };
}
