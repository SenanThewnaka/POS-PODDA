// Global Floating "Ask AI" Copilot Pill + Page-Aware Slide-Over Drawer
import { getFirestoreModule, getFunctionsModule, getDocsOfflineFirst } from './firebase.js';
import { esc } from './validation.js?v=20261224c';
import { analyzeShopData, answerShopQuestion } from './ai_insights.js?v=20270101k';
import { getLang } from './i18n.js?v=20270101k';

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

export async function askShopAiHybrid(question, analysis, { shopName = 'POS Podda', lang = getLang() } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
    try {
      const { functions, httpsCallable } = await getFunctionsModule();
      const fn = httpsCallable(functions, 'askShopAI');
      const res = await fn({ question, summary: compactSummary(analysis), lang, shopName });
      if (res?.data && res.data.answer) return res.data;
    } catch (err) {
      console.warn('[askShopAI] fallback to local engine:', err?.message || err);
    }
  }
  return answerShopQuestion(question, analysis, { shopName, lang });
}

const CACHE_TTL_MS = 60000;
let _cacheShopId = null;
let _cacheAt = 0;
let _cacheData = null;
let _chatHistory = [];
let _keyBound = false;
let _toggleFn = null;

function getPageSuggestions(route, lang) {
  const map = {
    inventory: {
      en: ["What's expiring soon?", 'What will run out soon?', 'Show dead stock'],
      si: ['කල් ඉකුත් වෙන බඩු මොනවාද?', 'ළඟදීම ඉවර වෙන බඩු මොනවාද?', 'අලෙවි නොවන තොග'],
      ta: ['காலாவதியாகும் பொருட்கள்?', 'விரைவில் தீரும் பொருட்கள்?', 'விற்காத சரக்கு']
    },
    credit: {
      en: ['Who owes me the most?', 'Draft Naya Potha reminder', 'Compare this week vs last week'],
      si: ['වැඩිපුරම ණය කවුද?', 'ණය පොත මතක් කිරීමක් හදන්න', 'මේ සතිය vs ගිය සතිය'],
      ta: ['அதிக கடன் யாரிடம்?', 'கடன் நினைவூட்டல் செய்தி', 'இந்த வாரம் vs கடந்த வாரம்']
    },
    pos: {
      en: ['Compare this week vs last week', 'Top 5 profitable items', 'What will run out soon?'],
      si: ['මේ සතිය vs ගිය සතිය', 'වැඩිම ලාභ භාණ්ඩ 5', 'ළඟදීම ඉවර වෙන බඩු මොනවාද?'],
      ta: ['இந்த வாரம் vs கடந்த வாரம்', 'அதிக லாபம் 5 பொருட்கள்', 'விரைவில் தீரும் பொருட்கள்?']
    },
    reports: {
      en: ['Where did my money go?', 'Top 5 profitable items', 'Compare this week vs last week'],
      si: ['වියදම් විශ්ලේෂණය', 'වැඩිම ලාභ භාණ්ඩ 5', 'මේ සතිය vs ගිය සතිය'],
      ta: ['செலவு பகுப்பாய்வு', 'அதிக லாபம் 5 பொருட்கள்', 'இந்த வாரம் vs கடந்த வாரம்']
    },
    grn: {
      en: ['What will run out soon?', "What's expiring soon?", 'Show dead stock'],
      si: ['ළඟදීම ඉවර වෙන බඩු මොනවාද?', 'කල් ඉකුත් වෙන බඩු මොනවාද?', 'අලෙවි නොවන තොග'],
      ta: ['விரைவில் தீரும் பொருட்கள்?', 'காலாவதியாகும் பொருட்கள்?', 'விற்காத சரக்கு']
    },
    default: {
      en: ['Compare this week vs last week', 'What will run out soon?', 'Who owes me the most?', "What's expiring soon?"],
      si: ['මේ සතිය vs ගිය සතිය', 'ළඟදීම ඉවර වෙන බඩු මොනවාද?', 'වැඩිපුරම ණය කවුද?'],
      ta: ['இந்த வாரம் vs கடந்த வாரம்', 'விரைவில் தீரும் பொருட்கள்?', 'அதிக கடன் யாரிடம்?']
    }
  };
  const set = map[route] || map.default;
  return set[lang] || set.en;
}

export function mountFloatingCopilot({ profile, isPro = false, getRoute, navigate }) {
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

  function closeDrawer() {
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
      return `
        <div style="align-self:flex-start;max-width:95%;background:var(--bg-deep);padding:10px 12px;border-radius:14px 14px 14px 4px;font-size:12.5px;border:1px solid var(--border-subtle);">
          ${m.title ? `<div style="font-weight:700;color:var(--brand-cerulean);margin-bottom:3px;">${esc(m.title)}</div>` : ''}
          <div style="line-height:1.45;">${esc(m.answer)}</div>
          ${m.bullets && m.bullets.length ? `<ul style="margin:6px 0 0;padding-left:16px;display:grid;gap:3px;">${m.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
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
              <h3 style="font-family:var(--font-display);margin:10px 0 8px;">Ask Your Shop Anywhere</h3>
              <p style="font-size:13px;color:var(--text-muted);line-height:1.55;margin:0 0 18px;">Get instant answers on profit, restock forecasts, expiring items, dead stock, and bilingual Naya Potha reminders from any screen.</p>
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
    const hasSpeech = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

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
            ${hasSpeech ? `<button type="button" id="aic-mic" class="btn btn-soft" title="Voice Input" style="padding:9px 10px;font-size:13px;">🎤</button>` : ''}
            <input id="aic-input" class="input" type="text" maxlength="160" placeholder="Ask anything... (EN / සිං / தமி)" style="flex:1;">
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
          answer: analysis.briefBullets[0] || 'Ask me about sales, stock, credit, or expiring items.',
          bullets: analysis.briefBullets.slice(1, 3),
          copyText: null,
          action: { label: 'Open Full Smart AI', route: 'insights' }
        });
      }
      renderChatLog();
    } catch (err) {
      statusEl.textContent = 'Could not load data: ' + (err?.message || 'Error');
    }

    async function ask(text) {
      const q = String(text || '').trim();
      if (!q) return;
      _chatHistory.push({ role: 'user', text: q });
      renderChatLog();
      if (!analysis) analysis = await ensureAnalysis(false);
      statusEl.textContent = 'Thinking...';
      const reply = await askShopAiHybrid(q, analysis, { shopName, lang: getLang() });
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

    const inp = host.querySelector('#aic-input');
    host.querySelector('#aic-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inp.value;
      inp.value = '';
      ask(val);
    });

    const micBtn = host.querySelector('#aic-mic');
    if (micBtn) {
      micBtn.addEventListener('click', () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return;
        const rec = new SR();
        const curL = getLang();
        rec.lang = curL === 'si' ? 'si-LK' : (curL === 'ta' ? 'ta-LK' : 'en-US');
        rec.interimResults = false;
        micBtn.textContent = '⏹';
        rec.onresult = (ev) => {
          const spoken = ev.results?.[0]?.[0]?.transcript || '';
          if (spoken) ask(spoken);
        };
        rec.onend = () => { micBtn.textContent = '🎤'; };
        rec.onerror = () => { micBtn.textContent = '🎤'; };
        try { rec.start(); } catch { micBtn.textContent = '🎤'; }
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
