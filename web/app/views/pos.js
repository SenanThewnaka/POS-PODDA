import { getFirestoreModule, commitOfflineSafe } from '../firebase.js';
import { isServiceItem, calcServiceCapacity } from '../service_utils.js';
import { printDoc, maybeAutoPrint, buildSaleDoc } from '../printing.js?v=20261224c';
import { sharePdf, openWhatsApp, openSms, formatSaleText } from '../sharing.js?v=20261224c';
import { ensureActiveShift } from '../shift_guard.js?v=20261224c';
import { promptDialog } from '../ui_dialogs.js?v=20261224c';
import { isSafeImageDataUrl } from '../validation.js?v=20261224c';
import { buildDynamicLankaQr, renderQrDataUrl } from '../lankaqr.js?v=20270101a';
import { publishLiveCart } from './customer_display.js?v=20270101h';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function renderPos(container, { profile, navigate, activeStaff }) {
  const shopId = profile.shopId || profile.uid;
  const { db, collection, query, where, getDocs, limit, onSnapshot, doc, writeBatch, increment, Timestamp } = await getFirestoreModule();

  let products = [];
  let customers = [];
  let searchText = '';
  let typeFilter = 'all'; // 'all' | 'unit' | 'weight' | 'service'
  let payMethod = 'Cash';
  let scanStream = null;
  let scanRaf = null;
  const PARK_KEY = `pospodda_parked_v1_${shopId}`;
  const cart = new Map(); // cartKey -> { key, product, qty, unitPrice, unitCost, unitLabel, notes, linkedStockUsed }

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
        <div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">POS Counter</h1>
          <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Scan barcode or tap items—supports pieces, kg/L, and services.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="pos-keys-btn" class="btn btn-soft" title="Keyboard shortcuts (?)">Keys (?)</button>
          <button type="button" id="pos-add-srv-btn" class="btn btn-ghost" style="border-color:var(--brand-cerulean);color:var(--brand-cerulean);">+ Add Service</button>
          <button type="button" id="pos-add-prod-btn" class="btn btn-ghost">+ Add Product</button>
        </div>
      </div>

      <div class="pos-layout">
        <div>
          <div class="sub-tabs" style="margin-bottom:12px;">
            <button type="button" class="sub-tab active js-pf" data-pf="all">All</button>
            <button type="button" class="sub-tab js-pf" data-pf="unit">Products</button>
            <button type="button" class="sub-tab js-pf" data-pf="weight">Measured</button>
            <button type="button" class="sub-tab js-pf" data-pf="service">Services</button>
          </div>
          <div class="pos-search-row" style="display:flex;gap:8px;align-items:center;">
            <input id="pos-search" class="input" type="search" placeholder="Search name or scan barcode (press Enter)..." autocomplete="off" style="flex:1;">
            <button type="button" id="pos-cam-scan" class="btn btn-soft" style="white-space:nowrap;padding:10px 14px;">Scan</button>
          </div>
          <div id="pos-grid" class="pos-product-grid">
            <div class="app-card" style="padding:20px;grid-column:1/-1;">
              <div class="skeleton-pulse" style="width:45%;margin-bottom:10px;"></div>
              <div class="skeleton-pulse" style="width:75%;"></div>
            </div>
          </div>
        </div>

        <div class="pos-cart-backdrop" id="pos-cart-backdrop"></div>
        <aside class="app-card app-card--accent cart-panel" id="pos-cart-panel">
          <div class="cart-sheet-handle" aria-hidden="true"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <h2 style="font-family:var(--font-display);font-size:18px;margin:0;">Current Bill</h2>
            <div style="display:flex;gap:6px;">
              <button type="button" id="pos-display-btn" class="btn btn-soft" style="padding:6px 10px;font-size:12px;" title="Open Customer Display">Display</button>
              <button type="button" id="pos-park-btn" class="btn btn-soft" style="padding:6px 10px;font-size:12px;">Hold</button>
              <button type="button" id="pos-parked-btn" class="btn btn-soft" style="padding:6px 10px;font-size:12px;">Parked (0)</button>
              <button type="button" id="pos-clear-cart" class="btn btn-ghost" style="padding:6px 10px;font-size:12px;">Clear</button>
              <button type="button" id="pos-cart-close" class="btn btn-ghost cart-sheet-close" style="padding:6px 10px;font-size:12px;">Hide</button>
            </div>
          </div>

          <div id="pos-cart-items" class="cart-items"></div>

          <div class="pay-methods" role="group" aria-label="Payment Method">
            <button type="button" class="pay-chip active" data-pay="Cash">Cash</button>
            <button type="button" class="pay-chip" data-pay="Card">Card</button>
            <button type="button" class="pay-chip" data-pay="LankaQR">LankaQR</button>
            <button type="button" class="pay-chip" data-pay="Credit">Credit</button>
          </div>

          <div id="pos-credit-cust-wrap" class="field" style="display:none;">
            <label for="pos-credit-cust">Select Credit Customer (Naya Potha)</label>
            <select id="pos-credit-cust" class="input"><option value="">Loading customers...</option></select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px;">
            <div class="field" style="margin:0;">
              <label for="pos-discount">Discount (LKR)</label>
              <input id="pos-discount" class="input" type="number" min="0" step="1" value="0">
            </div>
            <div class="field" style="margin:0;">
              <label for="pos-tendered">Cash Received</label>
              <input id="pos-tendered" class="input" type="number" min="0" step="1" placeholder="0">
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
            <button type="button" class="btn btn-soft js-qcash" data-amt="exact" style="padding:5px 9px;font-size:11.5px;">Exact</button>
            <button type="button" class="btn btn-soft js-qcash" data-amt="500" style="padding:5px 9px;font-size:11.5px;">500</button>
            <button type="button" class="btn btn-soft js-qcash" data-amt="1000" style="padding:5px 9px;font-size:11.5px;">1,000</button>
            <button type="button" class="btn btn-soft js-qcash" data-amt="2000" style="padding:5px 9px;font-size:11.5px;">2,000</button>
            <button type="button" class="btn btn-soft js-qcash" data-amt="5000" style="padding:5px 9px;font-size:11.5px;">5,000</button>
          </div>

          <div style="border-top:1px dashed var(--border-medium);padding-top:12px;margin-bottom:14px;display:grid;gap:6px;font-size:13.5px;">
            ${profile.isVatRegistered ? `
              <div style="display:flex;justify-content:space-between;">
                <span style="color:var(--text-muted);">VAT (${Number(profile.vatPercentage || 18)}%)</span>
                <strong id="pos-vat" style="font-family:var(--font-mono);">LKR 0</strong>
              </div>
            ` : ''}
            <div style="display:flex;justify-content:space-between;">
              <span style="color:var(--text-muted);">Net Total</span>
              <strong id="pos-net-total" style="font-family:var(--font-display);font-size:20px;color:var(--brand-cerulean);">LKR 0</strong>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:var(--text-muted);">Change</span>
              <strong id="pos-change" style="font-family:var(--font-mono);">LKR 0</strong>
            </div>
          </div>

          <div id="pos-checkout-msg"></div>
          <button type="button" id="pos-complete-btn" class="btn btn-primary" style="width:100%;padding:14px;" disabled>Complete Sale &amp; Receipt</button>
        </aside>
      </div>
    </div>
    <button type="button" id="pos-mobile-cart-bar" class="pos-mobile-cart-bar" aria-label="Open current bill and checkout">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span id="pos-mob-count" style="display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;border-radius:99px;background:rgba(255,255,255,0.22);font-family:var(--font-mono);font-size:12.5px;font-weight:700;">0</span>
        <div style="text-align:left;">
          <div style="font-size:11px;opacity:0.88;font-weight:600;line-height:1.1;">Current Bill</div>
          <div id="pos-mob-total" style="font-family:var(--font-mono);font-size:14.5px;font-weight:700;line-height:1.2;">LKR 0</div>
        </div>
      </div>
      <span style="font-size:12.5px;font-weight:700;background:#fff;color:var(--brand-cerulean,#2C6B8A);padding:7px 12px;border-radius:99px;white-space:nowrap;">View &amp; Checkout &uarr;</span>
    </button>
    <div id="pos-modal-host"></div>
  `;

  container.querySelector('#pos-add-srv-btn').addEventListener('click', () => navigate('services', { openAction: 'service' }));
  container.querySelector('#pos-add-prod-btn').addEventListener('click', () => navigate('inventory', { openAction: 'product' }));
  const dispBtn = container.querySelector('#pos-display-btn');
  if (dispBtn) dispBtn.addEventListener('click', () => window.open('/app.html#customer-display', 'pospodda-customer-display', 'width=960,height=640'));

  const gridEl = container.querySelector('#pos-grid');
  const cartEl = container.querySelector('#pos-cart-items');
  const netEl = container.querySelector('#pos-net-total');
  const vatEl = container.querySelector('#pos-vat');
  const changeEl = container.querySelector('#pos-change');
  const cartPanel = container.querySelector('#pos-cart-panel');
  const cartBackdrop = container.querySelector('#pos-cart-backdrop');
  const mobCountEl = container.querySelector('#pos-mob-count');
  const mobTotalEl = container.querySelector('#pos-mob-total');
  const parkBtn = container.querySelector('#pos-park-btn');
  const parkedBtn = container.querySelector('#pos-parked-btn');

  let scannerRefreshCart = null;
  let torchOn = false;
  let prevMobCount = 0;
  const mobCartBarEl = container.querySelector('#pos-mobile-cart-bar');

  function openMobileCart() {
    if (cartPanel) cartPanel.classList.add('is-open');
    if (cartBackdrop) cartBackdrop.classList.add('is-open');
  }
  function closeMobileCart() {
    if (cartPanel) cartPanel.classList.remove('is-open');
    if (cartBackdrop) cartBackdrop.classList.remove('is-open');
  }
  container.querySelector('#pos-mobile-cart-bar').addEventListener('click', openMobileCart);
  container.querySelector('#pos-cart-close').addEventListener('click', closeMobileCart);
  cartBackdrop.addEventListener('click', closeMobileCart);
  const completeBtn = container.querySelector('#pos-complete-btn');
  const discountIn = container.querySelector('#pos-discount');
  const tenderedIn = container.querySelector('#pos-tendered');
  const searchIn = container.querySelector('#pos-search');
  const msgEl = container.querySelector('#pos-checkout-msg');
  const modalHost = container.querySelector('#pos-modal-host');
  if (profile.role && profile.role !== 'owner' && !(profile.permissions && profile.permissions.CAN_GIVE_DISCOUNT)) {
    discountIn.disabled = true;
    discountIn.title = 'Discount permission required';
  }

  function addStandardItem(product, qty = 1, custom = null) {
    const isSrv = isServiceItem(product);
    const unitLabel = custom?.unitLabel || (isSrv ? 'service' : (product.baseUnit || (product.stockType === 'weight' ? 'kg' : 'pcs')));
    const unitPrice = custom?.unitPrice ?? Number(product.sellingPrice || 0);
    const unitCost = custom?.unitCost ?? Number(product.costPrice || 0);
    const notes = custom?.notes || '';
    const linkedStockUsed = custom?.linkedStockUsed || [];

    const key = (isSrv && (product.isVariablePrice || linkedStockUsed.length > 0))
      ? `${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      : product.id;

    const existing = cart.get(key);
    if (existing) {
      existing.qty = Number((existing.qty + qty).toFixed(3));
    } else {
      cart.set(key, { key, product, qty, unitPrice, unitCost, unitLabel, notes, linkedStockUsed });
    }
    if (window.posPlayBeep) window.posPlayBeep(true);
    renderCart();
  }

  function openMeasuredModal(product) {
    const unit = product.baseUnit || 'kg';
    const rate = Number(product.sellingPrice || 0);
    let mode = 'weight'; // 'weight' | 'rupees'

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:440px;">
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 4px;">${esc(product.name)}</h2>
          <p style="margin:0 0 14px;font-size:13px;color:var(--text-muted);">Rate: <strong>LKR ${rate.toLocaleString('en-US')} / ${esc(unit)}</strong> · Stock: ${Number(product.currentStock || 0)} ${esc(unit)}</p>

          <div class="sub-tabs" style="width:100%;display:grid;grid-template-columns:1fr 1fr;margin-bottom:14px;">
            <button type="button" class="sub-tab active js-wm" data-m="weight">By Weight (${esc(unit)})</button>
            <button type="button" class="sub-tab js-wm" data-m="rupees">By Rupees (LKR)</button>
          </div>

          <div id="wm-weight-box">
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;">
              <button type="button" class="pay-chip js-wq" data-q="0.1">${unit === 'L' ? '100ml' : '100g'}</button>
              <button type="button" class="pay-chip js-wq" data-q="0.25">${unit === 'L' ? '250ml' : '250g'}</button>
              <button type="button" class="pay-chip js-wq" data-q="0.5">${unit === 'L' ? '500ml' : '500g'}</button>
              <button type="button" class="pay-chip js-wq" data-q="1">1 ${esc(unit)}</button>
              <button type="button" class="pay-chip js-wq" data-q="2">2 ${esc(unit)}</button>
              <button type="button" class="pay-chip js-wq" data-q="5">5 ${esc(unit)}</button>
            </div>
            <div class="field">
              <label for="wm-qty-in">Exact Quantity (${esc(unit)})</label>
              <input id="wm-qty-in" class="input" type="number" min="0.001" step="0.001" value="1">
            </div>
          </div>

          <div id="wm-rupees-box" style="display:none;">
            <div class="field">
              <label for="wm-rs-in">Customer Asked For (LKR)</label>
              <input id="wm-rs-in" class="input" type="number" min="1" step="1" value="${Math.max(100, Math.round(rate))}">
            </div>
          </div>

          <div id="wm-preview" style="padding:12px;border-radius:12px;background:var(--bg-deep);font-family:var(--font-mono);font-size:13px;margin-bottom:16px;display:flex;justify-content:space-between;"></div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" id="wm-cancel" class="btn btn-ghost">Cancel</button>
            <button type="button" id="wm-add" class="btn btn-primary">Add to Bill</button>
          </div>
        </div>
      </div>
    `;

    const qtyIn = modalHost.querySelector('#wm-qty-in');
    const rsIn = modalHost.querySelector('#wm-rs-in');
    const prevEl = modalHost.querySelector('#wm-preview');

    function getValues() {
      if (mode === 'weight') {
        const q = Math.max(0.001, Number(qtyIn.value || 0));
        return { qty: Number(q.toFixed(3)), total: Math.round(q * rate * 100) / 100 };
      }
      const rs = Math.max(1, Number(rsIn.value || 0));
      const q = rate > 0 ? Number((rs / rate).toFixed(3)) : 0;
      return { qty: q, total: rs };
    }

    function updatePreview() {
      const { qty, total } = getValues();
      prevEl.innerHTML = `<span>${qty} ${esc(unit)}</span><strong style="color:var(--brand-cerulean);">LKR ${total.toLocaleString('en-US')}</strong>`;
    }

    modalHost.querySelectorAll('.js-wm').forEach((b) => {
      b.addEventListener('click', () => {
        modalHost.querySelectorAll('.js-wm').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        mode = b.dataset.m;
        modalHost.querySelector('#wm-weight-box').style.display = mode === 'weight' ? 'block' : 'none';
        modalHost.querySelector('#wm-rupees-box').style.display = mode === 'rupees' ? 'block' : 'none';
        updatePreview();
      });
    });

    modalHost.querySelectorAll('.js-wq').forEach((b) => {
      b.addEventListener('click', () => {
        qtyIn.value = b.dataset.q;
        updatePreview();
      });
    });

    qtyIn.addEventListener('input', updatePreview);
    rsIn.addEventListener('input', updatePreview);
    updatePreview();

    modalHost.querySelector('#wm-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#wm-add').addEventListener('click', () => {
      const { qty, total } = getValues();
      if (qty <= 0) return;
      const effUnitPrice = Number((total / qty).toFixed(4));
      addStandardItem(product, qty, { unitPrice: effUnitPrice, unitLabel: unit });
      modalHost.innerHTML = '';
    });
  }

  function openServiceModal(product) {
    const baseCost = Number(product.costPrice || 0);
    const linked = (product.linkedStock || []).map((l) => {
      const liveProd = products.find((p) => p.id === l.productId);
      return {
        productId: l.productId,
        productName: liveProd?.name || l.productName,
        quantity: Number(l.quantity || 1),
        unit: liveProd?.baseUnit || l.unit || 'pcs',
        avail: Number(liveProd?.currentStock ?? 0),
        unitCost: Number(liveProd?.costPrice ?? 0)
      };
    });

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:480px;">
          <span class="pill-badge" style="margin-bottom:6px;">SERVICE CHECKOUT</span>
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 12px;">${esc(product.name)}</h2>
          <form id="sc-form">
            <div style="display:grid;grid-template-columns:1.3fr 0.7fr;gap:10px;">
              <div class="field">
                <label for="sc-price">Service Price (LKR)</label>
                <input id="sc-price" class="input" type="number" min="1" step="0.01" required value="${product.sellingPrice > 0 ? product.sellingPrice : ''}" placeholder="Enter price">
              </div>
              <div class="field">
                <label for="sc-qty">Qty</label>
                <input id="sc-qty" class="input" type="number" min="1" step="1" required value="1">
              </div>
            </div>
            <div class="field">
              <label for="sc-note">Service Note (Optional)</label>
              <input id="sc-note" class="input" type="text" placeholder="e.g. Long hair dye / A4 double-sided">
            </div>

            ${linked.length > 0 ? `
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);margin:6px 0 8px;">LINKED STOCK USED (PER 1 SERVICE)</div>
              <div id="sc-links" style="display:grid;gap:8px;max-height:170px;overflow-y:auto;margin-bottom:12px;">
                ${linked.map((l, idx) => {
                  const low = l.avail < l.quantity;
                  return `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg-deep);">
                      <div style="min-width:0;">
                        <div style="font-weight:700;font-size:13px;">${esc(l.productName)}</div>
                        <div style="font-family:var(--font-mono);font-size:11px;color:${low ? 'var(--accent-red)' : 'var(--text-muted)'};">
                          ${low ? `Low/0 stock (avail: ${l.avail} ${esc(l.unit)})` : `Avail: ${l.avail} ${esc(l.unit)}`}
                        </div>
                      </div>
                      <div style="display:flex;align-items:center;gap:6px;">
                        <input class="input js-sc-lq" data-i="${idx}" type="number" min="0" step="0.001" value="${l.quantity}" style="width:84px;padding:6px 8px;">
                        <span style="font-size:12px;color:var(--text-muted);">${esc(l.unit)}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}

            <div id="sc-cap-banner" style="padding:8px 12px;border-radius:10px;background:var(--bg-deep);font-family:var(--font-mono);font-size:11.5px;margin-bottom:8px;"></div>
            <div id="sc-cogs" style="padding:10px 12px;border-radius:12px;background:var(--bg-deep);font-family:var(--font-mono);font-size:12px;margin-bottom:14px;display:flex;justify-content:space-between;"></div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <button type="button" id="sc-cancel" class="btn btn-ghost">Cancel</button>
              <button type="submit" class="btn btn-primary">Add Service to Bill</button>
            </div>
          </form>
        </div>
      </div>
    `;

    function calcCogsPerUnit() {
      const stockCost = linked.reduce((s, l) => s + (Number(l.quantity || 0) * l.unitCost), 0);
      return Number((baseCost + stockCost).toFixed(2));
    }

    function updateCogs() {
      const el = modalHost.querySelector('#sc-cogs');
      if (el) el.innerHTML = `<span>Auto COGS (Stock + Labor):</span><strong>LKR ${calcCogsPerUnit().toLocaleString('en-US')} / unit</strong>`;
      const capEl = modalHost.querySelector('#sc-cap-banner');
      if (capEl) {
        const cap = calcServiceCapacity({ linkedStock: linked }, products);
        if (cap.unlimited) {
          capEl.textContent = 'No stock required for this service.';
          capEl.style.color = 'var(--text-muted)';
        } else {
          capEl.textContent = `Available with current stock: ${cap.count} services (limited by ${cap.limitingItem})`;
          capEl.style.color = cap.count <= 5 ? 'var(--accent-red)' : 'var(--accent-emerald)';
        }
      }
    }

    modalHost.querySelectorAll('.js-sc-lq').forEach((inp) => {
      inp.addEventListener('input', () => {
        linked[Number(inp.dataset.i)].quantity = Math.max(0, Number(inp.value || 0));
        updateCogs();
      });
    });
    updateCogs();

    modalHost.querySelector('#sc-cancel').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#sc-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const price = Number(modalHost.querySelector('#sc-price').value || 0);
      const qty = Math.max(1, Number(modalHost.querySelector('#sc-qty').value || 1));
      const notes = modalHost.querySelector('#sc-note').value.trim();
      const cogs = calcCogsPerUnit();

      addStandardItem(product, qty, {
        unitPrice: price,
        unitCost: cogs,
        unitLabel: 'service',
        notes,
        linkedStockUsed: linked.filter((l) => l.quantity > 0).map((l) => ({
          productId: l.productId,
          productName: l.productName,
          quantity: l.quantity
        }))
      });
      modalHost.innerHTML = '';
    });
  }

  function handleTileTap(product) {
    if (isServiceItem(product)) {
      if (product.isVariablePrice || (product.linkedStock || []).length > 0 || Number(product.sellingPrice || 0) <= 0) {
        openServiceModal(product);
      } else {
        addStandardItem(product, 1);
      }
      return;
    }
    if (product.stockType === 'weight') {
      openMeasuredModal(product);
      return;
    }
    addStandardItem(product, 1);
  }

  function renderProducts() {
    const q = searchText.trim().toLowerCase();
    const list = products.filter((p) => {
      const isSrv = isServiceItem(p);
      if (typeFilter === 'service' && !isSrv) return false;
      if (typeFilter === 'unit' && (isSrv || p.stockType === 'weight')) return false;
      if (typeFilter === 'weight' && (isSrv || p.stockType !== 'weight')) return false;
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q);
    });

    if (products.length === 0) {
      gridEl.innerHTML = `
        <div class="app-card" style="grid-column:1/-1;padding:34px;text-align:center;">
          <img src="assets/3d/barcode-box.png" alt="Empty Catalog" style="width:84px;height:84px;object-fit:contain;margin-bottom:10px;">
          <h3 style="font-family:var(--font-display);margin:0 0 6px;">No Products or Services Yet</h3>
          <p style="margin:0 0 16px;font-size:13.5px;color:var(--text-muted);">Add products, measured goods, or services to start billing.</p>
          <button type="button" id="empty-go-inv" class="btn btn-primary">Go to Inventory &amp; Services</button>
        </div>
      `;
      gridEl.querySelector('#empty-go-inv').addEventListener('click', () => navigate('inventory'));
      return;
    }

    if (list.length === 0) {
      gridEl.innerHTML = '<div class="app-card" style="grid-column:1/-1;padding:24px;text-align:center;color:var(--text-muted);">No matching items found.</div>';
      return;
    }

    gridEl.innerHTML = list.slice(0, 60).map((p) => {
      const isSrv = isServiceItem(p);
      const cap = isSrv ? calcServiceCapacity(p, products) : null;
      const unit = p.baseUnit || (p.stockType === 'weight' ? 'kg' : 'pcs');
      const low = !isSrv && (p.currentStock ?? 0) <= (p.lowStockThreshold ?? 5);

      return `
        <button type="button" class="app-card app-card--interactive pos-tile" data-id="${esc(p.id)}" style="text-align:left;">
          <div>
            <div class="pos-tile-name">${esc(p.name)}</div>
            <div class="pos-tile-sku">${isSrv ? (p.isVariablePrice ? 'VARIABLE SERVICE' : 'FIXED SERVICE') : esc(p.barcode || 'NO BARCODE')}</div>
          </div>
          <div class="pos-tile-foot">
            <span class="pos-tile-price">
              ${isSrv && p.isVariablePrice ? 'Set Price' : `LKR ${Number(p.sellingPrice || 0).toLocaleString('en-US')}${!isSrv && p.stockType === 'weight' ? '/' + esc(unit) : ''}`}
            </span>
            ${isSrv
              ? (cap && !cap.unlimited
                  ? `<span class="stock-badge ${cap.count <= 5 ? 'low' : ''}">${cap.count} avail</span>`
                  : '<span class="stock-badge">SRV</span>')
              : `<span class="stock-badge ${low ? 'low' : ''}">${Number(p.currentStock || 0)} ${p.stockType === 'weight' ? esc(unit) : ''}</span>`}
          </div>
        </button>
      `;
    }).join('');

    gridEl.querySelectorAll('.pos-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        const prod = products.find((x) => x.id === tile.dataset.id);
        if (prod) handleTileTap(prod);
      });
    });
  }

  function getParkedBills() {
    try { return JSON.parse(localStorage.getItem(PARK_KEY) || '[]'); } catch { return []; }
  }
  function saveParkedBills(list) {
    try { localStorage.setItem(PARK_KEY, JSON.stringify(list)); } catch {}
    parkedBtn.textContent = `Parked (${list.length})`;
  }
  saveParkedBills(getParkedBills());

  function stopScanner() {
    if (scanRaf) { cancelAnimationFrame(scanRaf); scanRaf = null; }
    if (scanStream) {
      scanStream.getTracks().forEach((t) => {
        if (torchOn && typeof t.applyConstraints === 'function') {
          t.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
        }
        t.stop();
      });
      scanStream = null;
    }
    torchOn = false;
    scannerRefreshCart = null;
  }

  function calcTotals() {
    let sub = 0;
    cart.forEach((item) => { sub += Number(item.unitPrice || 0) * item.qty; });
    sub = Math.round(sub * 100) / 100;
    const disc = Math.max(0, Number(discountIn.value || 0));
    const taxable = Math.max(0, sub - disc);
    const vatRate = profile.isVatRegistered ? Number(profile.vatPercentage || 18) : 0;
    const vat = profile.isVatRegistered ? Math.round(taxable * (vatRate / 100) * 100) / 100 : 0;
    const net = Math.round((taxable + vat) * 100) / 100;
    const tendered = Math.max(0, Number(tenderedIn.value || 0));
    const change = tendered > 0 ? Math.max(0, Math.round((tendered - net) * 100) / 100) : 0;
    return { sub, disc, vat, vatRate, net, tendered, change };
  }

  function renderCart() {
    if (cart.size === 0) {
      cartEl.innerHTML = '<div style="padding:26px 12px;text-align:center;color:var(--text-muted);font-size:13px;">Tap products, measured goods, or services to add to bill.</div>';
      completeBtn.disabled = true;
    } else {
      cartEl.innerHTML = Array.from(cart.values()).map((item) => {
        const lineTotal = Math.round(item.unitPrice * item.qty * 100) / 100;
        const stepLabel = item.product.stockType === 'weight' ? `${item.qty} ${esc(item.unitLabel)}` : `${item.qty}`;
        return `
          <div class="cart-row">
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.product.name)}</div>
              ${item.notes ? `<div style="font-size:11px;color:var(--text-muted);">${esc(item.notes)}</div>` : ''}
              <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--brand-cerulean);">LKR ${lineTotal.toLocaleString('en-US')}</div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" data-act="dec" data-k="${esc(item.key)}">-</button>
              <span style="font-family:var(--font-mono);font-weight:700;min-width:24px;text-align:center;font-size:12px;">${stepLabel}</span>
              <button type="button" class="qty-btn" data-act="inc" data-k="${esc(item.key)}">+</button>
            </div>
          </div>
        `;
      }).join('');

      cartEl.querySelectorAll('.qty-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = cart.get(btn.dataset.k);
          if (!item) return;
          const step = item.product.stockType === 'weight' ? 0.25 : 1;
          if (btn.dataset.act === 'inc') item.qty = Number((item.qty + step).toFixed(3));
          else if (item.qty > step) item.qty = Number((item.qty - step).toFixed(3));
          else cart.delete(btn.dataset.k);
          renderCart();
        });
      });
      completeBtn.disabled = false;
    }

    const { vat, net, change } = calcTotals();
    if (vatEl) vatEl.textContent = `LKR ${vat.toLocaleString('en-US')}`;
    netEl.textContent = `LKR ${net.toLocaleString('en-US')}`;
    changeEl.textContent = `LKR ${change.toLocaleString('en-US')}`;
    publishLiveCart({
      shopName: profile.shopName || 'POS Podda',
      items: Array.from(cart.values()).map((it) => ({ name: it.product.name, qty: it.qty, unitPrice: it.unitPrice })),
      net,
      payMethod,
      lankaQrPayload: profile.lankaQrPayload || '',
      lankaQrImage: profile.lankaQrImage || ''
    });
    if (mobCountEl || mobTotalEl) {
      let itemCount = 0;
      cart.forEach((it) => { itemCount += it.product.stockType === 'weight' ? 1 : it.qty; });
      if (mobCountEl) mobCountEl.textContent = String(itemCount);
      if (mobTotalEl) mobTotalEl.textContent = `LKR ${net.toLocaleString('en-US')}`;
      if (mobCartBarEl) {
        mobCartBarEl.classList.toggle('is-empty', itemCount === 0);
        if (itemCount > prevMobCount) {
          mobCartBarEl.classList.remove('is-bump');
          void mobCartBarEl.offsetWidth;
          mobCartBarEl.classList.add('is-bump');
          if (cartPanel) {
            cartPanel.classList.remove('is-bump');
            void cartPanel.offsetWidth;
            cartPanel.classList.add('is-bump');
          }
        }
      }
      prevMobCount = itemCount;
    }
    if (typeof scannerRefreshCart === 'function') scannerRefreshCart();
  }

  container.querySelectorAll('.js-pf').forEach((b) => {
    b.addEventListener('click', () => {
      container.querySelectorAll('.js-pf').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      typeFilter = b.dataset.pf;
      renderProducts();
    });
  });

  searchIn.addEventListener('input', () => { searchText = searchIn.value; renderProducts(); });

  searchIn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchIn.value.trim();
      if (!q) return;
      if (findAndAddByBarcode(q, false)) {
        searchIn.value = '';
        searchText = '';
        renderProducts();
      }
    }
  });

  const creditWrap = container.querySelector('#pos-credit-cust-wrap');
  const creditSel = container.querySelector('#pos-credit-cust');

  container.querySelectorAll('.pay-chip').forEach((chip) => {
    chip.addEventListener('click', async () => {
      container.querySelectorAll('.pay-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      payMethod = chip.dataset.pay;
      if (payMethod === 'Credit') {
        creditWrap.style.display = 'flex';
        if (customers.length === 0) {
          const cSnap = await getDocs(collection(db, 'users', shopId, 'customers'));
          customers = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        }
        creditSel.innerHTML = customers.length === 0
          ? '<option value="">No customers yet (add in Naya Potha)</option>'
          : '<option value="">Choose customer...</option>' + customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.mobile || '')})</option>`).join('');
      } else {
        creditWrap.style.display = 'none';
      }
    });
  });

  discountIn.addEventListener('input', renderCart);
  tenderedIn.addEventListener('input', renderCart);
  container.querySelector('#pos-clear-cart').addEventListener('click', () => {
    cart.clear();
    discountIn.value = '0';
    tenderedIn.value = '';
    msgEl.innerHTML = '';
    renderCart();
  });

  function showReceiptModal(sale, defaultPhone = '') {
    const itemsHtml = sale.items.map((it) => `
      <div style="display:flex;justify-content:space-between;gap:8px;">
        <span>${esc(it.name)} x${it.quantity}${it.unit === 'kg' || it.unit === 'L' ? it.unit : ''}</span>
        <span>${Number(it.total).toLocaleString('en-US')}</span>
      </div>
    `).join('');

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card modal-card view-enter">
          <div id="thermal-print-area" class="thermal-paper">
            <div style="text-align:center;font-weight:700;font-size:14px;">${esc(profile.shopName || 'POS Podda')}</div>
            ${profile.shopAddress ? `<div style="text-align:center;font-size:11px;">${esc(profile.shopAddress)}</div>` : ''}
            ${profile.shopMobile ? `<div style="text-align:center;font-size:11px;">Tel: ${esc(profile.shopMobile)}</div>` : ''}
            ${profile.vatNumber ? `<div style="text-align:center;font-size:11px;">VAT Reg: ${esc(profile.vatNumber)}</div>` : ''}
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div>Bill: ${esc(sale.invoiceNumber)} · ${esc(sale.paymentMethod)}</div>
            <div>Date: ${new Date().toLocaleString()}</div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            ${itemsHtml}
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            ${sale.discount > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Discount</span><span>-${sale.discount.toLocaleString('en-US')}</span></div>` : ''}
            ${sale.vatAmount > 0 ? `<div style="display:flex;justify-content:space-between;"><span>VAT (${sale.vatPercentage || 18}%)</span><span>${Number(sale.vatAmount).toLocaleString('en-US')}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:14px;">
              <span>TOTAL</span><span>LKR ${sale.totalAmount.toLocaleString('en-US')}</span>
            </div>
            <div style="text-align:center;margin-top:10px;font-size:11px;">${esc(profile.invoiceFooterMessage || 'Thank you! Come again.')}</div>
          </div>
          <div class="field" style="margin-top:12px;">
            <label for="rec-phone">Customer Mobile (for WhatsApp / SMS)</label>
            <input id="rec-phone" class="input" type="tel" maxlength="25" value="${esc(defaultPhone)}" placeholder="0771234567 or +61412345678 (optional)">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
            <button type="button" id="rec-wa-btn" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">WhatsApp</button>
            <button type="button" id="rec-sms-btn" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">SMS</button>
            <button type="button" id="rec-pdf-btn" class="btn btn-soft" style="font-size:12px;padding:9px 6px;">PDF Bill</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button type="button" id="rec-print-btn" class="btn btn-primary">Print Receipt</button>
            <button type="button" id="rec-close-btn" class="btn btn-ghost">Done</button>
          </div>
        </div>
      </div>
    `;
    const getPhone = () => modalHost.querySelector('#rec-phone').value.trim();
    modalHost.querySelector('#rec-wa-btn').addEventListener('click', () => openWhatsApp(getPhone(), formatSaleText(profile, sale)));
    modalHost.querySelector('#rec-sms-btn').addEventListener('click', () => openSms(getPhone(), formatSaleText(profile, sale)));
    modalHost.querySelector('#rec-pdf-btn').addEventListener('click', () => sharePdf(buildSaleDoc(profile, sale), `${sale.invoiceNumber}.pdf`, `${profile.shopName || 'POS Podda'} - ${sale.invoiceNumber}`, formatSaleText(profile, sale)));
    modalHost.querySelector('#rec-print-btn').addEventListener('click', () => printDoc(buildSaleDoc(profile, sale)));
    modalHost.querySelector('#rec-close-btn').addEventListener('click', () => { modalHost.innerHTML = ''; });
  }

  parkBtn.addEventListener('click', async () => {
    if (cart.size === 0) {
      if (window.showAppToast) window.showAppToast('Add items to hold a bill.', true);
      return;
    }
    const label = await promptDialog({
      title: 'Hold / Park Bill',
      label: 'Label for this held bill (optional)',
      placeholder: 'e.g. Table 2 or Blue Shirt Customer',
      defaultValue: `Bill #${getParkedBills().length + 1}`,
      confirmText: 'Hold Bill'
    });
    if (label === null) return;
    const list = getParkedBills();
    list.unshift({
      id: Date.now().toString(36),
      label: label.trim() || `Bill #${list.length + 1}`,
      discount: Number(discountIn.value || 0),
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      items: Array.from(cart.values())
    });
    saveParkedBills(list);
    cart.clear();
    discountIn.value = '0';
    tenderedIn.value = '';
    renderCart();
    if (window.showAppToast) window.showAppToast('Bill held. Tap Parked to resume anytime.');
  });

  parkedBtn.addEventListener('click', () => {
    const list = getParkedBills();
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h2 style="font-family:var(--font-display);font-size:19px;margin:0;">Parked Bills (${list.length})</h2>
            <button type="button" id="pk-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
          </div>
          ${list.length === 0 ? '<p style="color:var(--text-muted);font-size:13px;">No parked bills right now.</p>' : `
            <div style="display:grid;gap:10px;max-height:55vh;overflow-y:auto;">
              ${list.map((b, i) => `
                <div class="app-card" style="padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                  <div>
                    <div style="font-weight:700;font-size:14px;">${esc(b.label)}</div>
                    <div style="font-size:12px;color:var(--text-muted);">${b.items.length} item(s) · ${esc(b.createdAt)}</div>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-primary js-pk-res" data-i="${i}" style="padding:7px 12px;font-size:12px;">Resume</button>
                    <button type="button" class="btn btn-soft js-pk-del" data-i="${i}" style="padding:7px 10px;font-size:12px;color:#DC2626;">Delete</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;
    modalHost.querySelector('#pk-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelectorAll('.js-pk-res').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.i);
        const cur = getParkedBills();
        const picked = cur.splice(idx, 1)[0];
        if (picked) {
          cart.clear();
          picked.items.forEach((it) => cart.set(it.key, it));
          discountIn.value = String(picked.discount || 0);
          saveParkedBills(cur);
          renderCart();
        }
        modalHost.innerHTML = '';
      });
    });
    modalHost.querySelectorAll('.js-pk-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.i);
        const cur = getParkedBills();
        cur.splice(idx, 1);
        saveParkedBills(cur);
        parkedBtn.click();
      });
    });
  });

  container.querySelector('#pos-cam-scan').addEventListener('click', async () => {
    stopScanner();
    modalHost.innerHTML = `
      <div class="pos-scanner-overlay" role="dialog" aria-label="Continuous Barcode Scanner">
        <div class="pos-scanner-top">
          <div class="pos-scanner-bar">
            <strong style="font-family:var(--font-display);font-size:15px;">Scan Items</strong>
            <div style="display:flex;gap:8px;align-items:center;">
              <button type="button" id="scan-torch" class="btn btn-soft" style="padding:6px 12px;font-size:12px;background:rgba(255,255,255,0.14);color:#F8FAFC;border:1px solid rgba(255,255,255,0.2);">Flash: Off</button>
              <button type="button" id="scan-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;color:#F8FAFC;border-color:rgba(255,255,255,0.3);">Close</button>
            </div>
          </div>
          <div class="pos-scanner-video-wrap">
            <video id="scan-video" playsinline muted></video>
            <div class="pos-scanner-reticle" aria-hidden="true"></div>
          </div>
          <div id="scan-status" class="pos-scanner-status">Starting camera...</div>
        </div>
        <div class="pos-scanner-bottom">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--border-subtle,#E2E8F0);">
            <strong style="font-family:var(--font-display);font-size:15px;">Scanned Bill (<span id="scan-count">0</span>)</strong>
            <span style="font-size:11.5px;color:var(--text-muted);">Camera stays open</span>
          </div>
          <div id="scan-items" class="pos-scanner-items"></div>
          <div class="pos-scanner-footer">
            <div>
              <div style="font-size:11px;color:var(--text-muted);font-weight:600;">NET TOTAL</div>
              <div id="scan-total" style="font-family:var(--font-mono);font-size:18px;font-weight:700;color:var(--brand-cerulean);">LKR 0</div>
            </div>
            <button type="button" id="scan-checkout" class="btn btn-primary" style="padding:11px 18px;">Done &amp; Checkout</button>
          </div>
        </div>
      </div>
    `;

    const statusEl = modalHost.querySelector('#scan-status');
    const videoEl = modalHost.querySelector('#scan-video');
    const torchBtn = modalHost.querySelector('#scan-torch');
    const scanItemsEl = modalHost.querySelector('#scan-items');
    const scanCountEl = modalHost.querySelector('#scan-count');
    const scanTotalEl = modalHost.querySelector('#scan-total');

    function setStatus(text, tone = '') {
      statusEl.textContent = text;
      statusEl.className = 'pos-scanner-status' + (tone ? ` is-${tone}` : '');
    }

    function renderScannerBill() {
      const { net } = calcTotals();
      let count = 0;
      cart.forEach((it) => { count += it.product.stockType === 'weight' ? 1 : it.qty; });
      scanCountEl.textContent = String(count);
      scanTotalEl.textContent = `LKR ${net.toLocaleString('en-US')}`;

      if (cart.size === 0) {
        scanItemsEl.innerHTML = '<div style="padding:28px 12px;text-align:center;color:var(--text-muted);font-size:13px;">No items scanned yet. Point the camera at a barcode above to add items.</div>';
        return;
      }

      scanItemsEl.innerHTML = Array.from(cart.values()).reverse().map((item) => {
        const lineTotal = Math.round(item.unitPrice * item.qty * 100) / 100;
        const qtyLabel = item.product.stockType === 'weight' ? `${item.qty} ${esc(item.unitLabel)}` : `${item.qty}`;
        return `
          <div class="cart-row" style="background:var(--bg-deep,#F8FAFC);border-radius:12px;padding:10px 12px;">
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.product.name)}</div>
              <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--brand-cerulean);">LKR ${lineTotal.toLocaleString('en-US')}</div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn js-sc-qty" data-act="dec" data-k="${esc(item.key)}">-</button>
              <span style="font-family:var(--font-mono);font-weight:700;min-width:24px;text-align:center;font-size:12px;">${qtyLabel}</span>
              <button type="button" class="qty-btn js-sc-qty" data-act="inc" data-k="${esc(item.key)}">+</button>
            </div>
          </div>
        `;
      }).join('');

      scanItemsEl.querySelectorAll('.js-sc-qty').forEach((b) => {
        b.addEventListener('click', () => {
          const item = cart.get(b.dataset.k);
          if (!item) return;
          const step = item.product.stockType === 'weight' ? 0.25 : 1;
          if (b.dataset.act === 'inc') item.qty = Number((item.qty + step).toFixed(3));
          else if (item.qty > step) item.qty = Number((item.qty - step).toFixed(3));
          else cart.delete(b.dataset.k);
          renderCart();
        });
      });
    }

    scannerRefreshCart = renderScannerBill;
    renderScannerBill();

    const closeScan = () => {
      stopScanner();
      modalHost.innerHTML = '';
    };
    modalHost.querySelector('#scan-close').addEventListener('click', closeScan);
    modalHost.querySelector('#scan-checkout').addEventListener('click', () => {
      closeScan();
      openMobileCart();
    });

    torchBtn.addEventListener('click', async () => {
      const track = scanStream && scanStream.getVideoTracks ? scanStream.getVideoTracks()[0] : null;
      if (!track || typeof track.applyConstraints !== 'function') {
        if (window.showAppToast) window.showAppToast('Flash is not available on this camera.', true);
        return;
      }
      const next = !torchOn;
      try {
        await track.applyConstraints({ advanced: [{ torch: next }] });
        torchOn = next;
        torchBtn.textContent = torchOn ? 'Flash: On' : 'Flash: Off';
        torchBtn.style.background = torchOn ? '#F59E0B' : 'rgba(255,255,255,0.14)';
        torchBtn.style.color = torchOn ? '#0F172A' : '#F8FAFC';
      } catch {
        if (window.showAppToast) window.showAppToast('This device/browser does not support camera flash control.', true);
      }
    });

    if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('Camera barcode detection is not supported here. Use Chrome on Android or a USB/Bluetooth scanner.', 'warn');
      return;
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      videoEl.srcObject = scanStream;
      await videoEl.play();
      setStatus('Point camera at a barcode — keeps scanning continuously.');
      const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'] });
      const lastSeen = new Map();
      const COOLDOWN_MS = 1800;

      const tick = async () => {
        if (!scanStream) return;
        try {
          const codes = await detector.detect(videoEl);
          if (codes && codes.length > 0) {
            const rawOrig = String(codes[0].rawValue || '').trim();
            const raw = rawOrig.toLowerCase();
            const now = Date.now();
            const prevAt = lastSeen.get(raw) || 0;
            if (raw && now - prevAt >= COOLDOWN_MS) {
              lastSeen.set(raw, now);
              const match = products.find((p) => (p.barcode || '').toLowerCase() === raw);
              if (match) {
                handleTileTap(match);
                setStatus(`Added: ${match.name}`, 'ok');
              } else {
                if (window.posPlayBeep) window.posPlayBeep(false);
                setStatus(`Not found: ${rawOrig}`, 'warn');
              }
            }
          }
        } catch {}
        scanRaf = requestAnimationFrame(tick);
      };
      scanRaf = requestAnimationFrame(tick);
    } catch (err) {
      setStatus(err && err.message ? err.message : 'Could not access camera.', 'warn');
    }
  });

  async function openLankaQrConfirmModal({ amount, invoiceNumber }) {
    let qrImgHtml = '';
    let qrHint = '';
    const amtStr = `LKR ${Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    if (profile.lankaQrPayload) {
      try {
        const dyn = buildDynamicLankaQr(profile.lankaQrPayload, { amount, billNumber: invoiceNumber });
        const url = await renderQrDataUrl(dyn, 240);
        qrImgHtml = `<img src="${url}" alt="LankaQR Payment" style="width:220px;height:220px;border-radius:14px;background:#fff;padding:8px;border:1px solid var(--border-subtle,#E2E8F0);">`;
        qrHint = `<div class="pill-badge pill-badge--ok" style="margin-top:10px;">Exact amount pre-filled — customer just scans &amp; pays</div>`;
      } catch {
        qrHint = `<div class="alert-err" style="margin-top:10px;">Could not generate dynamic QR. Use your counter sticker and confirm below.</div>`;
      }
    } else if (profile.lankaQrImage && isSafeImageDataUrl(profile.lankaQrImage)) {
      qrImgHtml = `<img src="${profile.lankaQrImage}" alt="Static LankaQR" style="width:220px;height:220px;object-fit:contain;border-radius:14px;background:#fff;padding:8px;border:1px solid var(--border-subtle,#E2E8F0);">`;
      qrHint = `<div class="pill-badge pill-badge--warn" style="margin-top:10px;">Static QR — ask customer to enter ${esc(amtStr)}</div>`;
    } else {
      qrHint = `
        <div class="alert-ok" style="margin-top:10px;text-align:left;">
          No LankaQR configured yet. Use your counter sticker for now, or add your LankaQR in Settings for auto-filled bill amounts.
          <div style="margin-top:8px;"><button type="button" id="lqr-go-set" class="btn btn-soft" style="padding:5px 10px;font-size:12px;">Go to Settings</button></div>
        </div>
      `;
    }

    return new Promise((resolve) => {
      modalHost.innerHTML = `
        <div class="modal-backdrop">
          <div class="app-card app-card--accent modal-card view-enter" style="text-align:center;max-width:410px;">
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">LANKAQR CHECKOUT · ${esc(invoiceNumber)}</div>
            <h2 style="font-family:var(--font-display);font-size:20px;margin:4px 0;">${esc(profile.lankaQrMerchantName || profile.shopName || 'POS Podda')}</h2>
            <div style="font-family:var(--font-display);font-size:28px;font-weight:800;color:var(--brand-cerulean);margin:4px 0 14px;">${esc(amtStr)}</div>
            <div>${qrImgHtml}</div>
            ${qrHint}
            <p style="font-size:12.5px;color:var(--text-muted);margin:12px 0 16px;">Wait for your bank app/SMS confirmation before completing the sale.</p>
            <div style="display:grid;gap:8px;">
              <button type="button" id="lqr-confirm-pay" class="btn btn-primary" style="width:100%;padding:13px;">Confirm Payment Received &amp; Complete Sale</button>
              <button type="button" id="lqr-cancel-pay" class="btn btn-ghost" style="width:100%;">Cancel</button>
            </div>
          </div>
        </div>
      `;
      const goSet = modalHost.querySelector('#lqr-go-set');
      if (goSet) {
        goSet.addEventListener('click', () => {
          modalHost.innerHTML = '';
          resolve(false);
          navigate('settings');
        });
      }
      modalHost.querySelector('#lqr-confirm-pay').addEventListener('click', () => {
        modalHost.innerHTML = '';
        resolve(true);
      });
      modalHost.querySelector('#lqr-cancel-pay').addEventListener('click', () => {
        modalHost.innerHTML = '';
        resolve(false);
      });
    });
  }

  completeBtn.addEventListener('click', async () => {
    if (cart.size === 0) return;
    msgEl.innerHTML = '';
    completeBtn.disabled = true;
    completeBtn.textContent = 'Checking Shift...';

    try {
      const { sub, disc, vat, vatRate, net, tendered, change } = calcTotals();
      const customerId = payMethod === 'Credit' ? creditSel.value : '';
      if (payMethod === 'Credit' && !customerId) {
        throw new Error('Please select a customer for Credit (Naya Potha) sales.');
      }

      const activeShift = await ensureActiveShift({ db, shopId, profile, activeStaff, modalHost, reason: 'completing this sale' });
      if (!activeShift) {
        return;
      }
      const invoiceNumber = 'INV-' + Date.now().toString().slice(-6);
      if (payMethod === 'LankaQR') {
        completeBtn.textContent = 'Awaiting LankaQR...';
        const confirmed = await openLankaQrConfirmModal({ amount: net, invoiceNumber });
        if (!confirmed) return;
      }
      completeBtn.textContent = 'Saving Sale...';

      const items = Array.from(cart.values()).map((it) => ({
        productId: it.product.id,
        name: it.product.name,
        price: it.unitPrice,
        costPrice: it.unitCost,
        quantity: it.qty,
        unit: it.unitLabel,
        notes: it.notes || null,
        linkedStockUsed: it.linkedStockUsed || [],
        total: Math.round(it.unitPrice * it.qty * 100) / 100
      }));

      const nowTs = Timestamp.now();
      const batch = writeBatch(db);
      const saleRef = doc(collection(db, 'shops', shopId, 'sales'));
      const saleData = {
        id: saleRef.id,
        invoiceNumber,
        shopId,
        userId: profile.uid,
        cashierId: activeStaff ? activeStaff.id : profile.uid,
        cashierName: activeStaff ? activeStaff.name : (profile.name || 'Owner'),
        customerId: customerId || null,
        items,
        productIds: Array.from(new Set(items.map((i) => i.productId))),
        subtotal: sub,
        discount: disc,
        vatAmount: vat,
        vatPercentage: profile.isVatRegistered ? vatRate : 0,
        totalAmount: net,
        paymentMethod: payMethod.toUpperCase(),
        amountPaid: payMethod === 'Credit' ? 0 : net,
        isFullyPaid: payMethod !== 'Credit',
        amountTendered: tendered || net,
        changeAmount: change,
        status: 'completed',
        timestamp: nowTs,
        createdAt: nowTs
      };
      batch.set(saleRef, saleData);

      if (customerId) {
        batch.update(doc(db, 'users', shopId, 'customers', customerId), {
          currentBalance: increment(net)
        });
      }

      const field = payMethod === 'Card' ? 'cardSales' : (payMethod === 'LankaQR' ? 'qrSales' : (payMethod === 'Credit' ? 'creditSales' : 'cashSales'));
      batch.update(activeShift.ref, {
        [field]: increment(net),
        totalSales: increment(net),
        transactionCount: increment(1)
      });

      // Aggregate all stock deductions per productId so direct sales + service consumables never collide
      const deductions = new Map();
      cart.forEach((it) => {
        if (!isServiceItem(it.product)) {
          deductions.set(it.product.id, (deductions.get(it.product.id) || 0) + it.qty);
        }
        (it.linkedStockUsed || []).forEach((l) => {
          const usedQty = Number(l.quantity || 0) * it.qty;
          if (usedQty > 0) {
            deductions.set(l.productId, (deductions.get(l.productId) || 0) + usedQty);
          }
        });
      });

      deductions.forEach((deductQty, pid) => {
        const prod = products.find((p) => p.id === pid);
        if (prod) {
          const nextStock = Math.max(0, Number((Number(prod.currentStock || 0) - deductQty).toFixed(3)));
          batch.update(doc(db, 'users', shopId, 'products', pid), { currentStock: nextStock });
        }
      });

      const { queuedOffline } = await commitOfflineSafe(batch.commit());
      if (window.showAppToast) {
        window.showAppToast(
          queuedOffline
            ? `Sale ${invoiceNumber} saved offline · will sync when reconnected.`
            : `Sale ${invoiceNumber} saved!`
        );
      }
      cart.clear();
      discountIn.value = '0';
      tenderedIn.value = '';
      renderCart();
      closeMobileCart();
      const custMobile = customerId ? (customers.find((c) => c.id === customerId)?.mobile || '') : '';
      showReceiptModal(saleData, custMobile);
      maybeAutoPrint(buildSaleDoc(profile, saleData));
    } catch (err) {
      msgEl.innerHTML = '<div class="alert-err"></div>';
      msgEl.firstElementChild.textContent = err?.message || 'Could not complete sale.';
    } finally {
      completeBtn.textContent = 'Complete Sale & Receipt';
      completeBtn.disabled = cart.size === 0;
    }
  });

  renderCart();

  function openShortcutsModal() {
    const rows = [
      ['Scan anytime', 'USB / Bluetooth barcode scanner adds items without focusing search'],
      ['F2 or /', 'Focus Search / Barcode input'],
      ['F4 or Ctrl+Enter', 'Complete Sale & Print Receipt'],
      ['F6', 'Hold / Park current bill'],
      ['F7', 'Open Parked Bills'],
      ['F8', 'Focus Cash Received'],
      ['F9', 'Focus Discount'],
      ['Alt+1 / 2 / 3', 'Switch to Cash / Card / Credit'],
      ['Esc', 'Close popup or clear search'],
      ['?', 'Show this shortcut guide']
    ];
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h2 style="font-family:var(--font-display);font-size:19px;margin:0;">POS Keyboard Shortcuts</h2>
            <button type="button" id="keys-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
          </div>
          <div style="display:grid;gap:8px;font-size:13px;">
            ${rows.map(([k, desc]) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:6px 0;border-bottom:1px dashed var(--border-medium);">
                <code style="font-family:var(--font-mono);font-weight:700;background:var(--bg-deep);padding:3px 8px;border-radius:6px;">${k}</code>
                <span style="color:var(--text-secondary);text-align:right;">${desc}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    modalHost.querySelector('#keys-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
  }

  container.querySelector('#pos-keys-btn').addEventListener('click', openShortcutsModal);
  container.querySelectorAll('.js-qcash').forEach((btn) => {
    btn.addEventListener('click', () => {
      const amt = btn.dataset.amt === 'exact' ? calcTotals().net : Number(btn.dataset.amt || 0);
      tenderedIn.value = String(amt);
      renderCart();
    });
  });

  let scanBuf = '';
  let scanLastTs = 0;

  function findAndAddByBarcode(rawCode, notifyMissing = true) {
    const q = String(rawCode || '').trim().toLowerCase();
    if (!q) return false;
    const exact = products.find((p) => (p.barcode || '').trim().toLowerCase() === q) ||
                  products.find((p) => (p.name || '').trim().toLowerCase() === q);
    if (exact) {
      handleTileTap(exact);
      return true;
    }
    if (window.posPlayBeep) window.posPlayBeep(false);
    if (notifyMissing && window.showAppToast) {
      window.showAppToast(`Barcode "${String(rawCode).trim()}" not found.`, true);
    }
    return false;
  }

  function onKeyDown(e) {
    const tag = (e.target && e.target.tagName) || '';
    const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const hasModal = modalHost.innerHTML.trim() !== '';

    if (e.key === 'Escape') {
      scanBuf = '';
      scanLastTs = 0;
      if (hasModal) {
        stopScanner();
        modalHost.innerHTML = '';
      } else if (cartPanel && cartPanel.classList.contains('is-open')) {
        closeMobileCart();
      } else if (searchIn.value) {
        searchIn.value = '';
        searchText = '';
        renderProducts();
      }
      return;
    }

    if (e.key === 'F2' || (e.key === '/' && !inInput && !hasModal)) {
      scanBuf = '';
      e.preventDefault();
      searchIn.focus();
      searchIn.select();
      return;
    }

    if (e.key === '?' && !inInput && !hasModal) {
      scanBuf = '';
      e.preventDefault();
      openShortcutsModal();
      return;
    }

    if (hasModal) {
      scanBuf = '';
      return;
    }

    if (e.key === 'F4' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      if (!completeBtn.disabled) {
        e.preventDefault();
        completeBtn.click();
      }
      return;
    }
    if (e.key === 'F6') { e.preventDefault(); parkBtn.click(); return; }
    if (e.key === 'F7') { e.preventDefault(); parkedBtn.click(); return; }
    if (e.key === 'F8') { e.preventDefault(); tenderedIn.focus(); tenderedIn.select(); return; }
    if (e.key === 'F9') { e.preventDefault(); discountIn.focus(); discountIn.select(); return; }

    if (e.altKey && (e.key === '1' || e.key === '2' || e.key === '3')) {
      e.preventDefault();
      const map = { '1': 'Cash', '2': 'Card', '3': 'Credit' };
      const chip = container.querySelector(`.pay-chip[data-pay="${map[e.key]}"]`);
      if (chip) chip.click();
      return;
    }

    // Leave all form inputs (#pos-search, #pos-discount, #pos-tendered, etc.) untouched
    if (inInput || (e.target && e.target.isContentEditable)) {
      scanBuf = '';
      return;
    }

    const now = Date.now();
    if (e.key === 'Enter' && scanBuf.length >= 3 && (now - scanLastTs) < 250) {
      e.preventDefault();
      e.stopPropagation();
      const code = scanBuf;
      scanBuf = '';
      scanLastTs = 0;
      findAndAddByBarcode(code, true);
      return;
    }

    if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (now - scanLastTs > 150) scanBuf = '';
      if (scanBuf.length < 64) scanBuf += e.key;
      scanLastTs = now;
    }
  }
  window.addEventListener('keydown', onKeyDown);

  function addItemByName(productName, qty = 1) {
    const target = String(productName || '').trim().toLowerCase();
    if (!target) return { ok: false, error: 'Product name is required.' };
    const prod = products.find((p) => String(p.name || '').trim().toLowerCase() === target)
      || products.find((p) => String(p.name || '').trim().toLowerCase().includes(target));
    if (!prod) return { ok: false, error: `Product "${productName}" not found.` };
    const safeQty = Number(qty);
    addStandardItem(prod, Number.isFinite(safeQty) && safeQty > 0 ? safeQty : 1);
    return { ok: true, name: prod.name, qty: Number.isFinite(safeQty) && safeQty > 0 ? safeQty : 1, unit: prod.baseUnit || 'pcs' };
  }
  window.posAddItemByName = addItemByName;

  const q = query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true));
  const unsub = onSnapshot(q, (snap) => {
    products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
    if (window.__posPendingAdd) {
      const req = window.__posPendingAdd;
      window.__posPendingAdd = null;
      const res = addItemByName(req.productName, req.qty);
      if (window.showAppToast) {
        window.showAppToast(res.ok ? `Added ${res.qty} ${res.unit} of ${res.name} to cart.` : res.error, !res.ok);
      }
    }
  }, (err) => {
    gridEl.innerHTML = `<div class="alert-err" style="grid-column:1/-1;">${esc(err.message || 'Error loading products')}</div>`;
  });

  return () => { delete window.posAddItemByName; window.removeEventListener('keydown', onKeyDown); stopScanner(); unsub(); };
}
