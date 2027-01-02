import { esc, isSafeImageDataUrl } from '../validation.js?v=20261224c';
import { buildDynamicLankaQr, renderQrDataUrl } from '../lankaqr.js?v=20270101a';

const LIVE_KEY = 'pospodda_live_cart_v1';

export function publishLiveCart(payload) {
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify({ ...payload, updatedAt: Date.now() }));
  } catch {}
}

export function renderCustomerDisplay(container, { profile }) {
  const shopName = profile?.shopName || 'POS Podda';

  async function renderState() {
    let state = null;
    try {
      state = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null');
    } catch {}

    const items = Array.isArray(state?.items) ? state.items : [];
    const net = Number(state?.net || 0);
    const payMethod = String(state?.payMethod || 'Cash');
    const lqrPayload = state?.lankaQrPayload || profile?.lankaQrPayload || '';
    const lqrImage = state?.lankaQrImage || profile?.lankaQrImage || '';
    const invoiceNumber = state?.invoiceNumber || 'LIVE';

    let qrHtml = '';
    if (net > 0 && lqrPayload) {
      try {
        const dyn = buildDynamicLankaQr(lqrPayload, { amount: net, billNumber: invoiceNumber });
        const url = await renderQrDataUrl(dyn, 260);
        qrHtml = `
          <div style="text-align:center;">
            <img src="${url}" alt="LankaQR" style="width:230px;height:230px;border-radius:16px;background:#fff;padding:10px;box-shadow:0 8px 24px rgba(15,23,42,.12);">
            <div style="margin-top:10px;font-weight:700;color:#059669;font-size:14px;">Scan with any Sri Lankan bank app · Exact amount pre-filled</div>
          </div>
        `;
      } catch {}
    } else if (net > 0 && lqrImage && isSafeImageDataUrl(lqrImage)) {
      qrHtml = `
        <div style="text-align:center;">
          <img src="${lqrImage}" alt="LankaQR" style="width:230px;height:230px;object-fit:contain;border-radius:16px;background:#fff;padding:10px;box-shadow:0 8px 24px rgba(15,23,42,.12);">
          <div style="margin-top:10px;font-weight:600;color:var(--text-muted);font-size:13px;">Scan &amp; enter LKR ${net.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="view-enter" style="min-height:calc(100vh - 80px);display:flex;flex-direction:column;justify-content:center;padding:16px;">
        <div class="app-card app-card--accent" style="padding:28px;max-width:980px;width:100%;margin:0 auto;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px;border-bottom:1px dashed var(--border-medium);padding-bottom:14px;">
            <div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">CUSTOMER DISPLAY</div>
              <h1 style="font-family:var(--font-display);font-size:26px;margin:2px 0 0;">${esc(state?.shopName || shopName)}</h1>
            </div>
            <div style="text-align:right;">
              <div style="font-size:12px;color:var(--text-muted);font-weight:600;">${esc(payMethod.toUpperCase())} TOTAL</div>
              <div style="font-family:var(--font-display);font-size:38px;font-weight:800;color:var(--brand-cerulean);line-height:1.1;">LKR ${net.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            </div>
          </div>

          ${items.length === 0 ? `
            <div style="text-align:center;padding:48px 16px;">
              <img src="assets/3d/pos-terminal.png" alt="Welcome" style="width:92px;height:92px;object-fit:contain;margin-bottom:12px;">
              <h2 style="font-family:var(--font-display);font-size:22px;margin:0 0 6px;">Welcome! / ආයුබෝවන්! / வணக்கம்!</h2>
              <p style="margin:0;color:var(--text-muted);font-size:14px;">Your live bill total and LankaQR will appear here as items are scanned.</p>
            </div>
          ` : `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;align-items:center;">
              <div style="display:grid;gap:8px;max-height:360px;overflow-y:auto;">
                ${items.map((it) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:12px;background:var(--bg-deep);font-size:15px;">
                    <div><strong>${esc(it.name)}</strong><div style="font-size:12px;color:var(--text-muted);">${it.qty} × LKR ${Number(it.unitPrice || 0).toLocaleString('en-US')}</div></div>
                    <strong style="font-family:var(--font-mono);">LKR ${(Number(it.unitPrice || 0) * Number(it.qty || 1)).toLocaleString('en-US')}</strong>
                  </div>
                `).join('')}
              </div>
              <div style="display:flex;align-items:center;justify-content:center;">
                ${qrHtml || `<div style="text-align:center;color:var(--text-muted);font-size:14px;">Thank you for shopping at<br><strong>${esc(state?.shopName || shopName)}</strong></div>`}
              </div>
            </div>
          `}
        </div>
      </div>
    `;
  }

  renderState();
  const onStorage = (e) => {
    if (!e.key || e.key === LIVE_KEY) renderState();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
