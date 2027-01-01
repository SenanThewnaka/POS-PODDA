import { getFirestoreModule, getDocsOfflineFirst } from '../firebase.js';
import { esc } from '../validation.js?v=20261224c';
import { analyzeShopData } from '../ai_insights.js?v=20270101o';
import { askShopAiHybrid } from '../ai_copilot.js?v=20270101o';
import { executeAiAction, formatActionSummary } from '../ai_actions.js?v=20270101o';
import { LANGS, getLang, setLang, t, getAiSuggestions } from '../i18n.js?v=20270101o';

const MIC_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';
const STOP_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

function lkr(n) {
  return 'LKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
}

export async function renderInsights(container, { profile, isPro = true, navigate }) {
  const lang = getLang();

  if (!isPro) {
    container.innerHTML = `
      <div class="view-enter">
        <div class="app-card app-card--accent" style="padding:32px;text-align:center;max-width:560px;margin:20px auto;">
          <img src="assets/3d/analytics-chart.png" alt="POS Podda Pro Smart AI" style="width:72px;height:72px;object-fit:contain;margin-bottom:10px;">
          <span class="pill-badge" style="margin-bottom:8px;">POS PODDA PRO</span>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:6px 0 10px;">${esc(t('ai.upgradeTitle', lang))}</h1>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0 0 18px;line-height:1.6;">${esc(t('ai.upgradeDesc', lang))}</p>
          <button type="button" id="ai-upg-btn" class="btn btn-primary" style="padding:12px 24px;">${esc(t('ai.upgradeBtn', lang))}</button>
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
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">${esc(t('ai.kicker', lang))}</div>
          <h1 style="font-family:var(--font-display);font-size:24px;margin:2px 0 0;">${esc(t('ai.title', lang))}</h1>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <div role="group" aria-label="Language" style="display:inline-flex;border:1px solid var(--border-medium);border-radius:10px;overflow:hidden;">
            ${LANGS.map((l) => `<button type="button" class="js-ai-lang btn ${l.code === lang ? 'btn-primary' : 'btn-ghost'}" data-lang="${l.code}" style="border-radius:0;padding:6px 10px;font-size:11.5px;border:none;">${esc(l.label)}</button>`).join('')}
          </div>
          <button type="button" id="ai-refresh-btn" class="btn btn-soft">${esc(t('ai.refresh', lang))}</button>
        </div>
      </div>
      <div id="ai-body">
        <div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">${esc(t('ai.analyzing', lang))}</div>
      </div>
    </div>
  `;

  container.querySelectorAll('.js-ai-lang').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = setLang(btn.dataset.lang);
      window.dispatchEvent(new CustomEvent('pospodda-lang-change', { detail: next }));
    });
  });

  const bodyEl = container.querySelector('#ai-body');
  let activeTab = 'restock';
  let currentAnalysis = null;
  const chatHistory = [];

  async function loadAndAnalyze() {
    bodyEl.innerHTML = `<div class="app-card" style="padding:28px;text-align:center;color:var(--text-muted);">${esc(t('ai.analyzing', lang))}</div>`;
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
        grns: grnSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        lang
      });

      if (chatHistory.length === 0) {
        const greetTitle = lang === 'si' ? `ආයුබෝවන්! මම ${shopName} ස්මාර්ට් සහායකයා` : (lang === 'ta' ? `வணக்கம்! நான் ${shopName} ஸ்மார்ட் உதவியாளர்` : `Hi! I'm your ${shopName} Smart Assistant`);
        const greetAns = lang === 'si'
          ? `ඔබේ ව්‍යාපාර සෞඛ්‍ය ලකුණු ${currentAnalysis.score}/100 (${currentAnalysis.grade}). පහත ප්‍රශ්නයක් තෝරන්න හෝ ඔබේම ප්‍රශ්නයක් ටයිප් කරන්න.`
          : (lang === 'ta'
            ? `உங்கள் கடை ஆரோக்கிய மதிப்பெண் ${currentAnalysis.score}/100 (${currentAnalysis.grade}). கீழே உள்ள கேள்வியைத் தட்டவும் அல்லது உங்கள் கேள்வியை தட்டச்சு செய்யவும்.`
            : `Your Shop Health Score is ${currentAnalysis.score}/100 (${currentAnalysis.grade}). Tap any question below or type your own.`);
        chatHistory.push({ role: 'ai', title: greetTitle, answer: greetAns, bullets: [], copyText: null });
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
      const prop = m.proposedAction && !m.actionStatus ? m.proposedAction : null;
      const propRows = prop ? formatActionSummary(prop) : [];
      return `
        <div style="align-self:flex-start;max-width:94%;background:var(--bg-deep);padding:12px 14px;border-radius:14px 14px 14px 4px;font-size:13px;border:1px solid var(--border-subtle);">
          ${m.title ? `<div style="font-weight:700;color:var(--brand-cerulean);margin-bottom:4px;">${esc(m.title)}</div>` : ''}
          <div style="line-height:1.5;">${esc(m.answer)}</div>
          ${m.bullets && m.bullets.length ? `<ul style="margin:8px 0 0;padding-left:18px;display:grid;gap:4px;">${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
          ${prop ? `
            <div style="margin-top:8px;padding:10px;border-radius:10px;background:var(--bg-surface,#fff);border:1px solid var(--border-medium);">
              <div style="font-family:var(--font-mono);font-size:10px;font-weight:700;color:var(--brand-cerulean);margin-bottom:6px;">CONFIRM ACTION: ${esc(prop.type.replace(/_/g, ' ').toUpperCase())}</div>
              <div style="display:grid;gap:3px;font-size:12px;margin-bottom:8px;">
                ${propRows.map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:8px;"><span style="color:var(--text-muted);">${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button type="button" class="btn btn-primary js-ai-confirm" data-idx="${i}" style="padding:7px 10px;font-size:12px;">${esc(prop.label || 'Confirm & Apply')}</button>
                <button type="button" class="btn btn-ghost js-ai-cancel" data-idx="${i}" style="padding:7px 10px;font-size:12px;">Cancel</button>
              </div>
            </div>
          ` : ''}
          ${m.actionStatus ? `<div class="${m.actionOk ? 'pill-badge pill-badge--ok' : 'pill-badge pill-badge--warn'}" style="margin-top:8px;font-size:11px;">${esc(m.actionStatus)}</div>` : ''}
          ${m.copyText ? `
            <pre style="margin:8px 0 6px;padding:10px;border-radius:8px;background:var(--bg-surface,#fff);border:1px solid var(--border-subtle);white-space:pre-wrap;font-family:inherit;font-size:12.5px;">${esc(m.copyText)}</pre>
            <button type="button" class="btn btn-soft js-ai-copy" data-idx="${i}" style="padding:5px 10px;font-size:11.5px;">${esc(t('ai.copyBtn', lang))}</button>
          ` : ''}
          ${m.action ? `<button type="button" class="btn btn-primary js-ai-go" data-r="${esc(m.action.route)}" style="margin-top:6px;padding:5px 10px;font-size:11.5px;">${esc(m.action.label)}</button>` : ''}
        </div>
      `;
    }).join('');
    box.scrollTop = box.scrollHeight;

    box.querySelectorAll('.js-ai-confirm').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msg = chatHistory[Number(btn.dataset.idx)];
        if (!msg?.proposedAction) return;
        btn.disabled = true;
        btn.textContent = 'Applying...';
        try {
          const res = await executeAiAction(msg.proposedAction, { profile, navigate });
          msg.actionStatus = res.message || 'Done.';
          msg.actionOk = true;
          if (window.showAppToast) window.showAppToast(msg.actionStatus);
        } catch (err) {
          msg.actionStatus = err?.message || 'Action failed.';
          msg.actionOk = false;
          if (window.showAppToast) window.showAppToast(msg.actionStatus, true);
        }
        renderChatMessages();
      });
    });
    box.querySelectorAll('.js-ai-cancel').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = chatHistory[Number(btn.dataset.idx)];
        if (msg) { msg.actionStatus = 'Cancelled'; msg.actionOk = false; }
        renderChatMessages();
      });
    });
    box.querySelectorAll('.js-ai-go').forEach((btn) => {
      btn.addEventListener('click', () => { if (navigate) navigate(btn.dataset.r); });
    });
    box.querySelectorAll('.js-ai-copy').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msg = chatHistory[Number(btn.dataset.idx)];
        if (!msg || !msg.copyText) return;
        try {
          await navigator.clipboard.writeText(msg.copyText);
          if (window.showAppToast) window.showAppToast(t('ai.copied', lang));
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
            ${a.totalRestockBudget > 0 ? `<strong style="color:var(--brand-cerulean);">${esc(lkr(a.totalRestockBudget))}</strong>` : ''}
          </div>
          <button type="button" id="ai-open-grn" class="btn btn-soft" style="padding:6px 12px;font-size:12px;">${esc(t('ai.openGrn', lang))}</button>
        </div>
        ${a.restockList.length === 0 ? `<div class="alert-ok">${esc(t('ai.noRestock', lang))}</div>` : `
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead><tr><th>${esc(t('ai.colProduct', lang))}</th><th>${esc(t('ai.colStock', lang))}</th><th>${esc(t('ai.colSpeed', lang))}</th><th>${esc(t('ai.colDays', lang))}</th><th>${esc(t('ai.colReorder', lang))}</th><th>${esc(t('ai.colCost', lang))}</th></tr></thead>
              <tbody>
                ${a.restockList.slice(0, 25).map((r) => `
                  <tr>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td style="font-family:var(--font-mono);">${r.oversoldBy > 0 ? `0 ${esc(r.unit)} <span style="color:#DC2626;font-size:11px;">(-${r.oversoldBy})</span>` : `${r.displayStock} ${esc(r.unit)}`}</td>
                    <td style="font-family:var(--font-mono);">${r.dailyVel}/day</td>
                    <td><span class="pill-badge ${r.daysLeft <= 3 ? 'pill-badge--warn' : ''}">${r.daysLeft >= 999 ? 'Low' : `${r.daysLeft}d`}</span></td>
                    <td style="font-family:var(--font-mono);font-weight:700;">+${r.suggestedQty} ${esc(r.unit)}</td>
                    <td style="font-family:var(--font-mono);">${r.hasCost ? esc(lkr(r.estCost)) : `<span style="color:var(--text-muted);">${esc(t('ai.costNotSet', lang))}</span>`}</td>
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
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 8px;">${esc(t('ai.deadTitle', lang))}</h3>
            <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px;">${esc(t('ai.deadSub', lang))}: <strong>${esc(lkr(a.deadStockValue))}</strong></p>
            ${a.deadStock.length === 0 ? `<div class="alert-ok">${esc(t('ai.noDead', lang))}</div>` : `
              <div style="display:grid;gap:8px;">
                ${a.deadStock.slice(0, 12).map((d) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>${esc(d.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${d.stock} ${esc(d.unit)}</div></div>
                    <strong style="font-family:var(--font-mono);">${esc(lkr(d.tiedValue))}</strong>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 8px;">${esc(t('ai.marginTitle', lang))}</h3>
            <p style="font-size:12.5px;color:var(--text-muted);margin:0 0 10px;">${esc(t('ai.marginSub', lang))}</p>
            ${a.marginLeaks.length === 0 ? `<div class="alert-ok">${esc(t('ai.noMargin', lang))}</div>` : `
              <div style="display:grid;gap:8px;">
                ${a.marginLeaks.slice(0, 12).map((m) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>${esc(m.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${esc(lkr(m.cost))} -> ${esc(lkr(m.sell))}</div></div>
                    <span class="pill-badge pill-badge--warn">${m.marginPct}%</span>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    } else if (activeTab === 'expiry') {
      const list = a.expiringSoon || [];
      tabHost.innerHTML = list.length === 0
        ? '<div class="alert-ok">No products expiring within the next 30 days.</div>'
        : `
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead><tr><th>${esc(t('ai.colProduct', lang))}</th><th>${esc(t('ai.colStock', lang))}</th><th>Expiry Date</th><th>Status</th><th>Stock Value</th></tr></thead>
              <tbody>
                ${list.slice(0, 25).map((ex) => `
                  <tr>
                    <td><strong>${esc(ex.name)}</strong></td>
                    <td style="font-family:var(--font-mono);">${ex.stock} ${esc(ex.unit)}</td>
                    <td style="font-family:var(--font-mono);">${esc(ex.expiryDateStr)}</td>
                    <td><span class="pill-badge ${ex.daysUntilExp <= 7 ? 'pill-badge--warn' : ''}">${ex.daysUntilExp <= 0 ? 'Expired' : `${ex.daysUntilExp}d left`}</span></td>
                    <td style="font-family:var(--font-mono);">${esc(lkr(ex.stockValue))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
    } else {
      tabHost.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 10px;">${esc(t('ai.topProfitTitle', lang))}</h3>
            ${a.topProfitItems.length === 0 ? '<div style="font-size:13px;color:var(--text-muted);">—</div>' : `
              <div style="display:grid;gap:8px;">
                ${a.topProfitItems.map((it, idx) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg-deep);font-size:13px;">
                    <div><strong>#${idx + 1} ${esc(it.name)}</strong><div style="font-size:11.5px;color:var(--text-muted);">${Math.round(it.qty30 * 10) / 10} · ${esc(lkr(it.rev30))}</div></div>
                    <strong style="font-family:var(--font-mono);color:#059669;">+${esc(lkr(it.profit30))}</strong>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
          <div>
            <h3 style="font-family:var(--font-display);font-size:16px;margin:0 0 10px;">${esc(t('ai.peakTitle', lang))}</h3>
            <div style="display:grid;gap:10px;">
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">${esc(t('ai.peakDay', lang))}</div>
                <strong style="font-size:17px;">${esc(a.peakDay)}</strong>
              </div>
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">${esc(t('ai.peakHour', lang))}</div>
                <strong style="font-size:17px;">${esc(a.peakHourLabel)}</strong>
              </div>
              <div style="padding:12px 14px;border-radius:10px;background:var(--bg-deep);">
                <div style="font-size:11.5px;color:var(--text-muted);">${esc(t('ai.avgBasket', lang))}</div>
                <strong style="font-size:15px;">${a.bills30} · ${esc(lkr(a.bills30 > 0 ? a.rev30 / a.bills30 : 0))}</strong>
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
    const suggestions = getAiSuggestions(lang);

    bodyEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-bottom:18px;">
        <section class="app-card app-card--accent" style="padding:22px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;">
            <div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">${esc(t('ai.healthScore', lang))}</div>
              <div style="display:flex;align-items:baseline;gap:10px;margin-top:4px;">
                <span style="font-family:var(--font-display);font-size:36px;font-weight:800;color:${scoreColor};">${a.score}</span>
                <span style="font-size:14px;color:var(--text-muted);font-weight:700;">/ 100 · ${esc(a.grade)}</span>
              </div>
            </div>
            <img src="assets/3d/analytics-chart.png" alt="Health Score" style="width:54px;height:54px;object-fit:contain;">
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;font-size:12.5px;">
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">${esc(t('ai.mom7d', lang))}</span><br><strong>${a.weekChangePct >= 0 ? '+' : ''}${a.weekChangePct}%</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">${esc(t('ai.net30d', lang))}</span><br><strong>${esc(lkr(a.netProfit30))} (${a.netMarginPct}%)</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">${esc(t('ai.restockAlerts', lang))}</span><br><strong>${a.restockList.length}</strong></div>
            <div style="padding:8px 10px;border-radius:10px;background:var(--bg-deep);"><span style="color:var(--text-muted);">${esc(t('ai.nayaPotha', lang))}</span><br><strong>${esc(lkr(a.totalCredit))}</strong></div>
          </div>
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);font-weight:700;margin-bottom:6px;">${esc(t('ai.briefTitle', lang))}</div>
          <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;display:grid;gap:6px;">
            ${a.briefBullets.map((b) => `<li>${esc(b)}</li>`).join('')}
          </ul>
        </section>

        <section class="app-card" style="padding:22px;display:flex;flex-direction:column;">
          <div style="font-family:var(--font-mono);font-size:11px;color:var(--brand-cerulean);font-weight:700;">${esc(t('ai.copilotKicker', lang))}</div>
          <h2 style="font-family:var(--font-display);font-size:18px;margin:4px 0 10px;">${esc(t('ai.copilotTitle', lang))}</h2>
          <div id="ai-chat-log" style="flex:1;min-height:190px;max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px;margin-bottom:10px;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
            ${suggestions.map((s) => `<button type="button" class="btn btn-soft js-ai-sug" style="padding:4px 9px;font-size:11.5px;">${esc(s)}</button>`).join('')}
          </div>
          <form id="ai-ask-form" style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="ai-mic-btn" class="btn btn-soft" aria-label="Voice input" title="Voice input" style="padding:10px;display:inline-flex;align-items:center;justify-content:center;">${MIC_SVG}</button>
            <input id="ai-ask-input" class="input" type="text" maxlength="200" placeholder="${esc(t('ai.askPlaceholder', lang))}" style="flex:1;">
            <button type="submit" class="btn btn-primary" style="padding:10px 16px;">${esc(t('ai.askBtn', lang))}</button>
          </form>
          <div id="ai-mic-status" style="font-size:11.5px;color:var(--text-muted);margin-top:6px;"></div>
        </section>
      </div>

      <section class="app-card" style="padding:20px 22px;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          <button type="button" class="btn ${activeTab === 'restock' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="restock">${esc(t('ai.tabRestock', lang))} (${a.restockList.length})</button>
          <button type="button" class="btn ${activeTab === 'expiry' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="expiry">Expiring Soon (${(a.expiringSoon || []).length})</button>
          <button type="button" class="btn ${activeTab === 'dead' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="dead">${esc(t('ai.tabDead', lang))} (${a.deadStock.length + a.marginLeaks.length})</button>
          <button type="button" class="btn ${activeTab === 'profit' ? 'btn-primary' : 'btn-soft'} js-ai-tab" data-tab="profit">${esc(t('ai.tabProfit', lang))}</button>
        </div>
        <div id="ai-tab-host"></div>
      </section>
    `;

    renderChatMessages();
    renderTabContent();

    async function submitQuestion(qText) {
      const clean = String(qText || '').trim();
      if (!clean || !currentAnalysis) return;
      const historySnap = chatHistory.slice(-6);
      chatHistory.push({ role: 'user', text: clean });
      renderChatMessages();
      const resp = await askShopAiHybrid(clean, currentAnalysis, { shopName, lang, history: historySnap });
      chatHistory.push({ role: 'ai', ...resp });
      renderChatMessages();
    }

    bodyEl.querySelectorAll('.js-ai-sug').forEach((b) => {
      b.addEventListener('click', () => submitQuestion(b.textContent));
    });

    const askForm = bodyEl.querySelector('#ai-ask-form');
    const askIn = bodyEl.querySelector('#ai-ask-input');
    const micBtn = bodyEl.querySelector('#ai-mic-btn');
    const micStatus = bodyEl.querySelector('#ai-mic-status');
    let activeRec = null;

    if (micBtn) {
      micBtn.addEventListener('click', async () => {
        if (activeRec) { try { activeRec.stop(); } catch {} return; }
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
          micStatus.textContent = 'Voice input is supported in Chrome, Edge, and Android Chrome.';
          return;
        }
        if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
          try {
            micStatus.textContent = 'Requesting microphone access...';
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((tr) => tr.stop());
          } catch (permErr) {
            micStatus.textContent = 'Microphone blocked. Allow Microphone in browser site settings (click the icon next to the URL) and reload.';
            return;
          }
        }
        const rec = new SR();
        rec.lang = lang === 'si' ? 'si-LK' : (lang === 'ta' ? 'ta-LK' : 'en-US');
        rec.interimResults = true;
        let finalText = '';
        activeRec = rec;
        micBtn.innerHTML = STOP_SVG;
        micBtn.classList.add('btn-primary');
        micBtn.classList.remove('btn-soft');
        micStatus.textContent = 'Listening... speak now';
        rec.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const chunk = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) finalText += chunk;
            else interim += chunk;
          }
          askIn.value = (finalText + interim).trim();
        };
        rec.onerror = (ev) => {
          micStatus.textContent = ev?.error === 'no-speech' ? 'No speech detected. Try again.' : `Voice error: ${ev?.error || 'unavailable'}`;
        };
        rec.onend = () => {
          activeRec = null;
          micBtn.innerHTML = MIC_SVG;
          micBtn.classList.remove('btn-primary');
          micBtn.classList.add('btn-soft');
          const spoken = (finalText || askIn.value || '').trim();
          micStatus.textContent = '';
          if (spoken) {
            askIn.value = '';
            submitQuestion(spoken);
          }
        };
        try { rec.start(); } catch (err) {
          activeRec = null;
          micBtn.innerHTML = MIC_SVG;
          micBtn.classList.remove('btn-primary');
          micBtn.classList.add('btn-soft');
          micStatus.textContent = 'Could not start microphone: ' + (err?.message || 'Permission required');
        }
      });
    }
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
