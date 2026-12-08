import type { Product, SupplyInvoice, SupplyInvoiceItem } from '@/types/store';
import {
  downloadExcelWorkbook,
  type ExcelCellInput,
  type ExcelSheetSpec,
} from '@/lib/excel-export';
import { parseMultiSheetSpreadsheetBuffer } from '@/lib/excel-reader';
import { isUnitProduct, normalizeBarcodeScanInput, productHasBarcode } from '@/lib/pricing';
import { resolveDefaultProductBarcode } from '@/lib/barcode-label-config';

export const SUPPLY_HEADERS_SHEET_COLUMNS = [
  'رقم الفاتورة',
  'التاريخ (ISO)',
  'التاريخ المقروء',
  'معرف المورد',
  'اسم المورد',
  'الحالة',
  'الإجمالي الفرعي',
  'قيمة الخصم',
  'نسبة الضريبة %',
  'قيمة الضريبة',
  'الإجمالي النهائي',
  'المبلغ المدفوع',
  'المتبقي للمورد',
  'حالة السداد',
  'تاريخ الاستحقاق',
  'الموظف المسجل',
  'ملاحظات',
] as const;

export const SUPPLY_ITEMS_SHEET_COLUMNS = [
  'رقم الفاتورة',
  'معرف الصنف',
  'الباركود',
  'اسم الصنف',
  'نوع البيع',
  'وحدة القياس',
  'الكمية',
  'وزن الميزان الفعلي',
  'تكلفة الوحدة أو الكيلو',
  'إجمالي السطر',
  'بونص / هدية',
] as const;

export function buildSupplyInvoicesBackupSheets(
  invoices: SupplyInvoice[],
  products: Product[] = []
): ExcelSheetSpec[] {
  const prodMap = new Map(products.map((p) => [p.id, p]));

  const headerRows: ExcelCellInput[][] = [
    [...SUPPLY_HEADERS_SHEET_COLUMNS],
    ...(invoices || []).map((inv) => {
      const subtotal =
        inv.subtotalAmount ??
        Math.round(
          (inv.items || []).reduce((s, it) => s + (Number(it.totalCost) || 0), 0) * 100
        ) / 100;
      const paid = Number(inv.paidAmount) || 0;
      const returned = Number(inv.returnedAmount) || 0;
      const total = Number(inv.totalAmount) || 0;
      const remaining =
        inv.remainingAmount ?? Math.max(0, Math.round((total - paid - returned) * 100) / 100);
      const statusLabel =
        inv.status === 'approved' ? 'معتمدة' : inv.status === 'rejected' ? 'مرفوضة' : 'معلقة';
      const payLabel =
        inv.paymentStatus === 'paid' || remaining <= 0
          ? 'مسددة بالكامل'
          : paid > 0
            ? 'سداد جزئي'
            : 'غير مسددة';

      return [
        inv.invoiceNumber,
        inv.createdAt || new Date().toISOString(),
        inv.createdAt ? new Date(inv.createdAt).toLocaleString('ar-EG') : '',
        inv.supplierId || '',
        inv.supplierName || '',
        statusLabel,
        subtotal,
        Number(inv.discountAmount) || 0,
        Number(inv.taxRatePercent) || 0,
        Number(inv.taxAmount) || 0,
        total,
        paid,
        remaining,
        payLabel,
        inv.dueDate || '',
        inv.createdByDisplayName || inv.createdByUsername || inv.reviewedBy || '',
        inv.notes || '',
      ];
    }),
  ];

  const itemRows: ExcelCellInput[][] = [[...SUPPLY_ITEMS_SHEET_COLUMNS]];
  for (const inv of invoices || []) {
    for (const it of inv.items || []) {
      const matched = prodMap.get(it.productId);
      const unitMode =
        it.sellingMode === 'unit' || (matched ? isUnitProduct(matched) : Boolean(it.unitsCount));
      const qty = unitMode
        ? Number(it.unitsCount ?? it.quantityUnits ?? it.quantityKg) || 0
        : Number(it.quantityKg ?? it.unitsCount) || 0;
      const unitCost = unitMode
        ? Number(it.unitCost ?? it.costPerKg) || 0
        : Number(it.costPerKg ?? it.unitCost) || 0;
      const bc = matched ? resolveDefaultProductBarcode(matched).barcode : '';

      itemRows.push([
        inv.invoiceNumber,
        it.productId || '',
        bc,
        it.productName || matched?.name || '',
        unitMode ? 'قطعة' : 'وزن',
        it.unitLabel || (unitMode ? matched?.unitLabel || 'قطعة' : 'كجم'),
        qty,
        it.actualScaleQty !== undefined ? it.actualScaleQty : '',
        unitCost,
        Number(it.totalCost) || Math.round(qty * unitCost * 100) / 100,
        it.isGift ? 'نعم' : 'لا',
      ]);
    }
  }

  const guideRows: ExcelCellInput[][] = [
    ['البند', 'طريقة التعديل والحقن في قاعدة البيانات'],
    ['ورقة فواتير الشراء', 'تضم بيانات رأس كل فاتورة شراء (رقم الفاتورة، المورد، التاريخ، الإجمالي، والمدفوع).'],
    ['ورقة أصناف فواتير الشراء', 'تضم السطور التفصيلية لكل فاتورة مربوطة بعمود «رقم الفاتورة» والباركود أو اسم الصنف.'],
    ['إضافة فاتورة شراء جديدة', 'أضف سطراً برقم الفاتورة الجديد في الورقة الأولى، ثم أضف أصنافها بنفس رقم الفاتورة في الورقة الثانية.'],
    ['منع التكرار الذكي', 'عند رفع الملف على النظام يتم مطابقة «رقم الفاتورة» تلقائياً لمنع تكرار الفواتير الموجودة مسبقاً.'],
  ];

  return [
    { name: 'فواتير الشراء', rows: headerRows, textColumnIndices: [0, 1, 3] },
    { name: 'أصناف فواتير الشراء', rows: itemRows, textColumnIndices: [0, 1, 2] },
    { name: 'دليل الحقن والتعديل', rows: guideRows },
  ];
}

