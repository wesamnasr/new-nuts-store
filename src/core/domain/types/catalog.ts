export type RoastOption =
  | 'محمص مملح'
  | 'محمص بدون ملح'
  | 'نيء طبيعي'
  | 'مدخن بالتوابل'
  | 'مدخن بالجبنة'
  | 'تشكيلة فاخرة'
  | 'تحميص وسط سادة'
  | 'تحميص وسط محوج'
  | 'تحميص غامق محوج'
  | 'تحميص فاتح أشقر'
  | 'طازج طبيعي 100%'
  | string;

export type WeightGrams = 125 | 250 | 500 | 1000 | 2000 | number;

export type PartitionedBoxSize = 'roqan_4' | 'family_6' | 'vip_6';
export type PartitionedBoxTierId = PartitionedBoxSize;

export type CoffeeBlendRoastLevel = 'light' | 'medium' | 'dark' | string;
export type CoffeeBlendSpicingOption = 'plain' | 'cardamom' | 'royal_mix' | 'extra_cardamom' | string;
export type CoffeeGrindSize = 'turkish_fine' | 'espresso_medium' | 'french_coarse' | 'whole_bean' | string;

export type CoffeeRoastLevel =
  | 'فاتح (أشقر)'
  | 'وسط (مضبوط)'
  | 'وسط (المزاج المضبوط)'
  | 'وسط غامق'
  | 'غامق (إسبريسو)'
  | 'غامق (عشاق القهوة الثقيلة)'
  | string;

export type CoffeeSpicingOption =
  | 'سادة بدون تحويجة'
  | 'سادة صافي'
  | 'محوج خفيف بالحبهان'
  | 'محوج مخصوص بالحبهان والمستكة'
  | 'محوج مخصوص بحبهان وزر ورد'
  | 'تحويجة حفصة الملكية بالزعفران والمستكة'
  | 'محوج ملكي إضافي (حبهان + مستكة + جوزة الطيب + زر ورد)'
  | string;

export type CoffeeGrindType =
  | 'ماكينة تركي ناعم'
  | 'مطحون تركي ناعم (للركوة والكنكة)'
  | 'إسبريسو وموكا بوت'
  | 'طحنة إسبريسو وماكينات منزلي'
  | 'فرنساوي وخشن'
  | 'طحنة فرنساوي وبالحليب'
  | 'حبوب صحيحة (بدون طحن)'
  | 'حصى بدون طحن (حبوب كاملة)'
  | string;

export type ProductSellingMode = 'weight' | 'unit';

export interface WeightVariant {
  id: string;
  label: string;          // e.g., "ثمن 125 جم", "ربع 250 جم", or "قطعة واحدة", "عبوة 3 قطع"
  weightGrams: number;    // 125 | 250 | 500 | 1000 | 2000 (for unit mode: unitsCount * 1000)
  grams?: number;         // Alias for weightGrams
  unitsCount?: number;    // For unit-based selling mode (e.g., 1, 3, 6, 12)
  price: number;          // Selling price
  originalPrice?: number; // Optional crossed-out price
  barcode?: string;       // Optional dedicated barcode for this specific weight/pack variant
}

export interface ProductReview {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
  verified: boolean;
}

