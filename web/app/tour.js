// POS Podda interactive spotlight & coachmark walkthrough

const TOUR_STEPS = [
  {
    route: 'overview',
    selector: '[data-route="pos"]',
    title: 'Open POS Counter',
    desc: 'Tap here anytime to ring up bills, scan barcodes, and accept Cash, Card, or Credit.'
  },
  {
    route: 'pos',
    selector: '.pos-search-row',
    title: 'Search or Scan Barcodes',
    desc: 'Type a product name, scan with a USB/Bluetooth barcode scanner, or tap "Scan" to use your phone camera.'
  },
  {
    route: 'pos',
    selector: '.cart-panel',
    title: 'Hold Bills, Quick Cash & Checkout',
    desc: 'Hold/park a bill for later, tap quick LKR cash chips (500, 1,000, Exact), and print or share bills via WhatsApp, SMS, or PDF.'
  },
  {
    route: 'pos',
    selector: '#pos-keys-btn',
    title: 'Keyboard Shortcuts',
    desc: 'Working on a PC or laptop? Press F2 to search, F4 or Ctrl+Enter to complete a sale, or click here to see all shortcuts.'
  },
  {
    route: 'inventory',
    selector: '#inv-new-btn',
    title: 'Add Products, Measured Goods & Services',
    desc: 'Create piece items, kg/L measured goods (with sacks & bags), or services with ingredients — or use Quick Add SL Staples.'
  },
  {
    route: 'credit',
    selector: '#cred-add-btn',
    title: 'Digital Naya Potha (Credit)',
    desc: 'Add credit customers, record partial or full settlements into your cash shift, and send 1-tap WhatsApp or SMS reminders.'
  },
  {
    route: 'shifts',
    selector: '#shift-active-box',
    title: 'Cash Shifts & Z-Reports',
    desc: 'Open your register with a starting float, record cash in/out, and close your shift at the end of the day to print a Z-Report.'
  },
  {
    route: 'settings',
    selector: '#pv-tabs',
    title: 'Logo, Receipt Preview & Printer',
    desc: 'Upload your shop logo, preview 58mm thermal, 80mm thermal, or A4 invoices live, and pair your thermal printer below.'
  }
];

export function shouldAutoStartTour(shopId) {
  try {
    return !localStorage.getItem(`pospodda_tour_done_v1_${shopId}`);
  } catch {
    return false;
  }
}

export function markTourDone(shopId) {
  try {
    localStorage.setItem(`pospodda_tour_done_v1_${shopId}`, '1');
  } catch {}
}

