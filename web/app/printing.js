// POS Podda printing engine: ESC/POS direct printing (USB / Serial / Bluetooth),
// thermal + A4 browser printing, and document builders.
import { isSafeImageDataUrl } from './validation.js?v=20261224c';

const KEY = 'pospodda_print_v1';
const LOGO_KEY = 'pospodda_logo_v1';
const DEFAULTS = {
  paper: 'thermal80', // 'thermal58' | 'thermal80' | 'a4'
  mode: 'browser', // 'direct' | 'browser'
  auto: false, // print automatically after checkout
  drawer: false, // kick cash drawer on cash sales (direct mode)
  printLogo: true, // print shop logo at top of receipt/invoice
  marginMm: 0, // extra side padding in mm (0, 2, 4, 6)
  narrow80: false, // 42 cols / 66mm safe width for compact/older 80mm printers
  transport: 'usb', // 'usb' | 'serial' | 'bluetooth'
  baud: 9600,
  printer: null // { transport, label, vendorId, productId, bleId }
};

export function getShopLogo() {
  try { return localStorage.getItem(LOGO_KEY) || ''; } catch { return ''; }
}

export function saveShopLogo(dataUrl) {
  try {
    if (!dataUrl) localStorage.removeItem(LOGO_KEY);
    else if (isSafeImageDataUrl(dataUrl)) localStorage.setItem(LOGO_KEY, dataUrl);
  } catch {}
}

export function getPrintSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch (e) {
    return { ...DEFAULTS };
  }
}

