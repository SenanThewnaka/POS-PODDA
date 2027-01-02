// POS Podda Pro — Zero-Cost Trilingual (EN / සිංහල / தமிழ்) Smart Intelligence Engine
import { isServiceItem } from './service_utils.js';

function toDateObj(v) {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v === 'number') return new Date(v);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function lkr(n) {
  return 'LKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
}

function isService(p) {
  return isServiceItem(p) || String(p?.itemType || '').toLowerCase() === 'service' || p?.isService === true;
}

const GRADES = {
  en: { exc: 'Excellent', good: 'Good', attn: 'Needs Attention', act: 'Action Required' },
  si: { exc: 'විශිෂ්ටයි', good: 'හොඳයි', attn: 'අවධානය අවශ්‍යයි', act: 'ක්‍රියාමාර්ග ගත යුතුයි' },
  ta: { exc: 'மிகச் சிறப்பு', good: 'நன்று', attn: 'கவனம் தேவை', act: 'நடவடிக்கை தேவை' }
};

const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  si: ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'],
  ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி']
};

function normalizeLang(lang) {
  return lang === 'si' || lang === 'ta' ? lang : 'en';
}

export function detectQuestionLang(question, fallbackLang = 'en') {
  const s = String(question || '');
  if (/[\u0D80-\u0DFF]/.test(s)) return 'si';
  if (/[\u0B80-\u0BFF]/.test(s)) return 'ta';
  return normalizeLang(fallbackLang);
}

