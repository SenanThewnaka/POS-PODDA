// Global Floating "Ask AI" Copilot Pill + Page-Aware Action Drawer (Gemini 3.5 Flash-Lite + Offline Fallback)
import { getFirestoreModule, getFunctionsModule, getDocsOfflineFirst } from './firebase.js';
import { esc } from './validation.js?v=20261224c';
import { analyzeShopData, answerShopQuestion } from './ai_insights.js?v=20270101o';
import { executeAiAction, formatActionSummary } from './ai_actions.js?v=20270101o';
import { getLang } from './i18n.js?v=20270101o';

const MIC_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';
const STOP_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

const CACHE_TTL_MS = 60000;
let _cacheShopId = null;
let _cacheAt = 0;
let _cacheData = null;
let _chatHistory = [];
let _keyBound = false;
let _toggleFn = null;
let _activeRec = null;

function compactSummary(a) {
  if (!a) return {};
  return {
    healthScore: a.score,
    grade: a.grade,
    todaySalesLkr: Math.round(a.todayRev || 0),
    todayBills: a.todayBills || 0,
    last7DaysSalesLkr: Math.round(a.last7Rev || 0),
    last7DaysBills: a.last7Bills || 0,
    prev7DaysSalesLkr: Math.round(a.prev7Rev || 0),
    weekChangePct: a.weekChangePct || 0,
    last30DaysRevenueLkr: Math.round(a.rev30 || 0),
    last30DaysCogsLkr: Math.round(a.cogs30 || 0),
    last30DaysExpensesLkr: Math.round(a.exp30 || 0),
    last30DaysNetProfitLkr: Math.round(a.netProfit30 || 0),
    grossMarginPct: a.grossMarginPct || 0,
    netMarginPct: a.netMarginPct || 0,
    peakDay: a.peakDay,
    peakHour: a.peakHourLabel,
    voidedToday: a.voidedTodayCount || 0,
    voided30d: a.voided30Count || 0,
    topProfitItems: (a.topProfitItems || []).slice(0, 5),
    restockNeeded: (a.restockList || []).slice(0, 10),
    restockBudgetLkr: a.totalRestockBudget || 0,
    expiringSoon: (a.expiringSoon || []).slice(0, 10),
    deadStock: (a.deadStock || []).slice(0, 8),
    deadStockValueLkr: a.deadStockValue || 0,
    marginLeaks: (a.marginLeaks || []).slice(0, 8),
    totalCreditDueLkr: Math.round(a.totalCredit || 0),
    topDebtors: (a.topDebtors || []).slice(0, 5),
    topExpenseCategories: (a.topExpenseCategories || []).slice(0, 5)
  };
}

export async function askShopAiHybrid(question, analysis, { shopName = 'POS Podda', lang = getLang(), history = [] } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
    try {
      const { functions, httpsCallable } = await getFunctionsModule();
      const fn = httpsCallable(functions, 'askShopAI');
      const cleanHistory = history.slice(-6).map((h) => ({ role: h.role, text: h.text || h.answer || '' }));
      const res = await fn({ question, summary: compactSummary(analysis), lang, shopName, history: cleanHistory });
      if (res?.data && res.data.answer) return res.data;
    } catch (err) {
      console.warn('[askShopAI] fallback to local engine:', err?.message || err);
    }
  }
  return answerShopQuestion(question, analysis, { shopName, lang });
}

