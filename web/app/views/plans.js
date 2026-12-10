import { getFunctionsModule } from '../firebase.js';

const CYCLES = {
  monthly: { label: '1 Month', plus: 1500, pro: 2900, plusNote: 'Standard monthly billing', proNote: 'Standard monthly billing' },
  quarterly: { label: '3 Months', plus: 4200, pro: 7900, plusNote: 'Save Rs. 300', proNote: 'Save Rs. 800' },
  semi_annual: { label: '6 Months', plus: 7900, pro: 14900, plusNote: 'Save Rs. 1,100', proNote: 'Save Rs. 2,500' },
  yearly: { label: '1 Year', plus: 14900, pro: 27900, plusNote: 'Best Value · Save Rs. 3,100', proNote: 'Best Value · Save Rs. 6,900' }
};

export function renderPlans(container, { profile, onRefreshProfile }) {
  let cycleKey = 'quarterly';
  const currentPlan = (profile.plan || 'trial').toUpperCase();

  container.innerHTML = `
    <div class="view-enter">
      <div class="app-card app-card--accent" style="padding:20px 22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px;">
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="assets/3d/shield-pay.png" alt="Secure In-App Payment" style="width:58px;height:58px;object-fit:contain;">
          <div>
            <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--brand-cerulean);font-weight:600;">CURRENT PLAN: ${currentPlan}</div>
            <h1 style="font-family:var(--font-display);font-size:22px;margin:2px 0 4px;">Secure In-App Billing via PayHere (LKR)</h1>
            <p style="margin:0;font-size:13px;color:var(--text-muted);">Pay securely via Visa, Mastercard, Amex, LankaQR, FriMi, Genie, or Online Banking. Verified server-side for your shop.</p>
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

      <div id="plans-msg"></div>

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
          <button type="button" class="btn btn-ghost js-pay-btn" data-tier="plus" style="width:100%;">Pay Securely for Plus (+)</button>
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
            <li><span class="check-circle">✓</span>Profit &amp; Loss (P&amp;L) &amp; Expiry Alerts</li>
          </ul>
          <button type="button" class="btn btn-primary js-pay-btn" data-tier="pro" style="width:100%;">Pay with PayHere for Pro</button>
        </article>
      </div>

      <div class="app-card" style="margin-top:18px;padding:14px 18px;font-size:12.5px;color:var(--text-secondary);text-align:center;">
        By proceeding to PayHere checkout, you agree to our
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

  container.querySelectorAll('.cycle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.cycle-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      cycleKey = btn.dataset.cycle;
      updatePrices();
    });
  });

  const msgBox = container.querySelector('#plans-msg');
  const modalHost = container.querySelector('#plans-modal-host');

  function openVerifyModal({ checkoutUrl, paymentId, checkoutId }) {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="text-align:center;">
          <img src="assets/3d/shield-pay.png" alt="Verify Payment" style="width:64px;height:64px;object-fit:contain;margin-bottom:8px;">
          <h3 style="font-family:var(--font-display);margin:0 0 8px;">Complete Checkout &amp; Verify</h3>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">
            We opened the secure payment page in a new tab. After completing your payment, click Verify below to activate your plan.
          </p>
          <div id="verify-err"></div>
          <button type="button" id="verify-now-btn" class="btn btn-primary" style="width:100%;margin-bottom:10px;">I Have Completed Payment</button>
          <a href="${checkoutUrl}" target="_blank" rel="noopener" class="btn btn-ghost" style="width:100%;margin-bottom:10px;">Re-open Checkout Page</a>
          <button type="button" id="verify-close" class="btn btn-ghost" style="width:100%;">Cancel</button>
        </div>
      </div>
    `;

    modalHost.querySelector('#verify-close').addEventListener('click', () => { modalHost.innerHTML = ''; });
    modalHost.querySelector('#verify-now-btn').addEventListener('click', async () => {
      const btn = modalHost.querySelector('#verify-now-btn');
      const errBox = modalHost.querySelector('#verify-err');
      errBox.innerHTML = '';
      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const { functions, httpsCallable } = await getFunctionsModule();
        const verifyFn = httpsCallable(functions, 'verifyPaymentSession');
        const res = await verifyFn({ paymentId, checkoutId });
        if (res.data && res.data.status === 'succeeded') {
          modalHost.innerHTML = '';
          msgBox.innerHTML = '<div class="alert-ok">Payment verified! Your subscription is now active.</div>';
          if (onRefreshProfile) await onRefreshProfile();
        } else {
          errBox.innerHTML = '<div class="alert-err">Payment is still pending. Please finish checkout and try again.</div>';
          btn.disabled = false;
          btn.textContent = 'I Have Completed Payment';
        }
      } catch (err) {
        errBox.innerHTML = '<div class="alert-err"></div>';
        errBox.firstElementChild.textContent = err && err.message ? err.message : 'Verification failed.';
        btn.disabled = false;
        btn.textContent = 'I Have Completed Payment';
      }
    });
  }

  container.querySelectorAll('.js-pay-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      msgBox.innerHTML = '';
      const tier = btn.dataset.tier;
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Creating secure checkout...';

      try {
        const { functions, httpsCallable } = await getFunctionsModule();
        const createFn = httpsCallable(functions, 'createCheckoutSession');
        const res = await createFn({ tier, cycleKey });
        const data = res.data || {};
        if (!data.checkoutUrl) throw new Error('Payment service returned an invalid checkout URL.');
        window.open(data.checkoutUrl, '_blank', 'noopener');
        openVerifyModal(data);
      } catch (err) {
        msgBox.innerHTML = '<div class="alert-err"></div>';
        msgBox.firstElementChild.textContent = err && err.message ? err.message : 'Could not start checkout.';
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });
}