export function analyzeShopData({ sales = [], products = [], customers = [], expenses = [], grns = [], now = new Date(), lang = 'en' } = {}) {
  const L = normalizeLang(lang);
  const nowMs = now.getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ms7d = startOfToday - 6 * 86400000;
  const msPrev7d = startOfToday - 13 * 86400000;
  const ms30d = nowMs - 30 * 86400000;

  const activeSales = sales.filter((s) => s && s.status !== 'voided');

  let todayRev = 0, todayBills = 0;
  let last7Rev = 0, last7Bills = 0;
  let prev7Rev = 0, prev7Bills = 0;
  let rev30 = 0, cogs30 = 0, bills30 = 0;

  const prodStats = new Map();
  const dayBuckets = new Array(7).fill(0);
  const hourBuckets = new Array(24).fill(0);

  for (const s of activeSales) {
    const dt = toDateObj(s.createdAt || s.timestamp);
    if (!dt) continue;
    const t = dt.getTime();
    const tot = Number(s.totalAmount || 0);

    if (t >= startOfToday) { todayRev += tot; todayBills += 1; }
    if (t >= ms7d) { last7Rev += tot; last7Bills += 1; }
    else if (t >= msPrev7d && t < ms7d) { prev7Rev += tot; prev7Bills += 1; }

    if (t >= ms30d) {
      rev30 += tot;
      bills30 += 1;
      dayBuckets[dt.getDay()] += tot;
      hourBuckets[dt.getHours()] += tot;

      for (const it of (s.items || [])) {
        const pid = it.productId || it.name || 'unknown';
        const qty = Number(it.quantity ?? 1);
        const itemRev = Number(it.total ?? (Number(it.price || 0) * qty));
        const itemCost = Number(it.costPrice || 0) * qty;
        cogs30 += itemCost;
        const cur = prodStats.get(pid) || { id: pid, name: it.name || 'Item', qty30: 0, rev30: 0, cogs30: 0, profit30: 0 };
        cur.qty30 += qty;
        cur.rev30 += itemRev;
        cur.cogs30 += itemCost;
        cur.profit30 += (itemRev - itemCost);
        prodStats.set(pid, cur);
      }
    }
  }

  let exp30 = 0;
  const expByCat = new Map();
  for (const e of expenses) {
    const dt = toDateObj(e?.date || e?.createdAt);
    if (!dt || dt.getTime() >= ms30d) {
      const amt = Number(e?.amount || 0);
      exp30 += amt;
      const cat = String(e?.category || 'Other').trim() || 'Other';
      expByCat.set(cat, (expByCat.get(cat) || 0) + amt);
    }
  }
  const topExpenseCategories = Array.from(expByCat.entries())
    .map(([category, amount]) => ({ category, amount: Math.round(amount) }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  let voidedTodayCount = 0;
  let voided30Count = 0;
  for (const s of sales) {
    if (!s || s.status !== 'voided') continue;
    const dt = toDateObj(s.createdAt || s.timestamp);
    if (!dt) continue;
    const t = dt.getTime();
    if (t >= startOfToday) voidedTodayCount += 1;
    if (t >= ms30d) voided30Count += 1;
  }

  const grossProfit30 = rev30 - cogs30;
  const grossMarginPct = rev30 > 0 ? Math.round((grossProfit30 / rev30) * 1000) / 10 : 0;
  const netProfit30 = grossProfit30 - exp30;
  const netMarginPct = rev30 > 0 ? Math.round((netProfit30 / rev30) * 1000) / 10 : 0;
  const weekChangePct = prev7Rev > 0 ? Math.round(((last7Rev - prev7Rev) / prev7Rev) * 100) : (last7Rev > 0 ? 100 : 0);

  const restockList = [];
  const deadStock = [];
  const marginLeaks = [];
  const expiringSoon = [];
  let stockOkCount = 0;
  let physicalCount = 0;
  let deadStockValue = 0;
  let totalRestockBudget = 0;

  for (const p of products) {
    if (!p || p.isActive === false) continue;
    const cost = Number(p.costPrice || 0);
    const sell = Number(p.sellingPrice || 0);
    if (sell > 0 && cost > 0) {
      const mPct = ((sell - cost) / sell) * 100;
      if (sell <= cost || mPct < 10) {
        marginLeaks.push({ id: p.id, name: p.name || 'Item', cost, sell, marginPct: Math.round(mPct * 10) / 10 });
      }
    }

    if (isService(p)) continue;
    physicalCount += 1;
    const stock = Number(p.currentStock || 0);
    const thresh = Number(p.lowStockThreshold ?? 5);
    const st = prodStats.get(p.id);
    const sold30 = st ? st.qty30 : 0;
    const dailyVel = sold30 / 30;
    const daysLeft = dailyVel > 0 ? Math.floor(stock / dailyVel) : (stock <= 0 ? 0 : 999);

    if (stock > thresh && daysLeft > 10) stockOkCount += 1;

    if (daysLeft <= 10 || stock <= thresh) {
      const displayStock = Math.max(0, stock);
      const oversoldBy = stock < 0 ? Math.abs(stock) : 0;
      const target14 = dailyVel > 0 ? Math.ceil(dailyVel * 14) : Math.max(5, thresh * 2);
      const suggestedQty = Math.max(1, target14 - Math.max(0, Math.floor(stock)));
      const hasCost = cost > 0;
      const estCost = hasCost ? Math.round(suggestedQty * cost) : 0;
      totalRestockBudget += estCost;
      restockList.push({
        id: p.id,
        name: p.name || 'Item',
        unit: p.unit || 'pcs',
        stock,
        displayStock,
        oversoldBy,
        hasCost,
        sold30: Math.round(sold30 * 10) / 10,
        dailyVel: Math.round(dailyVel * 10) / 10,
        daysLeft,
        suggestedQty,
        estCost
      });
    }

    if (stock > 0 && sold30 === 0) {
      const tiedVal = Math.round(stock * cost);
      deadStockValue += tiedVal;
      deadStock.push({
        id: p.id,
        name: p.name || 'Item',
        unit: p.unit || 'pcs',
        stock,
        tiedValue: tiedVal,
        retailValue: Math.round(stock * sell)
      });
    }

    const expDate = toDateObj(p.expiryDate || p.nextExpiryDate);
    if (expDate && stock > 0) {
      const daysUntilExp = Math.ceil((expDate.getTime() - nowMs) / 86400000);
      if (daysUntilExp <= 30) {
        expiringSoon.push({
          id: p.id,
          name: p.name || 'Item',
          unit: p.unit || 'pcs',
          stock,
          daysUntilExp,
          expiryDateStr: expDate.toLocaleDateString('en-GB'),
          stockValue: Math.round(stock * cost)
        });
      }
    }
  }

  expiringSoon.sort((a, b) => a.daysUntilExp - b.daysUntilExp);

  restockList.sort((a, b) => a.daysLeft - b.daysLeft || a.stock - b.stock);
  deadStock.sort((a, b) => b.tiedValue - a.tiedValue);
  marginLeaks.sort((a, b) => a.marginPct - b.marginPct);

  const topProfitItems = Array.from(prodStats.values())
    .sort((a, b) => b.profit30 - a.profit30)
    .slice(0, 5);

  const topDebtors = customers
    .filter((c) => c && Number(c.currentBalance || 0) > 0)
    .map((c) => ({ id: c.id, name: c.name || 'Customer', mobile: c.mobile || '', balance: Number(c.currentBalance || 0) }))
    .sort((a, b) => b.balance - a.balance);
  const totalCredit = topDebtors.reduce((acc, c) => acc + c.balance, 0);

  let peakDayIdx = 0;
  for (let i = 1; i < 7; i++) if (dayBuckets[i] > dayBuckets[peakDayIdx]) peakDayIdx = i;
  let peakHour = 0;
  for (let i = 1; i < 24; i++) if (hourBuckets[i] > hourBuckets[peakHour]) peakHour = i;
  const fmtHr = (h) => `${((h + 11) % 12) + 1}:00 ${h >= 12 ? 'PM' : 'AM'}`;

  let score = 50;
  if (last7Rev > 0) {
    if (weekChangePct >= 10) score += 20;
    else if (weekChangePct >= 0) score += 14;
    else if (weekChangePct >= -15) score += 8;
    else score += 2;
  }
  if (rev30 > 0) {
    if (netMarginPct >= 18) score += 22;
    else if (netMarginPct >= 8) score += 15;
    else if (netMarginPct > 0) score += 8;
    else score -= 8;
  }
  const stockRatio = physicalCount > 0 ? (stockOkCount / physicalCount) : 1;
  score += Math.round(stockRatio * 15) - 5;
  if (rev30 > 0 && totalCredit > rev30 * 0.5) score -= 10;
  else if (totalCredit === 0 || (rev30 > 0 && totalCredit < rev30 * 0.2)) score += 5;

  score = Math.max(15, Math.min(99, Math.round(score)));
  const gSet = GRADES[L];
  const grade = score >= 80 ? gSet.exc : (score >= 65 ? gSet.good : (score >= 45 ? gSet.attn : gSet.act));

  const briefBullets = [];
  if (last7Rev === 0 && prev7Rev === 0) {
    briefBullets.push(
      L === 'si' ? 'පසුගිය දින 14 තුළ විකුණුම් නොමැත. විකුණුම් අනාවැකි ලබාගැනීමට POS බිල්පත් කිහිපයක් සම්පූර්ණ කරන්න.' :
      L === 'ta' ? 'கடந்த 14 நாட்களில் விற்பனை இல்லை. விற்பனை கணிப்பைப் பெற சில POS பில்களை முடிக்கவும்.' :
      'No sales recorded in the last 14 days yet. Complete a few POS bills to unlock sales trend forecasting.'
    );
  } else if (prev7Rev > 0) {
    if (L === 'si') {
      const dir = weekChangePct >= 0 ? 'වැඩි වී' : 'අඩු වී';
      briefBullets.push(`සතිපතා විකුණුම් ${Math.abs(weekChangePct)}% කින් ${dir} ඇත (පසුගිය දින 7: ${lkr(last7Rev)} vs පෙර සතිය: ${lkr(prev7Rev)}).`);
    } else if (L === 'ta') {
      const dir = weekChangePct >= 0 ? 'அதிகரித்துள்ளது' : 'குறைந்துள்ளது';
      briefBullets.push(`வார விற்பனை ${Math.abs(weekChangePct)}% ${dir} (கடந்த 7 நாட்கள்: ${lkr(last7Rev)} vs முந்தைய வாரம்: ${lkr(prev7Rev)}).`);
    } else {
      const dir = weekChangePct >= 0 ? 'up' : 'down';
      briefBullets.push(`Weekly sales are ${dir} ${Math.abs(weekChangePct)}% (${lkr(last7Rev)} in the last 7 days vs ${lkr(prev7Rev)} the week before).`);
    }
  } else {
    briefBullets.push(
      L === 'si' ? `පසුගිය දින 7 තුළ බිල්පත් ${last7Bills} කින් ${lkr(last7Rev)} ක විකුණුම් ලැබී ඇත.` :
      L === 'ta' ? `கடந்த 7 நாட்களில் ${last7Bills} பில்கள் மூலம் ${lkr(last7Rev)} விற்பனை பதிவாகியுள்ளது.` :
      `You made ${lkr(last7Rev)} across ${last7Bills} bills in the last 7 days.`
    );
  }

  if (rev30 > 0) {
    briefBullets.push(
      L === 'si' ? `දින 30 ශුද්ධ ලාභය ${lkr(netProfit30)} (ශුද්ධ ආන්තිකය ${netMarginPct}%, වියදම් ${lkr(exp30)} අඩු කිරීමෙන් පසු).` :
      L === 'ta' ? `30-நாள் நிகர லாபம் ${lkr(netProfit30)} (நிகர லாப விகிதம் ${netMarginPct}%, செலவு ${lkr(exp30)} கழித்த பிறகு).` :
      `30-day Net Profit is ${lkr(netProfit30)} (${netMarginPct}% net margin, ${grossMarginPct}% gross margin after ${lkr(exp30)} expenses).`
    );
  }
  if (topProfitItems.length > 0) {
    const top = topProfitItems[0];
    briefBullets.push(
      L === 'si' ? `වැඩිම ලාභ භාණ්ඩය: "${top.name}" මගින් ${lkr(top.profit30)} ක දළ ලාභයක් ලබා දී ඇත (${Math.round(top.qty30 * 10) / 10} අලෙවි).` :
      L === 'ta' ? `அதிக லாபப் பொருள்: "${top.name}" ${lkr(top.profit30)} மொத்த லாபம் ஈட்டியுள்ளது (${Math.round(top.qty30 * 10) / 10} விற்பனை).` :
      `Top profit driver: "${top.name}" generated ${lkr(top.profit30)} gross profit (${Math.round(top.qty30 * 10) / 10} sold).`
    );
  }
  if (restockList.length > 0) {
    if (L === 'si') {
      const costNote = totalRestockBudget > 0 ? ` (ඇස්තමේන්තුගත පිරිවැය ${lkr(totalRestockBudget)})` : '';
      briefBullets.push(`භාණ්ඩ ${restockList.length} ක් නැවත තොග ගත යුතුය — "${restockList[0].name}" ඉතිරිව ඇත්තේ දින ~${restockList[0].daysLeft} කි${costNote}.`);
    } else if (L === 'ta') {
      const costNote = totalRestockBudget > 0 ? ` (மதிப்பீடு ${lkr(totalRestockBudget)})` : '';
      briefBullets.push(`${restockList.length} பொருட்களுக்கு மறு-இருப்பு தேவை — "${restockList[0].name}" ~${restockList[0].daysLeft} நாட்களில் தீரும்${costNote}.`);
    } else {
      const costNote = totalRestockBudget > 0 ? ` (est. ${lkr(totalRestockBudget)} total reorder)` : '';
      briefBullets.push(`${restockList.length} item(s) need restocking soon — "${restockList[0].name}" has ~${restockList[0].daysLeft} day(s) left${costNote}.`);
    }
  } else if (physicalCount > 0) {
    briefBullets.push(
      L === 'si' ? 'සියලුම භාණ්ඩ ඉදිරි දින 10+ සඳහා ප්‍රමාණවත් ලෙස ගබඩා කර ඇත.' :
      L === 'ta' ? 'அனைத்து பொருட்களும் அடுத்த 10+ நாட்களுக்கு போதுமான இருப்பில் உள்ளன.' :
      'All tracked inventory items are well stocked for the next 10+ days.'
    );
  }
  if (totalCredit > 0 && topDebtors.length > 0) {
    briefBullets.push(
      L === 'si' ? `ණය පොතේ ලැබිය යුතු මුදල: පාරිභෝගිකයින් ${topDebtors.length} කගෙන් ${lkr(totalCredit)}. වැඩිම: ${topDebtors[0].name} (${lkr(topDebtors[0].balance)}).` :
      L === 'ta' ? `கடன் புத்தக நிலுவை: ${topDebtors.length} வாடிக்கையாளர்களிடம் ${lkr(totalCredit)}. அதிகம்: ${topDebtors[0].name} (${lkr(topDebtors[0].balance)}).` :
      `Naya Potha receivable: ${lkr(totalCredit)} across ${topDebtors.length} customer(s). Highest: ${topDebtors[0].name} (${lkr(topDebtors[0].balance)}).`
    );
  }

  return {
    lang: L,
    score,
    grade,
    todayRev,
    todayBills,
    last7Rev,
    last7Bills,
    prev7Rev,
    weekChangePct,
    rev30,
    cogs30,
    exp30,
    grossProfit30,
    grossMarginPct,
    netProfit30,
    netMarginPct,
    bills30,
    restockList,
    totalRestockBudget,
    deadStock,
    deadStockValue,
    marginLeaks,
    expiringSoon,
    topExpenseCategories,
    voidedTodayCount,
    voided30Count,
    topProfitItems,
    totalCredit,
    topDebtors: topDebtors.slice(0, 5),
    peakDay: rev30 > 0 ? WEEKDAYS[L][peakDayIdx] : 'N/A',
    peakHourLabel: rev30 > 0 ? `${fmtHr(peakHour)} – ${fmtHr((peakHour + 1) % 24)}` : 'N/A',
    grnCount: grns.length,
    briefBullets
  };
}

export function answerShopQuestion(question, analysis, { shopName = 'our shop', lang } = {}) {
  const L = detectQuestionLang(question, lang || analysis?.lang || 'en');
  const q = String(question || '').trim().toLowerCase();

  if (!q) {
    return {
      title: L === 'si' ? 'ඔබේ සාප්පුව ගැන ඕනෑම දෙයක් අසන්න' : (L === 'ta' ? 'உங்கள் கடை பற்றி எதையும் கேளுங்கள்' : 'Ask Me Anything About Your Shop'),
      answer: L === 'si' ? 'ලාභය, තොග අනාවැකි, අලෙවි නොවන තොග, ණය පොත හෝ සතිපතා විකුණුම් ගැන අසන්න.' : (L === 'ta' ? 'லாபம், சரக்கு முன்னறிவிப்பு, விற்காத சரக்கு, கடன் அல்லது வாராந்திர ஒப்பீடு பற்றி கேளுங்கள்.' : 'Try asking about profit, restock alerts, dead stock, Naya Potha credit, weekly comparison, or peak hours.'),
      bullets: analysis.briefBullets.slice(0, 3),
      copyText: null
    };
  }

  // WhatsApp / Reminder
  if (/(whatsapp|remind|sinhala|tamil|message|sms|naya.*msg|මතක්|වට්ස්ඇප්|පණිවිඩ|நினைவூட்ட|வாட்ஸ்அப்|செய்தி)/.test(q)) {
    const top = analysis.topDebtors[0];
    const cust = top ? top.name : (L === 'si' ? 'හිතවත් පාරිභෝගිකයා' : (L === 'ta' ? 'அன்பான வாடிக்கையாளர்' : 'Customer'));
    const amt = top ? lkr(top.balance) : 'LKR 0';
    const msg = L === 'ta'
      ? `வணக்கம் ${cust},\n${shopName} கடையில் உங்கள் கடன் நிலுவைத் தொகை ${amt} என்பதை அன்புடன் நினைவூட்டுகிறோம். நன்றி!`
      : (L === 'si'
        ? `ආයුබෝවන් ${cust},\n${shopName} වෙතින් ඔබගේ හිඟ ණය මුදල (${amt}) පියවීමට කාරුණිකව මතක් කර සිටිමු. ස්තූතියි!`
        : `Ayubowan ${cust},\nFriendly reminder from ${shopName} regarding your pending Naya Potha balance of ${amt}.\n\nහිතවත් ${cust}, ${shopName} හිඟ මුදල (${amt}) පියවීමට කාරුණිකව මතක් කරමු.\nவணக்கம் ${cust}, ${shopName} கடன் நிலுவை (${amt}) செலுத்த நினைவூட்டுகிறோம்.`);
    return {
      title: L === 'si' ? 'යැවීමට සූදානම් ණය මතක් කිරීම' : (L === 'ta' ? 'அனுப்பத் தயாரான கடன் நினைவூட்டல்' : 'Ready-to-Send Credit Reminder'),
      answer: top
        ? (L === 'si' ? `${top.name} (${amt}) සඳහා ණය මතක් කිරීමේ පණිවිඩය:` : (L === 'ta' ? `${top.name} (${amt}) க்கான கடன் நினைவூட்டல் செய்தி:` : `Reminder message for ${top.name} (${amt}):`))
        : (L === 'si' ? 'දැනට හිඟ ණය නොමැත. ඕනෑම වේලාවක භාවිතා කළ හැකි ආදර්ශ පණිවිඩය:' : (L === 'ta' ? 'தற்போது கடன் நிலுவை இல்லை. மாதிரி செய்தி:' : 'No pending Naya Potha balances. Template for later:')),
      bullets: [],
      copyText: msg,
      action: { label: L === 'si' ? 'ණය පොත විවෘත කරන්න' : (L === 'ta' ? 'கடன் புத்தகத்தைத் திற' : 'Open Naya Potha'), route: 'credit' }
    };
  }

  // Expiry / Batch alerts
  if (/(expir|expiry|expire|කල් ඉකුත්|காலாவதி)/.test(q)) {
    const list = (analysis.expiringSoon || []).slice(0, 6);
    return {
      title: L === 'si' ? 'කල් ඉකුත් වීමට ආසන්න භාණ්ඩ' : (L === 'ta' ? 'காலாவதியாகப் போகும் பொருட்கள்' : 'Expiring Soon (Next 30 Days)'),
      answer: list.length > 0
        ? (L === 'si' ? `ඉදිරි දින 30 තුළ භාණ්ඩ ${analysis.expiringSoon.length} ක් කල් ඉකුත් වීමට නියමිතයි.` : (L === 'ta' ? `அடுத்த 30 நாட்களில் ${analysis.expiringSoon.length} பொருட்கள் காலாவதியாக உள்ளன.` : `${analysis.expiringSoon.length} stocked item(s) expire within the next 30 days.`))
        : (L === 'si' ? 'ඉදිරි දින 30 තුළ කල් ඉකුත් වන භාණ්ඩ නොමැත.' : (L === 'ta' ? 'அடுத்த 30 நாட்களில் காலாவதியாகும் பொருட்கள் இல்லை.' : 'No stocked products expiring within the next 30 days.')),
      bullets: list.map((ex) => `${ex.name}: ${ex.stock} ${ex.unit} · ${ex.daysUntilExp <= 0 ? 'Expired' : `${ex.daysUntilExp}d left`} (${ex.expiryDateStr})`),
      copyText: null,
      action: { label: L === 'si' ? 'Smart AI බලන්න' : (L === 'ta' ? 'Smart AI பார்' : 'View Expiring Tab'), route: 'insights' }
    };
  }

  // Expenses breakdown
  if (/(money go|expense|spend|spent|වියදම්|செலவு)/.test(q)) {
    const cats = analysis.topExpenseCategories || [];
    return {
      title: L === 'si' ? 'වියදම් විශ්ලේෂණය (දින 30)' : (L === 'ta' ? 'செலவு பகுப்பாய்வு (30 நாள்)' : '30-Day Expense Breakdown'),
      answer: cats.length > 0
        ? (L === 'si' ? `පසුගිය දින 30 මුළු වියදම් ${lkr(analysis.exp30)}.` : (L === 'ta' ? `கடந்த 30 நாள் மொத்த செலவு ${lkr(analysis.exp30)}.` : `Total expenses over the last 30 days: ${lkr(analysis.exp30)}.`))
        : (L === 'si' ? 'පසුගිය දින 30 තුළ වියදම් වාර්තා වී නැත.' : (L === 'ta' ? 'கடந்த 30 நாட்களில் செலவுகள் பதிவு செய்யப்படவில்லை.' : 'No expenses recorded in the last 30 days.')),
      bullets: cats.map((c) => `${c.category}: ${lkr(c.amount)}`),
      copyText: null,
      action: { label: L === 'si' ? 'වාර්තා විවෘත කරන්න' : (L === 'ta' ? 'அறிக்கைகளைத் திற' : 'Open Reports'), route: 'reports' }
    };
  }

  // Restock
  if (/(restock|low|run out|stockout|order|buy|badu|බඩු|තොග|ඉවර|ඇණවුම්|சரக்கு|தீரும்|இருப்பு|மறு)/.test(q)) {
    const list = analysis.restockList.slice(0, 6);
    const budgetNote = analysis.totalRestockBudget > 0
      ? (L === 'si' ? ` ඇස්තමේන්තුගත පිරිවැය: ${lkr(analysis.totalRestockBudget)}.` : (L === 'ta' ? ` மதிப்பிடப்பட்ட செலவு: ${lkr(analysis.totalRestockBudget)}.` : ` Estimated budget for top items: ${lkr(analysis.totalRestockBudget)}.`))
      : '';
    return {
      title: L === 'si' ? 'තොග අනාවැකිය සහ ඇණවුම්' : (L === 'ta' ? 'மறு-இருப்பு முன்னறிவிப்பு' : 'Restock & Stockout Forecast'),
      answer: list.length > 0
        ? (L === 'si' ? `භාණ්ඩ ${analysis.restockList.length} ක් අඩු වී හෝ දින 10 ක් ඇතුළත ඉවර වීමට ආසන්නයි.${budgetNote}` : (L === 'ta' ? `${analysis.restockList.length} பொருட்கள் குறைவாக உள்ளன அல்லது 10 நாட்களில் தீரக்கூடும்.${budgetNote}` : `${analysis.restockList.length} item(s) are running low or projected to run out within 10 days.${budgetNote}`))
        : (L === 'si' ? 'ඉදිරි දින 10 තුළ කිසිදු භාණ්ඩයක් ඉවර වීමට නොමැත.' : (L === 'ta' ? 'அடுத்த 10 நாட்களில் எந்த பொருளும் தீரப்போவதில்லை.' : 'Great news — no items are projected to run out in the next 10 days.')),
      bullets: list.map((x) => {
        if (L === 'si') {
          const st = x.oversoldBy > 0 ? `තොග අවසන් (-${x.oversoldBy} ${x.unit})` : (x.displayStock === 0 ? 'තොග අවසන්' : `${x.displayStock} ${x.unit} ඉතිරි (~${x.daysLeft}d)`);
          const cs = x.hasCost && x.estCost > 0 ? ` (~${lkr(x.estCost)})` : ' (පිරිවැය නොමැත)';
          return `${x.name}: ${st} · ඇණවුම් ${x.suggestedQty} ${x.unit}${cs}`;
        }
        if (L === 'ta') {
          const st = x.oversoldBy > 0 ? `இருப்பு இல்லை (-${x.oversoldBy} ${x.unit})` : (x.displayStock === 0 ? 'இருப்பு இல்லை' : `${x.displayStock} ${x.unit} மீதம் (~${x.daysLeft}d)`);
          const cs = x.hasCost && x.estCost > 0 ? ` (~${lkr(x.estCost)})` : ' (விலை இல்லை)';
          return `${x.name}: ${st} · மறு-ஆர்டர் ${x.suggestedQty} ${x.unit}${cs}`;
        }
        const st = x.oversoldBy > 0 ? `Out of stock (oversold by ${x.oversoldBy} ${x.unit})` : (x.displayStock === 0 ? 'Out of stock' : `${x.displayStock} ${x.unit} left (~${x.daysLeft}d)`);
        const cs = x.hasCost && x.estCost > 0 ? ` (~${lkr(x.estCost)})` : ' (cost not set)';
        return `${x.name}: ${st} · Reorder ${x.suggestedQty} ${x.unit}${cs}`;
      }),
      copyText: null
    };
  }

  // Dead stock
  if (/(dead|slow|unsold|stuck|not selling|අලෙවි නොවන|විකිණෙන්නේ නැති|விற்காத|தேங்கிய)/.test(q)) {
    const list = analysis.deadStock.slice(0, 6);
    return {
      title: L === 'si' ? 'අලෙවි නොවන තොග වාර්තාව (දින 30)' : (L === 'ta' ? 'விற்காத சரக்கு அறிக்கை (30 நாள்)' : 'Slow / Dead Stock Report (30 Days)'),
      answer: list.length > 0
        ? (L === 'si' ? `පසුගිය දින 30 තුළ අලෙවි නොවූ භාණ්ඩ ${analysis.deadStock.length} ක ${lkr(analysis.deadStockValue)} ක ප්‍රාග්ධනය සිරවී ඇත.` : (L === 'ta' ? `கடந்த 30 நாட்களில் விற்பனையாகாத ${analysis.deadStock.length} பொருட்களில் ${lkr(analysis.deadStockValue)} முதலீடு முடங்கியுள்ளது.` : `${analysis.deadStock.length} stocked item(s) had 0 sales in the last 30 days, tying up ${lkr(analysis.deadStockValue)} at cost.`))
        : (L === 'si' ? 'පසුගිය දින 30 තුළ සියලුම තොග භාණ්ඩ අලෙවි වී ඇත.' : (L === 'ta' ? 'கடந்த 30 நாட்களில் அனைத்து பொருட்களும் விற்பனையாகியுள்ளன.' : 'All stocked items have recorded sales in the last 30 days.')),
      bullets: list.map((x) => `${x.name}: ${x.stock} ${x.unit} (${lkr(x.tiedValue)})`),
      copyText: null
    };
  }

  // Naya Potha / Credit
  if (/(naya|credit|owe|debt|receivable|balance|ණය|ගෙවිය යුතු|கடன்|நிலுவை|பாக்கி)/.test(q)) {
    return {
      title: L === 'si' ? 'ණය පොත (Naya Potha) සාරාංශය' : (L === 'ta' ? 'கடன் புத்தகம் (Naya Potha) சுருக்கம்' : 'Naya Potha (Credit) Summary'),
      answer: analysis.totalCredit > 0
        ? (L === 'si' ? `දැනට පාරිභෝගිකයින්ගෙන් ලැබිය යුතු මුළු ණය මුදල ${lkr(analysis.totalCredit)} කි.` : (L === 'ta' ? `வாடிக்கையாளர்களிடம் இருந்து வரவேண்டிய மொத்த கடன் தொகை ${lkr(analysis.totalCredit)}.` : `Customers currently owe ${lkr(analysis.totalCredit)} across ${analysis.topDebtors.length} top account(s).`))
        : (L === 'si' ? 'හිඟ ණය කිසිවක් නොමැත!' : (L === 'ta' ? 'நிலுவை கடன் எதுவும் இல்லை!' : 'Zero pending credit! All customer Naya Potha balances are settled.')),
      bullets: analysis.topDebtors.map((c) => `${c.name}${c.mobile ? ` (${c.mobile})` : ''}: ${lkr(c.balance)}`),
      copyText: null
    };
  }

  // Weekly comparison
  if (/(week|compare|trend|growth|last 7|sathiya|සතිය|සසඳ|අද|ada|வாரம்|ஒப்பிடு|இன்று)/.test(q)) {
    return {
      title: L === 'si' ? 'සතිපතා විකුණුම් සංසන්දනය' : (L === 'ta' ? 'வாராந்திர விற்பனை ஒப்பீடு' : 'Weekly Sales Comparison'),
      answer: L === 'si'
        ? `පසුගිය දින 7: ${lkr(analysis.last7Rev)} (බිල් ${analysis.last7Bills}) vs පෙර දින 7: ${lkr(analysis.prev7Rev)} (${analysis.weekChangePct >= 0 ? '+' : ''}${analysis.weekChangePct}%).`
        : (L === 'ta'
          ? `கடந்த 7 நாட்கள்: ${lkr(analysis.last7Rev)} (${analysis.last7Bills} பில்கள்) vs முந்தைய 7 நாட்கள்: ${lkr(analysis.prev7Rev)} (${analysis.weekChangePct >= 0 ? '+' : ''}${analysis.weekChangePct}%).`
          : `Last 7 days: ${lkr(analysis.last7Rev)} (${analysis.last7Bills} bills) vs previous 7 days: ${lkr(analysis.prev7Rev)} (${analysis.weekChangePct >= 0 ? 'up' : 'down'} ${Math.abs(analysis.weekChangePct)}%).`),
      bullets: [
        L === 'si' ? `අද මේ දක්වා: ${lkr(analysis.todayRev)} (බිල් ${analysis.todayBills})` : (L === 'ta' ? `இன்று இதுவரை: ${lkr(analysis.todayRev)} (${analysis.todayBills} பில்கள்)` : `Today so far: ${lkr(analysis.todayRev)} across ${analysis.todayBills} bill(s)`),
        L === 'si' ? `කාර්යබහුලම දිනය: ${analysis.peakDay}` : (L === 'ta' ? `பரபரப்பான நாள்: ${analysis.peakDay}` : `Busiest day (30d): ${analysis.peakDay}`),
        L === 'si' ? `කාර්යබහුලම වේලාව: ${analysis.peakHourLabel}` : (L === 'ta' ? `உச்ச நேரம்: ${analysis.peakHourLabel}` : `Peak hour (30d): ${analysis.peakHourLabel}`)
      ],
      copyText: null
    };
  }

  // Top Profit items
  if (/(top|best|popular|driver|most profit|වැඩිම|හොඳම|அதிக லாப|சிறந்த|முதல்)/.test(q)) {
    return {
      title: L === 'si' ? 'වැඩිම ලාභ ලබාදුන් භාණ්ඩ (දින 30)' : (L === 'ta' ? 'அதிக லாபம் ஈட்டிய பொருட்கள் (30 நாள்)' : 'Top Profitable Products (30 Days)'),
      answer: analysis.topProfitItems.length > 0
        ? (L === 'si' ? `පසුගිය දින 30 තුළ වැඩිම ලාභ ලබාදුන් භාණ්ඩ ${analysis.topProfitItems.length}:` : (L === 'ta' ? `கடந்த 30 நாட்களில் அதிக லாபம் ஈட்டிய ${analysis.topProfitItems.length} பொருட்கள்:` : `Here are your top ${analysis.topProfitItems.length} profit-generating items over the last 30 days:`))
        : (L === 'si' ? 'පසුගිය දින 30 තුළ විකුණුම් දත්ත නොමැත.' : (L === 'ta' ? 'கடந்த 30 நாட்களில் விற்பனை தரவு இல்லை.' : 'No item-level sales recorded in the last 30 days yet.')),
      bullets: analysis.topProfitItems.map((x, idx) => `#${idx + 1} ${x.name}: ${lkr(x.profit30)} (${Math.round(x.qty30 * 10) / 10} · ${lkr(x.rev30)})`),
      copyText: null
    };
  }

  // Profit & Margin
  if (/(profit|margin|laaba|income|expense|spend|leak|ලාභ|ආදායම|වියදම්|லாபம்|வருமானம்|செலவு)/.test(q)) {
    return {
      title: L === 'si' ? 'දින 30 ලාභ සහ ආන්තික විශ්ලේෂණය' : (L === 'ta' ? '30-நாள் லாப பகுப்பாய்வு' : '30-Day Profit & Margin Analysis'),
      answer: L === 'si'
        ? `පසුගිය දින 30: ආදායම ${lkr(analysis.rev30)}, පිරිවැය ${lkr(analysis.cogs30)}, වියදම් ${lkr(analysis.exp30)}, ශුද්ධ ලාභය ${lkr(analysis.netProfit30)} (${analysis.netMarginPct}%).`
        : (L === 'ta'
          ? `கடந்த 30 நாட்கள்: வருமானம் ${lkr(analysis.rev30)}, அடக்க விலை ${lkr(analysis.cogs30)}, செலவு ${lkr(analysis.exp30)}, நிகர லாபம் ${lkr(analysis.netProfit30)} (${analysis.netMarginPct}%).`
          : `In the last 30 days, revenue was ${lkr(analysis.rev30)}, COGS was ${lkr(analysis.cogs30)}, expenses were ${lkr(analysis.exp30)}, leaving a Net Profit of ${lkr(analysis.netProfit30)} (${analysis.netMarginPct}% net margin).`),
      bullets: analysis.marginLeaks.length > 0
        ? analysis.marginLeaks.slice(0, 4).map((m) => `${m.name}: ${m.marginPct}% (${lkr(m.cost)} -> ${lkr(m.sell)})`)
        : [L === 'si' ? 'අඩු ලාභ (<10%) භාණ්ඩ හමු නොවීය.' : (L === 'ta' ? 'குறைந்த லாபப் பொருட்கள் (<10%) இல்லை.' : 'No low-margin (<10%) products detected.')],
      copyText: null
    };
  }

  // Peak timing
  if (/(busy|peak|hour|time|day|වේලාව|දිනය|நேரம்|பரபரப்பான)/.test(q)) {
    return {
      title: L === 'si' ? 'කාර්යබහුලම විකුණුම් වේලාවන්' : (L === 'ta' ? 'அதிக விற்பனை நேரம்' : 'Peak Sales Timing (30 Days)'),
      answer: L === 'si'
        ? `වැඩිම විකුණුම් සිදුවන දිනය ${analysis.peakDay} වන අතර කාර්යබහුලම වේලාව ${analysis.peakHourLabel} වේ.`
        : (L === 'ta'
          ? `உங்கள் கடையில் ${analysis.peakDay} அன்று அதிக விற்பனை, உச்ச நேரம் ${analysis.peakHourLabel}.`
          : `Your shop is busiest on ${analysis.peakDay}s, with peak revenue around ${analysis.peakHourLabel}.`),
      bullets: [`30d: ${analysis.bills30} bills · Avg ${analysis.bills30 > 0 ? lkr(analysis.rev30 / analysis.bills30) : lkr(0)}`],
      copyText: null
    };
  }

  return {
    title: `${shopName}`,
    answer: L === 'si'
      ? `සෞඛ්‍ය ලකුණු: ${analysis.score}/100 (${analysis.grade}). අද විකුණුම්: ${lkr(analysis.todayRev)}. දින 30 ශුද්ධ ලාභය: ${lkr(analysis.netProfit30)}.`
      : (L === 'ta'
        ? `ஆரோக்கிய மதிப்பெண்: ${analysis.score}/100 (${analysis.grade}). இன்றைய விற்பனை: ${lkr(analysis.todayRev)}. 30-நாள் நிகர லாபம்: ${lkr(analysis.netProfit30)}.`
        : `Health Score: ${analysis.score}/100 (${analysis.grade}). Today's sales: ${lkr(analysis.todayRev)}. 30-day net profit: ${lkr(analysis.netProfit30)}.`),
    bullets: analysis.briefBullets,
    copyText: null
  };
}