export function downloadSupplyInvoicesBackupWorkbook(
  invoices: SupplyInvoice[],
  products: Product[] = [],
  filename?: string
): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  downloadExcelWorkbook(
    buildSupplyInvoicesBackupSheets(invoices, products),
    filename || `hafsa-purchase-invoices-${dateStr}.xlsx`
  );
}

function findColIdx(headers: string[], candidates: string[], fallback = -1): number {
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

function parseNum(raw: unknown, fallback = 0): number {
  const clean = normalizeBarcodeScanInput(String(raw ?? ''))
    .replace(/,/g, '')
    .trim();
  if (!clean) return fallback;
  const n = Number(clean);
  return Number.isFinite(n) ? n : fallback;
}

export async function parseSupplyInvoicesBackupBuffer(
  buffer: ArrayBuffer | Uint8Array | string,
  existingProducts: Product[] = []
): Promise<{ invoices: SupplyInvoice[]; warnings: string[] }> {
  const decoded = await parseMultiSheetSpreadsheetBuffer(buffer);
  const warnings: string[] = [];
  if (!decoded.sheets.length) {
    return { invoices: [], warnings: ['الملف فارغ ولا يحتوي على أوراق بيانات'] };
  }

  const headerSheet =
    decoded.sheets.find((s) => s.name.includes('فواتير')) || decoded.sheets[0];
  const itemsSheet = decoded.sheets.find(
    (s) => s !== headerSheet && s.name.includes('أصناف')
  );

  if (!headerSheet || headerSheet.rows.length < 2) {
    return { invoices: [], warnings: ['لم يتم العثور على سطور فواتير شراء صالحة في الملف'] };
  }

  const hCols = headerSheet.rows[0];
  const cNum = findColIdx(hCols, ['رقم الفاتورة', 'invoice_number', 'invoicenumber'], 0);
  const cIso = findColIdx(hCols, ['التاريخ (iso)', 'created_at', 'createdat', 'التاريخ'], 1);
  const cSupId = findColIdx(hCols, ['معرف المورد', 'supplier_id'], -1);
  const cSupName = findColIdx(hCols, ['اسم المورد', 'المورد', 'supplier_name', 'supplier'], 4);
  const cStatus = findColIdx(hCols, ['الحالة', 'status'], -1);
  const cSubtotal = findColIdx(hCols, ['الإجمالي الفرعي', 'subtotal'], -1);
  const cDiscount = findColIdx(hCols, ['قيمة الخصم', 'الخصم', 'discount'], -1);
  const cTaxPct = findColIdx(hCols, ['نسبة الضريبة', 'tax_rate'], -1);
  const cTaxAmt = findColIdx(hCols, ['قيمة الضريبة', 'الضريبة', 'tax_amount'], -1);
  const cTotal = findColIdx(hCols, ['الإجمالي النهائي', 'الإجمالي', 'total'], -1);
  const cPaid = findColIdx(hCols, ['المبلغ المدفوع', 'المدفوع', 'paid'], -1);
  const cDue = findColIdx(hCols, ['تاريخ الاستحقاق', 'due_date'], -1);
  const cActor = findColIdx(hCols, ['الموظف المسجل', 'الموظف'], -1);
  const cNotes = findColIdx(hCols, ['ملاحظات', 'notes'], -1);

  const itemsByInvoiceNum = new Map<string, SupplyInvoiceItem[]>();
  if (itemsSheet && itemsSheet.rows.length >= 2) {
    const iCols = itemsSheet.rows[0];
    const icInv = findColIdx(iCols, ['رقم الفاتورة', 'invoice'], 0);
    const icPid = findColIdx(iCols, ['معرف الصنف', 'product_id'], 1);
    const icBc = findColIdx(iCols, ['الباركود', 'barcode'], 2);
    const icName = findColIdx(iCols, ['اسم الصنف', 'الصنف', 'product_name'], 3);
    const icMode = findColIdx(iCols, ['نوع البيع', 'mode'], 4);
    const icUnit = findColIdx(iCols, ['وحدة القياس', 'الوحدة', 'unit'], 5);
    const icQty = findColIdx(iCols, ['الكمية', 'qty', 'quantity'], 6);
    const icScale = findColIdx(iCols, ['وزن الميزان', 'scale'], -1);
    const icCost = findColIdx(iCols, ['تكلفة الوحدة أو الكيلو', 'تكلفة', 'cost'], 8);
    const icTotal = findColIdx(iCols, ['إجمالي السطر', 'إجمالي', 'total'], 9);
    const icGift = findColIdx(iCols, ['بونص', 'هدية', 'gift'], -1);

    for (let r = 1; r < itemsSheet.rows.length; r++) {
      const row = itemsSheet.rows[r];
      const invNum = String(row[icInv] || '').trim();
      if (!invNum) continue;
      const rawPid = icPid >= 0 ? String(row[icPid] || '').trim() : '';
      const rawBc = icBc >= 0 ? normalizeBarcodeScanInput(String(row[icBc] || '')).trim() : '';
      const rawName = icName >= 0 ? String(row[icName] || '').trim() : '';

      const matched =
        (rawPid ? existingProducts.find((p) => p.id === rawPid) : undefined) ||
        (rawBc ? existingProducts.find((p) => productHasBarcode(p, rawBc)) : undefined) ||
        (rawName ? existingProducts.find((p) => p.name.trim() === rawName) : undefined);

      const modeText = icMode >= 0 ? String(row[icMode] || '').trim() : '';
      const isUnit =
        modeText.includes('قطعة') ||
        modeText === 'unit' ||
        (!modeText && matched ? isUnitProduct(matched) : false);
      const qty = Math.max(0, parseNum(row[icQty], 0));
      if (qty <= 0 && !rawName && !matched) continue;
      const isGift =
        icGift >= 0 && ['نعم', 'yes', 'true', '1'].includes(String(row[icGift] || '').trim().toLowerCase());
      const unitCost = isGift ? 0 : Math.max(0, parseNum(row[icCost], 0));
      const lineTotal = isGift
        ? 0
        : Math.max(0, parseNum(icTotal >= 0 ? row[icTotal] : '', Math.round(qty * unitCost * 100) / 100));
      const scaleVal =
        icScale >= 0 && String(row[icScale] || '').trim() !== ''
          ? parseNum(row[icScale], qty)
          : undefined;

      const itemObj: SupplyInvoiceItem = {
        productId: matched?.id || rawPid || `prod-imp-${r}`,
        productName: rawName || matched?.name || 'صنف توريد',
        sellingMode: isUnit ? 'unit' : 'weight',
        unitLabel:
          (icUnit >= 0 && String(row[icUnit] || '').trim()) ||
          (isUnit ? matched?.unitLabel || 'قطعة' : 'كجم'),
        ...(isUnit ? { unitsCount: Math.round(qty), quantityUnits: Math.round(qty), unitCost } : {}),
        quantityKg: isUnit ? Math.round(qty) : Math.round(qty * 1000) / 1000,
        ...(scaleVal !== undefined ? { actualScaleQty: scaleVal } : {}),
        costPerKg: unitCost,
        totalCost: Math.round(lineTotal * 100) / 100,
        ...(isGift ? { isGift: true } : {}),
      };

      const arr = itemsByInvoiceNum.get(invNum) || [];
      arr.push(itemObj);
      itemsByInvoiceNum.set(invNum, arr);
    }
  }

  const invoices: SupplyInvoice[] = [];
  for (let r = 1; r < headerSheet.rows.length; r++) {
    const row = headerSheet.rows[r];
    const invNum = String(row[cNum] || '').trim();
    if (!invNum) continue;
    const rawIso = cIso >= 0 ? String(row[cIso] || '').trim() : '';
    const parsedDate = rawIso && !Number.isNaN(Date.parse(rawIso)) ? new Date(rawIso).toISOString() : new Date().toISOString();
    const supplierName = (cSupName >= 0 ? String(row[cSupName] || '').trim() : '') || 'مورد عام';
    const supplierId =
      (cSupId >= 0 ? String(row[cSupId] || '').trim() : '') ||
      `sup-${supplierName.replace(/\s+/g, '-').slice(0, 24)}`;

    const rawSt = cStatus >= 0 ? String(row[cStatus] || '').trim().toLowerCase() : 'معتمدة';
    const status: SupplyInvoice['status'] =
      rawSt.includes('مرفوض') || rawSt === 'rejected'
        ? 'rejected'
        : rawSt.includes('معلق') || rawSt === 'pending'
          ? 'pending'
          : 'approved';

    const items = itemsByInvoiceNum.get(invNum) || [];
    const computedSub = Math.round(items.reduce((s, it) => s + (it.totalCost || 0), 0) * 100) / 100;
    const subtotalAmount = cSubtotal >= 0 ? parseNum(row[cSubtotal], computedSub) : computedSub;
    const discountAmount = cDiscount >= 0 ? Math.max(0, parseNum(row[cDiscount], 0)) : 0;
    const taxRatePercent = cTaxPct >= 0 ? Math.max(0, parseNum(row[cTaxPct], 0)) : 0;
    const taxAmount = cTaxAmt >= 0 ? Math.max(0, parseNum(row[cTaxAmt], 0)) : 0;
    const fallbackTotal = Math.max(0, Math.round((subtotalAmount - discountAmount + taxAmount) * 100) / 100);
    const totalAmount = cTotal >= 0 ? Math.max(0, parseNum(row[cTotal], fallbackTotal)) : fallbackTotal;
    const paidAmount = cPaid >= 0 ? Math.max(0, Math.min(totalAmount, parseNum(row[cPaid], 0))) : 0;
    const remainingAmount = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
    const paymentStatus: SupplyInvoice['paymentStatus'] =
      remainingAmount <= 0 && totalAmount > 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';

    if (items.length === 0) {
      warnings.push(`الفاتورة رقم ${invNum} لا تحتوي على سطور أصناف مرتبطة في ورقة الأصناف`);
    }

    invoices.push({
      id: `sup-inv-${invNum.replace(/[^A-Za-z0-9_-]/g, '') || r}`,
      invoiceNumber: invNum,
      supplierId,
      supplierName,
      items,
      subtotalAmount,
      discountAmount,
      taxRatePercent,
      taxAmount,
      totalAmount,
      paidAmount,
      remainingAmount,
      paymentStatus,
      ...(cDue >= 0 && String(row[cDue] || '').trim() ? { dueDate: String(row[cDue]).trim() } : {}),
      status,
      createdAt: parsedDate,
      ...(cActor >= 0 && String(row[cActor] || '').trim()
        ? { createdByDisplayName: String(row[cActor]).trim() }
        : {}),
      ...(cNotes >= 0 && String(row[cNotes] || '').trim() ? { notes: String(row[cNotes]).trim() } : {}),
    });
  }

  return { invoices, warnings };
}
