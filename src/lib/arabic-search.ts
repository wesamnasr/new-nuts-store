/**
 * Arabic-aware search normalization for Hafsa Roastery storefront & catalog.
 * Normalizes hamza variants (أ/إ/آ -> ا), ta marbuta (ة -> ه), alif maqsura (ى -> ي),
 * strips Arabic diacritics (tashkeel) and tatweel, and converts Eastern Arabic digits (٠-٩) to 0-9.
 */
export function normalizeArabicSearchText(input?: string | null): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesArabicQuery(
  query: string,
  ...haystackParts: Array<string | undefined | null>
): boolean {
  const normalizedQuery = normalizeArabicSearchText(query);
  if (!normalizedQuery) return true;

  const combined = normalizeArabicSearchText(haystackParts.filter(Boolean).join(' '));
  if (!combined) return false;
  if (combined.includes(normalizedQuery)) return true;

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  return tokens.length > 1 && tokens.every((token) => combined.includes(token));
}
