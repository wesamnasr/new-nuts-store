import type {
  CartItem,
  Order,
  OrderStatus,
  PaymentMethod,
  PosOrderType,
  PosPaymentSplit,
  Product,
} from '@/types/store';
import {
  downloadExcelWorkbook,
  type ExcelCellInput,
  type ExcelSheetSpec,
} from '@/lib/excel-export';
import { parseMultiSheetSpreadsheetBuffer } from '@/lib/excel-reader';
import { normalizeBarcodeScanInput, productHasBarcode } from '@/lib/pricing';
import { resolveDefaultProductBarcode } from '@/lib/barcode-label-config';

export const SALES_HEADERS_SHEET_COLUMNS = [
  'رقم الفاتورة',
  'التاريخ (ISO)',
  'التاريخ المقروء',
  'القناة',
  'نوع الطلب',
  'الحالة',
  'اسم العميل',
  'رقم الهاتف',
  'المحافظة',
  'العنوان',
  'طريقة الدفع',
  'تفاصيل الدفع المشترك',
  'الإجمالي الفرعي',
  'الخصم',
  'كود الكوبون',
  'الشحن',
  'الضريبة',
  'الصافي النهائي',
  'إجمالي التكلفة',
  'صافي الربح',
  'رصيد VIP مستخدم',
  'كاش باك VIP مكتسب',
  'الموظف أو الكاشير',
  'معرف الوردية',
  'ملاحظات',
] as const;

export const SALES_ITEMS_SHEET_COLUMNS = [
  'رقم الفاتورة',
  'معرف الصنف',
  'الباركود',
  'اسم الصنف',
  'الوزن أو الوحدة',
  'الوزن بالجرام',
  'التحميص أو التحضير',
  'الكمية',
  'سعر الوحدة',
  'إجمالي السطر',
  'تكلفة السطر',
  'بيانات إضافية JSON',
] as const;

const PAYMENT_AR_TO_CODE: Record<string, PaymentMethod> = {
  cod: 'cod',
  cash: 'cod',
  'نقدي': 'cod',
  'كاش': 'cod',
  'دفع عند الاستلام': 'cod',
  card: 'card',
  'فيزا': 'card',
  'بطاقة بنكية': 'card',
  vodafone_cash: 'vodafone_cash',
  'فودافون كاش': 'vodafone_cash',
  instapay: 'instapay',
  'إنستاباي': 'instapay',
  'انستاباي': 'instapay',
  vip_wallet: 'vip_wallet',
  'محفظة vip': 'vip_wallet',
  credit: 'credit',
  'آجل': 'credit',
  split: 'split',
  'دفع مشترك': 'split',
};

const STATUS_AR_TO_CODE: Record<string, OrderStatus> = {
  pending: 'pending',
  'قيد المراجعة': 'pending',
  'جديد': 'pending',
  confirmed: 'confirmed',
  'مؤكد': 'confirmed',
  roasting_packing: 'roasting_packing',
  preparing: 'roasting_packing',
  'قيد التجهيز': 'roasting_packing',
  shipped: 'shipped',
  'خرج للتوصيل': 'shipped',
  delivered: 'delivered',
  'تم التسليم': 'delivered',
  'مكتمل': 'delivered',
  delivery_failed: 'delivery_failed',
  'فشل التسليم': 'delivery_failed',
  cancelled: 'cancelled',
  'ملغي': 'cancelled',
};

