export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const USERNAME_REGEX = /^[a-zA-Z0-9]{3,20}$/;

export function isValidUsername(raw: string): boolean {
  return USERNAME_REGEX.test(raw);
}

export function getUsernameError(raw: string): string | null {
  if (!raw.length) return 'Enter a username.';
  if (raw.length < USERNAME_MIN_LENGTH) {
    return `Username must be at least ${USERNAME_MIN_LENGTH} characters.`;
  }
  if (raw.length > USERNAME_MAX_LENGTH) {
    return `Username must be ${USERNAME_MAX_LENGTH} characters or fewer.`;
  }
  if (/\s/.test(raw)) {
    return 'Spaces are not allowed.';
  }
  if (!/^[a-zA-Z0-9]+$/.test(raw)) {
    return 'Use letters and numbers only — no symbols or spaces.';
  }
  return null;
}

export const MPESA_PHONE_REGEX = /^254[17][0-9]{8}$/;

export function normalizeKenyanMsisdn(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, '');
  if (MPESA_PHONE_REGEX.test(digits)) return digits;
  if (/^0[17][0-9]{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17][0-9]{8}$/.test(digits)) return `254${digits}`;
  return null;
}

export function isValidMpesaPhone(raw?: string | null): boolean {
  if (!raw) return false;
  return Boolean(normalizeKenyanMsisdn(raw));
}

export function getMpesaPhoneError(raw: string): string | null {
  if (!raw.trim()) return 'Enter your M-Pesa phone number.';
  if (!normalizeKenyanMsisdn(raw)) {
    return 'Enter a valid Kenyan M-Pesa number (e.g. 0712 345 678 or 0112 345 678).';
  }
  return null;
}

export function formatMpesaDisplay(msisdn?: string | null): string {
  const norm = msisdn ? normalizeKenyanMsisdn(msisdn) : null;
  if (!norm) return '';
  return `0${norm.slice(3, 6)} ${norm.slice(6, 9)} ${norm.slice(9, 12)}`;
}
