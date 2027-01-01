// POS Podda Pro — Zero-Cost Local Smart Intelligence & "Ask My Shop" Engine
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

export function analyzeShopData({ sales = [], products = [], customers = [], expenses = [], grns = [], now = new Date() } = {}) {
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

  const prodStats = new Map(); // pid -> { name, qty30, rev30, cogs30, profit30 }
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
  for (const e of expenses) {
    const dt = toDateObj(e?.date || e?.createdAt);
    if (!dt || dt.getTime() >= ms30d) {
      exp30 += Number(e?.amount || 0);
    }
  }

  const grossProfit30 = rev30 - cogs30;
  const grossMarginPct = rev30 > 0 ? Math.round((grossProfit30 / rev30) * 1000) / 10 : 0;
  const netProfit30 = grossProfit30 - exp30;
  const netMarginPct = rev30 > 0 ? Math.round((netProfit30 / rev30) * 1000) / 10 : 0;
  const weekChangePct = prev7Rev > 0 ? Math.round(((last7Rev - prev7Rev) / prev7Rev) * 100) : (last7Rev > 0 ? 100 : 0);

  // Inventory intelligence: Restock forecast, Dead stock, Margin leaks
  const restockList = [];
  const deadStock = [];
  const marginLeaks = [];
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
        marginLeaks.push({
          id: p.id,
          name: p.name || 'Item',
          cost,
          sell,
          marginPct: Math.round(mPct * 10) / 10
        });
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
  }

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

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  let peakDayIdx = 0;
  for (let i = 1; i < 7; i++) if (dayBuckets[i] > dayBuckets[peakDayIdx]) peakDayIdx = i;
  let peakHour = 0;
  for (let i = 1; i < 24; i++) if (hourBuckets[i] > hourBuckets[peakHour]) peakHour = i;
  const fmtHr = (h) => `${((h + 11) % 12) + 1}:00 ${h >= 12 ? 'PM' : 'AM'}`;

  // Shop Health Score (0 - 100)
  let score = 50;
  // Momentum (0-25)
  if (last7Rev > 0) {
    if (weekChangePct >= 10) score += 20;
    else if (weekChangePct >= 0) score += 14;
    else if (weekChangePct >= -15) score += 8;
    else score += 2;
  }
  // Margin (0-25)
  if (rev30 > 0) {
    if (netMarginPct >= 18) score += 22;
    else if (netMarginPct >= 8) score += 15;
    else if (netMarginPct > 0) score += 8;
    else score -= 8;
  }
  // Stock readiness (0-15)
  const stockRatio = physicalCount > 0 ? (stockOkCount / physicalCount) : 1;
  score += Math.round(stockRatio * 15) - 5;
  // Credit exposure penalty
  if (rev30 > 0 && totalCredit > rev30 * 0.5) score -= 10;
  else if (totalCredit === 0 || (rev30 > 0 && totalCredit < rev30 * 0.2)) score += 5;

  score = Math.max(15, Math.min(99, Math.round(score)));
  const grade = score >= 80 ? 'Excellent' : (score >= 65 ? 'Good' : (score >= 45 ? 'Needs Attention' : 'Action Required'));

  // Smart Business Brief bullets
  const briefBullets = [];
  if (last7Rev === 0 && prev7Rev === 0) {
    briefBullets.push('No sales recorded in the last 14 days yet. Complete a few POS bills to unlock sales trend forecasting.');
  } else if (prev7Rev > 0) {
    const dir = weekChangePct >= 0 ? 'up' : 'down';
    briefBullets.push(`Weekly sales are ${dir} ${Math.abs(weekChangePct)}% (${lkr(last7Rev)} in the last 7 days vs ${lkr(prev7Rev)} the week before).`);
  } else {
    briefBullets.push(`You made ${lkr(last7Rev)} across ${last7Bills} bills in the last 7 days.`);
  }

  if (rev30 > 0) {
    briefBullets.push(`30-day Net Profit is ${lkr(netProfit30)} (${netMarginPct}% net margin, ${grossMarginPct}% gross margin after ${lkr(exp30)} expenses).`);
  }
  if (topProfitItems.length > 0) {
    const top = topProfitItems[0];
    briefBullets.push(`Top profit driver: "${top.name}" generated ${lkr(top.profit30)} gross profit (${Math.round(top.qty30 * 10) / 10} sold).`);
  }
  if (restockList.length > 0) {
    const costNote = totalRestockBudget > 0 ? ` (est. ${lkr(totalRestockBudget)} total reorder)` : '';
    briefBullets.push(`${restockList.length} item(s) need restocking soon — "${restockList[0].name}" has ~${restockList[0].daysLeft} day(s) left${costNote}.`);
  } else if (physicalCount > 0) {
    briefBullets.push('All tracked inventory items are well stocked for the next 10+ days.');
  }
  if (totalCredit > 0 && topDebtors.length > 0) {
    briefBullets.push(`Naya Potha receivable: ${lkr(totalCredit)} across ${topDebtors.length} customer(s). Highest: ${topDebtors[0].name} (${lkr(topDebtors[0].balance)}).`);
  }

  return {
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
    topProfitItems,
    totalCredit,
    topDebtors: topDebtors.slice(0, 5),
    peakDay: rev30 > 0 ? DAYS[peakDayIdx] : 'N/A',
    peakHourLabel: rev30 > 0 ? `${fmtHr(peakHour)} – ${fmtHr((peakHour + 1) % 24)}` : 'N/A',
    grnCount: grns.length,
    briefBullets
  };
}