export function buildSalesInvoicesBackupSheets(
  orders: Order[],
  products: Product[] = []
): ExcelSheetSpec[] {
  const prodMap = new Map(products.map((p) => [p.id, p]));

  const headerRows: ExcelCellInput[][] = [
    [...SALES_HEADERS_SHEET_COLUMNS],
    ...(orders || []).map((o) => {
      const channel =
        o.orderSource === 'pos' || o.orderNumber?.startsWith('POS-') ? 'pos' : 'online';
      const splitsJson =
        Array.isArray(o.paymentSplits) && o.paymentSplits.length > 0
          ? JSON.stringify(o.paymentSplits)
          : '';
      return [
        o.orderNumber,
        o.createdAt || new Date().toISOString(),
        o.createdAt ? new Date(o.createdAt).toLocaleString('ar-EG') : '',
        channel,
        o.posOrderType || (channel === 'pos' ? 'counter_takeaway' : 'online'),
        o.status || 'delivered',
        o.customerName || 'عميل الفرع',
        o.customerPhone || '',
        o.governorate || 'المنيا',
        o.address || 'الفرع الرئيسي',
        o.paymentMethod || 'cod',
        splitsJson,
        Number(o.subtotal) || 0,
        Number(o.discountAmount) || 0,
        o.couponCode || '',
        Number(o.shippingCost) || 0,
        Number(o.taxAmount) || 0,
        Number(o.total) || 0,
        Number(o.rawCostTotal) || 0,
        Number(o.netProfitEgp) || 0,
        Number(o.vipRedeemedAmount ?? o.vipWalletRedeemed) || 0,
        Number(o.vipCashbackEarned) || 0,
        o.cashierName || o.createdByDisplayName || o.cashierId || o.createdByUsername || '',
        o.shiftId || '',
        o.notes || '',
      ];
    }),
  ];

  const itemRows: ExcelCellInput[][] = [[...SALES_ITEMS_SHEET_COLUMNS]];
  for (const o of orders || []) {
    for (const it of o.items || []) {
      const matched = prodMap.get(it.productId);
      const bc =
        it.barcodeLabel || (matched ? resolveDefaultProductBarcode(matched).barcode : '');
      const extraMeta: Record<string, unknown> = {};
      if (it.isPartitionedBox && it.partitionedSlots) {
        extraMeta.isPartitionedBox = true;
        extraMeta.partitionedBoxSize = it.partitionedBoxSize;
        extraMeta.partitionedSlots = it.partitionedSlots;
      }
      if (it.isCustomMix && it.customBreakdown) {
        extraMeta.isCustomMix = true;
        extraMeta.boxCapacityGrams = it.boxCapacityGrams;
        extraMeta.customBreakdown = it.customBreakdown;
      }
      if (it.isCoffeeBlend && it.coffeeBlendSpec) {
        extraMeta.isCoffeeBlend = true;
        extraMeta.coffeeBlendSpec = it.coffeeBlendSpec;
      }
      if (it.selectedAddons?.length) extraMeta.selectedAddons = it.selectedAddons;
      if (it.workerNotes) extraMeta.workerNotes = it.workerNotes;

      const qty = Number(it.quantity) || 1;
      const unitPrice = Number(it.unitPrice) || 0;
      itemRows.push([
        o.orderNumber,
        it.productId || '',
        bc,
        it.productName || matched?.name || '',
        it.weightLabel || '',
        Number(it.customWeightGrams) || 0,
        String(it.roastOption || ''),
        qty,
        unitPrice,
        Math.round(qty * unitPrice * 100) / 100,
        Number(it.rawCostEgp ?? it.unitCostSnapshot) || 0,
        Object.keys(extraMeta).length > 0 ? JSON.stringify(extraMeta) : '',
      ]);
    }
  }

  return [
    { name: 'فواتير المبيعات', rows: headerRows, textColumnIndices: [0, 1, 7, 11, 14, 23] },
    { name: 'أصناف الفواتير', rows: itemRows, textColumnIndices: [0, 1, 2, 11] },
  ];
}

export function downloadSalesInvoicesBackupWorkbook(
  orders: Order[],
  products: Product[] = [],
  filename?: string
): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadExcelWorkbook(
    buildSalesInvoicesBackupSheets(orders, products),
    filename || `hafsa-sales-invoices-backup-${dateStr}.xlsx`
  );
}

