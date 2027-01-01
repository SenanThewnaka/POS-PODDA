import { getFirestoreModule, getDocsOfflineFirst } from '../firebase.js';
import { esc } from '../validation.js?v=20261224c';
import { analyzeShopData, answerShopQuestion } from '../ai_insights.js?v=20270101c';

const SUGGESTIONS = [
  'What will run out soon?',
  'Top 5 profitable items',
  'Compare this week vs last week',
  'Who owes me the most?',
  'Show dead stock',
  'Draft Sinhala Naya Potha reminder'
];

function lkr(n) {
  return 'LKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
}

export async function renderInsights(container, { profile, isPro = true, navigate }) {
  if (!isPro) {
    container.innerHTML = `
      <div class="view-enter">
        <div class="app-card app-card--accent" style="padding:32px;text-align:center;max-width:560px;margin:20px auto;">
          <img src="assets/3d/analytics-chart.png" alt="POS Podda Pro Smart AI" style="width:72px;height:72px;object-fit:contain;margin-bottom:10px;">
          <span class="pill-badge" style="margin-bottom:8px;">POS PODDA PRO</span>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:6px 0 10px;">Smart AI Insights &amp; Ask My Shop</h1>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;line-height:1.6;">
            Unlock your 0–100 Shop Health Score, 14-day Stockout &amp; Restock Forecaster, Dead-Stock Detector, and interactive "Ask My Shop" Copilot — works instantly &amp; offline.
          </p>
          <button type="button" id="ai-upg-btn" class="btn btn-primary" style="padding:12px 24px;">Upgrade to POS Podda Pro</button>
        </div>
      </div>
    `;
    container.querySelector('#ai-upg-btn').addEventListener('click', () => { if (navigate) navigate('plans'); });
    return;
  }

  const shopId = profile.shopId || profile.uid;
  const shopName = profile.shopName || 'POS Podda';

  container.innerHTML = `
    <div class="view-enter">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
        <div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">POS PODDA PRO · SMART INTELLIGENCE</div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:2px 0 0;">Smart AI Insights</h1>
        </div>
        <button type="button" id="ai-refresh-btn" class="btn btn-soft">Refresh Analysis</button>
      </div>
      <div id="ai-body">
        <div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">Analyzing your shop sales, stock velocity, expenses &amp; Naya Potha...</div>
      </div>
    </div>
  `;

  const bodyEl = container.querySelector('#ai-body');
  let activeTab = 'restock';
  let currentAnalysis = null;
  const chatHistory = [];

  async function loadAndAnalyze() {
    bodyEl.innerHTML = '<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">Analyzing your shop sales, stock velocity, expenses &amp; Naya Potha...</div>';
    try {
      const { db, collection, query, where, orderBy, limit } = await getFirestoreModule();
      const [salesSnap, prodSnap, custSnap, expSnap, grnSnap] = await Promise.all([
        getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'sales'), orderBy('createdAt', 'desc'), limit(400))).catch(() => ({ docs: [] })),
        getDocsOfflineFirst(query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true))).catch(() => ({ docs: [] })),
        getDocsOfflineFirst(collection(db, 'users', shopId, 'customers')).catch(() => ({ docs: [] })),
        getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'expenses'), orderBy('date', 'desc'), limit(150))).catch(() => ({ docs: [] })),
        getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'grn'), orderBy('receivedAt', 'desc'), limit(100))).catch(() => ({ docs: [] }))
      ]);

      currentAnalysis = analyzeShopData({
        sales: salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        products: prodSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        customers: custSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        expenses: expSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        grns: grnSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      });

      if (chatHistory.length === 0) {
        chatHistory.push({
          role: 'ai',
          title: `Hi! I'm your ${shopName} Smart Assistant`,
          answer: `Your Shop Health Score is ${currentAnalysis.score}/100 (${currentAnalysis.grade}). Tap any question below or type your own.`,
          bullets: [],
          copyText: null
        });
      }

      renderDashboard();
    } catch (err) {
      bodyEl.innerHTML = `<div class="alert-err">Could not analyze shop data: ${esc(err?.message || 'Unknown error')}</div>`;
    }
  }

  function renderChatMessages() {
    const box = bodyEl.querySelector('#ai-chat-log');
    if (!box) return;
    box.innerHTML = chatHistory.map((m, i) => {
      if (m.role === 'user') {
        return `<div style="align-self:flex-end;max-width:85%;background:var(--brand-cerulean,#2C6B8A);color:#fff;padding:9px 14px;border-radius:14px 14px 4px 14px;font-size:13px;font-weight:600;">${esc(m.text)}</div>`;
      }
      return `
        <div style="align-self:flex-start;max-width:94%;background:var(--bg-deep);padding:12px 14px;border-radius:14px 14px 14px 4px;font-size:13px;border:1px solid var(--border-subtle);">
          ${m.title ? `<div style="font-weight:700;color:var(--brand-cerulean);margin-bottom:4px;">${esc(m.title)}</div>` : ''}
          <div style="line-height:1.5;">${esc(m.answer)}</div>
          ${m.bullets && m.bullets.length ? `<ul style="margin:8px 0 0;padding-left:18px;display:grid;gap:4px;">${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
          ${m.copyText ? `
            <pre style="margin:8px 0 6px;padding:10px;border-radius:8px;background:var(--bg-surface,#fff);border:1px solid var(--border-subtle);white-space:pre-wrap;font-family:inherit;font-size:12.5px;">${esc(m.copyText)}</pre>
            <button type="button" class="btn btn-soft js-ai-copy" data-idx="${i}" style="padding:5px 10px;font-size:11.5px;">Copy Message</button>
          ` : ''}
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;

    box.querySelectorAll('.js-ai-copy').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msg = chatHistory[Number(btn.dataset.idx)];
        if (!msg || !msg.copyText) return;
        try {
          await navigator.clipboard.writeText(msg.copyText);
          if (window.showAppToast) window.showAppToast('Copied to clipboard!');
        } catch {
          if (window.showAppToast) window.showAppToast('Copy failed — please select and copy manually.', true);
        }
      });
    });
  }

  function renderTabContent() {
    const tabHost = bodyEl.querySelector('#ai-tab-host');
    if (!tabHost || !currentAnalysis) return;
    const a = currentAnalysis;

    if (activeTab === 'restock') {
      tabHost.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div style="font-size:13px;color:var(--text-muted);">
            Items projected to run out within 10 days or below low-stock threshold · Est. 14-day restock budget: <strong style="color:var(--brand-cerulean);">${esc(lkr(a.totalRestockBudget))}</strong>
          </div>
          <button type="button" id="ai-open-grn" class="btn btn-soft" style="padding:6px 12px;font-size:12px;">Open Suppliers &amp; GRN</button>
        </div>
        ${a.restockList.length === 0 ? '<div class="alert-ok">All active products have healthy stock levels for the next 10+ days.</div>' : `
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead><tr><th>Product</th><th>In Stock</th><th>Speed (30d)</th><th>Days Left</th><th>Suggested Reorder</th><th>Est. Cost</th></tr></thead>
              <tbody>
                ${a.restockList.slice(0, 25).map((r) => `
                  <tr>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td style="font-family:var(--font-mono);">${r.oversoldBy > 0 ? `0 ${esc(r.unit)} <span style="color:#DC2626;font-size:11px;">(-${r.oversoldBy})</span>` : `${r.displayStock} ${esc(r.unit)}`}</td>
                    <td style="font-family:var(--font-mono);">${r.dailyVel}/day</td>
                    <td><span class="pill-badge ${r.daysLeft <= 3 ? 'pill-badge--warn' : ''}">${r.daysLeft >= 999 ? 'Low' : `${r.daysLeft}d`}</span></td>
                    <td style="font-family:var(--font-mono);font-weight:700;">+${r.suggestedQty} ${esc(r.unit)}</td>
                    <td style="font-family:var(--font-mono);">${r.hasCost ? esc(lkr(r.estCost)) : '<span style="color:var(--text-muted);">Cost not set</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      `;
      const grnBtn = tabHost.querySelector('#ai-open-grn');
      if (grnBtn) grnBtn.addEventListener('click', () => { if (navigate) navigate('grn'); });
    } else if (activeTab === 'dead') {
      tabHost.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 8px;">Dead / Slow Stock (0 sales in 30d)</h3>
            <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px;">Capital tied up: <strong>${esc(lkr(a.deadStockValue))}</strong></p>
            ${a.deadStock.length === 0 ? '<div class="alert-ok">No unsold stocked items in the last 30 days.</div>' : `
              <div style="display:grid;gap:8px;">
                ${a.deadStock.slice(0, 12).map((d) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>${esc(d.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${d.stock} ${esc(d.unit)} unsold</div></div>
                    <strong style="font-family:var(--font-mono);">${esc(lkr(d.tiedValue))}</strong>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 8px;">Low / Negative Margin Alerts (&lt;10%)</h3>
            <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px;">Products where selling price is close to or below cost price.</p>
            ${a.marginLeaks.length === 0 ? '<div class="alert-ok">No margin leaks detected — all priced items have &ge;10% margin.</div>' : `
              <div style="display:grid;gap:8px;">
                ${a.marginLeaks.slice(0, 12).map((m) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>${esc(m.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">Cost ${esc(lkr(m.cost))} · Sell ${esc(lkr(m.sell))}</div></div>
                    <span class="pill-badge pill-badge--warn">${m.marginPct}%</span>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    } else {
      tabHost.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 10px;">Top 5 Profit Drivers (30 Days)</h3>
            ${a.topProfitItems.length === 0 ? '<div style="font-size:13px;color:var(--text-muted);">No sales data in the last 30 days.</div>' : `
              <div style="display:grid;gap:8px;">
                ${a.topProfitItems.map((it, idx) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>#${idx + 1} ${esc(it.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${Math.round(it.qty30 * 10) / 10} sold · ${esc(lkr(it.rev30))} sales</div></div>
                    <strong style="font-family:var(--font-mono);color:#059669;">+${esc(lkr(it.profit30))}</strong>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 10px;">Peak Sales Timing (30 Days)</h3>
            <div style="display:grid;gap:10px;">
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">Busiest Day of Week</div>
                <strong style="font-size:17px;">${esc(a.peakDay)}</strong>
              </div>
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">Peak Hour Window</div>
                <strong style="font-size:17px;">${esc(a.peakHourLabel)}</strong>
              </div>
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">30-Day Bills &amp; Avg Basket</div>
                <strong style="font-size:15px;">${a.bills30} bills · ${esc(lkr(a.bills30 > 0 ? a.rev30 / a.bills30 : 0))} avg</strong>
              </div>
            </div>
          </div>
        </div>
      `;
    }
  }

  function renderDashboard() {
    const a = currentAnalysis;
    const scoreColor = a.score >= 80 ? '#059669' : (a.score >= 65 ? 'var(--brand-cerulean,#2C6B8A)' : '#D97706');

    bodyEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-bottom:18px;">
        <section class="app-card app-card--accent" style="padding:22px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;">
            <div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">SHOP HEALTH SCORE</div>
              <div style="display:flex;align-items:baseline;gap:10px;margin-top:4px;">
                <span style="font-family:var(--font-display);font-size:36px;font-weight:800;color:${scoreColor};">${a.score}</span>
                <span style="font-size:14px;color:var(--text-muted);font-weight:700;">/ 100 · ${esc(a.grade)}</span>
              </div>
            </div>
            <img src="assets/3d/analytics-chart.png" alt="Health Score" style="width:54px;height:54px;object-fit:contain;">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;font-size:12.5px;">
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">7d Momentum</span><br><strong>${a.weekChangePct >= 0 ? '+' : ''}${a.weekChangePct}% vs prev</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">30d Net Profit</span><br><strong>${esc(lkr(a.netProfit30))} (${a.netMarginPct}%)</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">Restock Alerts</span><br><strong>${a.restockList.length} item(s)</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">Naya Potha</span><br><strong>${esc(lkr(a.totalCredit))}</strong></div>
          </div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);font-weight:700;margin-bottom:6px;">SMART BUSINESS BRIEF</div>
          <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;display:grid;gap:6px;">
            ${a.briefBullets.map((b) => `<li>${esc(b)}</li>`).join('')}
          </ul>
        </section>

        <section class="app-card" style="padding:22px;display:flex;flex-direction:column;">
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">ASK MY SHOP · PRO COPILOT</div>
          <h2 style="font-family:var(--font-display);font-size:18px;margin:4px 0 10px;">Instant Shop Assistant</h2>
          <div id="ai-chat-log" style="flex:1;min-height:190px;max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px;margin-bottom:10px;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
            ${SUGGESTIONS.map((s) => `<button type="button" class="btn btn-soft js-ai-sug" style="padding:4px 9px;font-size:11.5px;">${esc(s)}</button>`).join('')}
          </div>
          <form id="ai-ask-form" style="display:flex;gap:8px;">
            <input id="ai-ask-input" class="input" type="text" maxlength="160" placeholder="Ask about profit, restock, dead stock, credit..." style="flex:1;">
            <button type="submit" class="btn btn-primary" style="padding:10px 16px;">Ask</button>
          </form>
        </section>
      </div>

      <section class="app-card" style="padding:20px 22px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          <button type="button" class="btn ${activeTab === 'restock' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="restock">Restock Forecast (${a.restockList.length})</button>
          <button type="button" class="btn ${activeTab === 'dead' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="dead">Dead Stock &amp; Margins (${a.deadStock.length + a.marginLeaks.length})</button>
          <button type="button" class="btn ${activeTab === 'profit' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="profit">Top Profit &amp; Peak Hours</button>
        </div>
        <div id="ai-tab-host"></div>
      </section>
    `;

    renderChatMessages();
    renderTabContent();

    function submitQuestion(qText) {
      const clean = String(qText || '').trim();
      if (!clean || !currentAnalysis) return;
      chatHistory.push({ role: 'user', text: clean });
      const resp = answerShopQuestion(clean, currentAnalysis, { shopName });
      chatHistory.push({ role: 'ai', ...resp });
      renderChatMessages();
    }

    bodyEl.querySelectorAll('.js-ai-sug').forEach((b) => {
      b.addEventListener('click', () => submitQuestion(b.textContent));
    });

    const askForm = bodyEl.querySelector('#ai-ask-form');
    const askIn = bodyEl.querySelector('#ai-ask-input');
    askForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = askIn.value;
      askIn.value = '';
      submitQuestion(val);
    });

    bodyEl.querySelectorAll('.js-ai-tab').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.tab;
        bodyEl.querySelectorAll('.js-ai-tab').forEach((x) => {
          x.classList.toggle('btn-primary', x.dataset.tab === activeTab);
          x.classList.toggle('btn-soft', x.dataset.tab !== activeTab);
        });
        renderTabContent();
      });
    });
  }

  container.querySelector('#ai-refresh-btn').addEventListener('click', loadAndAnalyze);
  await loadAndAnalyze();
}
