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