function getPageSuggestions(route, lang) {
  const map = {
    inventory: {
      en: ["What's expiring soon?", 'Add a new product', 'Show dead stock'],
      si: ['කල් ඉකුත් වෙන බඩු මොනවාද?', 'අලුත් භාණ්ඩයක් එක් කරන්න', 'අලෙවි නොවන තොග'],
      ta: ['காலாவதியாகும் பொருட்கள்?', 'புதிய பொருள் சேர்', 'விற்காத சரக்கு']
    },
    credit: {
      en: ['Who owes me the most?', 'Draft Naya Potha reminder', 'Add a credit customer'],
      si: ['වැඩිපුරම ණය කවුද?', 'ණය පොත මතක් කිරීමක් හදන්න', 'ණය පාරිභෝගිකයෙක් එක් කරන්න'],
      ta: ['அதிக கடன் யாரிடம்?', 'கடன் நினைவூட்டல் செய்தி', 'கடன் வாடிக்கையாளர் சேர்']
    },
    settings: {
      en: ['Change printer to 58mm', 'Change my shop name', 'Turn off auto-print'],
      si: ['ප්‍රින්ටරය 58mm කරන්න', 'සාප්පුවේ නම වෙනස් කරන්න', 'ස්වයංක්‍රීය මුද්‍රණය නවත්වන්න'],
      ta: ['பிரிண்டரை 58mm ஆக மாற்று', 'கடை பெயரை மாற்று', 'ஆட்டோ பிரிண்ட் நிறுத்து']
    },
    pos: {
      en: ['Compare this week vs last week', 'Top 5 profitable items', 'What will run out soon?'],
      si: ['මේ සතිය vs ගිය සතිය', 'වැඩිම ලාභ භාණ්ඩ 5', 'ළඟදීම ඉවර වෙන බඩු මොනවාද?'],
      ta: ['இந்த வாரம் vs கடந்த வாரம்', 'அதிக லாபம் 5 பொருட்கள்', 'விரைவில் தீரும் பொருட்கள்?']
    },
    reports: {
      en: ['Where did my money go?', 'Add a shop expense', 'Compare this week vs last week'],
      si: ['වියදම් විශ්ලේෂණය', 'වියදමක් එක් කරන්න', 'මේ සතිය vs ගිය සතිය'],
      ta: ['செலவு பகுப்பாய்வு', 'செலவு சேர்', 'இந்த வாரம் vs கடந்த வாரம்']
    },
    default: {
      en: ['Compare this week vs last week', 'What will run out soon?', 'Add a new product', 'Change printer to 58mm'],
      si: ['මේ සතිය vs ගිය සතිය', 'ළඟදීම ඉවර වෙන බඩු මොනවාද?', 'අලුත් භාණ්ඩයක් එක් කරන්න'],
      ta: ['இந்த வாரம் vs கடந்த வாரம்', 'விரைவில் தீரும் பொருட்கள்?', 'புதிய பொருள் சேர்']
    }
  };
  const set = map[route] || map.default;
  return set[lang] || set.en;
}

