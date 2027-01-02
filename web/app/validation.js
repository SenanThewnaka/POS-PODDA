// Shared input validation & safe HTML escaping (matches firestore.rules limits)

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

export function cleanText(raw) {
  return String(raw ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
}

export function validateText(raw, { label = 'Field', required = false, min = 0, max = 200 } = {}) {
  const value = cleanText(raw);
  if (!value) {
    if (required) return { ok: false, error: `${label} is required.` };
    return { ok: true, value: '' };
  }
  if (min > 0 && value.length < min) {
    return { ok: false, error: `${label} must be at least ${min} characters.` };
  }
  if (value.length > max) {
    return { ok: false, error: `${label} must be ${max} characters or fewer.` };
  }
  return { ok: true, value };
}

// Accepts Sri Lankan local numbers (07X... / 7X...) and international E.164 numbers (+61..., 0061..., +44..., +1..., etc.).
export function validatePhone(raw, { label = 'Phone number', required = false } = {}) {
  const trimmed = cleanText(raw);
  if (!trimmed) {
    if (required) return { ok: false, error: `${label} is required.` };
    return { ok: true, value: '' };
  }
  if (/[^0-9+\-\s()]/.test(trimmed)) {
    return { ok: false, error: `Enter a valid ${label.toLowerCase()} (e.g. 0771234567 or +61412345678).` };
  }
  const isIntl = trimmed.startsWith('+') || trimmed.startsWith('00');
  let digits = trimmed.replace(/\D+/g, '');
  if (isIntl) {
    if (trimmed.startsWith('00')) digits = digits.slice(2);
    if (digits.length < 7 || digits.length > 15 || digits[0] === '0' || /^(\d)\1+$/.test(digits)) {
      return { ok: false, error: `Enter a valid ${label.toLowerCase()} (e.g. 0771234567 or +61412345678).` };
    }
    return { ok: true, value: '+' + digits };
  }
  let local = '';
  if (digits.length === 10 && digits.startsWith('0')) {
    local = digits;
  } else if (digits.length === 9 && !digits.startsWith('0')) {
    local = '0' + digits;
  } else {
    return { ok: false, error: `Enter a valid ${label.toLowerCase()} (e.g. 0771234567 or +61412345678).` };
  }
  if (local[1] === '0' || /^(\d)\1{9}$/.test(local)) {
    return { ok: false, error: `Enter a valid ${label.toLowerCase()} (e.g. 0771234567 or +61412345678).` };
  }
  return { ok: true, value: local };
}

export const validateSLPhone = validatePhone;

export function validateVatNumber(raw) {
  const value = cleanText(raw);
  if (!value) return { ok: true, value: '' };
  if (value.length > 50 || !/^[A-Za-z0-9\-\s]{6,25}$/.test(value)) {
    return { ok: false, error: 'Enter a valid VAT registration number (e.g. 123456789-7000).' };
  }
  return { ok: true, value };
}

export function validatePin(raw) {
  const value = cleanText(raw);
  if (!/^\d{4,6}$/.test(value)) {
    return { ok: false, error: 'PIN must be 4 to 6 digits.' };
  }
  return { ok: true, value };
}

export function isSafeImageDataUrl(url) {
  return typeof url === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url);
}

export function isSafeHttpsUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}
