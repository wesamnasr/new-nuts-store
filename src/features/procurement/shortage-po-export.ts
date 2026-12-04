import type { Product } from '@/types/store';

export interface TrafficProductRow {
  prod: Product;
  unitLabel: string;
  stock: number;
  daysRemaining: number;
  stockStatus: 'critical' | 'warning' | 'safe';
  daysSinceRestock: number | null;
  freshnessStatus: 'rotate' | 'fresh';
  suggestedOrderQty: number;
  lastCost: number;
}

export interface SelectedPoItem {
  row: TrafficProductRow;
  requestedQty: number;
}

interface DesktopSaveBridge {
  isDesktop?: boolean;
  saveHtmlAsPdf?: (payload: {
    html: string;
    defaultFilename?: string;
    title?: string;
  }) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
  saveTextFile?: (payload: {
    content: string;
    defaultFilename?: string;
    title?: string;
    extensions?: string[];
    filterName?: string;
    withUtf8Bom?: boolean;
  }) => Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }>;
}

function escapeHtml(input: string): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function getStockStatusArabic(status: TrafficProductRow['stockStatus']): string {
  if (status === 'critical') return 'نقص حرج (أقل من 4 أيام)';
  if (status === 'warning') return 'قرب حد الطلب';
  return 'رصيد آمن';
}

