// POS Podda barcode generator (EAN-13), SVG renderer (EAN-13 & Code 128B), and label printer

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function calcEan13CheckDigit(digits12) {
  const s = String(digits12 || '').replace(/\D+/g, '');
  if (s.length !== 12) return '';
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

export function generateEan13(existingBarcodes = []) {
  const used = new Set((existingBarcodes || []).map((b) => String(b || '').trim()));
  for (let attempt = 0; attempt < 20; attempt++) {
    let body = '200';
    for (let i = 0; i < 9; i++) body += String(Math.floor(Math.random() * 10));
    const code = body + calcEan13CheckDigit(body);
    if (!used.has(code)) return code;
  }
  const fallback = '200' + String(Date.now()).slice(-9);
  return fallback + calcEan13CheckDigit(fallback);
}

// GS1 EAN-13 encoding tables
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

function encodeEan13Bits(code) {
  const parity = EAN_PARITY[Number(code[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i++) {
    const d = Number(code[i]);
    bits += parity[i - 1] === 'G' ? EAN_G[d] : EAN_L[d];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i++) {
    bits += EAN_R[Number(code[i])];
  }
  bits += '101';
  return bits;
}

// Code 128B patterns (codes 0..106)
const C128_PATTERNS = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100', '10001001100',
  '10011001000', '10011000100', '10001100100', '11001001000', '11001000100', '11000100100',
  '10110011100', '10011011100', '10011001110', '10111001100', '10011101100', '10011100110',
  '11001110010', '11001011100', '11001001110', '11011100100', '11001110100', '11101101110',
  '11101001100', '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000', '10001000110',
  '10110001000', '10001101000', '10001100010', '11010001000', '11000101000', '11000100010',
  '10110111000', '10110001110', '10001101110', '10111011000', '10111000110', '10001110110',
  '11101110110', '11010001110', '11000101110', '11011101000', '11011100010', '11011101110',
  '11101011000', '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100', '10010110000',
  '10010000110', '10000101100', '10000100110', '10110010000', '10110000100', '10011010000',
  '10011000010', '10000110100', '10000110010', '11000010010', '11001010000', '11110111010',
  '11000010100', '10001111010', '10100111100', '10010111100', '10010011110', '10111100100',
  '10011110100', '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110', '10111101000',
  '10111100010', '11110101000', '11110100010', '10111011110', '10111101110', '11101011110',
  '11110101110', '11010000100', '11010010000', '11010011100', '1100011101011'
];

function encodeCode128BBits(text) {
  const safe = String(text || '').replace(/[^\x20-\x7e]/g, '').slice(0, 32);
  if (!safe) return '';
  let checksum = 104; // Start B
  let bits = C128_PATTERNS[104];
  for (let i = 0; i < safe.length; i++) {
    const val = safe.charCodeAt(i) - 32;
    checksum += val * (i + 1);
    bits += C128_PATTERNS[val];
  }
  bits += C128_PATTERNS[checksum % 103];
  bits += C128_PATTERNS[106]; // Stop
  return bits;
}

export function renderBarcodeSvg(rawCode) {
  const code = String(rawCode || '').trim();
  if (!code) return '';

  const isValidEan13 = /^\d{13}$/.test(code) && calcEan13CheckDigit(code.slice(0, 12)) === code[12];
  const bits = isValidEan13 ? encodeEan13Bits(code) : encodeCode128BBits(code);
  if (!bits) return '';

  const barW = 2;
  const qz = 12;
  const barH = 44;
  const width = bits.length * barW + qz * 2;
  const height = barH + 22;

  let rects = '';
  let x = qz;
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      let run = 1;
      while (i + run < bits.length && bits[i + run] === '1') run++;
      rects += `<rect x="${x}" y="4" width="${run * barW}" height="${barH}" fill="#000"/>`;
      x += run * barW;
      i += run;
    } else {
      x += barW;
      i++;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" style="width:100%;max-width:240px;height:auto;display:block;margin:0 auto;background:#fff;border-radius:6px;">
    <rect width="${width}" height="${height}" fill="#fff"/>
    ${rects}
    <text x="${width / 2}" y="${barH + 17}" text-anchor="middle" font-family="'IBM Plex Mono',monospace" font-size="11" font-weight="600" fill="#000">${esc(code)}</text>
  </svg>`;
}

export function printBarcodeLabel({ code, name, price }) {
  const svg = renderBarcodeSvg(code);
  if (!svg) return;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Label ${esc(code)}</title>
    <style>@page{size:50mm 30mm;margin:1.5mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;text-align:center;color:#000}
    .lbl{width:100%;padding:1mm}.nm{font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
    .pr{font-size:11px;font-weight:700;margin-top:2px}</style></head><body>
    <div class="lbl">${name ? `<div class="nm">${esc(name)}</div>` : ''}${svg}${price ? `<div class="pr">LKR ${Number(price).toLocaleString('en-US')}</div>` : ''}</div></body></html>`;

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
    } catch {}
    setTimeout(() => frame.remove(), 60000);
  }, 200);
}
