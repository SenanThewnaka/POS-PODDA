import { getFirestoreModule } from '../firebase.js';
import { getPrintSettings, savePrintSettings, getShopLogo, saveShopLogo, support, listPaired, pairPrinter, selectPrinter, isConnected, printDoc, buildTestDoc } from '../printing.js?v=20261224c';
import { esc, validateText, validatePhone, validateVatNumber, isSafeImageDataUrl } from '../validation.js?v=20261224c';
import { parseLankaQr, buildDynamicLankaQr, renderQrDataUrl, decodeQrFromImageElement } from '../lankaqr.js?v=20270101a';

export async function renderSettings(container, { profile, onRefreshProfile }) {
  const { db, doc, updateDoc } = await getFirestoreModule();

  container.innerHTML = `
    <div class="view-enter">
      <div style="margin-bottom:18px;">
        <h1 style="font-family:var(--font-display);font-size:24px;margin:0;">Shop &amp; Receipt Settings</h1>
        <p style="margin:2px 0 0;font-size:13px;color:var(--text-muted);">Customize your shop details, upload a logo, and preview 58mm, 80mm, or A4 bills live.</p>
      </div>

      <div class="pos-layout">
        <form id="set-form" class="app-card app-card--accent" style="padding:24px;">
          <div class="field"><label for="st-shop">Shop Name</label><input id="st-shop" class="input" required minlength="2" maxlength="100" value="${esc(profile.shopName || '')}"></div>
          <div class="field"><label for="st-addr">Shop Address</label><input id="st-addr" class="input" maxlength="300" value="${esc(profile.shopAddress || '')}" placeholder="No. 12, Main Street, Colombo"></div>
          <div class="field"><label for="st-mob">Shop Phone</label><input id="st-mob" class="input" type="tel" maxlength="25" value="${esc(profile.shopMobile || profile.mobile || '')}" placeholder="0771234567 or +61412345678"></div>
          <div class="field"><label for="st-foot">Receipt Footer Message</label><input id="st-foot" class="input" maxlength="500" value="${esc(profile.invoiceFooterMessage || 'Thank you! Come again.')}"></div>
          <div class="field">
            <label>Shop Logo (for Thermal &amp; A4 Bills)</label>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <input id="st-logo-file" type="file" accept="image/*" style="display:none;">
              <button type="button" id="st-logo-pick" class="btn btn-soft">Upload Logo</button>
              <button type="button" id="st-logo-clear" class="btn btn-soft" style="display:none;color:#DC2626;">Remove</button>
              <img id="st-logo-thumb" alt="Shop logo" style="display:none;height:36px;max-width:110px;object-fit:contain;border:1px solid var(--border-subtle,#E2E8F0);border-radius:6px;padding:2px;background:#fff;">
            </div>
            <div style="display:flex;align-items:center;gap:8px;margin-top:8px;">
              <input id="st-print-logo" type="checkbox" ${getPrintSettings().printLogo ? 'checked' : ''} style="width:16px;height:16px;">
              <label for="st-print-logo" style="font-size:12.5px;font-weight:600;margin:0;">Print logo on receipt / invoice</label>
            </div>
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">Compressed and synced to cloud for all devices &amp; cashiers.</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;margin:8px 0 12px;">
            <input id="st-vat" type="checkbox" ${profile.isVatRegistered ? 'checked' : ''} style="width:18px;height:18px;">
            <label for="st-vat" style="font-size:13.5px;font-weight:700;">VAT Registered Shop</label>
          </div>
          <div id="st-vat-fields" style="display:${profile.isVatRegistered ? 'grid' : 'none'};grid-template-columns:1.4fr 1fr;gap:10px;margin-bottom:14px;">
            <div class="field" style="margin:0;"><label for="st-vat-num">VAT Reg. Number</label><input id="st-vat-num" class="input" maxlength="50" value="${esc(profile.vatNumber || '')}" placeholder="123456789-7000"></div>
            <div class="field" style="margin:0;"><label for="st-vat-pct">VAT %</label><input id="st-vat-pct" class="input" type="number" min="0" max="100" step="0.5" value="${Number(profile.vatPercentage || 18)}"></div>
          </div>
          <button type="submit" id="st-save" class="btn btn-primary" style="width:100%;padding:13px;">Save Shop Settings</button>
        </form>

        <div class="app-card" style="padding:22px;min-width:0;overflow:hidden;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:600;">LIVE RECEIPT PREVIEW</div>
            <div id="pv-tabs" style="display:flex;gap:6px;">
              <button type="button" class="btn btn-soft pv-tab" data-fmt="thermal58" style="padding:5px 10px;font-size:11.5px;">58mm</button>
              <button type="button" class="btn btn-soft pv-tab" data-fmt="thermal80" style="padding:5px 10px;font-size:11.5px;">80mm</button>
              <button type="button" class="btn btn-soft pv-tab" data-fmt="a4" style="padding:5px 10px;font-size:11.5px;">A4</button>
            </div>
          </div>
          <div id="pv-stage" style="max-width:100%;overflow-x:auto;padding:4px 0;"></div>
        </div>
      </div>

      <div id="lankaqr-card" class="app-card app-card--accent" style="padding:24px;margin-top:20px;"></div>
      <div id="print-card" class="app-card app-card--accent" style="padding:24px;margin-top:20px;"></div>
    </div>
  `;

  const lqrCard = container.querySelector('#lankaqr-card');
  let lqrPayload = profile.lankaQrPayload || '';
  let lqrMerchantName = profile.lankaQrMerchantName || '';
  let lqrImage = profile.lankaQrImage || '';

  async function drawLankaQrCard() {
    const hasDyn = Boolean(lqrPayload);
    const hasImg = Boolean(lqrImage && isSafeImageDataUrl(lqrImage));
    const badge = hasDyn
      ? '<span class="pill-badge pill-badge--ok" style="font-size:10px;">DYNAMIC AMOUNT READY</span>'
      : (hasImg ? '<span class="pill-badge pill-badge--warn" style="font-size:10px;">STATIC QR IMAGE</span>' : '<span class="pill-badge" style="font-size:10px;">NOT CONFIGURED</span>');

    lqrCard.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 style="font-family:var(--font-display);font-size:20px;margin:0;">LankaQR Customer Payments</h2>
            ${badge}
          </div>
          <p style="margin:4px 0 0;font-size:13px;color:var(--text-muted);">
            Upload your bank's LankaQR sticker or paste its EMVCo QR string. POS Podda will automatically fill the exact bill total when customers scan at checkout.
          </p>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;align-items:start;">
        <div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <input id="lqr-file" type="file" accept="image/*" style="display:none;">
            <button type="button" id="lqr-upload-btn" class="btn btn-soft">Upload LankaQR Image</button>
            ${(hasDyn || hasImg) ? '<button type="button" id="lqr-clear-btn" class="btn btn-ghost" style="color:#DC2626;">Remove LankaQR</button>' : ''}
          </div>
          <div class="field">
            <label for="lqr-raw">Or Paste EMVCo / LankaQR String</label>
            <textarea id="lqr-raw" class="input" rows="3" maxlength="1000" placeholder="000201010211...5802LK...6304XXXX" style="font-family:var(--font-mono);font-size:12px;">${esc(lqrPayload)}</textarea>
            <div id="lqr-parse-msg" style="font-size:12px;margin-top:4px;color:var(--text-muted);">
              ${lqrMerchantName ? `Merchant: <strong>${esc(lqrMerchantName)}</strong>` : 'Any Sri Lankan bank LankaQR (ComBank Q+, HNB Solo, Sampath WePay, FriMi, Genie, BOC, People\'s) works.'}
            </div>
          </div>
          <button type="button" id="lqr-save-btn" class="btn btn-primary">Save LankaQR Settings</button>
        </div>

        <div id="lqr-preview-box" style="text-align:center;padding:16px;border:1px dashed var(--border-medium);border-radius:14px;background:var(--bg-deep);">
          <div style="font-size:12px;color:var(--text-muted);">No LankaQR configured yet.</div>
        </div>
      </div>
    `;

    const prevBox = lqrCard.querySelector('#lqr-preview-box');
    const parseMsg = lqrCard.querySelector('#lqr-parse-msg');
    const rawIn = lqrCard.querySelector('#lqr-raw');

    async function updateLqrPreview() {
      if (lqrPayload) {
        const res = parseLankaQr(lqrPayload);
        if (res.valid) {
          lqrMerchantName = res.merchantName || lqrMerchantName;
          parseMsg.innerHTML = `<span style="color:#059669;font-weight:700;">✓ Valid EMVCo QR${res.merchantName ? ` · ${esc(res.merchantName)}` : ''}${res.merchantCity ? ` (${esc(res.merchantCity)})` : ''}</span>`;
          try {
            const dyn = buildDynamicLankaQr(res.payload, { amount: 1250, billNumber: 'INV-TEST' });
            const url = await renderQrDataUrl(dyn, 180);
            prevBox.innerHTML = `
              <img src="${url}" alt="LankaQR Preview" style="width:168px;height:168px;border-radius:10px;background:#fff;padding:6px;">
              <div style="font-size:11.5px;color:#059669;font-weight:700;margin-top:6px;">Dynamic Preview: LKR 1,250.00</div>
            `;
          } catch {
            prevBox.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">Dynamic LankaQR ready.</div>';
          }
          return;
        }
        parseMsg.innerHTML = `<span style="color:#DC2626;font-weight:600;">${esc(res.error)}</span>`;
      }
      if (lqrImage && isSafeImageDataUrl(lqrImage)) {
        prevBox.innerHTML = `
          <img src="${lqrImage}" alt="Static LankaQR" style="width:168px;height:168px;object-fit:contain;border-radius:10px;background:#fff;padding:6px;">
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">Static QR Image (manual amount)</div>
        `;
      } else {
        prevBox.innerHTML = '<div style="font-size:12px;color:var(--text-muted);">Upload your LankaQR image or paste the QR string to preview.</div>';
      }
    }

    await updateLqrPreview();

    rawIn.addEventListener('input', () => {
      lqrPayload = rawIn.value.trim();
      if (!lqrPayload) lqrMerchantName = '';
      updateLqrPreview();
    });

    const fileIn = lqrCard.querySelector('#lqr-file');
    lqrCard.querySelector('#lqr-upload-btn').addEventListener('click', () => fileIn.click());
    fileIn.addEventListener('change', () => {
      const file = fileIn.files && fileIn.files[0];
      if (!file) return;
      if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
        if (window.showAppToast) window.showAppToast('Please choose a PNG, JPG, WebP, or GIF image.', true);
        fileIn.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = async () => {
          let decoded = null;
          try { decoded = await decodeQrFromImageElement(img); } catch {}
          const parsed = decoded ? parseLankaQr(decoded) : null;
          if (parsed && parsed.valid) {
            lqrPayload = parsed.payload;
            lqrMerchantName = parsed.merchantName || '';
            lqrImage = '';
            rawIn.value = lqrPayload;
            await updateLqrPreview();
            if (window.showAppToast) window.showAppToast('Dynamic LankaQR detected! Exact bill amounts will auto-fill for customers.');
          } else {
            const scale = Math.min(1, 360 / Math.max(1, img.width), 360 / Math.max(1, img.height));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            lqrImage = c.toDataURL('image/png');
            lqrPayload = '';
            lqrMerchantName = '';
            rawIn.value = '';
            await updateLqrPreview();
            if (window.showAppToast) window.showAppToast('Static QR image loaded. Customers will enter the bill amount manually.');
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    lqrCard.querySelector('#lqr-save-btn').addEventListener('click', async () => {
      const saveBtn = lqrCard.querySelector('#lqr-save-btn');
      if (lqrPayload) {
        const check = parseLankaQr(lqrPayload);
        if (!check.valid) {
          if (window.showAppToast) window.showAppToast(check.error, true);
          return;
        }
        lqrPayload = check.payload;
        lqrMerchantName = check.merchantName || '';
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          lankaQrPayload: lqrPayload || null,
          lankaQrMerchantName: lqrMerchantName || null,
          lankaQrImage: lqrImage || null
        });
        if (window.showAppToast) window.showAppToast('LankaQR settings saved!');
        if (onRefreshProfile) await onRefreshProfile();
      } catch (err) {
        if (window.showAppToast) window.showAppToast(err?.message || 'Could not save LankaQR settings', true);
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save LankaQR Settings';
      }
    });

    const clearBtn = lqrCard.querySelector('#lqr-clear-btn');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        clearBtn.disabled = true;
        try {
          await updateDoc(doc(db, 'users', profile.uid), {
            lankaQrPayload: null,
            lankaQrMerchantName: null,
            lankaQrImage: null
          });
          lqrPayload = '';
          lqrMerchantName = '';
          lqrImage = '';
          if (window.showAppToast) window.showAppToast('LankaQR removed.');
          if (onRefreshProfile) await onRefreshProfile();
        } catch (err) {
          if (window.showAppToast) window.showAppToast(err?.message || 'Failed to remove LankaQR', true);
          clearBtn.disabled = false;
        }
      });
    }
  }

  drawLankaQrCard();

  const printCard = container.querySelector('#print-card');

  async function drawPrinting() {
    const s = getPrintSettings();
    const sup = support();
    const transports = [['usb', 'USB'], ['serial', 'Serial (COM)'], ['bluetooth', 'Bluetooth']].filter(([k]) => sup[k]);
    const direct = s.mode === 'direct' && s.paper !== 'a4';
    const paired = direct && transports.some(([k]) => k === s.transport) ? await listPaired(s.transport) : [];
    const savedLabel = s.printer && s.printer.transport === s.transport ? s.printer.label : '';

    printCard.innerHTML = `
      <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 4px;">Printing</h2>
      <p style="margin:0 0 16px;font-size:13px;color:var(--text-muted);">Saved on this device. Choose paper, auto-print, and the printer to use.</p>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
        <div class="field">
          <label for="pr-paper">Paper</label>
          <select id="pr-paper" class="input">
            <option value="thermal80" ${s.paper === 'thermal80' ? 'selected' : ''}>Thermal 80mm</option>
            <option value="thermal58" ${s.paper === 'thermal58' ? 'selected' : ''}>Thermal 58mm</option>
            <option value="a4" ${s.paper === 'a4' ? 'selected' : ''}>A4 invoice</option>
          </select>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Auto-fits universal thermal printheads (70mm safe on 80mm rolls, 46mm safe on 58mm rolls).</div>
        </div>
        <div class="field">
          <label for="pr-mode">Print method</label>
          <select id="pr-mode" class="input" ${s.paper === 'a4' ? 'disabled' : ''}>
            <option value="direct" ${direct ? 'selected' : ''}>Direct to printer (no dialog)</option>
            <option value="browser" ${!direct ? 'selected' : ''}>Browser print dialog</option>
          </select>
        </div>
        ${s.paper !== 'a4' ? `
          <div class="field">
            <label for="pr-margin">Side Padding (for printer gap)</label>
            <select id="pr-margin" class="input">
              <option value="0" ${Number(s.marginMm || 0) === 0 ? 'selected' : ''}>0mm (Auto Safe)</option>
              <option value="2" ${Number(s.marginMm || 0) === 2 ? 'selected' : ''}>2mm</option>
              <option value="4" ${Number(s.marginMm || 0) === 4 ? 'selected' : ''}>4mm</option>
              <option value="6" ${Number(s.marginMm || 0) === 6 ? 'selected' : ''}>6mm</option>
            </select>
          </div>
        ` : ''}
      </div>

      ${s.paper === 'thermal80' ? `
        <label style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:700;margin:6px 0;cursor:pointer;">
          <input id="pr-narrow80" type="checkbox" ${s.narrow80 ? 'checked' : ''} style="width:18px;height:18px;">
          Narrow 80mm mode (42 cols / 66mm — for older/compact printers)
        </label>
      ` : ''}

      <label style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:700;margin:6px 0;cursor:pointer;">
        <input id="pr-auto" type="checkbox" ${s.auto ? 'checked' : ''} style="width:18px;height:18px;">
        Print automatically after checkout
      </label>
      <label style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:700;margin:6px 0;cursor:pointer;">
        <input id="pr-drawer" type="checkbox" ${s.drawer ? 'checked' : ''} style="width:18px;height:18px;">
        Open cash drawer on cash sales (direct printing)
      </label>

      ${s.paper === 'a4' ? '<div class="alert-ok" style="margin-top:12px;">A4 invoices always use the browser print dialog. Browsers cannot print A4 silently.</div>' : ''}

      ${direct ? `
        <div style="margin-top:16px;padding-top:16px;border-top:1px dashed var(--border-medium);">
          ${transports.length === 0 ? `<div class="alert-err">This browser cannot print directly (no USB, Serial or Bluetooth support). Use Chrome or Edge, or choose Browser print dialog.${sup.secure ? '' : ' (A secure https connection is required.)'}</div>` : `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
              <div class="field">
                <label for="pr-transport">Connection</label>
                <select id="pr-transport" class="input">
                  ${transports.map(([k, l]) => `<option value="${k}" ${s.transport === k ? 'selected' : ''}>${l}</option>`).join('')}
                </select>
              </div>
              ${s.transport === 'serial' ? `
                <div class="field">
                  <label for="pr-baud">Baud rate</label>
                  <select id="pr-baud" class="input">
                    ${[9600, 19200, 38400, 57600, 115200].map((b) => `<option value="${b}" ${Number(s.baud) === b ? 'selected' : ''}>${b}</option>`).join('')}
                  </select>
                </div>` : ''}
            </div>

            <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);margin:6px 0 8px;">PRINTERS ALREADY CONNECTED TO THIS BROWSER</div>
            <div id="pr-list" style="display:grid;gap:8px;margin-bottom:12px;">
              ${paired.length === 0 ? '<div style="font-size:13px;color:var(--text-muted);padding:10px 12px;background:var(--bg-deep);border-radius:12px;">No paired printer yet. Click "Pair new printer" and pick yours.</div>' : ''}
              ${paired.map((p, i) => `
                <button type="button" class="app-card app-card--interactive js-pr-pick" data-i="${i}" style="padding:10px 14px;display:flex;justify-content:space-between;align-items:center;text-align:left;">
                  <span style="font-weight:700;font-size:13.5px;">${esc(p.label)}</span>
                  ${savedLabel === p.label && isConnected() ? '<span class="pill-badge pill-badge--ok">Connected</span>' : (savedLabel === p.label ? '<span class="pill-badge">Selected</span>' : '<span class="pill-badge">Use this</span>')}
                </button>`).join('')}
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              <button type="button" id="pr-pair" class="btn btn-ghost">Pair new printer</button>
              <button type="button" id="pr-test" class="btn btn-primary">Test print</button>
              <span id="pr-status" style="font-size:12.5px;color:var(--text-muted);">${isConnected() ? 'Printer connected.' : (savedLabel ? `Saved: ${esc(savedLabel)} (not connected yet)` : 'No printer selected.')}</span>
            </div>
            <p style="margin:12px 0 0;font-size:12px;color:var(--text-muted);">Works in Chrome and Edge (and Android Chrome). Safari and iPhone cannot print directly. They use the browser dialog. On Windows, a USB printer may need the WinUSB driver; otherwise use Serial or Bluetooth.</p>
          `}
        </div>` : `
        <p style="margin:12px 0 0;font-size:12px;color:var(--text-muted);">Browser print uses your computer's normal print dialog. Tip: on a desktop Chrome shortcut, the <code>--kiosk-printing</code> flag skips the dialog and uses the default printer.</p>
        <div style="margin-top:12px;"><button type="button" id="pr-test" class="btn btn-primary">Test print</button></div>`}
    `;

    const apply = (patch) => { savePrintSettings(patch); drawPrinting(); if (window.showAppToast) window.showAppToast('Printing settings saved.'); };
    const q = (sel) => printCard.querySelector(sel);

    q('#pr-paper').addEventListener('change', (e) => {
      const paper = e.target.value;
      apply(paper === 'a4' ? { paper, mode: 'browser' } : { paper });
    });
    const modeSel = q('#pr-mode');
    if (modeSel) modeSel.addEventListener('change', (e) => apply({ mode: e.target.value }));
    const marginSel = q('#pr-margin');
    if (marginSel) marginSel.addEventListener('change', (e) => apply({ marginMm: Number(e.target.value || 0) }));
    const narrowChk = q('#pr-narrow80');
    if (narrowChk) narrowChk.addEventListener('change', (e) => apply({ narrow80: e.target.checked }));
    q('#pr-auto').addEventListener('change', (e) => { savePrintSettings({ auto: e.target.checked }); if (window.showAppToast) window.showAppToast('Printing settings saved.'); });
    q('#pr-drawer').addEventListener('change', (e) => { savePrintSettings({ drawer: e.target.checked }); if (window.showAppToast) window.showAppToast('Printing settings saved.'); });

    const trSel = q('#pr-transport');
    if (trSel) trSel.addEventListener('change', (e) => apply({ transport: e.target.value }));
    const baudSel = q('#pr-baud');
    if (baudSel) baudSel.addEventListener('change', (e) => apply({ baud: Number(e.target.value) }));

    printCard.querySelectorAll('.js-pr-pick').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await selectPrinter(paired[Number(btn.dataset.i)]);
          if (window.showAppToast) window.showAppToast('Printer connected.');
        } catch (err) {
          if (window.showAppToast) window.showAppToast(err.message || 'Could not connect.', true);
        }
        drawPrinting();
      });
    });

    const pairBtn = q('#pr-pair');
    if (pairBtn) {
      pairBtn.addEventListener('click', async () => {
        try {
          await pairPrinter(getPrintSettings().transport);
          if (window.showAppToast) window.showAppToast('Printer paired and connected.');
        } catch (err) {
          if (err && err.name !== 'NotFoundError' && window.showAppToast) window.showAppToast(err.message || 'Pairing failed.', true);
        }
        drawPrinting();
      });
    }

    q('#pr-test').addEventListener('click', async () => {
      const liveProfile = {
        ...profile,
        shopName: container.querySelector('#st-shop').value.trim() || profile.shopName,
        shopAddress: container.querySelector('#st-addr').value.trim(),
        shopMobile: container.querySelector('#st-mob').value.trim(),
        invoiceFooterMessage: container.querySelector('#st-foot').value.trim() || 'Thank you! Come again.',
        vatNumber: (container.querySelector('#st-vat-num')?.value || '').trim()
      };
      await printDoc(buildTestDoc(liveProfile));
      drawPrinting();
    });
  }

  drawPrinting();

  const sIn = container.querySelector('#st-shop');
  const aIn = container.querySelector('#st-addr');
  const mIn = container.querySelector('#st-mob');
  const fIn = container.querySelector('#st-foot');
  const logoFile = container.querySelector('#st-logo-file');
  const logoPick = container.querySelector('#st-logo-pick');
  const logoClear = container.querySelector('#st-logo-clear');
  const logoThumb = container.querySelector('#st-logo-thumb');
  const printLogoCb = container.querySelector('#st-print-logo');
  const pvStage = container.querySelector('#pv-stage');
  let pvFmt = getPrintSettings().paper || 'thermal80';

  const shopId = profile.shopId || profile.uid;

  async function compressShopLogo(file) {
    const dataSrc = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read the selected image file.'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image.'));
      el.src = dataSrc;
    });

    function renderCandidates(maxW, maxH, qualities) {
      const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const out = [];

      const webpCanvas = document.createElement('canvas');
      webpCanvas.width = w;
      webpCanvas.height = h;
      webpCanvas.getContext('2d').drawImage(img, 0, 0, w, h);
      for (const q of qualities) {
        const u = webpCanvas.toDataURL('image/webp', q);
        if (u.startsWith('data:image/webp') && isSafeImageDataUrl(u)) out.push(u);
      }

      const jpgCanvas = document.createElement('canvas');
      jpgCanvas.width = w;
      jpgCanvas.height = h;
      const jCtx = jpgCanvas.getContext('2d');
      jCtx.fillStyle = '#FFFFFF';
      jCtx.fillRect(0, 0, w, h);
      jCtx.drawImage(img, 0, 0, w, h);
      for (const q of qualities) {
        const u = jpgCanvas.toDataURL('image/jpeg', q);
        if (isSafeImageDataUrl(u)) out.push(u);
      }
      return out;
    }

    let candidates = renderCandidates(240, 120, [0.72, 0.55, 0.40]);
    candidates.sort((a, b) => a.length - b.length);
    let best = candidates[0] || '';
    if (!best || best.length > 35000) {
      const smaller = renderCandidates(180, 90, [0.50, 0.35]);
      const combined = [...candidates, ...smaller].sort((a, b) => a.length - b.length);
      best = combined[0] || '';
    }
    if (!best || best.length > 60000) {
      throw new Error('Logo image is still too large after compression. Please try a simpler image.');
    }
    const comma = best.indexOf(',');
    const sizeKb = (((best.length - comma - 1) * 0.75) / 1024).toFixed(1);
    return { dataUrl: best, sizeKb };
  }

  function syncLogoUi() {
    const rawLogo = profile.shopLogo || getShopLogo();
    const logo = isSafeImageDataUrl(rawLogo) ? rawLogo : '';
    logoThumb.src = logo || '';
    logoThumb.style.display = logo ? 'block' : 'none';
    logoClear.style.display = logo ? 'inline-flex' : 'none';
  }

  function syncPreview() {
    const shop = esc(sIn.value || 'POS Podda');
    const addr = esc(aIn.value || '');
    const mob = mIn.value ? 'Tel: ' + esc(mIn.value) : '';
    const foot = esc(fIn.value || 'Thank you! Come again.');
    const rawLogo = printLogoCb.checked ? (profile.shopLogo || getShopLogo()) : '';
    const logo = isSafeImageDataUrl(rawLogo) ? rawLogo : '';

    container.querySelectorAll('.pv-tab').forEach((b) => {
      const active = b.dataset.fmt === pvFmt;
      b.style.background = active ? 'var(--brand-cerulean)' : '';
      b.style.color = active ? '#fff' : '';
    });

    if (pvFmt === 'a4') {
      const logoImg = logo ? `<img src="${logo}" alt="Logo" style="max-height:42px;max-width:120px;object-fit:contain;display:block;margin-bottom:6px;">` : '';
      pvStage.innerHTML = `
        <div style="background:#fff;color:#0F172A;border:1px solid #CBD5E1;border-radius:6px;padding:18px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:11.5px;box-shadow:0 2px 8px rgba(15,23,42,.06);">
          <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:14px;">
            <div>${logoImg}<div style="font-size:16px;font-weight:700;">${shop}</div><div style="color:#475569;font-size:10.5px;">${addr}${mob ? '<br>' + mob : ''}</div></div>
            <div style="text-align:right;"><div style="font-size:16px;font-weight:700;">INVOICE</div><div style="color:#475569;font-size:10.5px;">No: INV-1001<br>Payment: Cash</div></div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr><th style="text-align:left;border-bottom:1.5px solid #0F172A;padding:4px;">Item</th><th style="text-align:right;border-bottom:1.5px solid #0F172A;padding:4px;">Qty</th><th style="text-align:right;border-bottom:1.5px solid #0F172A;padding:4px;">Total</th></tr></thead>
            <tbody>
              <tr><td style="padding:4px;border-bottom:1px solid #E2E8F0;">Anchor Milk 400g</td><td style="text-align:right;padding:4px;border-bottom:1px solid #E2E8F0;">1</td><td style="text-align:right;padding:4px;border-bottom:1px solid #E2E8F0;">1,080</td></tr>
              <tr><td style="padding:4px;border-bottom:1px solid #E2E8F0;">Maliban Marie</td><td style="text-align:right;padding:4px;border-bottom:1px solid #E2E8F0;">1</td><td style="text-align:right;padding:4px;border-bottom:1px solid #E2E8F0;">130</td></tr>
            </tbody>
          </table>
          <div style="margin-top:10px;text-align:right;font-weight:700;font-size:13px;">TOTAL: LKR 1,210</div>
          <div style="margin-top:16px;text-align:center;color:#475569;font-size:10.5px;">${foot}</div>
        </div>`;
      return;
    }

    const w = pvFmt === 'thermal58' ? '220px' : '300px';
    const logoBlock = logo ? `<div style="text-align:center;margin-bottom:6px;"><img src="${logo}" alt="Logo" style="max-width:${pvFmt === 'thermal58' ? '110px' : '150px'};max-height:44px;object-fit:contain;"></div>` : '';
    pvStage.innerHTML = `
      <div class="thermal-paper" style="width:${w};max-width:100%;margin:0 auto;">
        ${logoBlock}
        <div style="text-align:center;font-weight:700;font-size:14px;">${shop}</div>
        <div style="text-align:center;font-size:11px;">${addr}</div>
        <div style="text-align:center;font-size:11px;">${mob}</div>
        <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
        <div style="display:flex;justify-content:space-between;"><span>Anchor Milk 400g x1</span><span>1,080</span></div>
        <div style="display:flex;justify-content:space-between;"><span>Maliban Marie x1</span><span>130</span></div>
        <div style="border-top:1px dashed #94A3B8;margin:8px 0;"></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;"><span>TOTAL</span><span>LKR 1,210</span></div>
        <div style="text-align:center;margin-top:10px;font-size:11px;">${foot}</div>
      </div>`;
  }

  container.querySelectorAll('.pv-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      pvFmt = btn.dataset.fmt;
      syncPreview();
    });
  });

  logoPick.addEventListener('click', () => logoFile.click());
  logoClear.addEventListener('click', async () => {
    logoClear.disabled = true;
    try {
      await updateDoc(doc(db, 'users', shopId), { shopLogo: null });
      profile.shopLogo = null;
      saveShopLogo('');
      syncLogoUi();
      syncPreview();
      if (window.showAppToast) window.showAppToast('Shop logo removed from cloud.');
    } catch (err) {
      if (window.showAppToast) window.showAppToast(err.message || 'Could not remove logo.', true);
    } finally {
      logoClear.disabled = false;
    }
  });
  printLogoCb.addEventListener('change', () => {
    savePrintSettings({ printLogo: printLogoCb.checked });
    syncPreview();
  });
  logoFile.addEventListener('change', async () => {
    const file = logoFile.files && logoFile.files[0];
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
      if (window.showAppToast) window.showAppToast('Please choose a PNG, JPG, WebP, or GIF image.', true);
      logoFile.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      if (window.showAppToast) window.showAppToast('Logo file must be smaller than 5 MB.', true);
      logoFile.value = '';
      return;
    }
    const prevLabel = logoPick.textContent;
    logoPick.disabled = true;
    logoPick.textContent = 'Uploading...';
    try {
      const { dataUrl, sizeKb } = await compressShopLogo(file);
      await updateDoc(doc(db, 'users', shopId), { shopLogo: dataUrl });
      profile.shopLogo = dataUrl;
      saveShopLogo(dataUrl);
      syncLogoUi();
      syncPreview();
      if (window.showAppToast) window.showAppToast(`Shop logo compressed (${sizeKb} KB) and saved to cloud.`);
    } catch (err) {
      if (window.showAppToast) window.showAppToast(err.message || 'Logo upload failed.', true);
    } finally {
      logoPick.disabled = false;
      logoPick.textContent = prevLabel;
      logoFile.value = '';
    }
  });

  syncLogoUi();
  syncPreview();
  [sIn, aIn, mIn, fIn].forEach((el) => el.addEventListener('input', syncPreview));

  const vatChk = container.querySelector('#st-vat');
  const vatFields = container.querySelector('#st-vat-fields');
  vatChk.addEventListener('change', () => {
    vatFields.style.display = vatChk.checked ? 'grid' : 'none';
  });

  container.querySelector('#set-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#st-save');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    try {
      const shopCheck = validateText(sIn.value, { label: 'Shop name', required: true, min: 2, max: 100 });
      if (!shopCheck.ok) throw new Error(shopCheck.error);
      const addrCheck = validateText(aIn.value, { label: 'Shop address', required: false, max: 300 });
      if (!addrCheck.ok) throw new Error(addrCheck.error);
      const mobCheck = validatePhone(mIn.value, { label: 'Shop phone', required: false });
      if (!mobCheck.ok) throw new Error(mobCheck.error);
      const footCheck = validateText(fIn.value, { label: 'Receipt footer', required: false, max: 500 });
      if (!footCheck.ok) throw new Error(footCheck.error);
      const vatCheck = validateVatNumber(container.querySelector('#st-vat-num').value);
      if (!vatCheck.ok) throw new Error(vatCheck.error);

      await updateDoc(doc(db, 'users', profile.uid), {
        shopName: shopCheck.value,
        shopAddress: addrCheck.value,
        shopMobile: mobCheck.value,
        invoiceFooterMessage: footCheck.value,
        isVatRegistered: vatChk.checked,
        vatNumber: vatCheck.value || null,
        vatPercentage: Math.max(0, Math.min(100, Number(container.querySelector('#st-vat-pct').value || 18)))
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
