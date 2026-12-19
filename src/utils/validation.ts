export const USER_ID_REGEX = /^[a-zA-Z0-9._-]{3,24}$/;
export const PIN_REGEX = /^\d{4}$/;
export const PIN_LENGTH = 4;

export function normalizeUserId(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUserId(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 3) {
    return 'User ID must be at least 3 characters.';
  }
  if (!USER_ID_REGEX.test(trimmed)) {
    return 'Use 3–24 letters, numbers, dots, underscores, or hyphens.';
  }
  return null;
}

export function validatePin(pin: string): string | null {
  if (!PIN_REGEX.test(pin)) {
    return 'Enter a 4-digit numeric PIN.';
  }
  return null;
}