export function buildShortagePoHtml(params: {
  storeName: string;
  currency: string;
  items: SelectedPoItem[];
  supplierName?: string;
  supplierPhone?: string;
  supplierContact?: string;
  supplierAddress?: string;
  supplierPaymentTerms?: string;
  notes?: string;
}): string {
  const {
    storeName,
    currency,
    items,
    supplierName,
    supplierPhone,
    supplierContact,
    supplierAddress,
    supplierPaymentTerms,
    notes,
  } = params;
  const now = new Date();
  const dateLabel = now.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

  const totalEstimatedCost = items.reduce(
    (sum, it) => sum + Math.round(it.requestedQty * it.row.lastCost * 100) / 100,
    0
  );

  const rowsHtml = items
    .map((it, idx) => {
      const est = Math.round(it.requestedQty * it.row.lastCost * 100) / 100;
      const statusBadgeColor =
        it.row.stockStatus === 'critical'
          ? '#B91C1C'
          : it.row.stockStatus === 'warning'
            ? '#B45309'
            : '#166534';
      return `
        <tr>
          <td class="num">${idx + 1}</td>
          <td class="name">${escapeHtml(it.row.prod.name)}</td>
          <td class="num">${it.row.stock} ${escapeHtml(it.row.unitLabel)}</td>
          <td><span class="badge" style="color:${statusBadgeColor};border-color:${statusBadgeColor}">${escapeHtml(getStockStatusArabic(it.row.stockStatus))}</span></td>
          <td class="num qty">${it.requestedQty} ${escapeHtml(it.row.unitLabel)}</td>
          <td class="num">${it.row.lastCost > 0 ? `${it.row.lastCost.toLocaleString('en-US')} ${escapeHtml(currency)}` : '—'}</td>
          <td class="num">${est > 0 ? `${est.toLocaleString('en-US')} ${escapeHtml(currency)}` : '—'}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>أمر توريد نواقص — ${escapeHtml(storeName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
      color: #1e293b;
      background: #ffffff;
      margin: 0;
      padding: 20px 24px;
      direction: rtl;
      font-size: 12px;
      line-height: 1.5;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #231710;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand h1 {
      margin: 0 0 4px 0;
      font-size: 20px;
      color: #231710;
    }
    .brand p {
      margin: 0;
      font-size: 12px;
      color: #64748b;
    }
    .meta {
      text-align: left;
      font-size: 11px;
      color: #475569;
    }
    .meta div { margin-bottom: 3px; }
    .info-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      background: #faf6f0;
      border: 1px solid #e8e0d5;
      border-radius: 8px;
      padding: 8px 12px;
      margin-bottom: 14px;
      font-size: 11.5px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    th {
      background: #231710;
      color: #ffffff;
      font-weight: 700;
      padding: 7px 8px;
      text-align: right;
      font-size: 11px;
      border: 1px solid #231710;
    }
    td {
      padding: 6px 8px;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
    }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .num { text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .name { font-weight: 700; color: #0f172a; }
    .qty { font-weight: 800; color: #9a6836; font-size: 12.5px; }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }
    tfoot td {
      background: #f1f5f9;
      font-weight: 800;
      color: #0f172a;
      border-top: 2px solid #231710;
    }
    .notes {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 18px;
      font-size: 11.5px;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px dashed #94a3b8;
      font-size: 11.5px;
      color: #334155;
    }
    @media print {
      body { padding: 0; }
      @page { size: A4 portrait; margin: 12mm; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1>أمر توريد أصناف ونواقص</h1>
      <p>${escapeHtml(storeName)}</p>
    </div>
    <div class="meta">
      <div><strong>التاريخ:</strong> ${escapeHtml(dateLabel)}</div>
      <div><strong>الوقت:</strong> ${escapeHtml(timeLabel)}</div>
      <div><strong>عدد الأصناف:</strong> ${items.length} صنف</div>
    </div>
  </div>

  ${
    supplierName?.trim()
      ? `<div class="info-strip">
          <div><strong>المورد المستهدف:</strong> ${escapeHtml(supplierName.trim())}</div>
          ${supplierPhone?.trim() ? `<div><strong>الهاتف:</strong> ${escapeHtml(supplierPhone.trim())}</div>` : ''}
          ${supplierContact?.trim() ? `<div><strong>المسؤول:</strong> ${escapeHtml(supplierContact.trim())}</div>` : ''}
          ${supplierPaymentTerms?.trim() ? `<div><strong>شروط السداد:</strong> ${escapeHtml(supplierPaymentTerms.trim())}</div>` : ''}
          ${supplierAddress?.trim() ? `<div><strong>العنوان:</strong> ${escapeHtml(supplierAddress.trim())}</div>` : ''}
        </div>`
      : ''
  }

  <table>
    <thead>
      <tr>
        <th style="width:36px;text-align:center">#</th>
        <th>اسم الصنف</th>
        <th style="text-align:center">الرصيد الحالي</th>
        <th>حالة المخزون</th>
        <th style="text-align:center">الكمية المطلوبة</th>
        <th style="text-align:center">آخر سعر شراء</th>
        <th style="text-align:center">التكلفة التقديرية</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="4">الإجمالي (${items.length} صنف محدد للتوريد)</td>
        <td class="num">—</td>
        <td class="num">التقديري:</td>
        <td class="num">${totalEstimatedCost.toLocaleString('en-US')} ${escapeHtml(currency)}</td>
      </tr>
    </tfoot>
  </table>

  ${notes?.trim() ? `<div class="notes"><strong>ملاحظات:</strong> ${escapeHtml(notes.trim())}</div>` : ''}

  <div class="signatures">
    <div>توقيع مسؤول المشتريات / المخزن: _______________________</div>
    <div>اعتماد الإدارة: _______________________</div>
  </div>
</body>
</html>`;
}

export function buildShortagePoExcelCsv(params: {
  currency: string;
  items: SelectedPoItem[];
}): string {
  const { currency, items } = params;
  const headers = [
    'م',
    'اسم الصنف',
    'الوحدة',
    'الرصيد الحالي',
    'حالة المخزون',
    'أيام التغطية المتبقية',
    'الكمية المطلوبة للتوريد',
    `آخر سعر شراء (${currency})`,
    `التكلفة التقديرية (${currency})`,
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];
  let totalEst = 0;

  items.forEach((it, idx) => {
    const est = Math.round(it.requestedQty * it.row.lastCost * 100) / 100;
    totalEst += est;
    lines.push(
      [
        idx + 1,
        it.row.prod.name,
        it.row.unitLabel,
        it.row.stock,
        getStockStatusArabic(it.row.stockStatus),
        it.row.daysRemaining >= 999 ? '—' : it.row.daysRemaining,
        it.requestedQty,
        it.row.lastCost || 0,
        est,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  });

  lines.push(
    ['', `الإجمالي (${items.length} صنف)`, '', '', '', '', '', '', Math.round(totalEst * 100) / 100]
      .map(escapeCsvCell)
      .join(',')
  );

  return lines.join('\r\n');
}

export async function exportShortagePoPdf(params: {
  storeName: string;
  currency: string;
  items: SelectedPoItem[];
  supplierName?: string;
  supplierPhone?: string;
  supplierContact?: string;
  supplierAddress?: string;
  supplierPaymentTerms?: string;
  notes?: string;
}): Promise<{ ok: boolean; message?: string; canceled?: boolean }> {
  if (params.items.length === 0) {
    return { ok: false, message: 'يرجى تحديد صنف واحد على الأقل من القائمة قبل حفظ ملف PDF' };
  }
  const html = buildShortagePoHtml(params);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const defaultFilename = `shortage-purchase-order-${dateStamp}.pdf`;

  const winBridge = (
    typeof window !== 'undefined'
      ? (window as unknown as { mizanDesktop?: DesktopSaveBridge }).mizanDesktop
      : undefined
  );

  if (winBridge?.isDesktop && typeof winBridge.saveHtmlAsPdf === 'function') {
    const res = await winBridge.saveHtmlAsPdf({
      html,
      defaultFilename,
      title: 'حفظ أمر التوريد كملف PDF على الجهاز',
    });
    if (res.canceled) return { ok: false, canceled: true };
    if (!res.ok) {
      return { ok: false, message: res.error || 'تعذر حفظ ملف PDF على الجهاز' };
    }
    return { ok: true, message: `تم حفظ ملف PDF بنجاح في: ${res.filePath || defaultFilename}` };
  }

  // Web browser fallback: open dedicated RTL A4 print-to-PDF sheet
  const printWin = window.open('', '_blank', 'width=860,height=740');
  if (!printWin) {
    return { ok: false, message: 'يرجى السماح بالنوافذ المنبثقة لحفظ أو طباعة ملف PDF' };
  }
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => {
    try {
      printWin.print();
    } catch {}
  }, 250);
  return { ok: true, message: 'تم فتح معاينة أمر التوريد — اختر «Save as PDF / حفظ كـ PDF» للحفظ على الجهاز' };
}

export async function exportShortagePoExcel(params: {
  currency: string;
  items: SelectedPoItem[];
}): Promise<{ ok: boolean; message?: string; canceled?: boolean }> {
  if (params.items.length === 0) {
    return { ok: false, message: 'يرجى تحديد صنف واحد على الأقل من القائمة قبل حفظ ملف إكسل' };
  }
  const csv = buildShortagePoExcelCsv(params);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const defaultFilename = `shortage-purchase-order-${dateStamp}.csv`;

  const winBridge = (
    typeof window !== 'undefined'
      ? (window as unknown as { mizanDesktop?: DesktopSaveBridge }).mizanDesktop
      : undefined
  );

  if (winBridge?.isDesktop && typeof winBridge.saveTextFile === 'function') {
    const res = await winBridge.saveTextFile({
      content: csv,
      defaultFilename,
      title: 'حفظ أمر التوريد كملف إكسل (CSV) على الجهاز',
      extensions: ['csv'],
      filterName: 'Excel CSV File',
      withUtf8Bom: true,
    });
    if (res.canceled) return { ok: false, canceled: true };
    if (!res.ok) {
      return { ok: false, message: res.error || 'تعذر حفظ ملف الإكسل على الجهاز' };
    }
    return { ok: true, message: `تم حفظ ملف الإكسل بنجاح في: ${res.filePath || defaultFilename}` };
  }

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = defaultFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true, message: `تم تنزيل ملف الإكسل (${defaultFilename}) بنجاح` };
}
