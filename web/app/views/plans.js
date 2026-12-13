const CYCLES = {
  monthly: { label: '1 Month', plus: 1500, pro: 2900, plusNote: 'Standard monthly billing', proNote: 'Standard monthly billing' },
  quarterly: { label: '3 Months', plus: 4200, pro: 7900, plusNote: 'Save Rs. 300', proNote: 'Save Rs. 800' },
  semi_annual: { label: '6 Months', plus: 7900, pro: 14900, plusNote: 'Save Rs. 1,100', proNote: 'Save Rs. 2,500' },
  yearly: { label: '1 Year', plus: 14900, pro: 27900, plusNote: 'Best Value · Save Rs. 3,100', proNote: 'Best Value · Save Rs. 6,900' }
};

const BANK_DETAILS = {
  accountName: 'SYNTHORA SOFTWARE',
  bank: 'HNB (Hatton National Bank)',
  accountNo: '154020194181',
  branch: 'Athurugiriya',
  whatsappDisplay: '072 936 7491',
  whatsappIntl: '94729367491'
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderPlans(container, { profile }) {
  let cycleKey = 'quarterly';
  const currentPlan = (profile.plan || 'trial').toUpperCase();

  container.innerHTML = `
    <div class="view-enter">
      <div class="app-card app-card--accent" style="padding:20px 22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px;">
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="assets/3d/shield-pay.png" alt="Upgrade Plan" style="width:58px;height:58px;object-fit:contain;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-family:var(--font-mono);font-size:11.5px;color:var(--brand-cerulean);font-weight:600;">CURRENT PLAN: ${currentPlan}</span>
              <span class="pill-badge pill-badge--ok" style="font-size:10px;">BANK TRANSFER ACTIVE</span>
              <span class="pill-badge" style="font-size:10px;">ONLINE PAYMENTS COMING SOON</span>
            </div>
            <h1 style="font-family:var(--font-display);font-size:22px;margin:4px 0 4px;">Activate or Upgrade via Bank Transfer (LKR)</h1>
            <p style="margin:0;font-size:13px;color:var(--text-muted);">Transfer to our HNB account and send your payment receipt on WhatsApp (<strong>${BANK_DETAILS.whatsappDisplay}</strong>) for quick activation. Online Card / LankaQR (PayHere) is coming soon.</p>
          </div>
        </div>
      </div>

      <div class="toggle-wrap" style="margin-bottom:22px;">
        <div class="billing-toggle" role="group" aria-label="Billing Cycle">
          <button type="button" class="cycle-btn" data-cycle="monthly">1 Month</button>
          <button type="button" class="cycle-btn active" data-cycle="quarterly">3 Months <span class="save-pill">Popular</span></button>
          <button type="button" class="cycle-btn" data-cycle="semi_annual">6 Months</button>
          <button type="button" class="cycle-btn" data-cycle="yearly">1 Year <span class="save-pill">Best Value</span></button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:18px;">
        <article class="app-card" style="padding:24px;display:flex;flex-direction:column;">
          <span class="card-index">01 · SINGLE COUNTER</span>
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">POS Podda Plus (+)</h2>
          <p class="plan-desc">Unlimited sales, Digital Naya Potha, GRN &amp; single-counter lock.</p>
          <div>
            <span id="inapp-plus-price" class="plan-amount">LKR 4,200</span>
            <span id="inapp-plus-per" class="plan-period">/ 3 months</span>
          </div>
          <div id="inapp-plus-note" class="plan-meta">Save Rs. 300</div>
          <ul class="plan-features">
            <li><span class="check-circle">✓</span>Unlimited Sales &amp; Thermal Receipts</li>
            <li><span class="check-circle">✓</span>Customer Credit Book (Naya Potha)</li>
            <li><span class="check-circle">✓</span>Supplier GRN Management</li>
          </ul>
          <button type="button" class="btn btn-primary js-bank-btn" data-tier="plus" style="width:100%;margin-bottom:8px;">Pay via Bank Transfer</button>
          <button type="button" class="btn btn-ghost" disabled style="width:100%;opacity:.6;cursor:not-allowed;">Online Payment (PayHere) — Coming Soon</button>
        </article>

        <article class="app-card app-card--accent" style="padding:24px;display:flex;flex-direction:column;">
          <span class="card-index">02 · MULTI-STAFF &amp; ANALYTICS</span>
          <h2 style="font-family:var(--font-display);font-size:20px;margin:0 0 6px;">POS Podda Pro</h2>
          <p class="plan-desc">Unlimited devices, multi-cashier roles, margin masking &amp; P&amp;L.</p>
          <div>
            <span id="inapp-pro-price" class="plan-amount">LKR 7,900</span>
            <span id="inapp-pro-per" class="plan-period">/ 3 months</span>
          </div>
          <div id="inapp-pro-note" class="plan-meta">Save Rs. 800</div>
          <ul class="plan-features">
            <li><span class="check-circle">✓</span>Everything in Plus (+) Included</li>
            <li><span class="check-circle">✓</span>Unlimited Concurrent Devices</li>
            <li><span class="check-circle">✓</span>Profit &amp; Loss (P&amp;L) &amp; Staff Logins</li>
          </ul>
          <button type="button" class="btn btn-primary js-bank-btn" data-tier="pro" style="width:100%;margin-bottom:8px;">Pay via Bank Transfer</button>
          <button type="button" class="btn btn-ghost" disabled style="width:100%;opacity:.6;cursor:not-allowed;">Online Payment (PayHere) — Coming Soon</button>
        </article>
      </div>

      <div class="app-card" style="margin-top:18px;padding:18px 20px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">BANK TRANSFER DETAILS</div>
            <div style="font-size:14px;font-weight:700;margin-top:4px;">${BANK_DETAILS.accountName} · ${BANK_DETAILS.bank}</div>
            <div style="font-family:var(--font-mono);font-size:13px;color:var(--text-muted);margin-top:2px;">
              Acc No: <strong>${BANK_DETAILS.accountNo}</strong> · Branch: <strong>${BANK_DETAILS.branch}</strong>
            </div>
          </div>
          <button type="button" id="plans-copy-acc" class="btn btn-soft">Copy Account No.</button>
        </div>
      </div>

      <div class="app-card" style="margin-top:14px;padding:14px 18px;font-size:12.5px;color:var(--text-secondary);text-align:center;">
        Governed by our
        <a href="/terms" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Terms &amp; Conditions</a>,
        <a href="/refund" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Return &amp; Refund Policy</a>, and
        <a href="/privacy" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Privacy Policy</a>.
      </div>
    </div>
    <div id="plans-modal-host"></div>
  `;

  function updatePrices() {
    const c = CYCLES[cycleKey];
    container.querySelector('#inapp-plus-price').textContent = `LKR ${c.plus.toLocaleString('en-US')}`;
    container.querySelector('#inapp-plus-per').textContent = `/ ${c.label.toLowerCase()}`;
    container.querySelector('#inapp-plus-note').textContent = c.plusNote;
    container.querySelector('#inapp-pro-price').textContent = `LKR ${c.pro.toLocaleString('en-US')}`;
    container.querySelector('#inapp-pro-per').textContent = `/ ${c.label.toLowerCase()}`;
    container.querySelector('#inapp-pro-note').textContent = c.proNote;
  }

  async function copyAcc() {
    try {
      await navigator.clipboard.writeText(BANK_DETAILS.accountNo);
      if (window.showAppToast) window.showAppToast(`Account ${BANK_DETAILS.accountNo} copied!`);
    } catch {
      if (window.showAppToast) window.showAppToast(`Account No: ${BANK_DETAILS.accountNo}`);
    }
  }

  container.querySelector('#plans-copy-acc').addEventListener('click', copyAcc);

  container.querySelectorAll('.cycle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.cycle-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      cycleKey = btn.dataset.cycle;
      updatePrices();
    });
  });

  const modalHost = container.querySelector('#plans-modal-host');

  function openBankModal(tier) {
    const c = CYCLES[cycleKey];
    const amount = tier === 'pro' ? c.pro : c.plus;
    const planLabel = tier === 'pro' ? 'POS Podda Pro' : 'POS Podda Plus (+)';
    const waMsg = [
      'Hello POS Podda,',
      `I have made a bank transfer for *${planLabel}* (${c.label}) — *LKR ${amount.toLocaleString('en-US')}*.`,
      `Shop: ${profile.shopName || 'My Shop'}`,
      profile.shopCode ? `Shop Code: ${profile.shopCode}` : '',
      `Email: ${profile.email || ''}`,
      'Attached is my payment receipt. Please activate my plan.'
    ].filter(Boolean).join('\n');
    const waUrl = `https://wa.me/${BANK_DETAILS.whatsappIntl}?text=${encodeURIComponent(waMsg)}`;

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <h2 style="font-family:var(--font-display);font-size:19px;margin:0;">Bank Transfer Payment</h2>
            <button type="button" id="bt-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
          </div>
          <p style="margin:0 0 12px;font-size:13px;color:var(--text-muted);">
            Selected: <strong>${esc(planLabel)}</strong> (${esc(c.label)}) · <strong style="color:var(--brand-cerulean);">LKR ${amount.toLocaleString('en-US')}</strong>
          </p>
          <div class="app-card" style="padding:14px;background:var(--bg-deep);margin-bottom:14px;display:grid;gap:6px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;"><span>Account Name</span><strong>${BANK_DETAILS.accountName}</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Bank</span><strong>${BANK_DETAILS.bank}</strong></div>
            <div style="display:flex;justify-content:space-between;align-items:center;"><span>Account Number</span><strong style="font-family:var(--font-mono);">${BANK_DETAILS.accountNo}</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Branch</span><strong>${BANK_DETAILS.branch}</strong></div>
          </div>
          <button type="button" id="bt-copy" class="btn btn-soft" style="width:100%;margin-bottom:8px;">Copy Account No. (${BANK_DETAILS.accountNo})</button>
          <a href="${waUrl}" target="_blank" rel="noopener" class="btn btn-primary" style="width:100%;text-align:center;">Send Payment Receipt via WhatsApp (${BANK_DETAILS.whatsappDisplay})</a>
        </div>
      </div>
    `;
    modalHost.querySelector('#bt-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#bt-copy').addEventListener('click', copyAcc);
  }

  container.querySelectorAll('.js-bank-btn').forEach((btn) => {
    btn.addEventListener('click', () => openBankModal(btn.dataset.tier));
  });
}
