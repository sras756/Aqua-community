export const QUICK_CARD_BRANDS = ['Visa', 'Mastercard', 'Amex', 'RuPay', 'Discover', 'JCB'] as const;

export function detectCardBrand(rawDigits: string): string | null {
  const digits = rawDigits.replace(/\D/g, '');
  if (!digits) return null;

  if (/^4/.test(digits)) return 'Visa';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(5[1-5]|222[1-9]|22[3-9][0-9]|2[3-6][0-9]{2}|27[01][0-9]|2720)/.test(digits)) {
    return 'Mastercard';
  }
  if (/^35(2[89]|[3-8][0-9])/.test(digits)) return 'JCB';
  if (/^(6011|64[4-9]|65(?!2[12]))/.test(digits)) return 'Discover';
  if (/^(60|652[12]|81|82|508)/.test(digits)) return 'RuPay';

  return null;
}

export function formatCardDigitsDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  if (!digits) return '';
  if (/^3[47]/.test(digits)) {
    // Amex 4-6-5 grouping
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (doubleNext) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

export function formatExpiryInput(raw: string, prevValue = ''): string {
  const cleaned = raw.replace(/[^\d/]/g, '');
  // Handle single-digit month like "4" -> "04/"
  let digits = cleaned.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) {
    digits = `0${digits}`;
  }

  // Allow user to backspace cleanly past '/'
  if (prevValue.endsWith('/') && raw === prevValue.slice(0, -1)) {
    return digits.slice(0, 1);
  }

  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}`;
  }
  if (digits.length === 2 && (cleaned.includes('/') || prevValue.length < raw.length)) {
    return `${digits}/`;
  }
  return digits;
}

export function parseExpiryInput(raw: string): {
  expMonth: number | null;
  expYear: number | null;
  error: string | null;
} {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return { expMonth: null, expYear: null, error: null };
  }
  if (digits.length < 4) {
    return { expMonth: null, expYear: null, error: 'Enter expiry as MM/YY' };
  }

  const month = Number(digits.slice(0, 2));
  const yearNum = digits.length >= 6 ? Number(digits.slice(2, 6)) : 2000 + Number(digits.slice(2, 4));

  if (month < 1 || month > 12) {
    return { expMonth: null, expYear: null, error: 'Month must be between 01 and 12' };
  }
  if (yearNum < 2025 || yearNum > 2055) {
    return { expMonth: null, expYear: null, error: 'Year must be between 25 and 55' };
  }

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (yearNum < currentYear || (yearNum === currentYear && month < currentMonth)) {
    return { expMonth: null, expYear: null, error: 'Card expiry date is in the past' };
  }

  return { expMonth: month, expYear: yearNum, error: null };
}