export function answerShopQuestion(question, analysis, { shopName = 'our shop' } = {}) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) {
    return {
      title: 'Ask Me Anything About Your Shop',
      answer: 'Try asking about profit, restock alerts, dead stock, Naya Potha credit, weekly comparison, or peak hours.',
      bullets: analysis.briefBullets.slice(0, 3),
      copyText: null
    };
  }

  if (/(whatsapp|remind|sinhala|message|sms|naya.*msg)/.test(q)) {
    const top = analysis.topDebtors[0];
    const cust = top ? top.name : 'Customer';
    const amt = top ? lkr(top.balance) : 'LKR 0';
    const msg = `Ayubowan ${cust},\nThis is a friendly reminder from ${shopName} regarding your pending credit (Naya Potha) balance of ${amt}.\n\nහිතවත් ${cust}, ${shopName} වෙතින් ඔබගේ හිඟ මුදල (${amt}) පියවීමට කාරුණිකව මතක් කර සිටිමු. ස්තූතියි!`;
    return {
      title: 'Ready-to-Send Credit Reminder (EN + Sinhala)',
      answer: top
        ? `Here is a polite bilingual reminder for your top Naya Potha balance (${top.name} · ${amt}):`
        : 'You currently have no overdue Naya Potha balances. Here is a template you can reuse anytime:',
      bullets: [],
      copyText: msg
    };
  }

  if (/(restock|low|run out|stockout|order|buy|badu)/.test(q)) {
    const list = analysis.restockList.slice(0, 6);
    const budgetNote = analysis.totalRestockBudget > 0
      ? ` Estimated budget for top items: ${lkr(analysis.totalRestockBudget)}.`
      : '';
    return {
      title: 'Restock & Stockout Forecast',
      answer: list.length > 0
        ? `${analysis.restockList.length} item(s) are running low or projected to run out within 10 days.${budgetNote}`
        : 'Great news — no items are projected to run out in the next 10 days.',
      bullets: list.map((x) => {
        const stockLabel = x.oversoldBy > 0
          ? `Out of stock (oversold by ${x.oversoldBy} ${x.unit})`
          : (x.displayStock === 0 ? 'Out of stock' : `${x.displayStock} ${x.unit} left (~${x.daysLeft}d)`);
        const costLabel = x.hasCost && x.estCost > 0
          ? ` (~${lkr(x.estCost)})`
          : ' (cost not set)';
        return `${x.name}: ${stockLabel} · Reorder ${x.suggestedQty} ${x.unit}${costLabel}`;
      }),
      copyText: null
    };
  }

  if (/(dead|slow|unsold|stuck|not selling)/.test(q)) {
    const list = analysis.deadStock.slice(0, 6);
    return {
      title: 'Slow / Dead Stock Report (30 Days)',
      answer: list.length > 0
        ? `${analysis.deadStock.length} stocked item(s) had 0 sales in the last 30 days, tying up ${lkr(analysis.deadStockValue)} at cost.`
        : 'All stocked items have recorded sales in the last 30 days.',
      bullets: list.map((x) => `${x.name}: ${x.stock} ${x.unit} in stock (${lkr(x.tiedValue)} cost value)`),
      copyText: null
    };
  }

  if (/(naya|credit|owe|debt|receivable|balance)/.test(q)) {
    return {
      title: 'Naya Potha (Credit) Summary',
      answer: analysis.totalCredit > 0
        ? `Customers currently owe ${lkr(analysis.totalCredit)} across ${analysis.topDebtors.length} top account(s).`
        : 'Zero pending credit! All customer Naya Potha balances are settled.',
      bullets: analysis.topDebtors.map((c) => `${c.name}${c.mobile ? ` (${c.mobile})` : ''}: ${lkr(c.balance)}`),
      copyText: null
    };
  }

  if (/(week|compare|trend|growth|last 7|sathiya)/.test(q)) {
    const dir = analysis.weekChangePct >= 0 ? 'up' : 'down';
    return {
      title: 'Weekly Sales Comparison',
      answer: `Last 7 days: ${lkr(analysis.last7Rev)} (${analysis.last7Bills} bills) vs previous 7 days: ${lkr(analysis.prev7Rev)} (${dir} ${Math.abs(analysis.weekChangePct)}%).`,
      bullets: [
        `Today so far: ${lkr(analysis.todayRev)} across ${analysis.todayBills} bill(s)`,
        `Busiest day (30d): ${analysis.peakDay}`,
        `Peak hour (30d): ${analysis.peakHourLabel}`
      ],
      copyText: null
    };
  }

  if (/(top|best|popular|driver|most profit)/.test(q)) {
    return {
      title: 'Top Profitable Products (30 Days)',
      answer: analysis.topProfitItems.length > 0
        ? `Here are your top ${analysis.topProfitItems.length} profit-generating items over the last 30 days:`
        : 'No item-level sales recorded in the last 30 days yet.',
      bullets: analysis.topProfitItems.map((x, idx) => `#${idx + 1} ${x.name}: ${lkr(x.profit30)} profit (${Math.round(x.qty30 * 10) / 10} sold, ${lkr(x.rev30)} sales)`),
      copyText: null
    };
  }

  if (/(profit|margin|laaba|income|expense|spend|leak)/.test(q)) {
    return {
      title: '30-Day Profit & Margin Analysis',
      answer: `In the last 30 days, revenue was ${lkr(analysis.rev30)}, COGS was ${lkr(analysis.cogs30)}, expenses were ${lkr(analysis.exp30)}, leaving a Net Profit of ${lkr(analysis.netProfit30)} (${analysis.netMarginPct}% net margin).`,
      bullets: analysis.marginLeaks.length > 0
        ? analysis.marginLeaks.slice(0, 4).map((m) => `Margin alert — ${m.name}: ${m.marginPct}% margin (Cost ${lkr(m.cost)} / Sell ${lkr(m.sell)})`)
        : ['No low-margin (<10%) products detected.'],
      copyText: null
    };
  }

  if (/(busy|peak|hour|time|day)/.test(q)) {
    return {
      title: 'Peak Sales Timing (30 Days)',
      answer: `Your shop is busiest on ${analysis.peakDay}s, with peak revenue around ${analysis.peakHourLabel}.`,
      bullets: [`Total 30-day bills: ${analysis.bills30}`, `Average bill value: ${analysis.bills30 > 0 ? lkr(analysis.rev30 / analysis.bills30) : lkr(0)}`],
      copyText: null
    };
  }

  return {
    title: `Smart Summary · ${shopName}`,
    answer: `Health Score: ${analysis.score}/100 (${analysis.grade}). Today's sales: ${lkr(analysis.todayRev)}. 30-day net profit: ${lkr(analysis.netProfit30)}.`,
    bullets: analysis.briefBullets,
    copyText: null
  };
}