function findCol(headers: string[], candidates: string[], fallback = -1): number {
  const norm = headers.map((h) => String(h || '').trim().toLowerCase());
  for (const c of candidates) {
    const idx = norm.findIndex((h) => h === c.toLowerCase());
    if (idx !== -1) return idx;
  }
  for (const c of candidates) {
    const idx = norm.findIndex((h) => h.includes(c.toLowerCase()));
    if (idx !== -1) return idx;
  }
  return fallback;
}

function toNum(raw: unknown, fallback = 0): number {
  const clean = normalizeBarcodeScanInput(String(raw ?? ''))
    .replace(/,/g, '')
    .trim();
  if (!clean) return fallback;
  const n = Number(clean);
  return Number.isFinite(n) ? n : fallback;
}

function parseLegacyItemsText(rawText: string, totalFallback: number, existingProducts: Product[]): CartItem[] {
  const text = String(rawText || '').trim();
  if (!text) {
    return [
      {
        cartItemId: 'imp-legacy-1',
        productId: 'imported-item',
        productName: 'مبيعات مستوردة من أرشيف إكسيل',
        productImage: '',
        weightId: 'u-1',
        weightLabel: 'فاتورة',
        roastOption: '',
        unitPrice: totalFallback,
        quantity: 1,
      },
    ];
  }
  const parts = text.split(/\s*\|\s*|\r?\n/).filter(Boolean);
  return parts.map((part, idx) => {
    const qtyMatch = /[×xX*]\s*(\d+(?:\.\d+)?)\s*$/.exec(part);
    const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1;
    const baseName = part.replace(/[×xX*]\s*\d+(?:\.\d+)?\s*$/, '').replace(/\([^)]*\)\s*$/, '').trim();
    const matched = existingProducts.find((p) => p.name.trim() === baseName);
    const approxPrice =
      parts.length === 1 ? Math.round((totalFallback / qty) * 100) / 100 : matched?.unitPrice ?? matched?.pricePerKg ?? 0;
    return {
      cartItemId: `imp-leg-${idx}`,
      productId: matched?.id || `imported-${idx}`,
      productName: baseName || part,
      productImage: matched?.image || '',
      weightId: 'w-imp',
      weightLabel: 'مستورد',
      roastOption: '',
      unitPrice: approxPrice,
      quantity: qty,
    };
  });
}