export function mountFloatingCopilot({ profile, isPro = false, getRoute, navigate, onRefreshProfile }) {
  ['ai-fab-btn', 'ai-drawer-host'].forEach((id) => {
    const old = document.getElementById(id);
    if (old) old.remove();
  });

  if (!profile) return;
  const shopId = profile.shopId || profile.uid;
  const shopName = profile.shopName || 'POS Podda';

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'ai-fab-btn';
  fab.className = 'ai-fab';
  fab.setAttribute('aria-label', 'Ask Smart AI Assistant');
  fab.title = 'Ask AI (Alt+A)';
  fab.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m12 3 1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3Z"/><path d="M5 3v4M19 17v4"/></svg><span>Ask AI</span>`;

  const host = document.createElement('div');
  host.id = 'ai-drawer-host';

  document.body.append(fab, host);

  let isOpen = false;

  async function ensureAnalysis(force = false) {
    const lang = getLang();
    if (!force && _cacheShopId === shopId && _cacheData && (Date.now() - _cacheAt) < CACHE_TTL_MS && _cacheData.lang === lang) {
      return _cacheData;
    }
    const { db, collection, query, where, orderBy, limit } = await getFirestoreModule();
    const [salesSnap, prodSnap, custSnap, expSnap, grnSnap] = await Promise.all([
      getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'sales'), orderBy('createdAt', 'desc'), limit(400))).catch(() => ({ docs: [] })),
      getDocsOfflineFirst(query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true))).catch(() => ({ docs: [] })),
      getDocsOfflineFirst(collection(db, 'users', shopId, 'customers')).catch(() => ({ docs: [] })),
      getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'expenses'), orderBy('date', 'desc'), limit(150))).catch(() => ({ docs: [] })),
      getDocsOfflineFirst(query(collection(db, 'shops', shopId, 'grn'), orderBy('receivedAt', 'desc'), limit(100))).catch(() => ({ docs: [] }))
    ]);
    _cacheShopId = shopId;
    _cacheAt = Date.now();
    _cacheData = analyzeShopData({
      sales: salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      products: prodSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      customers: custSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      expenses: expSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      grns: grnSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      lang
    });
    return _cacheData;
  }

  function stopMic() {
    if (_activeRec) {
      try { _activeRec.stop(); } catch {}
      _activeRec = null;
    }
  }

  function closeDrawer() {
    stopMic();
    isOpen = false;
    host.innerHTML = '';
  }

  function renderChatLog() {
    const log = host.querySelector('#aic-log');
    if (!log) return;
    log.innerHTML = _chatHistory.map((m, i) => {
      if (m.role === 'user') {
        return `<div style="align-self:flex-end;max-width:85%;background:var(--brand-cerulean,#2C6B8A);color:#fff;padding:8px 12px;border-radius:14px 14px 4px 14px;font-size:13px;font-weight:600;">${esc(m.text)}</div>`;
      }
      const prop = m.proposedAction && !m.actionStatus ? m.proposedAction : null;
      const propRows = prop ? formatActionSummary(prop) : [];
      return `
        <div style="align-self:flex-start;max-width:95%;background:var(--bg-deep);padding:10px 12px;border-radius:14px 14px 14px 4px;font-size:12.5px;border:1px solid var(--border-subtle);">
          ${m.title ? `<div style="font-weight:700;color:var(--brand-cerulean);margin-bottom:3px;">${esc(m.title)}</div>` : ''}
          <div style="line-height:1.45;">${esc(m.answer)}</div>
          ${m.bullets && m.bullets.length ? `<ul style="margin:6px 0 0;padding-left:16px;display:grid;gap:3px;">${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
          ${prop ? `
            <div style="margin-top:8px;padding:10px;border-radius:10px;background:var(--bg-surface,#fff);border:1px solid var(--border-medium);">
              <div style="font-family:var(--font-mono);font-size:10px;font-weight:700;color:var(--brand-cerulean);margin-bottom:6px;">CONFIRM ACTION: ${esc(prop.type.replace(/_/g, ' ').toUpperCase())}</div>
              <div style="display:grid;gap:3px;font-size:12px;margin-bottom:8px;">
                ${propRows.map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:8px;"><span style="color:var(--text-muted);">${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button type="button" class="btn btn-primary js-aic-confirm" data-i="${i}" style="padding:7px 10px;font-size:12px;">${esc(prop.label || 'Confirm & Apply')}</button>
                <button type="button" class="btn btn-ghost js-aic-cancel" data-i="${i}" style="padding:7px 10px;font-size:12px;">Cancel</button>
              </div>
            </div>
          ` : ''}
          ${m.actionStatus ? `<div class="${m.actionOk ? 'pill-badge pill-badge--ok' : 'pill-badge pill-badge--warn'}" style="margin-top:8px;font-size:11px;">${esc(m.actionStatus)}</div>` : ''}
          ${m.copyText ? `<pre style="margin:6px 0;padding:8px;border-radius:8px;background:var(--bg-surface,#fff);border:1px solid var(--border-subtle);white-space:pre-wrap;font-family:inherit;font-size:12px;">${esc(m.copyText)}</pre>` : ''}
          ${(m.copyText || m.action) ? `
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
              ${m.copyText ? `<button type="button" class="btn btn-soft js-aic-copy" data-i="${i}" style="padding:4px 9px;font-size:11px;">Copy</button>` : ''}
              ${m.action ? `<button type="button" class="btn btn-primary js-aic-go" data-r="${esc(m.action.route)}" style="padding:4px 9px;font-size:11px;">${esc(m.action.label)}</button>` : ''}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
    log.scrollTop = log.scrollHeight;

    log.querySelectorAll('.js-aic-confirm').forEach((b) => {
      b.addEventListener('click', async () => {
        const idx = Number(b.dataset.i);
        const msg = _chatHistory[idx];
        if (!msg?.proposedAction) return;
        b.disabled = true;
        b.textContent = 'Applying...';
        try {
          const res = await executeAiAction(msg.proposedAction, { profile, navigate, onRefreshProfile });
          msg.actionStatus = res.message || 'Done.';
          msg.actionOk = true;
          _cacheAt = 0; // invalidate summary cache so next question sees fresh data
          if (window.showAppToast) window.showAppToast(msg.actionStatus);
        } catch (err) {
          msg.actionStatus = err?.message || 'Action failed.';
          msg.actionOk = false;
          if (window.showAppToast) window.showAppToast(msg.actionStatus, true);
        }
        renderChatLog();
      });
    });
    log.querySelectorAll('.js-aic-cancel').forEach((b) => {
      b.addEventListener('click', () => {
        const msg = _chatHistory[Number(b.dataset.i)];
        if (msg) {
          msg.actionStatus = 'Cancelled';
          msg.actionOk = false;
        }
        renderChatLog();
      });
    });
    log.querySelectorAll('.js-aic-copy').forEach((b) => {
      b.addEventListener('click', async () => {
        const msg = _chatHistory[Number(b.dataset.i)];
        if (msg?.copyText) {
          try { await navigator.clipboard.writeText(msg.copyText); if (window.showAppToast) window.showAppToast('Copied!'); } catch {}
        }
      });
    });
    log.querySelectorAll('.js-aic-go').forEach((b) => {
      b.addEventListener('click', () => {
        const r = b.dataset.r;
        closeDrawer();
        if (navigate) navigate(r);
      });
    });
  }

  async function openDrawer() {
    isOpen = true;
    const lang = getLang();
    const route = (typeof getRoute === 'function' ? getRoute() : '') || 'overview';

    if (!isPro) {
      host.innerHTML = `
        <div class="ai-drawer-backdrop" id="aic-bd">
          <aside class="ai-drawer app-card app-card--accent" role="dialog" aria-label="Smart AI Copilot">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
              <strong style="font-family:var(--font-display);font-size:18px;">Smart AI Copilot</strong>
              <button type="button" id="aic-close" class="btn btn-ghost" style="padding:5px 10px;font-size:12px;">Close</button>
            </div>
            <div style="text-align:center;padding:24px 8px;">
              <img src="assets/3d/analytics-chart.png" alt="Pro" style="width:68px;height:68px;object-fit:contain;margin-bottom:10px;">
              <span class="pill-badge">POS PODDA PRO</span>
              <h3 style="font-family:var(--font-display);margin:10px 0 8px;">Ask &amp; Control Your Shop Anywhere</h3>
              <p style="font-size:13px;color:var(--text-muted);line-height:1.55;margin:0 0 18px;">Add products, update stock, change printer or shop settings, add employees, and get live business insights in English, Sinhala, Tamil, Singlish, and Tanglish.</p>
              <button type="button" id="aic-upg" class="btn btn-primary" style="width:100%;">Upgrade to Pro</button>
            </div>
          </aside>
        </div>
      `;
      host.querySelector('#aic-close').addEventListener('click', closeDrawer);
      host.querySelector('#aic-bd').addEventListener('click', (e) => { if (e.target.id === 'aic-bd') closeDrawer(); });
      host.querySelector('#aic-upg').addEventListener('click', () => { closeDrawer(); navigate('plans'); });
      return;
    }

    const sugs = getPageSuggestions(route, lang);

    host.innerHTML = `
      <div class="ai-drawer-backdrop" id="aic-bd">
        <aside class="ai-drawer app-card app-card--accent" role="dialog" aria-label="Smart AI Copilot">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
            <div>
              <div style="font-family:var(--font-mono);font-size:10px;color:var(--brand-cerulean);font-weight:700;">ASK AI · ${esc(route.toUpperCase())}</div>
              <strong style="font-family:var(--font-display);font-size:17px;">${esc(shopName)} Copilot</strong>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" id="aic-refresh" class="btn btn-soft" style="padding:5px 9px;font-size:11.5px;">Refresh</button>
              <button type="button" id="aic-close" class="btn btn-ghost" style="padding:5px 9px;font-size:11.5px;">Close</button>
            </div>
          </div>

          <div id="aic-status" style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Loading live shop data...</div>
          <div id="aic-log" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px;margin-bottom:10px;"></div>

          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;">
            ${sugs.map((s) => `<button type="button" class="btn btn-soft js-aic-sug" style="padding:4px 8px;font-size:11px;">${esc(s)}</button>`).join('')}
          </div>

          <form id="aic-form" style="display:flex;gap:6px;align-items:center;">
            <button type="button" id="aic-mic" class="btn btn-soft" aria-label="Voice input" title="Voice input" style="padding:9px;display:inline-flex;align-items:center;justify-content:center;">${MIC_SVG}</button>
            <input id="aic-input" class="input" type="text" maxlength="200" placeholder="Ask or command... (EN / සිං / தமி)" style="flex:1;">
            <button type="submit" class="btn btn-primary" style="padding:9px 14px;">Ask</button>
          </form>
        </aside>
      </div>
    `;

    host.querySelector('#aic-close').addEventListener('click', closeDrawer);
    host.querySelector('#aic-bd').addEventListener('click', (e) => { if (e.target.id === 'aic-bd') closeDrawer(); });

    const statusEl = host.querySelector('#aic-status');
    let analysis = null;
    try {
      analysis = await ensureAnalysis(false);
      statusEl.textContent = `Health Score: ${analysis.score}/100 (${analysis.grade}) · Ready`;
      if (_chatHistory.length === 0) {
        _chatHistory.push({
          role: 'ai',
          title: `Health Score: ${analysis.score}/100`,
          answer: 'Ask any question or tell me to add products, update stock, add expenses, change shop/printer settings, or add employees. I will always ask for missing details and confirm before making changes.',
          bullets: [],
          copyText: null,
          action: { label: 'Open Full Smart AI', route: 'insights' }
        });
      }
      renderChatLog();
    } catch (err) {
      statusEl.textContent = 'Could not load data: ' + (err?.message || 'Error');
    }

    const inp = host.querySelector('#aic-input');

    async function ask(text) {
      const q = String(text || '').trim();
      if (!q) return;
      const historySnapshot = _chatHistory.slice(-6);
      _chatHistory.push({ role: 'user', text: q });
      renderChatLog();
      if (!analysis) analysis = await ensureAnalysis(false);
      statusEl.textContent = 'Thinking...';
      const reply = await askShopAiHybrid(q, analysis, { shopName, lang: getLang(), history: historySnapshot });
      statusEl.textContent = `Health Score: ${analysis.score}/100 (${analysis.grade}) · ${reply.source === 'gemini' ? 'Gemini AI' : 'Offline AI'}`;
      _chatHistory.push({ role: 'ai', ...reply });
      renderChatLog();
    }

    host.querySelector('#aic-refresh').addEventListener('click', async () => {
      statusEl.textContent = 'Refreshing...';
      analysis = await ensureAnalysis(true);
      statusEl.textContent = `Health Score: ${analysis.score}/100 (${analysis.grade}) · Updated`;
    });

    host.querySelectorAll('.js-aic-sug').forEach((b) => {
      b.addEventListener('click', () => ask(b.textContent));
    });

    host.querySelector('#aic-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inp.value;
      inp.value = '';
      ask(val);
    });

    const micBtn = host.querySelector('#aic-mic');
    if (micBtn) {
      micBtn.addEventListener('click', async () => {
        if (_activeRec) {
          stopMic();
          return;
        }
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
          statusEl.textContent = 'Voice input is supported in Chrome, Edge, and Android Chrome.';
          if (window.showAppToast) window.showAppToast('Voice input requires Chrome or Edge.', true);
          return;
        }
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
          statusEl.textContent = 'Voice input requires a secure HTTPS connection.';
          return;
        }

        // Explicitly request microphone access first so browsers trigger the permission prompt
        if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
          try {
            statusEl.textContent = 'Requesting microphone access...';
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((tr) => tr.stop());
          } catch (permErr) {
            const name = permErr?.name || '';
            const msg = name === 'NotAllowedError' || name === 'PermissionDeniedError'
              ? 'Microphone is blocked. Click the lock/site-settings icon next to the URL, set Microphone to Allow, then reload. (If using an embedded preview, open the site in Chrome.)'
              : (name === 'NotFoundError'
                ? 'No microphone found on this device.'
                : `Could not access microphone: ${permErr?.message || name || 'unavailable'}`);
            statusEl.textContent = msg;
            if (window.showAppToast) window.showAppToast('Microphone permission required.', true);
            return;
          }
        }

        const rec = new SR();
        const curL = getLang();
        rec.lang = curL === 'si' ? 'si-LK' : (curL === 'ta' ? 'ta-LK' : 'en-US');
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        let finalTranscript = '';

        _activeRec = rec;
        micBtn.innerHTML = STOP_SVG;
        micBtn.classList.add('btn-primary');
        micBtn.classList.remove('btn-soft');
        statusEl.textContent = 'Listening... speak now';

        rec.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const t = ev.results[i][0]?.transcript || '';
            if (ev.results[i].isFinal) finalTranscript += t;
            else interim += t;
          }
          inp.value = (finalTranscript + interim).trim();
        };
        rec.onerror = (ev) => {
          const code = ev?.error || '';
          const msg = code === 'not-allowed' || code === 'service-not-allowed'
            ? 'Microphone is blocked. Allow Microphone in browser site settings (or open pos-podda.web.app in Chrome).'
            : (code === 'no-speech' ? 'No speech detected. Please try again.' : `Voice error: ${code || 'unavailable'}`);
          statusEl.textContent = msg;
          if (window.showAppToast) window.showAppToast(msg, true);
        };
        rec.onend = () => {
          _activeRec = null;
          micBtn.innerHTML = MIC_SVG;
          micBtn.classList.remove('btn-primary');
          micBtn.classList.add('btn-soft');
          const spoken = (finalTranscript || inp.value || '').trim();
          if (spoken) {
            inp.value = '';
            ask(spoken);
          } else if (statusEl.textContent === 'Listening... speak now') {
            statusEl.textContent = analysis ? `Health Score: ${analysis.score}/100 (${analysis.grade}) · Ready` : 'Ready';
          }
        };
        try {
          rec.start();
        } catch (err) {
          _activeRec = null;
          micBtn.innerHTML = MIC_SVG;
          micBtn.classList.remove('btn-primary');
          micBtn.classList.add('btn-soft');
          statusEl.textContent = 'Could not start microphone: ' + (err?.message || 'Permission required');
        }
      });
    }
    setTimeout(() => { try { inp.focus(); } catch {} }, 60);
  }

  _toggleFn = () => {
    if (isOpen) closeDrawer();
    else openDrawer();
  };

  fab.addEventListener('click', _toggleFn);

  if (!_keyBound) {
    _keyBound = true;
    window.addEventListener('keydown', (e) => {
      if ((e.altKey && e.key.toLowerCase() === 'a') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (e.ctrlKey || e.metaKey || (tag !== 'input' && tag !== 'textarea')) {
          e.preventDefault();
          if (typeof _toggleFn === 'function') _toggleFn();
        }
      }
    });
  }
}
