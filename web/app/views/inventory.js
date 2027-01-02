import { getFirestoreModule } from '../firebase.js';
import { isServiceItem, calcServiceCapacity, calcWeightedAverageCost } from '../service_utils.js';
import { exportCsv } from '../sharing.js?v=20261224c';
import { generateEan13, renderBarcodeSvg, printBarcodeLabel } from '../barcode_utils.js?v=20261224c';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const PACK_PRESETS = {
  unit: [
    { name: 'Pack of 12', quantityInBaseUnit: 12 },
    { name: 'Carton of 24', quantityInBaseUnit: 24 },
    { name: 'Ream (500 sheets)', quantityInBaseUnit: 500 }
  ],
  weight: [
    { name: '50 kg Sack', quantityInBaseUnit: 50 },
    { name: '25 kg Bag', quantityInBaseUnit: 25 },
    { name: '10 kg Bag', quantityInBaseUnit: 10 },
    { name: '5 L Can', quantityInBaseUnit: 5 }
  ]
};

const SL_STAPLES = [
  { name: 'Samba Rice (1kg)', barcode: 'SL-RICE-SAMBA', stockType: 'weight', baseUnit: 'kg', sellingPrice: 245, costPrice: 215, currentStock: 50, buyingOptions: [{ name: '50 kg Sack', quantityInBaseUnit: 50 }, { name: '25 kg Bag', quantityInBaseUnit: 25 }] },
  { name: 'Red Kekulu Rice (1kg)', barcode: 'SL-RICE-KEKULU', stockType: 'weight', baseUnit: 'kg', sellingPrice: 220, costPrice: 192, currentStock: 50, buyingOptions: [{ name: '50 kg Sack', quantityInBaseUnit: 50 }, { name: '25 kg Bag', quantityInBaseUnit: 25 }] },
  { name: 'Potatoes (1kg)', barcode: 'SL-VEG-POTATO', stockType: 'weight', baseUnit: 'kg', sellingPrice: 340, costPrice: 280, currentStock: 25, buyingOptions: [{ name: '25 kg Bag', quantityInBaseUnit: 25 }] },
  { name: 'Big Onions (1kg)', barcode: 'SL-VEG-ONION', stockType: 'weight', baseUnit: 'kg', sellingPrice: 380, costPrice: 320, currentStock: 25, buyingOptions: [{ name: '25 kg Bag', quantityInBaseUnit: 25 }] },
  { name: 'White Sugar (1kg)', barcode: 'SL-SUGAR-WHITE', stockType: 'weight', baseUnit: 'kg', sellingPrice: 290, costPrice: 255, currentStock: 50, buyingOptions: [{ name: '50 kg Sack', quantityInBaseUnit: 50 }] },
  { name: 'Mysore Dhal (1kg)', barcode: 'SL-DHAL-MYSORE', stockType: 'weight', baseUnit: 'kg', sellingPrice: 360, costPrice: 310, currentStock: 25, buyingOptions: [{ name: '25 kg Bag', quantityInBaseUnit: 25 }] },
  { name: 'Coconut Oil (1L)', barcode: 'SL-OIL-COCO', stockType: 'weight', baseUnit: 'L', sellingPrice: 780, costPrice: 660, currentStock: 10, buyingOptions: [{ name: '5 L Can', quantityInBaseUnit: 5 }] },
  { name: 'A4 Paper 80gsm (Sheet)', barcode: 'SL-A4-SHEET', stockType: 'unit', baseUnit: 'pcs', sellingPrice: 10, costPrice: 4.5, currentStock: 500, buyingOptions: [{ name: 'Ream (500 sheets)', quantityInBaseUnit: 500 }] },
  { name: 'Anchor Milk Powder 400g', barcode: '4791002', stockType: 'unit', baseUnit: 'pcs', sellingPrice: 1080, costPrice: 970, currentStock: 12, buyingOptions: [{ name: 'Carton of 24', quantityInBaseUnit: 24 }] },
  { name: 'Sunlight Soap 115g', barcode: '4792014', stockType: 'unit', baseUnit: 'pcs', sellingPrice: 160, costPrice: 138, currentStock: 24, buyingOptions: [{ name: 'Pack of 12', quantityInBaseUnit: 12 }] }
];