export interface NutritionalInfo {
  servingSize: string;
  calories: number;
  protein: number;
  fats: number;
  carbohydrates: number;
  fiber: number;
  healthBenefits: string[];
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  categoryId: string;
  subCategoryName?: string; // One of the 23 approved Excel sub-categories
  subCategory?: string;     // Alias for subCategoryName
  description: string;
  image: string;
  gallery?: string[];
  videoUrl?: string;            // Direct MP4/WebM or YouTube/Shorts/Facebook reel URL
  videoPoster?: string;         // Optional thumbnail poster for video slide
  adHeadline?: string;          // Optional sensory ad headline override
  adHighlights?: string[];      // Optional 3 short scannable bullet points
  proofImages?: string[];       // Optional customer WhatsApp screenshot / unboxing proof images
  comparisonPoints?: Array<{
    feature: string;
    hafsa: string;
    others: string;
  }>;
  adFaqs?: Array<{
    question: string;
    answer: string;
  }>;
  badge?: string;            // e.g. "الأكثر مبيعاً", "محمص اليوم", "عرض خاص", "فاخر"
  origin: string;            // e.g. "تركي فاخر", "أمريكي جامبو", "محلي طازج"
  nutritionalHighlight: string;
  caloriesPer100g: number;
  proteinPer100g: string;
  roastOptions: RoastOption[];
  weights: WeightVariant[];
  sellingMode?: ProductSellingMode; // 'weight' (default) | 'unit' (sold by piece/pack)
  allowPieceSale?: boolean;  // Allows a weight product to ALSO be sold by individual piece
  piecesPerKg?: number;      // Number of pieces in 1 Kg (computes piece price = pricePerKg / piecesPerKg)
  piecePriceOverride?: number; // Optional manual piece price override; when omitted, auto-computed from pricePerKg / piecesPerKg
  unitLabel?: string;        // e.g. "قطعة", "عبوة", "علبة", "زجاجة"
  unitPrice?: number;        // Selling price per unit when sellingMode === 'unit'
  unitCost?: number;         // Raw cost per unit when sellingMode === 'unit'
  pricePerKg?: number;       // Base Kilo selling price (or unit price mirror)
  costPerKg?: number;        // Wholesale cost per Kg (or unit cost mirror for WAC & margin protection)
  packagingCost?: number;    // Packaging cost per unit
  stockKg?: number;          // Current available inventory (in Kg for weight mode, or Units for unit mode)
  warehouseStocks?: Record<string, number>; // Multi-warehouse stock split: { [warehouseId]: qtyKgOrUnits }
  showOnline?: boolean;      // Controls visibility on storefront (/) and online checkout
  showInPos?: boolean;       // Controls visibility in POS cashier terminal (/pos)
  barcode?: string;          // Primary electronic barcode / EAN-13 / SKU / scale PLU code
  additionalBarcodes?: string[]; // Additional barcodes for the same product (multiple suppliers/batches/EANs)
  lastRestockedAt?: string;  // ISO date of latest supply restock (for 10-day freshness traffic light)
  lastPurchaseCostPerKg?: number; // Previous supply purchase cost (for >5% price hike alert)
  pluCode?: number;          // Optional numeric PLU code for 20/21/22 scale tickets
  isSuperVipItem?: boolean;  // Super VIP nuts indicator for partitioned box margin safety
  inStock: boolean;
  featured: boolean;
  rating: number;
  reviewsCount: number;
  reviews?: ProductReview[];
  nutritionalInfo?: NutritionalInfo;
  taxExempt?: boolean;        // Exempt from 14% VAT when store tax mode is enabled
  etaItemCode?: string;       // Egyptian Tax Authority (EGS / GS1) item code
  /** Explicit packaging/cup custody binding (replaces fragile Arabic name keyword guessing) */
  packagingCustodyKey?: 'turkish_cup' | 'espresso_cold_cup' | 'snacks_cup' | 'gift_box' | 'none';
  /** ISO timestamp of last catalog/pricing/piece-sale edit for bidirectional Cloud <-> Desktop sync */
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  image: string;
  subCategories?: string[];
  showOnline?: boolean;
  updatedAt?: string;
}

export type FulfillmentHub = 'bani_mazar' | 'cairo_october';

export interface ShippingRate {
  id: string;
  governorate: string;
  price: number;
  estimatedDays: string;
  zoneType?: 'bandar' | 'village' | 'pickup' | 'governorate';
  fulfillmentHub?: FulfillmentHub;
  minOrderAmount?: number;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  value: number;       // e.g. 10 for 10% or 50 for 50 EGP
  minOrderAmount: number;
  expiresAt?: string;
  maxUses?: number;
  usedCount?: number;
  active: boolean;
  description: string;
}

export interface CustomMixItem {
  productId: string;
  productName: string;
  productImage?: string;
  roastOption: RoastOption | string;
  percentage: number;       // e.g. 50 for 50%
  weightGrams: number;      // e.g. 500
  priceContribution: number;// e.g. 410 EGP
  slotNumber?: number;      // 1..4 or 1..6 for partitioned boxes
  slotTitle?: string;       // e.g. "الخانة 1: مقرمشات وكريك"
}

export interface BoxSlotSelection {
  slotIndex?: number;
  slotNumber?: number;
  slotTitle?: string;
  categoryLabel?: string;
  productId: string;
  productName: string;
  productImage: string;
  roastOption: RoastOption | string;
  slotGrams?: number;
  weightGrams?: number;
  pricePerKg?: number;
  costPerKg?: number;
  isSuperVipItem?: boolean;
  costContribution?: number;
  priceContribution?: number;
}

export interface CustomCoffeeBlendSpec {
  beanOrigin?: string;
  brazilianPercent?: number;
  indianPercent?: number;
  colombianPercent?: number;
  habashiPercent?: number;
  roastLevel: CoffeeRoastLevel;
  spicing: CoffeeSpicingOption;
  grindType: CoffeeGrindType;
  weightGrams: WeightGrams;
  weightLabel?: string;
  baristaLabel: string;   // Printable barista spec sticker text
  customBlendName?: string;
  notes?: string;
  components?: Array<{ productId: string; productName: string; grams: number }>;
  extraSpicingPerKg?: number;
}

export interface ReviewSubmissionPayload {
  productId: string;
  customerName: string;
  rating: number;
  comment: string;
}

export interface ReviewSubmissionResponse {
  success: boolean;
  review?: ProductReview;
  rating?: number;
  reviewsCount?: number;
  error?: string;
}

export interface CustomMixPortion {
  product: Product;
  percentage: number;
  roastOption: RoastOption;
}