export async function parseSalesInvoicesBackupBuffer(
  buffer: ArrayBuffer | Uint8Array | string,
  existingProducts: Product[] = []
): Promise<{ orders: Order[]; warnings: string[] }> {
  const decoded = await parseMultiSheetSpreadsheetBuffer(buffer);
  const warnings: string[] = [];
  if (!decoded.sheets.length) {
    return { orders: [], warnings: ['الملف فارغ ولا يحتوي على أوراق بيانات'] };
  }

  const headerSheet =
    decoded.sheets.find((s) => s.name.includes('فواتير') || s.name.includes('الطلبات')) ||
    decoded.sheets[0];
  const itemsSheet = decoded.sheets.find(
    (s) => s !== headerSheet && s.name.includes('أصناف')
  );

  if (!headerSheet || headerSheet.rows.length < 2) {
    return { orders: [], warnings: ['لا توجد فواتير مبيعات صالحة داخل الملف المرفوع'] };
  }

  const itemsByOrderNum = new Map<string, CartItem[]>();
  if (itemsSheet && itemsSheet.rows.length >= 2) {
    const ic = itemsSheet.rows[0];
    const cOrd = findCol(ic, ['رقم الفاتورة', 'رقم الطلب', 'order_number'], 0);
    const cPid = findCol(ic, ['معرف الصنف', 'product_id'], 1);
    const cBc = findCol(ic, ['الباركود', 'barcode'], 2);
    const cName = findCol(ic, ['اسم الصنف', 'الصنف', 'product_name'], 3);
    const cWLabel = findCol(ic, ['الوزن أو الوحدة', 'الوزن', 'الوحدة', 'weight'], 4);
    const cGrams = findCol(ic, ['الوزن بالجرام', 'grams'], -1);
    const cRoast = findCol(ic, ['التحميص أو التحضير', 'التحميص', 'roast'], -1);
    const cQty = findCol(ic, ['الكمية', 'quantity', 'qty'], 7);
    const cPrice = findCol(ic, ['سعر الوحدة', 'السعر', 'unit_price'], 8);
    const cCost = findCol(ic, ['تكلفة السطر', 'التكلفة', 'cost'], -1);
    const cMeta = findCol(ic, ['بيانات إضافية', 'json', 'meta'], -1);

    for (let r = 1; r < itemsSheet.rows.length; r++) {
      const row = itemsSheet.rows[r];
      const ordNum = String(row[cOrd] || '').trim();
      if (!ordNum) continue;
      const rawPid = cPid >= 0 ? String(row[cPid] || '').trim() : '';
      const rawBc = cBc >= 0 ? normalizeBarcodeScanInput(String(row[cBc] || '')).trim() : '';
      const rawName = cName >= 0 ? String(row[cName] || '').trim() : '';

      const matched =
        (rawPid ? existingProducts.find((p) => p.id === rawPid) : undefined) ||
        (rawBc ? existingProducts.find((p) => productHasBarcode(p, rawBc)) : undefined) ||
        (rawName ? existingProducts.find((p) => p.name.trim() === rawName) : undefined);

      let extraMeta: Record<string, any> = {};
      if (cMeta >= 0 && String(row[cMeta] || '').trim().startsWith('{')) {
        try {
          extraMeta = JSON.parse(String(row[cMeta]));
        } catch {}
      }

      const qty = Math.max(0.001, toNum(row[cQty], 1));
      const unitPrice = Math.max(0, toNum(row[cPrice], 0));
      const grams = cGrams >= 0 ? Math.max(0, toNum(row[cGrams], 0)) : 0;
      const costVal = cCost >= 0 ? Math.max(0, toNum(row[cCost], 0)) : undefined;

      const cartItem: CartItem = {
        cartItemId: `${matched?.id || rawPid || 'item'}-${r}`,
        productId: matched?.id || rawPid || `imported-${r}`,
        productName: rawName || matched?.name || 'صنف مباع',
        productImage: matched?.image || '',
        weightId: grams > 0 ? `w-${grams}` : 'u-1',
        weightLabel: (cWLabel >= 0 ? String(row[cWLabel] || '').trim() : '') || 'قطعة',
        roastOption: cRoast >= 0 ? String(row[cRoast] || '').trim() : '',
        unitPrice,
        quantity: qty,
        ...(grams > 0 ? { customWeightGrams: grams } : {}),
        ...(rawBc ? { barcodeLabel: rawBc } : {}),
        ...(costVal !== undefined && costVal > 0 ? { rawCostEgp: costVal } : {}),
        ...extraMeta,
      };
      const list = itemsByOrderNum.get(ordNum) || [];
      list.push(cartItem);
      itemsByOrderNum.set(ordNum, list);
    }
  }

  const hc = headerSheet.rows[0];
  const cNum = findCol(hc, ['رقم الفاتورة', 'رقم الطلب', 'order_number'], 0);
  const cIso = findCol(hc, ['التاريخ (iso)', 'تاريخ الطلب', 'التاريخ والوقت', 'التاريخ', 'created_at'], 1);
  const cChannel = findCol(hc, ['القناة', 'المصدر', 'order_source'], -1);
  const cOrderType = findCol(hc, ['نوع الطلب', 'نوع الفاتورة', 'pos_order_type'], -1);
  const cStatus = findCol(hc, ['الحالة', 'حالة الطلب', 'status'], -1);
  const cCustName = findCol(hc, ['اسم العميل', 'العميل', 'customer_name'], -1);
  const cCustPhone = findCol(hc, ['رقم الهاتف', 'الهاتف', 'الموبايل', 'customer_phone'], -1);
  const cGov = findCol(hc, ['المحافظة', 'governorate'], -1);
  const cAddr = findCol(hc, ['العنوان', 'العنوان التفصيلي', 'address'], -1);
  const cPay = findCol(hc, ['طريقة الدفع', 'الدفع', 'payment_method'], -1);
  const cSplits = findCol(hc, ['تفاصيل الدفع المشترك', 'payment_splits'], -1);
  const cSubtotal = findCol(hc, ['الإجمالي الفرعي', 'قيمة المنتجات', 'subtotal'], -1);
  const cDisc = findCol(hc, ['الخصم', 'قيمة الخصم', 'discount'], -1);
  const cCoupon = findCol(hc, ['كود الكوبون', 'الكوبون', 'coupon'], -1);
  const cShip = findCol(hc, ['الشحن', 'مصاريف الشحن', 'shipping'], -1);
  const cTax = findCol(hc, ['الضريبة', 'tax'], -1);
  const cTotal = findCol(hc, ['الصافي النهائي', 'الإجمالي النهائي', 'الصافي', 'الإجمالي', 'total'], -1);
  const cCostTotal = findCol(hc, ['إجمالي التكلفة', 'التكلفة', 'raw_cost'], -1);
  const cProfit = findCol(hc, ['صافي الربح', 'الربح', 'net_profit'], -1);
  const cVipRedeem = findCol(hc, ['رصيد vip مستخدم', 'vip_redeemed'], -1);
  const cVipEarn = findCol(hc, ['كاش باك vip مكتسب', 'vip_cashback'], -1);
  const cActor = findCol(hc, ['الموظف أو الكاشير', 'الموظف', 'الكاشير', 'cashier'], -1);
  const cShift = findCol(hc, ['معرف الوردية', 'رقم الوردية', 'shift_id'], -1);
  const cNotes = findCol(hc, ['ملاحظات', 'notes'], -1);
  const cLegacyItems = findCol(hc, ['الأصناف والكميات', 'الأصناف'], -1);

  const orders: Order[] = [];
  for (let r = 1; r < headerSheet.rows.length; r++) {
    const row = headerSheet.rows[r];
    const ordNum = String(row[cNum] || '').trim();
    if (!ordNum) continue;

    const rawDate = cIso >= 0 ? String(row[cIso] || '').trim() : '';
    const createdAt =
      rawDate && !Number.isNaN(Date.parse(rawDate))
        ? new Date(rawDate).toISOString()
        : new Date().toISOString();

    const rawChan = cChannel >= 0 ? String(row[cChannel] || '').trim().toLowerCase() : '';
    const isPos =
      rawChan === 'pos' ||
      rawChan.includes('كاشير') ||
      ordNum.toUpperCase().startsWith('POS-') ||
      ordNum.toUpperCase().startsWith('HFS-');

    const rawSt = cStatus >= 0 ? String(row[cStatus] || '').trim().toLowerCase() : '';
    const status: OrderStatus =
      STATUS_AR_TO_CODE[rawSt] || (isPos ? 'delivered' : 'pending');

    const rawPm = cPay >= 0 ? String(row[cPay] || '').trim().toLowerCase() : 'cod';
    const paymentMethod: PaymentMethod = PAYMENT_AR_TO_CODE[rawPm] || 'cod';

    let paymentSplits: PosPaymentSplit[] | undefined;
    if (cSplits >= 0 && String(row[cSplits] || '').trim().startsWith('[')) {
      try {
        paymentSplits = JSON.parse(String(row[cSplits]));
      } catch {}
    }

    const total = Math.max(0, toNum(cTotal >= 0 ? row[cTotal] : 0, 0));
    const sheetItems = itemsByOrderNum.get(ordNum);
    const items =
      sheetItems && sheetItems.length > 0
        ? sheetItems
        : parseLegacyItemsText(cLegacyItems >= 0 ? String(row[cLegacyItems] || '') : '', total, existingProducts);

    const computedSub = Math.round(items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) * 100) / 100;
    const subtotal = cSubtotal >= 0 ? toNum(row[cSubtotal], computedSub || total) : computedSub || total;
    const discountAmount = cDisc >= 0 ? Math.max(0, toNum(row[cDisc], 0)) : 0;
    const shippingCost = cShip >= 0 ? Math.max(0, toNum(row[cShip], 0)) : 0;
    const taxAmount = cTax >= 0 ? Math.max(0, toNum(row[cTax], 0)) : 0;
    const rawCostTotal = cCostTotal >= 0 ? Math.max(0, toNum(row[cCostTotal], 0)) : undefined;
    const netProfitEgp =
      cProfit >= 0 && String(row[cProfit] || '').trim() !== ''
        ? toNum(row[cProfit], 0)
        : rawCostTotal !== undefined
          ? Math.round((total - shippingCost - taxAmount - rawCostTotal) * 100) / 100
          : undefined;

    const actorName = cActor >= 0 ? String(row[cActor] || '').trim() : '';
    const rawOrderType = cOrderType >= 0 ? String(row[cOrderType] || '').trim() : '';
    const validPosTypes = ['counter_takeaway', 'glass_bar_dine_in', 'phone_delivery', 'whatsapp_online'];
    const posOrderType: PosOrderType | undefined = isPos
      ? ((validPosTypes.includes(rawOrderType) ? rawOrderType : 'counter_takeaway') as PosOrderType)
      : undefined;

    orders.push({
      id: `ord-imp-${ordNum.replace(/[^A-Za-z0-9_-]/g, '') || r}`,
      orderNumber: ordNum,
      orderSource: isPos ? 'pos' : 'online',
      ...(posOrderType ? { posOrderType } : {}),
      customerName: (cCustName >= 0 ? String(row[cCustName] || '').trim() : '') || 'عميل المحمصة',
      customerPhone: (cCustPhone >= 0 ? normalizeBarcodeScanInput(String(row[cCustPhone] || '')).trim() : '') || '01000000000',
      governorate: (cGov >= 0 ? String(row[cGov] || '').trim() : '') || 'المنيا',
      address: (cAddr >= 0 ? String(row[cAddr] || '').trim() : '') || 'الفرع الرئيسي',
      items,
      subtotal,
      shippingCost,
      discountAmount,
      ...(cCoupon >= 0 && String(row[cCoupon] || '').trim() ? { couponCode: String(row[cCoupon]).trim() } : {}),
      ...(taxAmount > 0 ? { taxAmount } : {}),
      total: total > 0 ? total : Math.max(0, Math.round((subtotal - discountAmount + shippingCost + taxAmount) * 100) / 100),
      ...(rawCostTotal !== undefined ? { rawCostTotal } : {}),
      ...(netProfitEgp !== undefined ? { netProfitEgp } : {}),
      ...(cVipRedeem >= 0 && toNum(row[cVipRedeem], 0) > 0 ? { vipRedeemedAmount: toNum(row[cVipRedeem], 0) } : {}),
      ...(cVipEarn >= 0 && toNum(row[cVipEarn], 0) > 0 ? { vipCashbackEarned: toNum(row[cVipEarn], 0) } : {}),
      paymentMethod,
      ...(paymentSplits ? { paymentSplits } : {}),
      ...(actorName ? { cashierName: actorName, createdByDisplayName: actorName } : {}),
      ...(cShift >= 0 && String(row[cShift] || '').trim() ? { shiftId: String(row[cShift]).trim() } : {}),
      ...(cNotes >= 0 && String(row[cNotes] || '').trim() ? { notes: String(row[cNotes]).trim() } : {}),
      status,
      createdAt,
    });
  }

  return { orders, warnings };
}