export async function renderInventory(container, { profile, initialFilter = 'all', openAction = null, activeStaff = null }) {
  const shopId = profile.shopId || profile.uid;
  const isCashier = !!(activeStaff && activeStaff.role === 'cashier') || (profile.role && profile.role !== 'owner' && !(profile.permissions && profile.permissions.CAN_VIEW_COST_PRICE));
  const { db, collection, query, where, getDocs, onSnapshot, doc, setDoc, updateDoc, writeBatch, increment, Timestamp } = await getFirestoreModule();

  let products = [];
  let filter = '';
  let typeFilter = initialFilter; // 'all' | 'unit' | 'weight' | 'service'
  let invScanStream = null;
  let invScanRaf = null;

  function stopInvScanner() {
    if (invScanRaf) { cancelAnimationFrame(invScanRaf); invScanRaf = null; }
    if (invScanStream) { invScanStream.getTracks().forEach((t) => t.stop()); invScanStream = null; }
  }

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Inventory &amp; Services</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Manage piece items, measured goods (kg/L), wholesale packs, and services.</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" id="inv-export-btn" class="btn btn-soft">Export CSV</button>
          <button type="button" id="inv-staples-btn" class="btn btn-ghost">Quick Add SL Staples</button>
          <button type="button" id="inv-service-btn" class="btn btn-ghost" style="border-color:var(--brand-cerulean);color:var(--brand-cerulean);">+ Add Service</button>
          <button type="button" id="inv-new-btn" class="btn btn-primary">+ Add Product</button>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:16px;">
        <div class="sub-tabs" style="margin:0;">
          <button type="button" class="sub-tab ${typeFilter === 'all' ? 'active' : ''} js-tf" data-tf="all">All</button>
          <button type="button" class="sub-tab ${typeFilter === 'unit' ? 'active' : ''} js-tf" data-tf="unit">Products</button>
          <button type="button" class="sub-tab ${typeFilter === 'weight' ? 'active' : ''} js-tf" data-tf="weight">Measured (kg/L)</button>
          <button type="button" class="sub-tab ${typeFilter === 'service' ? 'active' : ''} js-tf" data-tf="service">Services</button>
        </div>
        <input id="inv-search" class="input" type="search" placeholder="Search name or barcode..." style="max-width:300px;">
      </div>

      <div id="inv-list" style="display:grid;gap:10px;">
        <div class="app-card" style="padding:22px;"><div class="skeleton-pulse" style="width:55%;"></div></div>
      </div>
    </div>
    <div id="inv-modal-host"></div>
  `;

  const listEl = container.querySelector('#inv-list');
  const modalHost = container.querySelector('#inv-modal-host');

  function openProductModal(existing = null) {
    const isEdit = Boolean(existing);
    let stockType = existing?.stockType === 'weight' ? 'weight' : 'unit';
    let baseUnit = existing?.baseUnit || (stockType === 'weight' ? 'kg' : 'pcs');
    const existingOpts = existing?.buyingOptions || [];

    function draw() {
      const presets = PACK_PRESETS[stockType];
      modalHost.innerHTML = `
        <div class="modal-backdrop">
          <div class="app-card app-card--accent modal-card view-enter" style="max-width:500px;">
            <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 12px;">${isEdit ? 'Edit Product' : 'Add Physical Product'}</h2>
            <div class="sub-tabs" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:14px;">
              <button type="button" class="sub-tab ${stockType === 'unit' ? 'active' : ''} js-st" data-st="unit">Piece / Packet</button>
              <button type="button" class="sub-tab ${stockType === 'weight' ? 'active' : ''} js-st" data-st="weight">Measured (kg / L)</button>
            </div>
            <div id="inv-form-err"></div>
            <form id="inv-form">
              <div class="field">
                <label for="p-name">Product Name</label>
                <input id="p-name" class="input" type="text" required value="${esc(existing?.name || '')}" placeholder="${stockType === 'weight' ? 'e.g. Samba Rice (1kg)' : 'e.g. A4 Paper 80gsm (Sheet)'}">
              </div>
              <div style="display:grid;grid-template-columns:${stockType === 'weight' ? '1fr 1fr' : '1fr'};gap:10px;">
                <div class="field">
                  <label for="p-barcode">Barcode / SKU (Scan, Type, or Generate)</label>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input id="p-barcode" class="input" type="text" value="${esc(existing?.barcode || '')}" placeholder="Scan or enter barcode" style="flex:1;min-width:0;">
                    <button type="button" id="p-bc-scan" class="btn btn-soft" style="padding:10px 11px;font-size:12px;white-space:nowrap;">Scan</button>
                    <button type="button" id="p-bc-gen" class="btn btn-soft" style="padding:10px 11px;font-size:12px;white-space:nowrap;">Generate</button>
                  </div>
                </div>
                ${stockType === 'weight' ? `
                  <div class="field">
                    <label for="p-unit">Measure Unit</label>
                    <select id="p-unit" class="input">
                      <option value="kg" ${baseUnit === 'kg' ? 'selected' : ''}>Kilogram (kg)</option>
                      <option value="L" ${baseUnit === 'L' ? 'selected' : ''}>Litre (L)</option>
                    </select>
                  </div>
                ` : ''}
              </div>
              <div id="p-bc-cam-wrap" style="display:none;background:var(--bg-deep);border:1px solid var(--border-medium);border-radius:12px;padding:10px;margin-bottom:12px;text-align:center;">
                <div id="p-bc-cam-status" style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Starting camera...</div>
                <video id="p-bc-video" playsinline muted style="width:100%;max-height:190px;border-radius:8px;background:#0F172A;object-fit:cover;"></video>
                <button type="button" id="p-bc-cam-stop" class="btn btn-ghost" style="margin-top:8px;padding:6px 12px;font-size:12px;">Stop Camera</button>
              </div>
              <div id="p-bc-preview-wrap" style="display:none;background:var(--bg-deep);border:1px dashed var(--border-medium);border-radius:12px;padding:10px;margin-bottom:12px;text-align:center;">
                <div id="p-bc-svg"></div>
                <button type="button" id="p-bc-print" class="btn btn-soft" style="margin-top:8px;padding:6px 12px;font-size:12px;">Print Barcode Label</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="field">
                  <label for="p-price">Selling Price (LKR / ${esc(baseUnit)})</label>
                  <input id="p-price" class="input" type="number" min="0" step="0.01" required value="${existing?.sellingPrice ?? ''}">
                </div>
                <div class="field">
                  <label for="p-cost">Cost Price (LKR / ${esc(baseUnit)})</label>
                  <input id="p-cost" class="input" type="number" min="0" step="0.01" value="${existing?.costPrice ?? 0}">
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="field">
                  <label for="p-stock">Current Stock (${esc(baseUnit)})</label>
                  <input id="p-stock" class="input" type="number" min="0" step="0.001" required value="${existing?.currentStock ?? 10}">
                </div>
                <div class="field">
                  <label for="p-low">Low Stock Alert (${esc(baseUnit)})</label>
                  <input id="p-low" class="input" type="number" min="0" step="0.1" value="${existing?.lowStockThreshold ?? 5}">
                </div>
              </div>
              <div class="field">
                <label for="p-expiry">Expiry Date (Optional — for Smart AI Alerts)</label>
                <input id="p-expiry" class="input" type="date" value="${existing?.expiryDate ? new Date(typeof existing.expiryDate.toDate === 'function' ? existing.expiryDate.toDate() : existing.expiryDate).toISOString().slice(0, 10) : ''}">
              </div>
              <div class="field">
                <label>Wholesale Buying Packs (for 1-tap Restock &amp; GRN)</label>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;">
                  ${presets.map((pr, idx) => {
                    const checked = existingOpts.some((o) => o.name === pr.name);
                    return `
                      <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:var(--bg-deep);border:1px solid var(--border-subtle);font-size:12px;cursor:pointer;">
                        <input type="checkbox" class="js-pack-chk" data-idx="${idx}" ${checked ? 'checked' : ''}>
                        <span>${esc(pr.name)}</span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
                <button type="button" id="inv-cancel" class="btn btn-ghost">Cancel</button>
                <button type="submit" id="inv-save" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Add Product'}</button>
              </div>
              ${isEdit ? `
                <button type="button" id="inv-convert-srv" class="btn btn-ghost" style="width:100%;margin-top:10px;font-size:12.5px;">
                  Convert to Service (No Stock Needed)
                </button>
              ` : ''}
            </form>
          </div>
        </div>
      `;

      modalHost.querySelectorAll('.js-st').forEach((b) => {
        b.addEventListener('click', () => {
          stopInvScanner();
          stockType = b.dataset.st;
          baseUnit = stockType === 'weight' ? 'kg' : 'pcs';
          draw();
        });
      });

      const bcIn = modalHost.querySelector('#p-barcode');
      const bcPreviewWrap = modalHost.querySelector('#p-bc-preview-wrap');
      const bcSvgEl = modalHost.querySelector('#p-bc-svg');
      const camWrap = modalHost.querySelector('#p-bc-cam-wrap');
      const camStatus = modalHost.querySelector('#p-bc-cam-status');
      const camVideo = modalHost.querySelector('#p-bc-video');

      function syncBarcodePreview() {
        const val = bcIn.value.trim();
        if (!val) {
          bcPreviewWrap.style.display = 'none';
          bcSvgEl.innerHTML = '';
          return;
        }
        bcSvgEl.innerHTML = renderBarcodeSvg(val);
        bcPreviewWrap.style.display = 'block';
      }
      syncBarcodePreview();

      bcIn.addEventListener('input', syncBarcodePreview);
      bcIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (window.posPlayBeep) window.posPlayBeep(true);
          syncBarcodePreview();
          const nameIn = modalHost.querySelector('#p-name');
          const priceIn = modalHost.querySelector('#p-price');
          if (nameIn && !nameIn.value.trim()) nameIn.focus();
          else if (priceIn) priceIn.focus();
        }
      });

      modalHost.querySelector('#p-bc-gen').addEventListener('click', () => {
        const code = generateEan13(products.map((p) => p.barcode).filter(Boolean));
        bcIn.value = code;
        syncBarcodePreview();
        if (window.posPlayBeep) window.posPlayBeep(true);
      });

      modalHost.querySelector('#p-bc-print').addEventListener('click', () => {
        printBarcodeLabel({
          code: bcIn.value.trim(),
          name: modalHost.querySelector('#p-name').value.trim(),
          price: Number(modalHost.querySelector('#p-price').value || 0)
        });
      });

      const closeCam = () => {
        stopInvScanner();
        camWrap.style.display = 'none';
      };
      modalHost.querySelector('#p-bc-cam-stop').addEventListener('click', closeCam);

      modalHost.querySelector('#p-bc-scan').addEventListener('click', async () => {
        if (invScanStream) { closeCam(); return; }
        camWrap.style.display = 'block';
        if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          camStatus.textContent = 'Camera barcode detection is not supported in this browser. Use Chrome/Android, a USB/Bluetooth scanner, or tap Generate.';
          return;
        }
        camStatus.textContent = 'Starting camera...';
        try {
          invScanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          camVideo.srcObject = invScanStream;
          await camVideo.play();
          camStatus.textContent = 'Point camera at product barcode...';
          const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'] });
          const tick = async () => {
            if (!invScanStream) return;
            try {
              const codes = await detector.detect(camVideo);
              if (codes && codes.length > 0) {
                bcIn.value = String(codes[0].rawValue || '').trim();
                syncBarcodePreview();
                if (window.posPlayBeep) window.posPlayBeep(true);
                closeCam();
                return;
              }
            } catch {}
            invScanRaf = requestAnimationFrame(tick);
          };
          invScanRaf = requestAnimationFrame(tick);
        } catch (err) {
          camStatus.textContent = err && err.message ? err.message : 'Could not access camera.';
        }
      });

      const unitSel = modalHost.querySelector('#p-unit');
      if (unitSel) {
        unitSel.addEventListener('change', () => { baseUnit = unitSel.value; });
      }

      modalHost.querySelector('#inv-cancel').addEventListener('click', () => { stopInvScanner(); modalHost.innerHTML = ''; });
      const convertBtn = modalHost.querySelector('#inv-convert-srv');
      if (convertBtn && existing) {
        convertBtn.addEventListener('click', async () => {
          convertBtn.disabled = true;
          convertBtn.textContent = 'Converting...';
          try {
            const convertedFields = {
              productType: 'SERVICE',
              stockType: 'service',
              baseUnit: 'service',
              currentStock: 0,
              linkedStock: existing.linkedStock || []
            };
            await updateDoc(doc(db, 'users', shopId, 'products', existing.id), convertedFields);
            if (window.showAppToast) window.showAppToast('Converted to Service!');
            openServiceModal({ ...existing, ...convertedFields });
          } catch (err) {
            modalHost.querySelector('#inv-form-err').innerHTML = `<div class="alert-err">${esc(err?.message || 'Conversion failed')}</div>`;
            convertBtn.disabled = false;
            convertBtn.textContent = 'Convert to Service (No Stock Needed)';
          }
        });
      }
      modalHost.querySelector('#inv-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = modalHost.querySelector('#inv-save');
        const errBox = modalHost.querySelector('#inv-form-err');
        errBox.innerHTML = '';
        saveBtn.disabled = true;
        stopInvScanner();

        try {
          const name = modalHost.querySelector('#p-name').value.trim();
          const barcode = modalHost.querySelector('#p-barcode').value.trim();
          const sellingPrice = Number(modalHost.querySelector('#p-price').value || 0);
          const costPrice = Number(modalHost.querySelector('#p-cost').value || 0);
          const currentStock = Number(modalHost.querySelector('#p-stock').value || 0);
          const lowStockThreshold = Number(modalHost.querySelector('#p-low').value || 5);
          const expiryRaw = (modalHost.querySelector('#p-expiry')?.value || '').trim();
          const expiryDate = expiryRaw ? Timestamp.fromDate(new Date(expiryRaw + 'T00:00:00')) : null;
          const chosenUnit = stockType === 'weight' ? (modalHost.querySelector('#p-unit')?.value || 'kg') : 'pcs';
          const buyingOptions = [];
          modalHost.querySelectorAll('.js-pack-chk:checked').forEach((chk) => {
            buyingOptions.push(presets[Number(chk.dataset.idx)]);
          });

          if (isEdit) {
            await updateDoc(doc(db, 'users', shopId, 'products', existing.id), {
              name, barcode: barcode || null, stockType, baseUnit: chosenUnit, buyingOptions,
              sellingPrice, costPrice, currentStock, lowStockThreshold, expiryDate, productType: 'PHYSICAL'
            });
          } else {
            const ref = doc(collection(db, 'users', shopId, 'products'));
            await setDoc(ref, {
              id: ref.id, name, barcode: barcode || null, sellingPrice, costPrice, currentStock,
              lowStockThreshold, expiryDate, stockType, baseUnit: chosenUnit, buyingOptions,
              productType: 'PHYSICAL', isVariablePrice: false, isActive: true, isTaxable: true,
              createdAt: Timestamp.now()
            });
          }
          modalHost.innerHTML = '';
          if (window.showAppToast) window.showAppToast(isEdit ? 'Product updated.' : 'Product added.');
        } catch (err) {
          errBox.innerHTML = '<div class="alert-err"></div>';
          errBox.firstElementChild.textContent = err?.message || 'Save failed.';
          saveBtn.disabled = false;
        }
      });
    }
    draw();
  }

  function openServiceModal(existing = null) {
    const isEdit = Boolean(existing);
    const physicalProds = products.filter((p) => !isServiceItem(p));
    let isVar = Boolean(existing?.isVariablePrice);
    const linked = (existing?.linkedStock || []).map((x) => ({ ...x }));

    function draw() {
      const baseCost = Number(modalHost.querySelector('#srv-cost')?.value ?? (existing?.costPrice || 0));
      const estStockCost = linked.reduce((sum, l) => {
        const p = physicalProds.find((x) => x.id === l.productId);
        return sum + (Number(l.quantity || 0) * Number(p?.costPrice || 0));
      }, 0);

      modalHost.innerHTML = `
        <div class="modal-backdrop">
          <div class="app-card app-card--accent modal-card view-enter" style="max-width:540px;">
            <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 12px;">${isEdit ? 'Edit Service' : 'Add Service'}</h2>
            <div id="srv-err"></div>
            <form id="srv-form">
              <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:10px;">
                <div class="field">
                  <label for="srv-name">Service Name</label>
                  <input id="srv-name" class="input" required value="${esc(existing?.name || '')}" placeholder="e.g. Hair Dye / Photocopy">
                </div>
                <div class="field">
                  <label for="srv-code">Short Code (Optional)</label>
                  <input id="srv-code" class="input" value="${esc(existing?.barcode || '')}" placeholder="SRV-01">
                </div>
              </div>

              <div class="field">
                <label>Pricing Mode</label>
                <div class="sub-tabs" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin:0;">
                  <button type="button" class="sub-tab ${!isVar ? 'active' : ''} js-pm" data-v="0">Fixed Price</button>
                  <button type="button" class="sub-tab ${isVar ? 'active' : ''} js-pm" data-v="1">Set at Checkout</button>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="field">
                  <label for="srv-price">${isVar ? 'Default / Suggested Price (LKR)' : 'Fixed Price (LKR)'}</label>
                  <input id="srv-price" class="input" type="number" min="0" step="0.01" ${isVar ? '' : 'required'} value="${existing?.sellingPrice ?? (isVar ? 0 : '')}">
                </div>
                <div class="field">
                  <label for="srv-cost">Extra / Labor Cost (LKR)</label>
                  <input id="srv-cost" class="input" type="number" min="0" step="0.01" value="${existing?.costPrice ?? 0}">
                </div>
              </div>

              <div class="field">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <label style="margin:0;">Uses Stock Items? (Auto-deducted at checkout)</label>
                  <button type="button" id="srv-add-link" class="btn btn-ghost" style="padding:4px 10px;font-size:11.5px;">+ Link Stock</button>
                </div>
                <div id="srv-links-box" style="display:grid;gap:8px;max-height:170px;overflow-y:auto;">
                  ${linked.length === 0 ? '<div style="font-size:12.5px;color:var(--text-muted);padding:8px 10px;background:var(--bg-deep);border-radius:10px;">No stock linked (pure labor/time service).</div>' : ''}
                  ${linked.map((l, idx) => `
                    <div style="display:grid;grid-template-columns:1.5fr 0.7fr auto;gap:8px;align-items:center;background:var(--bg-deep);padding:8px;border-radius:10px;">
                      <select class="input js-lk-prod" data-i="${idx}" style="padding:8px;">
                        ${physicalProds.map((p) => `<option value="${esc(p.id)}" ${p.id === l.productId ? 'selected' : ''}>${esc(p.name)} (${esc(p.baseUnit || 'pcs')})</option>`).join('')}
                      </select>
                      <input class="input js-lk-qty" data-i="${idx}" type="number" min="0.001" step="0.001" value="${l.quantity}" style="padding:8px;" placeholder="Qty">
                      <button type="button" class="btn btn-ghost js-lk-del" data-i="${idx}" style="padding:7px 10px;color:var(--accent-red);">X</button>
                    </div>
                  `).join('')}
                </div>
              </div>

              <div style="padding:10px 12px;border-radius:12px;background:var(--bg-deep);font-size:12.5px;margin-bottom:14px;display:flex;justify-content:space-between;">
                <span>Est. COGS (Stock + Labor):</span>
                <strong id="srv-est-cogs" style="font-family:var(--font-mono);color:var(--brand-cerulean);">LKR ${(baseCost + estStockCost).toLocaleString('en-US')}</strong>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <button type="button" id="srv-cancel" class="btn btn-ghost">Cancel</button>
                <button type="submit" id="srv-save" class="btn btn-primary">${isEdit ? 'Save Service' : 'Create Service'}</button>
              </div>
            </form>
          </div>
        </div>
      `;

      const updateCogs = () => {
        const bc = Number(modalHost.querySelector('#srv-cost')?.value || 0);
        const sc = linked.reduce((s, l) => {
          const p = physicalProds.find((x) => x.id === l.productId);
          return s + (Number(l.quantity || 0) * Number(p?.costPrice || 0));
        }, 0);
        const el = modalHost.querySelector('#srv-est-cogs');
        if (el) el.textContent = `LKR ${(bc + sc).toLocaleString('en-US')}`;
      };

      modalHost.querySelectorAll('.js-pm').forEach((b) => {
        b.addEventListener('click', () => { isVar = b.dataset.v === '1'; draw(); });
      });

      modalHost.querySelector('#srv-cost').addEventListener('input', updateCogs);

      modalHost.querySelector('#srv-add-link').addEventListener('click', () => {
        if (physicalProds.length === 0) {
          if (window.showAppToast) window.showAppToast('Add physical stock items first before linking.', true);
          return;
        }
        const first = physicalProds[0];
        linked.push({ productId: first.id, productName: first.name, quantity: 1, unit: first.baseUnit || 'pcs' });
        draw();
      });

      modalHost.querySelectorAll('.js-lk-prod').forEach((sel) => {
        sel.addEventListener('change', () => {
          const idx = Number(sel.dataset.i);
          const p = physicalProds.find((x) => x.id === sel.value);
          if (p) {
            linked[idx].productId = p.id;
            linked[idx].productName = p.name;
            linked[idx].unit = p.baseUnit || 'pcs';
            updateCogs();
          }
        });
      });

      modalHost.querySelectorAll('.js-lk-qty').forEach((inp) => {
        inp.addEventListener('input', () => {
          linked[Number(inp.dataset.i)].quantity = Math.max(0.001, Number(inp.value || 0));
          updateCogs();
        });
      });

      modalHost.querySelectorAll('.js-lk-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          linked.splice(Number(btn.dataset.i), 1);
          draw();
        });
      });

      modalHost.querySelector('#srv-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
      modalHost.querySelector('#srv-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = modalHost.querySelector('#srv-save');
        saveBtn.disabled = true;
        stopInvScanner();
        try {
          const name = modalHost.querySelector('#srv-name').value.trim();
          const barcode = modalHost.querySelector('#srv-code').value.trim();
          const sellingPrice = Number(modalHost.querySelector('#srv-price').value || 0);
          const costPrice = Number(modalHost.querySelector('#srv-cost').value || 0);

          const payload = {
            name,
            barcode: barcode || null,
            sellingPrice,
            costPrice,
            stockType: 'service',
            baseUnit: 'service',
            productType: 'SERVICE',
            isVariablePrice: isVar,
            linkedStock: linked,
            buyingOptions: [],
            isActive: true,
            isTaxable: true
          };

          if (isEdit) {
            await updateDoc(doc(db, 'users', shopId, 'products', existing.id), payload);
          } else {
            const ref = doc(collection(db, 'users', shopId, 'products'));
            await setDoc(ref, { id: ref.id, currentStock: 0, ...payload, createdAt: Timestamp.now() });
          }
          modalHost.innerHTML = '';
          if (window.showAppToast) window.showAppToast(isEdit ? 'Service updated.' : 'Service created.');
        } catch (err) {
          modalHost.querySelector('#srv-err').innerHTML = `<div class="alert-err">${esc(err?.message || 'Save failed')}</div>`;
          saveBtn.disabled = false;
        }
      });
    }
    draw();
  }

  async function openQuickBuyModal(prod) {
    const unit = prod.baseUnit || (prod.stockType === 'weight' ? 'kg' : 'pcs');
    const packs = [
      ...(prod.buyingOptions || []),
      { name: `Loose (1 ${unit})`, quantityInBaseUnit: 1 }
    ];
    let selectedPack = packs[0];
    let suppliersList = [];
    try {
      const supSnap = await getDocs(collection(db, 'shops', shopId, 'suppliers'));
      suppliersList = supSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {}

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:500px;">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 4px;">Quick Wholesale Buy (Auto-GRN)</h2>
          <p style="margin:0 0 12px;font-size:13px;color:var(--text-muted);">${esc(prod.name)} · Current Stock: <strong>${Number(prod.currentStock || 0)} ${esc(unit)}</strong></p>

          <form id="qb-form">
            <div class="field">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <label for="qb-sup" style="margin:0;">Supplier (Optional)</label>
                <button type="button" id="qb-new-sup-toggle" class="btn btn-ghost" style="padding:3px 10px;font-size:11px;">+ New Supplier</button>
              </div>
              <select id="qb-sup" class="input">
                <option value="">Walk-in / Wholesale Cash</option>
                ${suppliersList.map((s) => `<option value="${esc(s.id)}">${esc(s.companyName || s.name)}</option>`).join('')}
              </select>
            </div>

            <div id="qb-new-sup-box" style="display:none;padding:10px;border-radius:12px;background:var(--bg-deep);margin-bottom:12px;gap:8px;">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <input id="qb-ns-name" class="input" placeholder="Supplier Name" style="padding:8px;">
                <input id="qb-ns-phone" class="input" placeholder="Phone (optional)" style="padding:8px;">
              </div>
              <button type="button" id="qb-ns-save" class="btn btn-primary" style="padding:7px 12px;font-size:12px;">Save &amp; Select Supplier</button>
            </div>

            <div class="field">
              <label for="qb-pack">Buying Pack / Unit</label>
              <select id="qb-pack" class="input">
                ${packs.map((pk, i) => `<option value="${i}">${esc(pk.name)} (${pk.quantityInBaseUnit} ${esc(unit)})</option>`).join('')}
                <option value="custom">Custom Pack Size</option>
              </select>
            </div>
            <div id="qb-custom-wrap" class="field" style="display:none;">
              <label for="qb-custom-size">Units (${esc(unit)}) per Pack</label>
              <input id="qb-custom-size" class="input" type="number" min="0.01" step="0.01" value="10">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="qb-qty">Packs Bought</label>
                <input id="qb-qty" class="input" type="number" min="0.01" step="0.01" required value="1">
              </div>
              <div class="field">
                <label for="qb-paid">Total Purchase Cost (LKR)</label>
                <input id="qb-paid" class="input" type="number" min="0" step="1" required value="${Math.round((prod.costPrice || 0) * selectedPack.quantityInBaseUnit)}">
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div class="field">
                <label for="qb-pstat">Payment Status</label>
                <select id="qb-pstat" class="input">
                  <option value="PAID">Paid Cash</option>
                  <option value="CREDIT">Credit (Pay Later)</option>
                  <option value="PARTIAL">Partial Payment</option>
                </select>
              </div>
              <div id="qb-pamt-wrap" class="field" style="display:none;">
                <label for="qb-pamt">Paid Now (LKR)</label>
                <input id="qb-pamt" class="input" type="number" min="0" step="1" value="0">
              </div>
            </div>

            <div class="field">
              <label for="qb-expiry">Batch Expiry Date (Optional)</label>
              <input id="qb-expiry" class="input" type="date" value="">
            </div>

            <label style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:10px;cursor:pointer;">
              <input id="qb-wac-chk" type="checkbox" checked>
              <span>Use Weighted Average Cost for Product P&amp;L</span>
            </label>

            <div id="qb-summary" style="padding:12px;border-radius:12px;background:var(--bg-deep);font-size:13px;margin-bottom:12px;display:grid;gap:4px;"></div>

            <div class="field">
              <label>1-Tap Profit Margin on Selling Price (per ${esc(unit)})</label>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
                <button type="button" class="pay-chip js-mg" data-m="10">+10%</button>
                <button type="button" class="pay-chip js-mg" data-m="15">+15%</button>
                <button type="button" class="pay-chip js-mg" data-m="20">+20%</button>
                <button type="button" class="pay-chip js-mg" data-m="25">+25%</button>
              </div>
              <input id="qb-sell" class="input" type="number" min="0" step="0.01" required value="${Number(prod.sellingPrice || 0)}">
            </div>

            <div id="qb-profit-line" style="font-family:var(--font-mono);font-size:12px;color:var(--accent-emerald);font-weight:700;margin-bottom:14px;"></div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="qb-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" id="qb-save" class="btn btn-primary">Add Stock &amp; Save GRN</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const supSel = modalHost.querySelector('#qb-sup');
    const newSupBox = modalHost.querySelector('#qb-new-sup-box');
    const pStatSel = modalHost.querySelector('#qb-pstat');
    const pAmtWrap = modalHost.querySelector('#qb-pamt-wrap');
    const pAmtIn = modalHost.querySelector('#qb-pamt');
    const wacChk = modalHost.querySelector('#qb-wac-chk');

    modalHost.querySelector('#qb-new-sup-toggle').addEventListener('click', () => {
      newSupBox.style.display = newSupBox.style.display === 'none' ? 'grid' : 'none';
    });

    modalHost.querySelector('#qb-ns-save').addEventListener('click', async () => {
      const sName = modalHost.querySelector('#qb-ns-name').value.trim();
      if (!sName) return;
      const sPhone = modalHost.querySelector('#qb-ns-phone').value.trim();
      const sRef = doc(collection(db, 'shops', shopId, 'suppliers'));
      const newSup = { id: sRef.id, name: sName, companyName: null, phone: sPhone || null, isActive: true, createdAt: Timestamp.now() };
      await setDoc(sRef, newSup);
      suppliersList.push(newSup);
      const opt = document.createElement('option');
      opt.value = newSup.id;
      opt.textContent = newSup.name;
      supSel.appendChild(opt);
      supSel.value = newSup.id;
      newSupBox.style.display = 'none';
      if (window.showAppToast) window.showAppToast('Supplier saved & selected!');
    });

    pStatSel.addEventListener('change', () => {
      pAmtWrap.style.display = pStatSel.value === 'PARTIAL' ? 'flex' : 'none';
    });

    const packSel = modalHost.querySelector('#qb-pack');
    const customWrap = modalHost.querySelector('#qb-custom-wrap');
    const customIn = modalHost.querySelector('#qb-custom-size');
    const qtyIn = modalHost.querySelector('#qb-qty');
    const paidIn = modalHost.querySelector('#qb-paid');
    const sellIn = modalHost.querySelector('#qb-sell');
    const sumEl = modalHost.querySelector('#qb-summary');
    const profEl = modalHost.querySelector('#qb-profit-line');

    function calc() {
      const packSize = packSel.value === 'custom'
        ? Math.max(0.01, Number(customIn.value || 1))
        : packs[Number(packSel.value)].quantityInBaseUnit;
      const packsCount = Math.max(0.01, Number(qtyIn.value || 1));
      const addedQty = Number((packSize * packsCount).toFixed(3));
      const totalPaid = Math.max(0, Number(paidIn.value || 0));
      const batchUnitCost = addedQty > 0 ? Number((totalPaid / addedQty).toFixed(2)) : 0;
      const finalUnitCost = calcWeightedAverageCost(prod.currentStock, prod.costPrice, addedQty, totalPaid, !wacChk.checked);
      const sell = Number(sellIn.value || 0);
      const unitProfit = sell - finalUnitCost;
      const totalProfit = unitProfit * addedQty;

      sumEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;"><span>Stock Added:</span><strong>+${addedQty} ${esc(unit)}</strong></div>
        <div style="display:flex;justify-content:space-between;"><span>Batch Cost:</span><strong>LKR ${batchUnitCost.toLocaleString('en-US')} / ${esc(unit)}</strong></div>
        <div style="display:flex;justify-content:space-between;"><span>Product P&amp;L Cost:</span><strong style="color:var(--brand-cerulean);">LKR ${finalUnitCost.toLocaleString('en-US')} / ${esc(unit)}</strong></div>
      `;
      profEl.textContent = `Est. Profit: LKR ${unitProfit.toFixed(2)}/${unit} (LKR ${Math.round(totalProfit).toLocaleString('en-US')} on this batch)`;
      profEl.style.color = unitProfit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-red)';
      return { addedQty, totalPaid, batchUnitCost, finalUnitCost, sell };
    }

    packSel.addEventListener('change', () => {
      customWrap.style.display = packSel.value === 'custom' ? 'flex' : 'none';
      calc();
    });
    [customIn, qtyIn, paidIn, sellIn].forEach((el) => el.addEventListener('input', calc));
    wacChk.addEventListener('change', calc);
    modalHost.querySelectorAll('.js-mg').forEach((b) => {
      b.addEventListener('click', () => {
        const { finalUnitCost } = calc();
        const margin = Number(b.dataset.m) / 100;
        sellIn.value = Math.ceil(finalUnitCost * (1 + margin));
        calc();
      });
    });

    calc();
    modalHost.querySelector('#qb-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#qb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      modalHost.querySelector('#qb-save').disabled = true;
      const { addedQty, totalPaid, batchUnitCost, finalUnitCost, sell } = calc();

      const supId = supSel.value || null;
      const supObj = suppliersList.find((s) => s.id === supId);
      const supName = supObj ? (supObj.companyName || supObj.name) : 'Walk-in Wholesale';
      const pStat = pStatSel.value;
      const amtPaid = pStat === 'PAID' ? totalPaid : (pStat === 'CREDIT' ? 0 : Math.min(totalPaid, Number(pAmtIn.value || 0)));
      const finalStat = amtPaid >= totalPaid - 0.01 ? 'PAID' : (amtPaid > 0 ? 'PARTIAL' : 'CREDIT');

      const batch = writeBatch(db);
      const qbExpRaw = (modalHost.querySelector('#qb-expiry')?.value || '').trim();
      const qbExpTs = qbExpRaw ? Timestamp.fromDate(new Date(qbExpRaw + 'T00:00:00')) : null;
      const prodPatch = {
        currentStock: increment(addedQty),
        costPrice: finalUnitCost,
        sellingPrice: sell
      };
      if (qbExpTs) prodPatch.expiryDate = qbExpTs;
      batch.update(doc(db, 'users', shopId, 'products', prod.id), prodPatch);

      const grnRef = doc(collection(db, 'shops', shopId, 'grn'));
      batch.set(grnRef, {
        id: grnRef.id,
        shopId,
        grnNumber: 'QB-' + Date.now().toString().slice(-6),
        supplierId: supId,
        supplierName: supName,
        invoiceNumber: null,
        receivedAt: Timestamp.now(),
        items: [{
          productId: prod.id,
          productName: prod.name,
          quantity: addedQty,
          unitCostPrice: batchUnitCost,
          sellingPrice: sell,
          expiryDate: qbExpTs,
          subTotal: totalPaid
        }],
        totalCost: totalPaid,
        paymentStatus: finalStat,
        amountPaid: amtPaid,
        receivedById: profile.uid,
        receivedByName: profile.name || 'Owner'
      });

      await batch.commit();
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast(`Added +${addedQty} ${unit} & GRN recorded!`);
    });
  }

  function openStaplesModal() {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:540px;">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">Quick Add Sri Lanka Staples</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">Import pre-configured retail &amp; measured items with sack presets in 1 click.</p>
          <div style="display:grid;gap:8px;max-height:300px;overflow-y:auto;margin-bottom:16px;">
            ${SL_STAPLES.map((it, i) => `
              <label style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:var(--bg-deep);cursor:pointer;">
                <span style="display:flex;align-items:center;gap:10px;">
                  <input type="checkbox" class="js-stp-chk" data-i="${i}" checked>
                  <span><strong>${esc(it.name)}</strong> <span class="pill-badge">${esc(it.baseUnit)}</span></span>
                </span>
                <span style="font-family:var(--font-mono);font-size:12px;color:var(--brand-cerulean);">LKR ${it.sellingPrice}</span>
              </label>
            `).join('')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" id="stp-cancel" class="btn btn-ghost">Cancel</button>
            <button type="button" id="stp-import" class="btn btn-primary">Import Selected</button>
          </div>
        </div>
      </div>
    `;
    modalHost.querySelector('#stp-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#stp-import').addEventListener('click', async () => {
      const btn = modalHost.querySelector('#stp-import');
      btn.disabled = true;
      btn.textContent = 'Importing...';
      const batch = writeBatch(db);
      let count = 0;
      modalHost.querySelectorAll('.js-stp-chk:checked').forEach((chk) => {
        const it = SL_STAPLES[Number(chk.dataset.i)];
        const ref = doc(collection(db, 'users', shopId, 'products'));
        batch.set(ref, {
          id: ref.id, ...it, productType: 'PHYSICAL', isVariablePrice: false,
          lowStockThreshold: it.stockType === 'weight' ? 5 : 5,
          isActive: true, isTaxable: true, createdAt: Timestamp.now()
        });
        count++;
      });
      if (count > 0) await batch.commit();
      modalHost.innerHTML = '';
      if (window.showAppToast) window.showAppToast(`Imported ${count} starter items!`);
    });
  }

  function renderList() {
    const q = filter.trim().toLowerCase();
    const list = products.filter((p) => {
      const isSrv = isServiceItem(p);
      if (typeFilter === 'service' && !isSrv) return false;
      if (typeFilter === 'unit' && (isSrv || p.stockType === 'weight')) return false;
      if (typeFilter === 'weight' && (isSrv || p.stockType !== 'weight')) return false;
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q);
    });

    if (list.length === 0) {
      listEl.innerHTML = `
        <div class="app-card" style="padding:34px;text-align:center;">
          <img src="assets/3d/barcode-box.png" alt="Inventory" style="width:76px;height:76px;object-fit:contain;margin-bottom:8px;">
          <div style="font-weight:700;margin-bottom:4px;">${products.length === 0 ? 'Your catalog is empty' : 'No matching items'}</div>
          <div style="font-size:13px;color:var(--text-muted);">Use "+ Add Product", "+ Add Service", or "Quick Add SL Staples" above.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = list.map((p) => {
      const isSrv = isServiceItem(p);
      const cap = isSrv ? calcServiceCapacity(p, products) : null;
      const unit = p.baseUnit || (p.stockType === 'weight' ? 'kg' : 'pcs');
      const low = !isSrv && (p.currentStock ?? 0) <= (p.lowStockThreshold ?? 5);
      const badgeText = isSrv ? 'SERVICE' : (p.stockType === 'weight' ? unit.toUpperCase() : 'UNIT');

      return `
        <div class="app-card" style="padding:14px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:15px;">${esc(p.name)}</strong>
              <span class="pill-badge">${badgeText}</span>
              ${isSrv && p.isVariablePrice ? '<span class="pill-badge pill-badge--warn">SET AT CHECKOUT</span>' : ''}
              ${isSrv && cap && !cap.unlimited ? `<span class="pill-badge pill-badge--ok">USES ${p.linkedStock.length} STOCK</span>` : ''}
            </div>
            <div style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);margin-top:3px;">
              SKU: ${esc(p.barcode || '—')}${isCashier ? '' : ` · ${isSrv ? 'Base Cost' : 'Cost'}: LKR ${Number(p.costPrice || 0).toLocaleString('en-US')}`}${isSrv && cap && !cap.unlimited && cap.limitingItem ? ` · Limited by ${esc(cap.limitingItem)}` : ''}
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
            ${!isSrv ? `<span class="stock-badge ${low ? 'low' : ''}">Stock: ${Number(p.currentStock || 0)} ${esc(unit)}</span>` : ''}
            ${isSrv && cap && !cap.unlimited ? `<span class="stock-badge ${cap.count <= 5 ? 'low' : ''}">Can do: ${cap.count}</span>` : ''}
            <strong style="font-family:var(--font-mono);color:var(--brand-cerulean);">
              ${isSrv && p.isVariablePrice ? 'Variable' : `LKR ${Number(p.sellingPrice || 0).toLocaleString('en-US')}${!isSrv && p.stockType === 'weight' ? '/' + esc(unit) : ''}`}
            </strong>
            ${!isSrv ? `<button type="button" class="btn btn-primary inv-qb-btn" data-id="${esc(p.id)}" style="padding:7px 12px;font-size:12px;">Quick Buy</button>` : ''}
            <button type="button" class="btn btn-ghost inv-edit-btn" data-id="${esc(p.id)}" style="padding:7px 14px;font-size:12.5px;">Edit</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.inv-qb-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = products.find((x) => x.id === btn.dataset.id);
        if (prod) openQuickBuyModal(prod);
      });
    });

    listEl.querySelectorAll('.inv-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = products.find((x) => x.id === btn.dataset.id);
        if (!prod) return;
        if (isServiceItem(prod)) openServiceModal(prod);
        else openProductModal(prod);
      });
    });
  }

  container.querySelector('#inv-export-btn').addEventListener('click', () => {
    const headers = isCashier
      ? ['Name', 'Barcode', 'Type', 'Unit', 'Stock', 'Selling Price']
      : ['Name', 'Barcode', 'Type', 'Unit', 'Stock', 'Cost Price', 'Selling Price'];
    const rows = products.map((p) => {
      const unit = p.baseUnit || (p.stockType === 'weight' ? 'kg' : 'pcs');
      const typ = isServiceItem(p) ? 'service' : (p.stockType || 'unit');
      return isCashier
        ? [p.name || '', p.barcode || '', typ, unit, p.currentStock ?? 0, p.sellingPrice ?? 0]
        : [p.name || '', p.barcode || '', typ, unit, p.currentStock ?? 0, p.costPrice ?? 0, p.sellingPrice ?? 0];
    });
    exportCsv('inventory-products.csv', headers, rows);
  });
  container.querySelector('#inv-new-btn').addEventListener('click', () => openProductModal(null));
  container.querySelector('#inv-service-btn').addEventListener('click', () => openServiceModal(null));
  container.querySelector('#inv-staples-btn').addEventListener('click', openStaplesModal);
  container.querySelector('#inv-search').addEventListener('input', (e) => { filter = e.target.value; renderList(); });
  container.querySelectorAll('.js-tf').forEach((b) => {
    b.addEventListener('click', () => {
      container.querySelectorAll('.js-tf').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      typeFilter = b.dataset.tf;
      renderList();
    });
  });

  let didAutoOpen = false;
  const q = query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true));
  const unsub = onSnapshot(q, (snap) => {
    products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderList();
    if (!didAutoOpen && openAction) {
      didAutoOpen = true;
      if (openAction === 'service') openServiceModal(null);
      else if (openAction === 'product') openProductModal(null);
    }
  }, (err) => {
    console.error('[inventory] listener error:', err);
    if (window.showAppToast) window.showAppToast('Could not load inventory: ' + (err?.message || 'Permission denied'), true);
  });

  return () => { stopInvScanner(); unsub(); };
}