export function savePrintSettings(patch) {
  const next = { ...getPrintSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function support() {
  return {
    usb: typeof navigator !== 'undefined' && !!navigator.usb,
    serial: typeof navigator !== 'undefined' && !!navigator.serial,
    bluetooth: typeof navigator !== 'undefined' && !!navigator.bluetooth,
    secure: typeof window !== 'undefined' && window.isSecureContext
  };
}

function toast(msg, isErr) {
  if (typeof window !== 'undefined' && window.showAppToast) window.showAppToast(msg, isErr);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* ESC/POS                                                             */
/* ------------------------------------------------------------------ */

function ascii(t) {
  return String(t ?? '').replace(/[^\x20-\x7E]/g, '?');
}

function wrapText(text, w) {
  const words = ascii(text).split(' ');
  const lines = [];
  let cur = '';
  for (const word of words) {
    if ((cur + ' ' + word).trim().length <= w) {
      cur = (cur + ' ' + word).trim();
    } else {
      if (cur) lines.push(cur);
      cur = word.length > w ? word.slice(0, w) : word;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

export function fmtRow(l, r, w) {
  const left = ascii(l);
  const right = ascii(r);
  const room = w - right.length - 1;
  if (room < 1) return (left + ' ' + right).slice(0, w);
  return left.slice(0, room).padEnd(room) + ' ' + right;
}

export function paperCols(paper, narrow80 = false) {
  if (paper === 'thermal58') return 32;
  return narrow80 ? 42 : 48;
}

export function toEscPos(doc, s) {
  const w = paperCols(s.paper, Boolean(s.narrow80));
  const enc = new TextEncoder();
  const out = [0x1b, 0x40]; // initialize
  const add = (t) => { out.push(...enc.encode(ascii(t))); };
  const alignMap = { left: 0, center: 1, right: 2 };

  for (const l of doc.lines) {
    if (l.t === 'text') {
      out.push(0x1b, 0x61, alignMap[l.align || 'left']);
      out.push(0x1b, 0x45, l.bold ? 1 : 0);
      out.push(0x1d, 0x21, l.size === 2 ? 0x11 : 0x00);
      const chunks = l.size === 2 ? wrapText(l.text, Math.max(8, Math.floor(w / 2))) : wrapText(l.text, w);
      chunks.forEach((c) => { add(c); out.push(0x0a); });
      out.push(0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00);
    } else if (l.t === 'row') {
      out.push(0x1b, 0x61, 0x00);
      out.push(0x1b, 0x45, l.bold ? 1 : 0);
      add(fmtRow(l.left, l.right, w));
      out.push(0x0a, 0x1b, 0x45, 0x00);
    } else if (l.t === 'rule') {
      out.push(0x1b, 0x61, 0x00);
      add('-'.repeat(w));
      out.push(0x0a);
    } else if (l.t === 'feed') {
      for (let i = 0; i < (l.n || 1); i++) out.push(0x0a);
    }
  }

  if (doc.cut !== false) {
    out.push(0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x03); // feed + partial cut
  }
  if (s.drawer && doc.kickDrawer) {
    out.splice(2, 0, 0x1b, 0x70, 0x00, 0x19, 0xfa); // open cash drawer pin 2
  }
  return new Uint8Array(out);
}

/* ------------------------------------------------------------------ */
/* Browser printing (thermal paper + A4)                               */
/* ------------------------------------------------------------------ */

export function toHtml(doc, paper, settings = getPrintSettings()) {
  const isA4 = paper === 'a4';
  const s = settings || getPrintSettings();
  const maxWidth = paper === 'thermal58' ? '46mm' : (s.narrow80 ? '66mm' : '70mm');
  const extraPad = Math.max(0, Math.min(8, Number(s.marginMm || 0)));
  const pageRule = isA4 ? '@page{size:A4;margin:14mm}' : `@page{size:${paper === 'thermal58' ? '58mm' : '80mm'} auto;margin:0}`;
  const base = `*{box-sizing:border-box}body{margin:0;color:#000;font-family:${isA4 ? "'Helvetica Neue',Arial,sans-serif" : "'Courier New',monospace"}}`;
  const rawLogo = s.printLogo !== false ? (doc.logo || getShopLogo()) : '';
  const logo = isSafeImageDataUrl(rawLogo) ? rawLogo : '';

  if (isA4 && doc.invoice) {
    const inv = doc.invoice;
    const rows = inv.items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td class="r">${esc(it.qty)} ${esc(it.unit || '')}</td><td class="r">${Number(it.price).toLocaleString('en-US')}</td><td class="r">${Number(it.total).toLocaleString('en-US')}</td></tr>`).join('');
    const logoHtml = logo ? `<img src="${logo}" alt="Logo" style="max-height:56px;max-width:160px;object-fit:contain;display:block;margin-bottom:8px">` : '';
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.title)}</title><style>${pageRule}${base}
      h1{margin:0;font-size:22px}.muted{color:#444;font-size:12px}.top{display:flex;justify-content:space-between;gap:20px;margin-bottom:22px}
      table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;border-bottom:2px solid #000;padding:8px 6px}td{border-bottom:1px solid #ccc;padding:7px 6px}
      .r{text-align:right}.tot{margin-top:14px;margin-left:auto;width:260px;font-size:13px}.tot div{display:flex;justify-content:space-between;padding:4px 0}
      .grand{font-size:16px;font-weight:700;border-top:2px solid #000;margin-top:4px;padding-top:8px!important}.foot{margin-top:36px;text-align:center;font-size:12px;color:#444}</style></head><body>
      <div class="top"><div>${logoHtml}<h1>${esc(inv.shopName)}</h1><div class="muted">${esc(inv.address || '')}<br>${inv.mobile ? 'Tel: ' + esc(inv.mobile) : ''}${inv.vatNumber ? '<br>VAT Reg: ' + esc(inv.vatNumber) : ''}</div></div>
      <div style="text-align:right"><h1>${esc(inv.title)}</h1><div class="muted">No: ${esc(inv.number)}<br>${esc(inv.date)}<br>Payment: ${esc(inv.payment)}</div></div></div>
      <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Price (LKR)</th><th class="r">Amount (LKR)</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="tot"><div><span>Subtotal</span><span>${Number(inv.subtotal).toLocaleString('en-US')}</span></div>
      ${inv.discount > 0 ? `<div><span>Discount</span><span>-${Number(inv.discount).toLocaleString('en-US')}</span></div>` : ''}
      ${inv.vatAmount > 0 ? `<div><span>VAT (${Number(inv.vatPercentage || 18)}%)</span><span>${Number(inv.vatAmount).toLocaleString('en-US')}</span></div>` : ''}
      <div class="grand"><span>TOTAL (LKR)</span><span>${Number(inv.total).toLocaleString('en-US')}</span></div></div>
      <div class="foot">${esc(inv.footer || '')}</div></body></html>`;
  }

  const logoBlock = logo ? `<div style="text-align:center;margin-bottom:6px"><img src="${logo}" alt="Logo" style="max-width:${paper === 'thermal58' ? '34mm' : '46mm'};max-height:54px;object-fit:contain"></div>` : '';
  const body = doc.lines.map((l) => {
    if (l.t === 'text') return `<div style="text-align:${l.align || 'left'};font-weight:${l.bold ? 700 : 400};font-size:${l.size === 2 ? '15px' : 'inherit'}">${esc(l.text)}</div>`;
    if (l.t === 'row') return `<div style="display:flex;justify-content:space-between;gap:6px;font-weight:${l.bold ? 700 : 400}"><span>${esc(l.left)}</span><span>${esc(l.right)}</span></div>`;
    if (l.t === 'rule') return '<div style="border-top:1px dashed #000;margin:5px 0"></div>';
    if (l.t === 'doubleRule') return '<div style="border-top:3px double #000;margin:5px 0"></div>';
    if (l.t === 'feed') return `<div style="height:${(l.n || 1) * 8}px"></div>`;
    return '';
  }).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Print</title><style>${pageRule}${base}
    .sheet{width:100%;max-width:${isA4 ? '110mm' : maxWidth};padding:${isA4 ? '0' : `2mm ${extraPad}mm`};margin:0 auto;font-size:${paper === 'thermal58' ? '11px' : '12px'};line-height:1.35;word-break:break-word}</style></head><body><div class="sheet">${logoBlock}${body}</div></body></html>`;
}

export function browserPrint(doc, s) {
  const html = toHtml(doc, s.paper, s);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  d.open();
  d.write(html);
  d.close();
  setTimeout(() => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (e) {
      toast('Could not open the print dialog.', true);
    }
    setTimeout(() => frame.remove(), 60000);
  }, 250);
}

/* ------------------------------------------------------------------ */
/* Printer transports (WebUSB / Web Serial / Web Bluetooth)            */
/* ------------------------------------------------------------------ */

const BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455'
];

let conn = null; // { transport, write(bytes), close() }
let bleDeviceCache = null;

async function openUsb(device) {
  await device.open();
  if (device.configuration === null) await device.selectConfiguration(1);
  let found = null;
  for (const iface of device.configuration.interfaces) {
    for (const alt of iface.alternates) {
      const ep = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
      if (ep && (!found || alt.interfaceClass === 7)) found = { iface, alt, ep };
    }
  }
  if (!found) throw new Error('No printable USB endpoint found on this device.');
  try {
    await device.claimInterface(found.iface.interfaceNumber);
  } catch (e) {
    throw new Error('USB access denied. On Windows the printer needs the WinUSB driver (or use Serial/Bluetooth).');
  }
  return {
    transport: 'usb',
    async write(bytes) {
      for (let i = 0; i < bytes.length; i += 16384) {
        await device.transferOut(found.ep.endpointNumber, bytes.slice(i, i + 16384));
      }
    },
    async close() { try { await device.close(); } catch (e) {} }
  };
}

async function openSerial(port, baud) {
  try {
    await port.open({ baudRate: Number(baud) || 9600 });
  } catch (e) {
    if (e && e.name !== 'InvalidStateError') throw e;
  }
  const writer = port.writable.getWriter();
  return {
    transport: 'serial',
    async write(bytes) { await writer.write(bytes); },
    async close() { try { writer.releaseLock(); await port.close(); } catch (e) {} }
  };
}

async function openBle(device) {
  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    const chars = await svc.getCharacteristics();
    const c = chars.find((x) => x.properties.writeWithoutResponse || x.properties.write);
    if (c) {
      return {
        transport: 'bluetooth',
        async write(bytes) {
          for (let i = 0; i < bytes.length; i += 100) {
            const chunk = bytes.slice(i, i + 100);
            if (c.properties.writeWithoutResponse) await c.writeValueWithoutResponse(chunk);
            else await c.writeValueWithResponse(chunk);
            await sleep(25);
          }
        },
        async close() { try { device.gatt.disconnect(); } catch (e) {} }
      };
    }
  }
  throw new Error('No writable Bluetooth printer channel found.');
}

function usbLabel(d) {
  return d.productName || `USB device ${d.vendorId.toString(16)}:${d.productId.toString(16)}`;
}

export async function listPaired(transport) {
  const items = [];
  try {
    if (transport === 'usb' && navigator.usb) {
      (await navigator.usb.getDevices()).forEach((d) => items.push({ transport, label: usbLabel(d), vendorId: d.vendorId, productId: d.productId, raw: d }));
    } else if (transport === 'serial' && navigator.serial) {
      (await navigator.serial.getPorts()).forEach((p, i) => {
        const info = p.getInfo();
        items.push({ transport, label: info.usbVendorId ? `Serial ${info.usbVendorId.toString(16)}:${info.usbProductId.toString(16)}` : `Serial port ${i + 1}`, vendorId: info.usbVendorId || 0, productId: info.usbProductId || 0, raw: p });
      });
    } else if (transport === 'bluetooth' && navigator.bluetooth) {
      let devs = [];
      if (navigator.bluetooth.getDevices) devs = await navigator.bluetooth.getDevices();
      if (bleDeviceCache && !devs.find((d) => d.id === bleDeviceCache.id)) devs.push(bleDeviceCache);
      devs.forEach((d) => items.push({ transport, label: d.name || 'Bluetooth printer', bleId: d.id, raw: d }));
    }
  } catch (e) {}
  return items;
}

async function connectItem(item, baud) {
  if (conn) { await conn.close(); conn = null; }
  if (item.transport === 'usb') conn = await openUsb(item.raw);
  else if (item.transport === 'serial') conn = await openSerial(item.raw, baud);
  else conn = await openBle(item.raw);
  return conn;
}

export async function pairPrinter(transport) {
  const s = getPrintSettings();
  let item;
  if (transport === 'usb') {
    const d = await navigator.usb.requestDevice({ filters: [] });
    item = { transport, label: usbLabel(d), vendorId: d.vendorId, productId: d.productId, raw: d };
  } else if (transport === 'serial') {
    const p = await navigator.serial.requestPort();
    const info = p.getInfo();
    item = { transport, label: info.usbVendorId ? `Serial ${info.usbVendorId.toString(16)}:${info.usbProductId.toString(16)}` : 'Serial printer', vendorId: info.usbVendorId || 0, productId: info.usbProductId || 0, raw: p };
  } else {
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
    bleDeviceCache = d;
    item = { transport, label: d.name || 'Bluetooth printer', bleId: d.id, raw: d };
  }
  await connectItem(item, s.baud);
  savePrintSettings({ transport, printer: { transport, label: item.label, vendorId: item.vendorId, productId: item.productId, bleId: item.bleId } });
  return item;
}

export async function selectPrinter(item) {
  const s = getPrintSettings();
  await connectItem(item, s.baud);
  savePrintSettings({ transport: item.transport, printer: { transport: item.transport, label: item.label, vendorId: item.vendorId, productId: item.productId, bleId: item.bleId } });
}

export function isConnected() {
  return Boolean(conn);
}

export function disconnectPrinter() {
  if (conn) { conn.close(); conn = null; }
}

async function ensureConnection() {
  if (conn) return conn;
  const s = getPrintSettings();
  const saved = s.printer;
  if (!saved) throw new Error('No printer selected. Choose one in Settings > Printing.');
  const items = await listPaired(saved.transport);
  const match = items.find((i) => (saved.transport === 'bluetooth' ? i.bleId === saved.bleId : (i.vendorId === saved.vendorId && i.productId === saved.productId)));
  if (!match) {
    throw new Error(saved.transport === 'bluetooth'
      ? 'Bluetooth printer not connected. Reconnect it in Settings > Printing.'
      : 'Saved printer not found. Plug it in or pair it again in Settings > Printing.');
  }
  return connectItem(match, s.baud);
}

/* ------------------------------------------------------------------ */
/* Public print API                                                    */
/* ------------------------------------------------------------------ */

async function imageToEscPosRaster(dataUrl, maxDots = 384) {
  if (typeof document === 'undefined' || !dataUrl) return null;
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });
  const scale = Math.min(1, maxDots / Math.max(1, img.width), 120 / Math.max(1, img.height));
  const w = Math.max(8, Math.floor((img.width * scale) / 8) * 8);
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const bytesPerRow = w / 8;
  const out = [0x1b, 0x61, 0x01, 0x1d, 0x76, 0x30, 0x00, bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff, h & 0xff, (h >> 8) & 0xff];
  for (let y = 0; y < h; y++) {
    for (let xb = 0; xb < bytesPerRow; xb++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const idx = (y * w + xb * 8 + bit) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (data[idx + 3] > 60 && lum < 160) byte |= (0x80 >> bit);
      }
      out.push(byte);
    }
  }
  out.push(0x0a);
  return new Uint8Array(out);
}

export async function printDoc(doc) {
  const s = getPrintSettings();
  if (s.mode === 'direct' && s.paper !== 'a4') {
    try {
      const c = await ensureConnection();
      let payload = toEscPos(doc, s);
      const logo = s.printLogo ? (doc.logo || getShopLogo()) : '';
      if (logo) {
        try {
          const raster = await imageToEscPosRaster(logo, s.paper === 'thermal58' ? 256 : 360);
          if (raster) {
            const combined = new Uint8Array(2 + raster.length + (payload.length - 2));
            combined.set(payload.slice(0, 2), 0);
            combined.set(raster, 2);
            combined.set(payload.slice(2), 2 + raster.length);
            payload = combined;
          }
        } catch {}
      }
      await c.write(payload);
      return { ok: true, via: 'direct' };
    } catch (e) {
      conn = null;
      toast(`Printer: ${e && e.message ? e.message : 'failed'} Using browser print instead.`, true);
    }
  }
  browserPrint(doc, s);
  return { ok: true, via: 'browser' };
}

export function maybeAutoPrint(doc) {
  const s = getPrintSettings();
  if (s.auto) return printDoc(doc);
  return Promise.resolve({ ok: false, skipped: true });
}

/* ------------------------------------------------------------------ */
/* Document builders                                                   */
/* ------------------------------------------------------------------ */

const T = (text, o = {}) => ({ t: 'text', text, ...o });
const R = (left, right, bold = false) => ({ t: 'row', left, right, bold });
const RULE = { t: 'rule' };
const money = (n) => Number(n || 0).toLocaleString('en-US');

function header(profile, subtitle) {
  const lines = [T(profile.shopName || 'POS Podda', { align: 'center', bold: true, size: 2 })];
  if (profile.shopAddress) lines.push(T(profile.shopAddress, { align: 'center' }));
  if (profile.shopMobile) lines.push(T(`Tel: ${profile.shopMobile}`, { align: 'center' }));
  if (subtitle) lines.push(T(subtitle, { align: 'center', bold: true }));
  lines.push(RULE);
  return lines;
}

export function buildSaleDoc(profile, sale) {
  const lines = header(profile);
  if (profile.vatNumber) lines.splice(lines.length - 1, 0, T(`VAT Reg: ${profile.vatNumber}`, { align: 'center' }));
  const payLabel = String(sale.paymentMethod || 'CASH').toUpperCase();
  const saleDate = sale.createdAt && typeof sale.createdAt.toDate === 'function' ? sale.createdAt.toDate() : (sale.timestamp && typeof sale.timestamp.toDate === 'function' ? sale.timestamp.toDate() : new Date());
  lines.push(R(`Bill: ${sale.invoiceNumber}`, payLabel));
  lines.push(T(saleDate.toLocaleString()));
  if (sale.cashierName) lines.push(T(`Cashier: ${sale.cashierName}`));
  lines.push(RULE);
  (sale.items || []).forEach((it) => {
    lines.push(T(it.name, { bold: true }));
    const unit = it.unit && it.unit !== 'pcs' && it.unit !== 'service' ? it.unit : '';
    lines.push(R(`  ${it.quantity}${unit} x ${money(it.price)}`, money(it.total)));
    if (it.notes) lines.push(T(`  ${it.notes}`));
  });
  lines.push(RULE);
  if (sale.discount > 0) lines.push(R('Discount', `-${money(sale.discount)}`));
  if (sale.vatAmount > 0) lines.push(R(`VAT (${sale.vatPercentage || 18}%)`, money(sale.vatAmount)));
  lines.push(R('TOTAL (LKR)', money(sale.totalAmount), true));
  if (payLabel === 'CASH' && sale.amountTendered) {
    lines.push(R('Cash', money(sale.amountTendered)));
    lines.push(R('Change', money(sale.changeAmount)));
  }
  lines.push(RULE);
  lines.push(T(profile.invoiceFooterMessage || 'Thank you! Come again.', { align: 'center' }));
  lines.push({ t: 'feed', n: 1 });
  return {
    lines,
    kickDrawer: payLabel === 'CASH',
    invoice: {
      title: sale.vatAmount > 0 ? 'TAX INVOICE' : 'INVOICE',
      shopName: profile.shopName || 'POS Podda',
      address: profile.shopAddress,
      mobile: profile.shopMobile,
      vatNumber: profile.vatNumber || '',
      number: sale.invoiceNumber,
      date: saleDate.toLocaleString(),
      payment: payLabel,
      items: (sale.items || []).map((it) => ({ name: it.name, qty: it.quantity, unit: it.unit && it.unit !== 'pcs' && it.unit !== 'service' ? it.unit : '', price: it.price, total: it.total })),
      subtotal: sale.subtotal ?? sale.totalAmount,
      discount: sale.discount || 0,
      vatPercentage: sale.vatPercentage || 0,
      vatAmount: sale.vatAmount || 0,
      total: sale.totalAmount,
      footer: profile.invoiceFooterMessage || 'Thank you! Come again.'
    }
  };
}

export function buildSettlementDoc(profile, cust, paid, remaining) {
  const lines = header(profile, 'CREDIT SETTLEMENT');
  lines.push(T(`Customer: ${cust.name}`));
  if (cust.mobile) lines.push(T(`Mobile: ${cust.mobile}`));
  lines.push(T(new Date().toLocaleString()));
  lines.push(RULE);
  lines.push(R('PAID NOW', `LKR ${money(paid)}`, true));
  lines.push(R('REMAINING BAL', `LKR ${money(remaining)}`));
  lines.push(RULE);
  lines.push(T('Thank you!', { align: 'center' }));
  return { lines, kickDrawer: true };
}

export function buildZReportDoc(profile, sh, toDate) {
  const expected = Number(sh.openingFloat || 0) + Number(sh.cashSales || 0) + Number(sh.cashInTotal || 0) - Number(sh.cashOutTotal || 0);
  const actual = sh.actualCash != null ? Number(sh.actualCash) : expected;
  const lines = header(profile, 'Z-REPORT');
  lines.push(T(`Cashier: ${sh.cashierName || 'Owner'}`));
  lines.push(T(`Opened: ${toDate(sh.openedAt).toLocaleString()}`));
  if (sh.closedAt) lines.push(T(`Closed: ${toDate(sh.closedAt).toLocaleString()}`));
  lines.push(RULE);
  lines.push(R('Opening Float', money(sh.openingFloat)));
  lines.push(R('Cash Sales', money(sh.cashSales)));
  lines.push(R('Card Sales', money(sh.cardSales)));
  if (Number(sh.qrSales || 0) > 0) lines.push(R('LankaQR Sales', money(sh.qrSales)));
  lines.push(R('Credit Sales', money(sh.creditSales)));
  lines.push(R('Cash In', money(sh.cashInTotal)));
  lines.push(R('Cash Out', money(sh.cashOutTotal)));
  lines.push(RULE);
  lines.push(R('Expected Cash', money(expected), true));
  lines.push(R('Actual Cash', money(actual), true));
  lines.push(R('Variance', money(actual - expected)));
  lines.push(R(`Total (${sh.transactionCount || 0} bills)`, `LKR ${money(sh.totalSales)}`, true));
  return { lines };
}

export function buildTestDoc(profile) {
  const lines = header(profile, 'PRINTER TEST');
  lines.push(R('Anchor Milk 400g x1', '1,080'));
  lines.push(R('Maliban Marie x1', '130'));
  lines.push(RULE);
  lines.push(R('TOTAL (LKR)', '1,210', true));
  lines.push(RULE);
  lines.push(T(profile.invoiceFooterMessage || 'Thank you! Come again.', { align: 'center' }));
  return {
    lines,
    invoice: {
      title: 'INVOICE',
      shopName: profile.shopName || 'POS Podda',
      address: profile.shopAddress || '',
      mobile: profile.shopMobile || '',
      vatNumber: profile.vatNumber || '',
      number: 'INV-1001',
      date: new Date().toLocaleString(),
      payment: 'Cash',
      items: [
        { name: 'Anchor Milk 400g', qty: 1, unit: '', price: 1080, total: 1080 },
        { name: 'Maliban Marie', qty: 1, unit: '', price: 130, total: 130 }
      ],
      subtotal: 1210,
      discount: 0,
      vatPercentage: 0,
      vatAmount: 0,
      total: 1210,
      footer: profile.invoiceFooterMessage || 'Thank you! Come again.'
    }
  };
}