function findVisible(selector) {
  const els = document.querySelectorAll(selector);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function waitForElement(selector, timeoutMs = 900) {
  return new Promise((resolve) => {
    const first = findVisible(selector);
    if (first) { resolve(first); return; }
    const start = Date.now();
    const timer = setInterval(() => {
      const el = findVisible(selector);
      if (el || Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        resolve(el);
      }
    }, 60);
  });
}

export function openWelcomeTour({ shopId, navigate }) {
  if (document.getElementById('sl-takeover')) return;
  markTourDone(shopId);
  ['pos-tour-click-shield', 'pos-tour-spot', 'pos-tour-tip'].forEach((id) => {
    const old = document.getElementById(id);
    if (old) old.remove();
  });

  const shield = document.createElement('div');
  shield.id = 'pos-tour-click-shield';
  shield.style.cssText = 'position:fixed;inset:0;z-index:9997;background:transparent;';

  const spot = document.createElement('div');
  spot.id = 'pos-tour-spot';
  spot.style.cssText = 'position:fixed;z-index:9998;pointer-events:none;border-radius:14px;border:2.5px solid var(--brand-cerulean,#2C6B8A);box-shadow:0 0 0 9999px rgba(15,23,42,0.62),0 0 0 5px rgba(44,107,138,0.4);transition:top .22s ease,left .22s ease,width .22s ease,height .22s ease;';

  const tip = document.createElement('div');
  tip.id = 'pos-tour-tip';
  tip.className = 'app-card app-card--accent';
  tip.style.cssText = 'position:fixed;z-index:9999;width:min(350px,calc(100vw - 24px));padding:18px;box-shadow:0 20px 44px rgba(15,23,42,0.28);transition:top .22s ease,left .22s ease;';

  document.body.append(shield, spot, tip);

  let step = 0;
  let activeEl = null;
  let destroyed = false;

  function cleanup(goHome = false) {
    if (destroyed) return;
    destroyed = true;
    markTourDone(shopId);
    window.removeEventListener('resize', positionNow);
    window.removeEventListener('scroll', positionNow, true);
    window.removeEventListener('keydown', onKey);
    shield.remove();
    spot.remove();
    tip.remove();
    if (goHome && typeof navigate === 'function') navigate('overview');
  }

  function positionNow() {
    if (destroyed) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tipRect = tip.getBoundingClientRect();
    const tw = tipRect.width || Math.min(350, vw - 24);
    const th = tipRect.height || 200;

    if (!activeEl || !document.body.contains(activeEl)) {
      spot.style.top = `${vh / 2}px`;
      spot.style.left = `${vw / 2}px`;
      spot.style.width = '0px';
      spot.style.height = '0px';
      tip.style.top = `${Math.max(12, (vh - th) / 2)}px`;
      tip.style.left = `${Math.max(12, (vw - tw) / 2)}px`;
      return;
    }

    const r = activeEl.getBoundingClientRect();
    const pad = 6;
    const sTop = Math.max(4, r.top - pad);
    const sLeft = Math.max(4, r.left - pad);
    const sWidth = Math.min(vw - 8, r.width + pad * 2);
    const sHeight = Math.min(vh - 8, r.height + pad * 2);

    spot.style.top = `${sTop}px`;
    spot.style.left = `${sLeft}px`;
    spot.style.width = `${sWidth}px`;
    spot.style.height = `${sHeight}px`;

    const gap = 12;
    let top = sTop + sHeight + gap;
    if (top + th > vh - 12) {
      const above = sTop - th - gap;
      top = above >= 12 ? above : Math.max(12, vh - th - 12);
    }
    const left = Math.max(12, Math.min(vw - tw - 12, sLeft));
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }

  async function showStep(idx) {
    if (destroyed) return;
    step = idx;
    const s = TOUR_STEPS[step];
    const currentHash = (window.location.hash || '').replace('#', '');
    if (s.route && currentHash !== s.route && typeof navigate === 'function') {
      await navigate(s.route);
    }
    if (destroyed) return;

    activeEl = await waitForElement(s.selector, 900);
    if (destroyed) return;
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }

    const dots = TOUR_STEPS.map((_, i) =>
      `<span style="width:${i === step ? '18px' : '6px'};height:6px;border-radius:99px;background:${i === step ? 'var(--brand-cerulean)' : 'var(--border-medium)'};transition:all .2s;"></span>`
    ).join('');

    tip.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-family:var(--font-mono);font-size:10.5px;font-weight:700;color:var(--brand-cerulean);">STEP ${step + 1} OF ${TOUR_STEPS.length}</span>
        <button type="button" id="tour-skip" class="btn btn-ghost" style="padding:3px 9px;font-size:11px;">Skip</button>
      </div>
      <h3 style="font-family:var(--font-display);font-size:17px;margin:0 0 6px;">${s.title}</h3>
      <p style="font-size:13px;color:var(--text-muted);line-height:1.5;margin:0 0 12px;">${s.desc}</p>
      <div style="display:flex;gap:5px;margin-bottom:12px;">${dots}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" id="tour-prev" class="btn btn-ghost" style="padding:8px 10px;font-size:12.5px;" ${step === 0 ? 'disabled' : ''}>Back</button>
        <button type="button" id="tour-next" class="btn btn-primary" style="padding:8px 10px;font-size:12.5px;">${step === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}</button>
      </div>
    `;

    tip.querySelector('#tour-skip').addEventListener('click', () => cleanup(false));
    tip.querySelector('#tour-prev').addEventListener('click', () => {
      if (step > 0) showStep(step - 1);
    });
    tip.querySelector('#tour-next').addEventListener('click', () => {
      if (step < TOUR_STEPS.length - 1) showStep(step + 1);
      else cleanup(true);
    });

    requestAnimationFrame(positionNow);
    setTimeout(positionNow, 260);
  }

  function onKey(e) {
    if (e.key === 'Escape') cleanup(false);
  }

  window.addEventListener('resize', positionNow);
  window.addEventListener('scroll', positionNow, true);
  window.addEventListener('keydown', onKey);

  showStep(0);
}
