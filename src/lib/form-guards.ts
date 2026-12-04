import type React from 'react';

/**
 * Prevents accidental form submission when the user presses Enter inside an <input>
 * or <select> element inside Settings / Admin forms. Users must click the explicit
 * Save button to persist changes. Allows newlines in <textarea> and explicit button Enter.
 */
export function preventEnterFormSubmit(e: React.KeyboardEvent<HTMLFormElement>): void {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement | null;
  if (!target) return;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'SELECT') {
    const inputType = (target as HTMLInputElement).type?.toLowerCase();
    if (inputType !== 'submit' && inputType !== 'button') {
      e.preventDefault();
    }
  }
}

/**
 * Strips any character outside Western/Arabic digits and decimal separators.
 * Single shared input sanitizer for numeric Settings & Storefront CMS fields.
 */
export function sanitizeDecimalInput(raw: string): string {
  return String(raw || '').replace(/[^0-9٠-٩.,٫]/g, '');
}

/**
 * Parses a Western/Arabic-Indic decimal string into a finite non-negative number.
 * Single shared parser for Settings & Storefront CMS forms (replaces duplicated local copies).
 */
export function parseNonNegNum(
  raw: string,
  fallback: number,
  options?: number | { max?: number; emptyAsZero?: boolean }
): number {
  const max = typeof options === 'number' ? options : options?.max;
  const emptyAsZero = typeof options === 'object' ? Boolean(options.emptyAsZero) : false;
  const normalized = String(raw || '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.');
  if (!normalized) return emptyAsZero ? 0 : fallback;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return typeof max === 'number' ? Math.min(max, n) : n;
}
