// EMVCo / LankaQR Dynamic-Amount Engine + Offline QR Renderer & Decoder

export function crc16Ccitt(str) {
  let crc = 0xFFFF;
  const bytes = new TextEncoder().encode(String(str || ''));
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseTlv(str) {
  const s = String(str || '');
  const entries = [];
  let i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) throw new Error('Malformed EMVCo TLV header');
    const tag = s.slice(i, i + 2);
    const lenStr = s.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      throw new Error(`Invalid TLV tag/length at offset ${i}`);
    }
    const len = parseInt(lenStr, 10);
    const start = i + 4;
    const end = start + len;
    if (end > s.length) throw new Error(`TLV value truncated for tag ${tag}`);
    entries.push({ tag, value: s.slice(start, end) });
    i = end;
  }
  return entries;
}

export function serializeTlv(entries) {
  return entries
    .map(({ tag, value }) => {
      const val = String(value ?? '');
      const len = String(val.length).padStart(2, '0');
      return `${tag}${len}${val}`;
    })
    .join('');
}

export function parseLankaQr(raw) {
  const payload = String(raw || '').trim();
  if (!payload || payload.length < 20) {
    return { valid: false, error: 'QR payload is too short to be a valid LankaQR.', payload };
  }
  let entries;
  try {
    entries = parseTlv(payload);
  } catch (err) {
    return { valid: false, error: err?.message || 'Invalid EMVCo QR format.', payload };
  }

  const map = new Map(entries.map((e) => [e.tag, e.value]));
  if (map.get('00') !== '01') {
    return { valid: false, error: 'Not a valid EMVCo / LankaQR payload (Tag 00 must be 01).', payload };
  }

  const crcTag = map.get('63');
  let crcValid = true;
  if (crcTag !== undefined) {
    const idx = payload.lastIndexOf('6304');
    if (idx === -1 || crcTag.length !== 4) {
      return { valid: false, error: 'Malformed CRC tag (Tag 63).', payload };
    }
    const expected = crc16Ccitt(payload.slice(0, idx + 4));
    crcValid = expected === crcTag.toUpperCase();
    if (!crcValid) {
      return { valid: false, error: 'LankaQR checksum (CRC-16) is invalid. Please re-scan or check the code.', payload, crcValid: false };
    }
  }

  const countryCode = (map.get('58') || '').toUpperCase();
  const currency = map.get('53') || '';
  const merchantName = (map.get('59') || '').trim();
  const merchantCity = (map.get('60') || '').trim();
  const isLankaQr = countryCode === 'LK' || currency === '144';

  return {
    valid: true,
    error: null,
    isLankaQr,
    merchantName,
    merchantCity,
    countryCode,
    currency,
    payload,
    crcValid
  };
}

export function buildDynamicLankaQr(basePayload, { amount, billNumber } = {}) {
  const entries = parseTlv(String(basePayload || '').trim())
    .filter((e) => e.tag !== '54' && e.tag !== '63');

  const numAmount = Number(amount);
  const hasAmount = Number.isFinite(numAmount) && numAmount > 0;

  if (hasAmount) {
    const idx01 = entries.findIndex((e) => e.tag === '01');
    if (idx01 >= 0) entries[idx01] = { tag: '01', value: '12' };
    else entries.splice(1, 0, { tag: '01', value: '12' });

    if (!entries.some((e) => e.tag === '53')) {
      entries.push({ tag: '53', value: '144' });
    }
    entries.push({ tag: '54', value: numAmount.toFixed(2) });
  }

  if (billNumber) {
    const cleanBill = String(billNumber).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 25);
    if (cleanBill) {
      const idx62 = entries.findIndex((e) => e.tag === '62');
      let subEntries = [];
      if (idx62 >= 0) {
        try {
          subEntries = parseTlv(entries[idx62].value).filter((e) => e.tag !== '01');
        } catch {
          subEntries = [];
        }
      }
      subEntries.unshift({ tag: '01', value: cleanBill });
      const val62 = serializeTlv(subEntries);
      if (idx62 >= 0) entries[idx62] = { tag: '62', value: val62 };
      else entries.push({ tag: '62', value: val62 });
    }
  }

  const bodyWithoutCrc = serializeTlv(entries) + '6304';
  return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
}

let _qrLib = null;
export async function renderQrDataUrl(text, size = 260) {
  if (!_qrLib) {
    const mod = await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm');
    _qrLib = mod.default || mod;
  }
  return _qrLib.toDataURL(String(text), {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M'
  });
}

let _jsQrFn = null;
export async function decodeQrFromImageElement(imgEl) {
  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const hits = await detector.detect(imgEl);
      if (hits && hits.length > 0 && hits[0].rawValue) {
        return hits[0].rawValue;
      }
    } catch {}
  }

  const w = imgEl.naturalWidth || imgEl.width || 0;
  const h = imgEl.naturalHeight || imgEl.height || 0;
  if (!w || !h) return null;

  const scale = Math.min(1, 900 / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgEl, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);

  if (!_jsQrFn) {
    const mod = await import('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm');
    _jsQrFn = mod.default || mod;
  }
  const code = _jsQrFn(imgData.data, cw, ch);
  return code && code.data ? code.data : null;
}
