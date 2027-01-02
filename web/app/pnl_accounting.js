// Sri Lanka Accounting Standards (SLFRS for SMEs / LKAS 1) Statement of Profit or Loss

export function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function fmtAccounting(n, { deduct = false } = {}) {
  const num = round2(n);
  const absStr = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (num < 0 || (deduct && num > 0)) return `(${absStr})`;
  return absStr;
}

const SELLING_CATS = new Set(['Transport', 'Packaging', 'Marketing']);

const RANGE_LABELS = {
  today: 'Today',
  '7d': 'Last 7 Days',
  '30d': 'Last 30 Days',
  all: 'All Time'
};

export function computeSriLankaPnL({ sales = [], expenses = [], grns = [], range = 'today', rangeLabel = '' } = {}) {
  const activeSales = sales.filter((s) => s && s.status !== 'voided');

  let grossSales = 0;
  let salesDiscounts = 0;
  let outputVat = 0;
  let totalCollected = 0;
  let cashSales = 0;
  let cardSales = 0;
  let qrSales = 0;
  let creditSales = 0;
  let cogs = 0;

  for (const s of activeSales) {
    const vat = Number(s.vatAmount || 0);
    const disc = Number(s.discount || 0);
    const tot = Number(s.totalAmount || 0);
    const sub = s.subtotal != null ? Number(s.subtotal) : (tot + disc - vat);

    grossSales += sub;
    salesDiscounts += disc;
    outputVat += vat;
    totalCollected += tot;

    const pm = String(s.paymentMethod || 'Cash').toLowerCase();
    if (pm === 'card') cardSales += tot;
    else if (pm === 'lankaqr' || pm === 'qr') qrSales += tot;
    else if (pm === 'credit') creditSales += tot;
    else cashSales += tot;

    for (const it of (s.items || [])) {
      cogs += Number(it.costPrice || 0) * Number(it.quantity ?? 1);
    }
  }

  grossSales = round2(grossSales);
  salesDiscounts = round2(salesDiscounts);
  outputVat = round2(outputVat);
  totalCollected = round2(totalCollected);
  cashSales = round2(cashSales);
  cardSales = round2(cardSales);
  qrSales = round2(qrSales);
  creditSales = round2(creditSales);
  cogs = round2(cogs);

  // Per SLFRS 15 / LKAS 18, Output VAT collected on behalf of IRD is excluded from Turnover.
  const netRevenue = round2(grossSales - salesDiscounts);
  const grossProfit = round2(netRevenue - cogs);
  const grossMarginPct = netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0;

  const adminMap = new Map();
  const sellingMap = new Map();
  for (const e of expenses) {
    if (!e) continue;
    const cat = String(e.category || 'Other').trim() || 'Other';
    const amt = Number(e.amount || 0);
    const target = SELLING_CATS.has(cat) ? sellingMap : adminMap;
    target.set(cat, round2((target.get(cat) || 0) + amt));
  }

  const toList = (m) => {
    const items = Array.from(m.entries())
      .map(([category, amount]) => ({ category, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount);
    const total = round2(items.reduce((acc, x) => acc + x.amount, 0));
    return { items, total };
  };

  const adminExpenses = toList(adminMap);
  const sellingExpenses = toList(sellingMap);
  const totalOperatingExpenses = round2(adminExpenses.total + sellingExpenses.total);
  const netProfitBeforeTax = round2(grossProfit - totalOperatingExpenses);
  const netMarginPct = netRevenue > 0 ? round2((netProfitBeforeTax / netRevenue) * 100) : 0;

  const grnTotal = round2(grns.reduce((a, g) => a + Number(g.totalCost ?? g.totalAmount ?? 0), 0));
  const grnPaid = round2(grns.reduce((a, g) => a + Number(g.amountPaid ?? g.totalCost ?? g.totalAmount ?? 0), 0));
  const grnOwed = Math.max(0, round2(grnTotal - grnPaid));

  return {
    periodLabel: rangeLabel || RANGE_LABELS[range] || range,
    generatedAt: new Date(),
    billCount: activeSales.length,
    expenseCount: expenses.length,
    grossSales,
    salesDiscounts,
    netRevenue,
    cogs,
    grossProfit,
    grossMarginPct,
    adminExpenses,
    sellingExpenses,
    totalOperatingExpenses,
    netProfitBeforeTax,
    netMarginPct,
    outputVat,
    totalCollected,
    cashSales,
    cardSales,
    qrSales,
    creditSales,
    grnCount: grns.length,
    grnTotal,
    grnPaid,
    grnOwed
  };
}

export function buildPnLPdfDoc(profile = {}, pnl) {
  const shopName = profile.shopName || 'POS Podda';
  const genStr = (pnl.generatedAt instanceof Date ? pnl.generatedAt : new Date()).toLocaleString('en-GB');
  const lines = [
    { t: 'text', text: shopName, bold: true, size: 2 },
    ...(profile.shopAddress ? [{ t: 'text', text: profile.shopAddress }] : []),
    ...(profile.shopMobile ? [{ t: 'text', text: `Tel: ${profile.shopMobile}` }] : []),
    ...(profile.vatNumber ? [{ t: 'text', text: `VAT Reg No: ${profile.vatNumber}` }] : []),
    { t: 'feed', n: 1 },
    { t: 'text', text: 'STATEMENT OF PROFIT OR LOSS', bold: true },
    { t: 'text', text: `For the period: ${pnl.periodLabel}   |   Generated: ${genStr}` },
    { t: 'text', text: 'Prepared in accordance with SLFRS for SMEs (Sri Lanka)' },
    { t: 'rule' },
    { t: 'row', left: 'Description', right: 'LKR', bold: true },
    { t: 'rule' },

    { t: 'text', text: 'Revenue', bold: true },
    { t: 'row', left: `  Gross Sales (${pnl.billCount} bills)`, right: fmtAccounting(pnl.grossSales) },
    { t: 'row', left: '  Less: Sales Discounts', right: fmtAccounting(pnl.salesDiscounts, { deduct: true }) },
    { t: 'rule' },
    { t: 'row', left: 'Net Revenue (Turnover)', right: fmtAccounting(pnl.netRevenue), bold: true },
    { t: 'row', left: 'Less: Cost of Sales (COGS)', right: fmtAccounting(pnl.cogs, { deduct: true }) },
    { t: 'rule' },
    { t: 'row', left: `Gross Profit (${pnl.grossMarginPct.toFixed(1)}%)`, right: fmtAccounting(pnl.grossProfit), bold: true },
    { t: 'feed', n: 1 },

    { t: 'text', text: 'Less: Operating Expenses', bold: true },
    { t: 'text', text: '  Administrative Expenses' },
    ...(pnl.adminExpenses.items.length
      ? pnl.adminExpenses.items.map((x) => ({
          t: 'row',
          left: `    ${x.category}`,
          right: fmtAccounting(x.amount, { deduct: true })
        }))
      : [{ t: 'row', left: '    No administrative expenses', right: fmtAccounting(0) }]),
    { t: 'row', left: '  Subtotal Administrative Expenses', right: fmtAccounting(pnl.adminExpenses.total, { deduct: true }), bold: true },

    { t: 'text', text: '  Selling & Distribution Expenses' },
    ...(pnl.sellingExpenses.items.length
      ? pnl.sellingExpenses.items.map((x) => ({
          t: 'row',
          left: `    ${x.category}`,
          right: fmtAccounting(x.amount, { deduct: true })
        }))
      : [{ t: 'row', left: '    No selling & distribution expenses', right: fmtAccounting(0) }]),
    { t: 'row', left: '  Subtotal Selling & Distribution Expenses', right: fmtAccounting(pnl.sellingExpenses.total, { deduct: true }), bold: true },

    { t: 'rule' },
    { t: 'row', left: 'Total Operating Expenses', right: fmtAccounting(pnl.totalOperatingExpenses, { deduct: true }), bold: true },
    { t: 'rule' },
    {
      t: 'row',
      left: `${pnl.netProfitBeforeTax >= 0 ? 'Net Profit' : 'Net Loss'} Before Tax (${pnl.netMarginPct.toFixed(1)}%)`,
      right: fmtAccounting(pnl.netProfitBeforeTax),
      bold: true
    },
    { t: 'doubleRule' },
    { t: 'feed', n: 1 },

    { t: 'text', text: 'Notes & Disclosures (Memo)', bold: true },
    { t: 'row', left: '  Output VAT Collected (Payable to IRD - excl. from Revenue)', right: fmtAccounting(pnl.outputVat) },
    { t: 'row', left: '  Gross Cash/Card/Credit Invoiced (incl. VAT)', right: fmtAccounting(pnl.totalCollected) },
    { t: 'row', left: '    Cash Sales', right: fmtAccounting(pnl.cashSales) },
    { t: 'row', left: '    Card Sales', right: fmtAccounting(pnl.cardSales) },
    { t: 'row', left: '    LankaQR Sales', right: fmtAccounting(pnl.qrSales) },
    { t: 'row', left: '    Credit (Naya Potha) Sales', right: fmtAccounting(pnl.creditSales) },
    { t: 'row', left: `  Stock Purchases (GRN - ${pnl.grnCount} deliveries)`, right: fmtAccounting(pnl.grnTotal) },
    { t: 'row', left: '    Paid to Suppliers', right: fmtAccounting(pnl.grnPaid) },
    { t: 'row', left: '    Supplier Payable Balance', right: fmtAccounting(pnl.grnOwed) },
    { t: 'feed', n: 1 },
    { t: 'text', text: 'Generated by POS Podda · Sri Lanka', align: 'center' }
  ];

  return { lines };
}

export function buildPnLCsvRows(profile = {}, pnl) {
  const rows = [
    ['Header', 'Entity', profile.shopName || 'POS Podda'],
    ['Header', 'Statement', 'Statement of Profit or Loss (SLFRS for SMEs - Sri Lanka)'],
    ['Header', 'Period', pnl.periodLabel],
    ['Header', 'VAT Reg No', profile.vatNumber || 'N/A'],
    ['Revenue', 'Gross Sales', pnl.grossSales.toFixed(2)],
    ['Revenue', 'Less: Sales Discounts', (-pnl.salesDiscounts).toFixed(2)],
    ['Revenue', 'Net Revenue (Turnover, excl. VAT)', pnl.netRevenue.toFixed(2)],
    ['Cost of Sales', 'Less: Cost of Goods Sold (COGS)', (-pnl.cogs).toFixed(2)],
    ['Gross Profit', `Gross Profit (${pnl.grossMarginPct.toFixed(1)}%)`, pnl.grossProfit.toFixed(2)]
  ];

  if (pnl.adminExpenses.items.length) {
    for (const x of pnl.adminExpenses.items) {
      rows.push(['Administrative Expenses', x.category, (-x.amount).toFixed(2)]);
    }
  } else {
    rows.push(['Administrative Expenses', 'None', '0.00']);
  }
  rows.push(['Administrative Expenses', 'Subtotal Administrative Expenses', (-pnl.adminExpenses.total).toFixed(2)]);

  if (pnl.sellingExpenses.items.length) {
    for (const x of pnl.sellingExpenses.items) {
      rows.push(['Selling & Distribution Expenses', x.category, (-x.amount).toFixed(2)]);
    }
  } else {
    rows.push(['Selling & Distribution Expenses', 'None', '0.00']);
  }
  rows.push(['Selling & Distribution Expenses', 'Subtotal Selling & Distribution Expenses', (-pnl.sellingExpenses.total).toFixed(2)]);

  rows.push(['Operating Expenses', 'Total Operating Expenses', (-pnl.totalOperatingExpenses).toFixed(2)]);
  rows.push(['Net Profit / (Loss)', `Net Profit / (Loss) Before Tax (${pnl.netMarginPct.toFixed(1)}%)`, pnl.netProfitBeforeTax.toFixed(2)]);
  rows.push(['Memo - Tax', 'Output VAT Collected (Payable to IRD)', pnl.outputVat.toFixed(2)]);
  rows.push(['Memo - Collections', 'Cash Sales', pnl.cashSales.toFixed(2)]);
  rows.push(['Memo - Collections', 'Card Sales', pnl.cardSales.toFixed(2)]);
  rows.push(['Memo - Collections', 'LankaQR Sales', pnl.qrSales.toFixed(2)]);
  rows.push(['Memo - Collections', 'Credit (Naya Potha) Sales', pnl.creditSales.toFixed(2)]);
  rows.push(['Memo - Inventory', `GRN Stock Purchases (${pnl.grnCount} deliveries)`, pnl.grnTotal.toFixed(2)]);
  rows.push(['Memo - Inventory', 'Cash Paid to Suppliers', pnl.grnPaid.toFixed(2)]);
  rows.push(['Memo - Inventory', 'Supplier Payable Balance', pnl.grnOwed.toFixed(2)]);

  return {
    headers: ['Section', 'Line Item', 'Amount (LKR)'],
    rows
  };
}
