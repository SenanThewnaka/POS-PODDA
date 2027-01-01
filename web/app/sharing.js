// POS Podda sharing, WhatsApp, SMS, pure-JS PDF 1.4 generator, and CSV export
import { getLang } from './i18n.js?v=20270101o';

function toast(msg, isErr = false) {
  if (typeof window !== 'undefined' && typeof window.showAppToast === 'function') {
    window.showAppToast(msg, isErr);
  }
}

function ascii(s) {
  return String(s ?? '')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEsc(s) {
  return ascii(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

const money = (n) => Number(n || 0).toLocaleString('en-US');

export function normalizeSLPhone(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const isIntl = trimmed.startsWith('+') || trimmed.startsWith('00');
  let digits = trimmed.replace(/\D+/g, '');
  if (!digits) return '';
  if (isIntl) {
    if (trimmed.startsWith('00')) digits = digits.slice(2);
    return digits;
  }
  if (digits.length === 10 && digits.startsWith('0')) return '94' + digits.slice(1);
  if (digits.length === 9 && !digits.startsWith('0')) return '94' + digits;
  return digits;
}

export function openWhatsApp(phone, message) {
  const norm = normalizeSLPhone(phone);
  const text = encodeURIComponent(String(message || ''));
  const url = norm ? `https://wa.me/${norm}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank', 'noopener');
}

export function openSms(phone, message) {
  const norm = normalizeSLPhone(phone);
  const isIos = /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
  const sep = isIos ? '&' : '?';
  const target = norm ? `sms:+${norm}${sep}body=${encodeURIComponent(String(message || ''))}` : `sms:${sep}body=${encodeURIComponent(String(message || ''))}`;
  window.location.href = target;
}

export function formatSaleText(profile, sale) {
  const shop = profile.shopName || 'POS Podda';
  const lines = [
    `*${shop}*`,
    profile.shopAddress ? profile.shopAddress : '',
    profile.shopMobile ? `Tel: ${profile.shopMobile}` : '',
    profile.vatNumber ? `VAT Reg: ${profile.vatNumber}` : '',
    `Bill: ${sale.invoiceNumber} (${sale.paymentMethod})`,
    new Date(sale.createdAt && typeof sale.createdAt.toDate === 'function' ? sale.createdAt.toDate() : Date.now()).toLocaleString(),
    '------------------------',
    ...(sale.items || []).map((it) => {
      const u = it.unit && it.unit !== 'pcs' && it.unit !== 'service' ? it.unit : '';
      return `${it.name} (${it.quantity}${u} x ${money(it.price)}) = LKR ${money(it.total)}`;
    }),
    '------------------------',
    sale.discount > 0 ? `Discount: -LKR ${money(sale.discount)}` : '',
    sale.vatAmount > 0 ? `VAT (${sale.vatPercentage || 18}%): LKR ${money(sale.vatAmount)}` : '',
    `*TOTAL: LKR ${money(sale.totalAmount)}*`,
    '',
    profile.invoiceFooterMessage || 'Thank you! Come again.'
  ].filter((x) => x !== '');
  return lines.join('\n');
}

export function formatSettlementText(profile, cust, paidAmount, remaining) {
  const shop = profile.shopName || 'POS Podda';
  return [
    `*${shop}* - Credit Settlement`,
    `Customer: ${cust.name || ''}`,
    `Date: ${new Date().toLocaleString()}`,
    `Paid Now: *LKR ${money(paidAmount)}*`,
    `Remaining Balance: LKR ${money(remaining)}`,
    'Thank you!'
  ].join('\n');
}

export function formatReminderText(profile, cust) {
  const shop = profile.shopName || 'POS Podda';
  const bal = Number(cust.currentBalance || 0);
  const lang = getLang();
  const hasQr = Boolean(profile.lankaQrPayload || profile.lankaQrImage);
  const qrMerchant = profile.lankaQrMerchantName || shop;
  if (lang === 'si') {
    return [
      `ආයුබෝවන් ${cust.name || 'පාරිභෝගිකයා'},`,
      `*${shop}* වෙතින් ඔබගේ හිඟ ණය පොතේ ශේෂය *LKR ${money(bal)}* බව කාරුණිකව මතක් කර සිටිමු.`,
      hasQr ? `ඔබට LankaQR (${qrMerchant}) හරහා ද ගෙවිය හැක.` : '',
      profile.shopMobile ? `වැඩි විස්තර සඳහා: ${profile.shopMobile}. ස්තූතියි!` : 'ස්තූතියි!'
    ].filter(Boolean).join('\n');
  }
  if (lang === 'ta') {
    return [
      `வணக்கம் ${cust.name || 'வாடிக்கையாளர்'},`,
      `*${shop}* கடையில் உங்கள் கடன் நிலுவை *LKR ${money(bal)}* என்பதை அன்புடன் நினைவூட்டுகிறோம்.`,
      hasQr ? `நீங்கள் LankaQR (${qrMerchant}) மூலமாகவும் செலுத்தலாம்.` : '',
      profile.shopMobile ? `தொடர்புக்கு: ${profile.shopMobile}. நன்றி!` : 'நன்றி!'
    ].filter(Boolean).join('\n');
  }
  return [
    `Hello ${cust.name || 'Customer'},`,
    `Friendly reminder from *${shop}*: your outstanding credit (Naya Potha) balance is *LKR ${money(bal)}*.`,
    hasQr ? `You can also settle directly via LankaQR (${qrMerchant}).` : '',
    profile.shopMobile ? `Please contact us on ${profile.shopMobile} for any questions. Thank you!` : 'Thank you!'
  ].filter(Boolean).join('\n');
}

export function buildReminderDoc(profile, cust) {
  const bal = Number(cust.currentBalance || 0);
  const lines = [
    { t: 'text', text: profile.shopName || 'POS Podda', align: 'center', bold: true, size: 2 },
    ...(profile.shopAddress ? [{ t: 'text', text: profile.shopAddress, align: 'center' }] : []),
    ...(profile.shopMobile ? [{ t: 'text', text: `Tel: ${profile.shopMobile}`, align: 'center' }] : []),
    { t: 'text', text: 'CREDIT STATEMENT / REMINDER', align: 'center', bold: true },
    { t: 'rule' },
    { t: 'text', text: `Customer: ${cust.name || ''}` },
    ...(cust.mobile ? [{ t: 'text', text: `Mobile: ${cust.mobile}` }] : []),
    { t: 'text', text: `Date: ${new Date().toLocaleString()}` },
    { t: 'rule' },
    { t: 'row', left: 'OUTSTANDING BALANCE', right: `LKR ${money(bal)}`, bold: true },
    { t: 'rule' },
    { t: 'text', text: 'Kindly settle at your earliest convenience. Thank you!', align: 'center' }
  ];
  return {
    lines,
    invoice: {
      title: 'CREDIT STATEMENT',
      shopName: profile.shopName || 'POS Podda',
      address: profile.shopAddress,
      mobile: profile.shopMobile,
      number: 'STMT-' + Date.now().toString().slice(-5),
      date: new Date().toLocaleString(),
      payment: 'Credit Balance',
      items: [{ name: `Outstanding Credit Balance (${cust.name || 'Customer'})`, qty: 1, unit: '', price: bal, total: bal }],
      subtotal: bal,
      discount: 0,
      vatAmount: 0,
      vatPercentage: 0,
      total: bal,
      footer: 'Kindly settle at your earliest convenience. Thank you!'
    }
  };
}

// Pure-JS minimal PDF 1.4 builder (A4 595 x 842 pt, Helvetica & Helvetica-Bold)
export function generatePdfBlob(doc) {
  const ops = [];
  let y = 790;
  const leftX = 48;
  const rightX = 547;

  const textOp = (x, yy, str, size = 10, bold = false) => {
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${pdfEsc(str)}) Tj ET`);
  };
  const rightTextOp = (yy, str, size = 10, bold = false) => {
    const s = ascii(str);
    const estW = s.length * size * (bold ? 0.56 : 0.52);
    textOp(Math.max(leftX, rightX - estW), yy, s, size, bold);
  };
  const lineOp = (yy, w = 0.7) => {
    ops.push(`${w} w ${leftX} ${yy.toFixed(1)} m ${rightX} ${yy.toFixed(1)} l S`);
  };

  if (doc && doc.invoice) {
    const inv = doc.invoice;
    textOp(leftX, y, inv.shopName || 'POS Podda', 16, true);
    rightTextOp(y, inv.title || 'INVOICE', 16, true);
    y -= 16;
    if (inv.address) { textOp(leftX, y, inv.address, 9.5, false); }
    rightTextOp(y, `No: ${inv.number || ''}`, 9.5, false);
    y -= 13;
    if (inv.mobile) { textOp(leftX, y, `Tel: ${inv.mobile}`, 9.5, false); }
    rightTextOp(y, inv.date || '', 9.5, false);
    y -= 13;
    if (inv.vatNumber) { textOp(leftX, y, `VAT Reg: ${inv.vatNumber}`, 9.5, false); }
    rightTextOp(y, `Payment: ${inv.payment || ''}`, 9.5, false);
    y -= 16;
    lineOp(y, 1.2);
    y -= 16;

    // Table header
    textOp(leftX, y, '#', 9.5, true);
    textOp(leftX + 24, y, 'Item', 9.5, true);
    textOp(360, y, 'Qty', 9.5, true);
    textOp(425, y, 'Price', 9.5, true);
    rightTextOp(y, 'Amount (LKR)', 9.5, true);
    y -= 8;
    lineOp(y, 0.8);
    y -= 15;

    for (let i = 0; i < (inv.items || []).length; i++) {
      if (y < 90) break;
      const it = inv.items[i];
      textOp(leftX, y, String(i + 1), 9.5, false);
      textOp(leftX + 24, y, String(it.name || '').slice(0, 44), 9.5, false);
      textOp(360, y, `${it.qty} ${it.unit || ''}`.trim(), 9.5, false);
      textOp(425, y, money(it.price), 9.5, false);
      rightTextOp(y, money(it.total), 9.5, false);
      y -= 16;
    }

    y -= 4;
    lineOp(y, 0.8);
    y -= 16;
    textOp(370, y, 'Subtotal:', 10, false);
    rightTextOp(y, `LKR ${money(inv.subtotal)}`, 10, false);
    y -= 15;
    if (Number(inv.discount || 0) > 0) {
      textOp(370, y, 'Discount:', 10, false);
      rightTextOp(y, `-LKR ${money(inv.discount)}`, 10, false);
      y -= 15;
    }
    if (Number(inv.vatAmount || 0) > 0) {
      textOp(370, y, `VAT (${inv.vatPercentage || 18}%):`, 10, false);
      rightTextOp(y, `LKR ${money(inv.vatAmount)}`, 10, false);
      y -= 15;
    }
    textOp(370, y, 'TOTAL:', 12, true);
    rightTextOp(y, `LKR ${money(inv.total)}`, 12, true);
    y -= 32;
    if (inv.footer) {
      textOp(leftX, Math.max(54, y), inv.footer, 9.5, false);
    }
  } else {
    const lines = (doc && doc.lines) || [];
    for (const l of lines) {
      if (y < 54) break;
      if (l.t === 'text') {
        textOp(leftX, y, l.text || '', l.size === 2 ? 14 : 10, !!l.bold);
        y -= l.size === 2 ? 18 : 14;
      } else if (l.t === 'row') {
        textOp(leftX, y, l.left || '', 10, !!l.bold);
        rightTextOp(y, l.right || '', 10, !!l.bold);
        y -= 14;
      } else if (l.t === 'rule') {
        lineOp(y + 4, 0.6);
        y -= 10;
      } else if (l.t === 'doubleRule') {
        lineOp(y + 5, 0.7);
        lineOp(y + 2.5, 0.7);
        y -= 12;
      } else if (l.t === 'feed') {
        y -= (l.n || 1) * 10;
      }
    }
  }

  const stream = ops.join('\n');
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n',
    `6 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of objs) {
    offsets.push(pdf.length);
    pdf += o;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadPdf(doc, filename = 'receipt.pdf') {
  const blob = generatePdfBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function sharePdf(doc, filename = 'receipt.pdf', title = 'POS Podda Receipt', text = '') {
  const blob = generatePdfBlob(doc);
  try {
    if (typeof File !== 'undefined' && navigator.canShare) {
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return { ok: true, method: 'native-share' };
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return { ok: false, cancelled: true };
  }
  downloadPdf(doc, filename);
  toast(`PDF downloaded (${filename}). Attach it in WhatsApp or SMS.`);
  return { ok: true, method: 'download' };
}

export function exportCsv(filename, headers, rows) {
  const quote = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) {
      s = `'${s}`;
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(quote).join(',')];
  for (const r of rows) {
    lines.push(r.map(quote).join(','));
  }
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}
