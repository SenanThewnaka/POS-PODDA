import { getFirestoreModule } from '../firebase.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function renderSettings(container, { profile, onRefreshProfile }) {
  const { db, doc, updateDoc } = await getFirestoreModule();

  container.innerHTML = `
    <div class="view-enter">
      <div style="margin-bottom:18px;">
        <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Shop &amp; Thermal Receipt Settings</h1>
        <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Customize your shop details and preview your 58mm thermal bill live.</p>
      </div>

      <div class="pos-layout">
        <form id="set-form" class="app-card app-card--accent" style="padding:24px;">
          <div class="field"><label for="st-shop">Shop Name</label><input id="st-shop" class="input" required value="${esc(profile.shopName || '')}"></div>
          <div class="field"><label for="st-addr">Shop Address</label><input id="st-addr" class="input" value="${esc(profile.shopAddress || '')}" placeholder="No. 12, Main Street, Colombo"></div>
          <div class="field"><label for="st-mob">Shop Phone</label><input id="st-mob" class="input" value="${esc(profile.shopMobile || profile.mobile || '')}"></div>
          <div class="field"><label for="st-foot">Receipt Footer Message</label><input id="st-foot" class="input" value="${esc(profile.invoiceFooterMessage || 'Thank you! Come again.')}"></div>
          <div style="display:flex;align-items:center;gap:10px;margin:8px 0 18px;">
            <input id="st-vat" type="checkbox" ${profile.isVatRegistered ? 'checked' : ''} style="width:18px;height:18px;">
            <label for="st-vat" style="font-size:13.5px;font-weight:700;">VAT Registered Shop (${Number(profile.vatPercentage || 18)}%)</label>
          </div>
          <button type="submit" id="st-save" class="btn btn-primary" style="width:100%;padding:13px;">Save Shop Settings</button>
        </form>

        <div class="app-card" style="padding:22px;">
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:600;margin-bottom:10px;">LIVE 58MM THERMAL PREVIEW</div>
          <div class="thermal-paper">
            <div id="pv-shop" style="text-align:center;font-weight:700;font-size:14px;">${esc(profile.shopName || 'POS Podda')}</div>
            <div id="pv-addr" style="text-align:center;font-size:11px;">${esc(profile.shopAddress || '')}</div>
            <div id="pv-mob" style="text-align:center;font-size:11px;">${profile.shopMobile ? 'Tel: ' + esc(profile.shopMobile) : ''}</div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div style="display:flex;justify-content:space-between;"><span>Anchor Milk 400g x1</span><span>1,080</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Maliban Marie x1</span><span>130</span></div>
            <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
            <div style="display:flex;justify-content:space-between;font-weight:700;"><span>TOTAL</span><span>LKR 1,210</span></div>
            <div id="pv-foot" style="text-align:center;margin-top:10px;font-size:11px;">${esc(profile.invoiceFooterMessage || 'Thank you! Come again.')}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  const sIn = container.querySelector('#st-shop');
  const aIn = container.querySelector('#st-addr');
  const mIn = container.querySelector('#st-mob');
  const fIn = container.querySelector('#st-foot');

  function syncPreview() {
    container.querySelector('#pv-shop').textContent = sIn.value || 'POS Podda';
    container.querySelector('#pv-addr').textContent = aIn.value || '';
    container.querySelector('#pv-mob').textContent = mIn.value ? 'Tel: ' + mIn.value : '';
    container.querySelector('#pv-foot').textContent = fIn.value || 'Thank you! Come again.';
  }
  [sIn, aIn, mIn, fIn].forEach((el) => el.addEventListener('input', syncPreview));

  container.querySelector('#set-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#st-save');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        shopName: sIn.value.trim(),
        shopAddress: aIn.value.trim(),
        shopMobile: mIn.value.trim(),
        invoiceFooterMessage: fIn.value.trim(),
        isVatRegistered: container.querySelector('#st-vat').checked
      });
      if (window.showAppToast) window.showAppToast('Shop settings saved!');
      if (onRefreshProfile) await onRefreshProfile();
    } catch (err) {
      if (window.showAppToast) window.showAppToast(err.message || 'Save failed', true);
      btn.disabled = false;
      btn.textContent = 'Save Shop Settings';
    }
  });
}
