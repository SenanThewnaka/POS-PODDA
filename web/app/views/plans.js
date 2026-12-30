import { getFunctionsModule } from '../firebase.js';
import { esc, isSafeHttpsUrl } from '../validation.js?v=20261224c';
import { confirmDialog } from '../ui_dialogs.js?v=20261224c';

const PAYHERE_ENABLED = true;
const WHOP_ENABLED = true;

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

let payhereSdkPromise = null;
function loadPayHereSdk() {
  if (typeof window !== 'undefined' && window.payhere && typeof window.payhere.startPayment === 'function') {
    return Promise.resolve(window.payhere);
  }
  if (payhereSdkPromise) return payhereSdkPromise;
  payhereSdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.payhere.lk/lib/payhere.js';
    script.async = true;
    const timer = setTimeout(() => reject(new Error('PayHere SDK load timeout')), 6000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.payhere && typeof window.payhere.startPayment === 'function') resolve(window.payhere);
      else reject(new Error('PayHere SDK unavailable'));
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Could not load PayHere SDK'));
    };
    document.head.appendChild(script);
  });
  return payhereSdkPromise;
}

export function renderPlans(container, { profile, onRefreshProfile }) {
  let cycleKey = 'quarterly';
  const currentPlan = (profile.plan || 'trial').toUpperCase();
  const activePlan = currentPlan.toLowerCase();
  const activeCycle = String(profile.billingCycle || '').toLowerCase();
  const isPaidPlan = currentPlan === 'PLUS' || currentPlan === 'PRO';
  const expDateObj = profile.expiryDate && typeof profile.expiryDate.toDate === 'function'
    ? profile.expiryDate.toDate()
    : (profile.expiryDate ? new Date(profile.expiryDate) : null);
  const expStr = expDateObj && !Number.isNaN(expDateObj.getTime()) ? expDateObj.toLocaleDateString('en-GB') : '';
  const isActivePaid = isPaidPlan && String(profile.subscriptionStatus || '').toLowerCase() === 'active' && (!expDateObj || expDateObj > new Date());

  container.innerHTML = `
    <div class="view-enter">
      <div class="app-card app-card--accent" style="padding:20px 22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-bottom:22px;">
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="assets/3d/shield-pay.png" alt="Secure In-App Payment" style="width:58px;height:58px;object-fit:contain;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-family:var(--font-mono);font-size:11.5px;color:var(--brand-cerulean);font-weight:600;">CURRENT PLAN: ${currentPlan}</span>
              <span class="pill-badge pill-badge--ok" style="font-size:10px;">PAYHERE LIVE (LKR)</span>
              <span class="pill-badge" style="font-size:10px;">HNB BANK TRANSFER</span>
            </div>
            <h1 style="font-family:var(--font-display);font-size:22px;margin:4px 0 4px;">Upgrade or Renew Subscription (LKR)</h1>
            <p style="margin:0;font-size:13px;color:var(--text-muted);">
              ${profile.cancelAtPeriodEnd && expStr
                ? `Auto-renewal is cancelled. Full access continues until <strong>${esc(expStr)}</strong>.`
                : 'Pay online instantly via <strong>PayHere</strong> (Visa, Mastercard, Amex, LankaQR, FriMi, Genie) or via <strong>HNB Bank Transfer</strong>.'}
            </p>
          </div>
        </div>
        ${isPaidPlan ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${!profile.cancelAtPeriodEnd && profile.whopMembershipId ? '<button type="button" id="plans-cancel-sub" class="btn btn-soft" style="font-size:12px;color:#DC2626;">Cancel Auto-Renewal</button>' : ''}
            <a href="https://whop.com/hub" target="_blank" rel="noopener" class="btn btn-ghost" style="font-size:12px;">Manage on Whop</a>
          </div>
        ` : ''}
      </div>

      <div class="toggle-wrap" style="margin-bottom:22px;">
        <div class="billing-toggle" role="group" aria-label="Billing Cycle">
          <button type="button" class="cycle-btn" data-cycle="monthly">1 Month</button>
          <button type="button" class="cycle-btn active" data-cycle="quarterly">3 Months <span class="save-pill">Popular</span></button>
          <button type="button" class="cycle-btn" data-cycle="semi_annual">6 Months</button>
          <button type="button" class="cycle-btn" data-cycle="yearly">1 Year <span class="save-pill">Best Value</span></button>
        </div>
      </div>

      <div id="plans-msg" style="margin-bottom:16px;"></div>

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
          ${PAYHERE_ENABLED
            ? '<button type="button" class="btn btn-primary js-payhere-btn" data-tier="plus" style="width:100%;margin-bottom:8px;">Pay Online via PayHere</button>'
            : ''}
          <button type="button" class="btn btn-ghost js-bank-btn" data-tier="plus" style="width:100%;margin-bottom:8px;">Pay via Bank Transfer (HNB)</button>
          ${WHOP_ENABLED
            ? '<button type="button" class="btn btn-ghost js-whop-btn" data-tier="plus" style="width:100%;font-size:12px;">International Card / Apple Pay (Whop)</button>'
            : ''}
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
          ${PAYHERE_ENABLED
            ? '<button type="button" class="btn btn-primary js-payhere-btn" data-tier="pro" style="width:100%;margin-bottom:8px;">Pay Online via PayHere</button>'
            : ''}
          <button type="button" class="btn btn-ghost js-bank-btn" data-tier="pro" style="width:100%;margin-bottom:8px;">Pay via Bank Transfer (HNB)</button>
          ${WHOP_ENABLED
            ? '<button type="button" class="btn btn-ghost js-whop-btn" data-tier="pro" style="width:100%;font-size:12px;">International Card / Apple Pay (Whop)</button>'
            : ''}
        </article>
      </div>

      <div class="app-card" style="margin-top:18px;padding:18px 20px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">BANK TRANSFER DETAILS</div>
            <div style="font-size:14px;font-weight:700;margin-top:4px;">${BANK_DETAILS.accountName} · ${BANK_DETAILS.bank}</div>
            <div style="font-family:var(--font-mono);font-size:13px;color:var(--text-muted);margin-top:2px;">
              Acc No: <strong>${BANK_DETAILS.accountNo}</strong> · Branch: <strong>${BANK_DETAILS.branch}</strong> · WhatsApp: <strong>${BANK_DETAILS.whatsappDisplay}</strong>
            </div>
          </div>
          <button type="button" id="plans-copy-acc" class="btn btn-soft">Copy Account No.</button>
        </div>
      </div>

      <div class="app-card" style="margin-top:14px;padding:14px 18px;font-size:12.5px;color:var(--text-secondary);text-align:center;">
        Payments are processed securely via PayHere (Visa, Mastercard, Amex, LankaQR, FriMi, Genie), Whop, or HNB Bank Transfer and governed by our
        <a href="/terms" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Terms &amp; Conditions</a>,
        <a href="/refund" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Return &amp; Refund Policy</a>, and
        <a href="/privacy" target="_blank" rel="noopener" style="color:var(--brand-cerulean);font-weight:700;text-decoration:underline;">Privacy Policy</a>.
      </div>
    </div>
    <div id="plans-modal-host"></div>
  `;

  const msgBox = container.querySelector('#plans-msg');
  const modalHost = container.querySelector('#plans-modal-host');

  function updatePrices() {
    const c = CYCLES[cycleKey];
    container.querySelector('#inapp-plus-price').textContent = `LKR ${c.plus.toLocaleString('en-US')}`;
    container.querySelector('#inapp-plus-per').textContent = `/ ${c.label.toLowerCase()}`;
    container.querySelector('#inapp-plus-note').textContent = c.plusNote;
    container.querySelector('#inapp-pro-price').textContent = `LKR ${c.pro.toLocaleString('en-US')}`;
    container.querySelector('#inapp-pro-per').textContent = `/ ${c.label.toLowerCase()}`;
    container.querySelector('#inapp-pro-note').textContent = c.proNote;

    container.querySelectorAll('.js-payhere-btn').forEach((btn) => {
      const tier = btn.dataset.tier;
      if (isActivePaid && activePlan === 'pro' && tier === 'plus') {
        btn.disabled = true;
        btn.textContent = 'Cancel Pro First to Downgrade';
        btn.style.opacity = '0.65';
        btn.style.cursor = 'not-allowed';
      } else if (isActivePaid && activePlan === 'plus' && tier === 'pro') {
        btn.disabled = false;
        btn.textContent = 'Upgrade to Pro via PayHere';
        btn.style.opacity = '';
        btn.style.cursor = '';
      } else {
        btn.disabled = false;
        btn.textContent = 'Pay Online via PayHere';
        btn.style.opacity = '';
        btn.style.cursor = '';
      }
    });

    container.querySelectorAll('.js-whop-btn').forEach((btn) => {
      const tier = btn.dataset.tier;
      if (isActivePaid && !profile.cancelAtPeriodEnd && activePlan === tier && activeCycle === cycleKey) {
        btn.disabled = true;
        btn.textContent = 'Current Active Plan';
        btn.style.opacity = '0.65';
        btn.style.cursor = 'not-allowed';
      } else if (isActivePaid && activePlan === 'pro' && tier === 'plus') {
        btn.disabled = true;
        btn.textContent = 'Cancel Pro First to Downgrade';
        btn.style.opacity = '0.65';
        btn.style.cursor = 'not-allowed';
      } else if (isActivePaid && activePlan === 'plus' && tier === 'pro') {
        btn.disabled = false;
        btn.textContent = 'Upgrade to Pro (Whop)';
        btn.style.opacity = '';
        btn.style.cursor = '';
      } else if (isActivePaid && activePlan === tier && activeCycle !== cycleKey) {
        btn.disabled = false;
        btn.textContent = `Switch to ${c.label} (Whop)`;
        btn.style.opacity = '';
        btn.style.cursor = '';
      } else {
        btn.disabled = false;
        btn.textContent = 'International Card / Apple Pay (Whop)';
        btn.style.opacity = '';
        btn.style.cursor = '';
      }
    });
  }
  updatePrices();

  async function copyAcc() {
    try {
      await navigator.clipboard.writeText(BANK_DETAILS.accountNo);
      if (window.showAppToast) window.showAppToast(`Account ${BANK_DETAILS.accountNo} copied!`);
    } catch {
      if (window.showAppToast) window.showAppToast(`Account No: ${BANK_DETAILS.accountNo}`);
    }
  }

  container.querySelector('#plans-copy-acc').addEventListener('click', copyAcc);

  const cancelSubBtn = container.querySelector('#plans-cancel-sub');
  if (cancelSubBtn) {
    cancelSubBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Cancel Auto-Renewal?',
        message: `You will keep full access${expStr ? ` until ${expStr}` : ' until the end of your current paid period'} and will not be billed again.`,
        confirmText: 'Cancel Auto-Renewal',
        danger: true
      });
      if (!ok) return;
      cancelSubBtn.disabled = true;
      cancelSubBtn.textContent = 'Cancelling...';
      try {
        const { functions, httpsCallable } = await getFunctionsModule();
        const cancelFn = httpsCallable(functions, 'cancelWhopSubscription');
        const res = await cancelFn();
        const data = res.data || {};
        if (data.cancelled) {
          if (window.showAppToast) window.showAppToast('Auto-renewal cancelled. Access remains active until period end.');
          if (onRefreshProfile) await onRefreshProfile();
        } else {
          msgBox.innerHTML = '<div class="alert-ok">Manage or cancel your recurring billing directly on your <a href="https://whop.com/hub" target="_blank" rel="noopener" style="text-decoration:underline;font-weight:700;">Whop Billing Portal</a>.</div>';
          cancelSubBtn.disabled = false;
          cancelSubBtn.textContent = 'Cancel Auto-Renewal';
        }
      } catch (err) {
        msgBox.innerHTML = `<div class="alert-err">${esc((err?.message || 'Could not cancel subscription.').replace(/Firebase:\s*/i, ''))}</div>`;
        cancelSubBtn.disabled = false;
        cancelSubBtn.textContent = 'Cancel Auto-Renewal';
      }
    });
  }

  container.querySelectorAll('.cycle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.cycle-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      cycleKey = btn.dataset.cycle;
      updatePrices();
    });
  });

  async function verifySession(checkoutId, attempts = 1) {
    const { functions, httpsCallable } = await getFunctionsModule();
    const verifyFn = httpsCallable(functions, 'verifyPaymentSession');
    for (let i = 0; i < attempts; i++) {
      const res = await verifyFn({ checkoutId });
      if (res.data && res.data.status === 'succeeded') return res.data;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 2000));
    }
    return null;
  }

  function openVerifyModal({ checkoutUrl, checkoutId }) {
    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="text-align:center;">
          <img src="assets/3d/shield-pay.png" alt="Verify Payment" style="width:64px;height:64px;object-fit:contain;margin-bottom:8px;">
          <h3 style="font-family:var(--font-display);margin:0 0 8px;">Complete &amp; Verify Payment</h3>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;">
            After completing your PayHere payment, click Verify below to activate your plan immediately.
          </p>
          <div id="verify-err" style="margin-bottom:10px;"></div>
          <button type="button" id="verify-now-btn" class="btn btn-primary" style="width:100%;margin-bottom:10px;">I Have Completed Payment</button>
          ${isSafeHttpsUrl(checkoutUrl) ? `<a href="${esc(checkoutUrl)}" target="_blank" rel="noopener" class="btn btn-ghost" style="width:100%;margin-bottom:10px;">Open PayHere Checkout Page</a>` : ''}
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
        const verified = await verifySession(checkoutId, 2);
        if (verified) {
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

  if (PAYHERE_ENABLED) container.querySelectorAll('.js-payhere-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      msgBox.innerHTML = '';
      const tier = btn.dataset.tier;
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Connecting to PayHere...';

      try {
        const { functions, httpsCallable } = await getFunctionsModule();
        const createFn = httpsCallable(functions, 'createCheckoutSession');
        const res = await createFn({ tier, cycleKey });
        const data = res.data || {};
        if (!data.checkoutId) throw new Error('Could not initialize PayHere checkout.');

        let usedSdk = false;
        if (data.payherePayload) {
          try {
            const ph = await loadPayHereSdk();
            ph.onCompleted = async (orderId) => {
              msgBox.innerHTML = '<div class="alert-ok">Payment received! Activating your plan...</div>';
              try {
                const verified = await verifySession(orderId || data.checkoutId, 4);
                if (verified) {
                  msgBox.innerHTML = '<div class="alert-ok">Payment verified! Your subscription is now active.</div>';
                  if (onRefreshProfile) await onRefreshProfile();
                } else {
                  openVerifyModal({ checkoutUrl: data.checkoutUrl, checkoutId: orderId || data.checkoutId });
                }
              } catch {
                openVerifyModal({ checkoutUrl: data.checkoutUrl, checkoutId: orderId || data.checkoutId });
              }
            };
            ph.onDismissed = () => {
              msgBox.innerHTML = '<div class="alert-err">PayHere checkout was closed before payment completed.</div>';
            };
            ph.onError = (errMsg) => {
              msgBox.innerHTML = '<div class="alert-err"></div>';
              msgBox.firstElementChild.textContent = `PayHere error: ${errMsg || 'Payment could not start.'}`;
            };
            ph.startPayment(data.payherePayload);
            usedSdk = true;
          } catch {}
        }

        if (!usedSdk) {
          if (!isSafeHttpsUrl(data.checkoutUrl)) throw new Error('Payment service returned an invalid checkout URL.');
          window.open(data.checkoutUrl, '_blank', 'noopener');
          openVerifyModal(data);
        }
      } catch (err) {
        msgBox.innerHTML = '<div class="alert-err"></div>';
        msgBox.firstElementChild.textContent = (err && err.message ? err.message : 'Could not start PayHere checkout.').replace(/Firebase:\s*/i, '');
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });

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

  async function verifyWhopSession(checkoutId, receiptId = '', attempts = 4) {
    const { functions, httpsCallable } = await getFunctionsModule();
    const verifyFn = httpsCallable(functions, 'verifyWhopCheckout');
    for (let i = 0; i < attempts; i++) {
      const res = await verifyFn({ checkoutId, receiptId });
      if (res.data && res.data.verified) return res.data;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 2000));
    }
    return null;
  }

  function openWhopCheckoutModal({ checkoutId, purchaseUrl, tier, cycleKey: ck, priceLkr }) {
    const planLabel = tier === 'pro' ? 'POS Podda Pro' : 'POS Podda Plus (+)';
    const cycleLabel = (CYCLES[ck] && CYCLES[ck].label) || ck;
    let pollTimer = null;
    let closed = false;

    const cleanup = () => {
      closed = true;
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      modalHost.innerHTML = '';
    };

    const handleActivated = async () => {
      if (closed) return;
      if (window.showAppToast) window.showAppToast(`${planLabel} activated!`);
      msgBox.innerHTML = `<div class="alert-ok">${esc(planLabel)} is now active!</div>`;
      cleanup();
      if (onRefreshProfile) await onRefreshProfile();
    };

    modalHost.innerHTML = `
      <div class="modal-backdrop">
        <div class="app-card app-card--accent modal-card view-enter" style="max-width:540px;max-height:92vh;overflow-y:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
            <div>
              <h2 style="font-family:var(--font-display);font-size:18px;margin:0;">Complete Payment</h2>
              <div style="font-size:12.5px;color:var(--text-muted);">
                ${esc(planLabel)} · ${esc(cycleLabel)} · <strong style="color:var(--brand-cerulean);">LKR ${Number(priceLkr || 0).toLocaleString('en-US')}</strong>
              </div>
            </div>
            <button type="button" id="whop-close" class="btn btn-ghost" style="padding:6px 12px;font-size:12px;">Close</button>
          </div>
          <div id="whop-modal-status" style="margin-bottom:10px;"></div>
          <iframe
            src="${esc(purchaseUrl)}"
            title="Whop Secure Checkout"
            allow="payment *; clipboard-write"
            style="width:100%;height:560px;border:1px solid var(--border-subtle);border-radius:12px;background:#fff;display:block;">
          </iframe>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
            <button type="button" id="whop-check-btn" class="btn btn-soft" style="flex:1;font-size:12.5px;">I Paid · Check Activation</button>
            ${isSafeHttpsUrl(purchaseUrl) ? `<a href="${esc(purchaseUrl)}" target="_blank" rel="noopener" class="btn btn-ghost" style="flex:1;text-align:center;font-size:12.5px;">Open in New Tab</a>` : ''}
          </div>
        </div>
      </div>
    `;

    modalHost.querySelector('#whop-close').addEventListener('click', cleanup);
    modalHost.querySelector('#whop-check-btn').addEventListener('click', async () => {
      const checkBtn = modalHost.querySelector('#whop-check-btn');
      const statusEl = modalHost.querySelector('#whop-modal-status');
      checkBtn.disabled = true;
      checkBtn.textContent = 'Checking...';
      try {
        const verified = await verifyWhopSession(checkoutId, '', 2);
        if (verified) {
          await handleActivated();
        } else if (statusEl) {
          statusEl.innerHTML = '<div class="alert-err" style="font-size:12.5px;">Payment not confirmed yet. Complete checkout on the Whop tab, or wait a moment and try again.</div>';
        }
      } catch (err) {
        if (statusEl) statusEl.innerHTML = `<div class="alert-err">${esc((err?.message || 'Check failed.').replace(/Firebase:\s*/i, ''))}</div>`;
      } finally {
        if (!closed) {
          checkBtn.disabled = false;
          checkBtn.textContent = 'I Have Completed Payment · Check Now';
        }
      }
    });

    let ticks = 0;
    pollTimer = setInterval(async () => {
      ticks += 1;
      if (closed || ticks > 45) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        return;
      }
      try {
        const verified = await verifyWhopSession(checkoutId, '', 1);
        if (verified) await handleActivated();
      } catch {}
    }, 4000);
  }

  if (WHOP_ENABLED) {
    container.querySelectorAll('.js-whop-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        msgBox.innerHTML = '';
        const tier = btn.dataset.tier;
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Opening Checkout...';
        try {
          const { functions, httpsCallable } = await getFunctionsModule();
          const createFn = httpsCallable(functions, 'createWhopCheckout');
          const res = await createFn({ tier, cycleKey });
          const data = res.data || {};
          if (!data.checkoutId || !isSafeHttpsUrl(data.purchaseUrl)) {
            throw new Error('Could not initialize Whop checkout URL.');
          }
          openWhopCheckoutModal(data);
        } catch (err) {
          msgBox.innerHTML = '<div class="alert-err"></div>';
          msgBox.firstElementChild.textContent = (err && err.message ? err.message : 'Could not start online checkout.').replace(/Firebase:\s*/i, '');
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });
  }

  // Handle return_url / cancel_url redirects from Whop or PayHere
  const qs = new URLSearchParams(window.location.search || '');
  const whopCheckoutId = qs.get('whop_checkout');
  if (whopCheckoutId) {
    msgBox.innerHTML = '<div class="alert-ok">Verifying your payment...</div>';
    verifyWhopSession(whopCheckoutId, '', 4).then(async (verified) => {
      if (verified) {
        msgBox.innerHTML = '<div class="alert-ok">Payment verified! Your subscription is now active.</div>';
        if (onRefreshProfile) await onRefreshProfile();
      } else {
        msgBox.innerHTML = '<div class="alert-err">Payment confirmation is still processing. Please refresh in a few seconds.</div>';
      }
      window.history.replaceState(null, '', window.location.pathname + '#plans');
    }).catch(() => {
      window.history.replaceState(null, '', window.location.pathname + '#plans');
    });
  }
  const payStatus = qs.get('payment');
  const orderId = qs.get('orderId');
  if (payStatus === 'success' && orderId) {
    msgBox.innerHTML = '<div class="alert-ok">Verifying your PayHere payment...</div>';
    verifySession(orderId, 4).then(async (verified) => {
      if (verified) {
        msgBox.innerHTML = '<div class="alert-ok">Payment verified! Your subscription is now active.</div>';
        if (onRefreshProfile) await onRefreshProfile();
      } else {
        openVerifyModal({ checkoutId: orderId });
      }
      window.history.replaceState(null, '', window.location.pathname + '#plans');
    }).catch(() => {
      openVerifyModal({ checkoutId: orderId });
    });
  } else if (payStatus === 'cancel') {
    msgBox.innerHTML = '<div class="alert-err">Payment was cancelled. You can try again anytime or pay via Bank Transfer.</div>';
    window.history.replaceState(null, '', window.location.pathname + '#plans');
  }
}
