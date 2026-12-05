/**
 * Pure Supply Invoice Pricing Domain Helper (`src/core/domain/supply-pricing.ts`)
 * Zero UI or HTTP dependencies. Computes invoice-level discount, VAT, net payable,
 * and landed cost multiplier for paid line items.
 */

export interface SupplyInvoicePricingInput {
  subtotalAmount: number;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  taxRatePercent?: number;
}

export interface SupplyInvoicePricingSummary {
  subtotalAmount: number;
  discountType: 'amount' | 'percent';
  discountValue: number;
  discountAmount: number;
  taxableSubtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  totalAmount: number;
  /** Multiplier applied to paid unit costs so WAC reflects net landed cost after discount + VAT. */
  landedCostFactor: number;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function computeSupplyInvoiceTotals(
  input: SupplyInvoicePricingInput
): SupplyInvoicePricingSummary {
  const subtotalAmount = round2(Math.max(0, Number(input.subtotalAmount) || 0));
  const discountType: 'amount' | 'percent' =
    input.discountType === 'percent' ? 'percent' : 'amount';
  const rawDiscount = Math.max(0, Number(input.discountValue) || 0);

  let discountValue = 0;
  let discountAmount = 0;

  if (discountType === 'percent') {
    discountValue = Math.min(100, round2(rawDiscount));
    discountAmount = round2(subtotalAmount * (discountValue / 100));
  } else {
    discountAmount = Math.min(subtotalAmount, round2(rawDiscount));
    discountValue = discountAmount;
  }

  const taxableSubtotal = round2(Math.max(0, subtotalAmount - discountAmount));
  const taxRatePercent = Math.min(100, Math.max(0, round2(Number(input.taxRatePercent) || 0)));
  const taxAmount = round2(taxableSubtotal * (taxRatePercent / 100));
  const totalAmount = round2(taxableSubtotal + taxAmount);
  const landedCostFactor = subtotalAmount > 0 ? totalAmount / subtotalAmount : 1;

  return {
    subtotalAmount,
    discountType,
    discountValue,
    discountAmount,
    taxableSubtotal,
    taxRatePercent,
    taxAmount,
    totalAmount,
    landedCostFactor,
  };
}
