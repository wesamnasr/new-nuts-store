import { Product } from '@/types/store';

export interface KiloEditDraft {
  pricePerKg: string;
  costPerKg: string;
}

export function getSavedKiloValues(prod: Product): {
  pricePerKg: number;
  costPerKg: number;
} {
  const pricePerKg =
    prod.pricePerKg ??
    prod.weights.find((w) => w.grams === 1000)?.price ??
    400;
  const costPerKg = prod.costPerKg ?? Math.round(pricePerKg * 0.68);
  return { pricePerKg, costPerKg };
}

export function parseNumericDraft(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function updateKiloDraftsMap(
  prev: Record<string, KiloEditDraft>,
  prod: Product,
  field: 'pricePerKg' | 'costPerKg',
  rawValue: string
): Record<string, KiloEditDraft> {
  const saved = getSavedKiloValues(prod);
  const existing = prev[prod.id];
  const nextDraft: KiloEditDraft = {
    pricePerKg:
      field === 'pricePerKg'
        ? rawValue
        : existing?.pricePerKg ?? String(saved.pricePerKg),
    costPerKg:
      field === 'costPerKg'
        ? rawValue
        : existing?.costPerKg ?? String(saved.costPerKg),
  };

  const parsedPrice = parseNumericDraft(nextDraft.pricePerKg);
  const parsedCost = parseNumericDraft(nextDraft.costPerKg);

  if (
    parsedPrice !== null &&
    parsedCost !== null &&
    parsedPrice === saved.pricePerKg &&
    parsedCost === saved.costPerKg
  ) {
    const rest = { ...prev };
    delete rest[prod.id];
    return rest;
  }

  return { ...prev, [prod.id]: nextDraft };
}

export function resolveKiloRowState(prod: Product, draft?: KiloEditDraft) {
  const saved = getSavedKiloValues(prod);
  const priceInput = draft ? draft.pricePerKg : String(saved.pricePerKg);
  const costInput = draft ? draft.costPerKg : String(saved.costPerKg);

  const parsedPrice = parseNumericDraft(priceInput);
  const parsedCost = parseNumericDraft(costInput);

  const isPriceValid = parsedPrice !== null && parsedPrice > 0;
  const isCostValid = parsedCost !== null && parsedCost >= 0;

  const isDirty =
    Boolean(draft) &&
    ((parsedPrice !== null && parsedPrice !== saved.pricePerKg) ||
      (parsedCost !== null && parsedCost !== saved.costPerKg));

  const canUpdate = isDirty && isPriceValid && isCostValid;
  const previewPrice =
    isPriceValid && parsedPrice !== null ? parsedPrice : saved.pricePerKg;

  return {
    savedPricePerKg: saved.pricePerKg,
    savedCostPerKg: saved.costPerKg,
    priceInput,
    costInput,
    parsedPrice,
    parsedCost,
    isPriceValid,
    isCostValid,
    isDirty,
    canUpdate,
    previewPrice,
  };
}
