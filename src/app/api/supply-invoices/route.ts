import { NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import {
  SupplierPaymentRecord,
  SupplyInvoice,
  SupplyInvoiceItem,
  SupplyReturnRecord,
  TreasuryAccountId,
} from '@/types/store';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { recordTreasuryTransaction, TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { appendAuditLog } from '@/lib/audit-log';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { applyStockMovement, nextDocumentSequence } from '@/lib/inventory-ledger';
import { createInventoryBatch } from '@/lib/batch-fefo';
import {
  postSupplierPaymentJournal,
  postSupplyApprovalJournal,
  postSupplyReturnJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';

export const dynamic = 'force-dynamic';

function syncInvoicePayableFields(inv: SupplyInvoice): void {
  const total = Math.max(0, Math.round((Number(inv.totalAmount) || 0) * 100) / 100);
  const paid = Math.max(0, Math.round((Number(inv.paidAmount) || 0) * 100) / 100);
  const returned = Math.max(0, Math.round((Number(inv.returnedAmount) || 0) * 100) / 100);
  const netPayable = Math.max(0, Math.round((total - returned) * 100) / 100);
  const remaining = Math.max(0, Math.round((netPayable - paid) * 100) / 100);
  inv.paidAmount = paid;
  inv.returnedAmount = returned;
  inv.remainingAmount = remaining;
  inv.paymentStatus =
    remaining <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
}

/**
 * GET /api/supply-invoices
 * RBAC Matrix:
 * - Unauthenticated: 401 Unauthorized
 * - Cashier / Delivery Rider: 403 Forbidden (unless granted supply_invoices / supply_portal by Admin)
 * - Supplier: 200 OK (Scoped to own supplier account; primary supplier also sees legacy 'supplier_arafat' invoices)
 * - Accountant: 200 OK (Full audit access to all invoices)
 * - Super Admin / Admin: 200 OK (Full access to all invoices)
 */
export async function GET(request: Request) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالاطلاع على فواتير التوريد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const canViewInvoices =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      hasRolePermission(auth.role, 'supply_invoices', db.settings, auth.customRoleId) ||
      hasRolePermission(auth.role, 'supply_portal', db.settings, auth.customRoleId) ||
      hasRolePermission(auth.role, 'accounting_portal', db.settings, auth.customRoleId);

    if ((auth.role === 'cashier' || !canViewInvoices) && !canViewInvoices) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الدور غير مصرح له بالاطلاع على فواتير التوريد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const allInvoices: SupplyInvoice[] = Array.isArray(db.supplyInvoices) ? db.supplyInvoices : [];
    const callerUsername = (auth.username || '').trim().toLowerCase();
    const primarySupplierUser = (db.settings?.supplierUsername || 'supplier_arafat').trim().toLowerCase();
    const isPrimarySupplier =
      auth.role === 'supplier' &&
      (!callerUsername || callerUsername === primarySupplierUser || callerUsername === 'sup' || callerUsername === 'supplier_arafat');

    const invoices =
      auth.role === 'supplier' && !isPrimarySupplier
        ? allInvoices.filter(
            (inv) => (inv.supplierId || '').trim().toLowerCase() === callerUsername
          )
        : allInvoices;

    const scopedPayments =
      auth.role === 'supplier' && !isPrimarySupplier
        ? (db.supplierPayments || []).filter(
            (p) => (p.supplierId || '').trim().toLowerCase() === callerUsername
          )
        : db.supplierPayments || [];

    return NextResponse.json({
      success: true,
      invoices,
      supplyInvoices: invoices,
      supplierPayments: scopedPayments,
    });
  } catch (err: any) {
    console.error('Error in GET /api/supply-invoices:', err);
    return NextResponse.json(
      { error: 'فشل في استرجاع فواتير التوريد' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/supply-invoices
 * Supports both weight-based (kg) and unit-based (piece/jar/pack) items + optional credit due date.
 */
export async function POST(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    if (auth.role === 'delivery_rider') {
      return NextResponse.json(
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإنشاء فواتير توريد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: 'يجب أن تحتوي فاتورة التوريد على صنف واحد على الأقل' },
        { status: 400 }
      );
    }

    return await withDbTransaction(async (db) => {
      const canCreateSupplyInvoice =
        auth.role === 'super_admin' ||
        auth.role === 'admin' ||
        hasRolePermission(auth.role, 'supply_portal', db.settings);

      if (!canCreateSupplyInvoice) {
        if (auth.role === 'accountant') {
          return NextResponse.json(
            {
              error:
                'عزل الأدوار: المحاسب يتمتع بصلاحية تدقيق وقراءة فقط وممنوع من إنشاء فواتير توريد (403 Forbidden)',
            },
            { status: 403 }
          );
        }
        if (auth.role === 'cashier') {
          return NextResponse.json(
            { error: 'عزل الأدوار: الكاشير غير مصرح له بإنشاء فواتير توريد (403 Forbidden)' },
            { status: 403 }
          );
        }
        return NextResponse.json(
          { error: 'عزل الأدوار: غير مصرح لهذا الدور بإنشاء فواتير توريد (403 Forbidden)' },
          { status: 403 }
        );
      }

      const validatedItems: SupplyInvoiceItem[] = [];

      for (const item of rawItems) {
        const matchedProduct = db.products.find((p) => p.id === item.productId);
        const isUnitMode =
          item.sellingMode === 'unit' || matchedProduct?.sellingMode === 'unit';

        const qty = Number(
          isUnitMode
            ? item.unitsCount ?? item.quantityKg
            : item.quantityKg ?? item.unitsCount
        );
        const cost = Number(
          isUnitMode
            ? item.unitCost ?? item.costPerKg ?? item.costPricePerKg
            : item.costPerKg ?? item.unitCost ?? item.costPricePerKg
        );

        if (!item.productId || isNaN(qty) || qty <= 0 || isNaN(cost) || cost <= 0) {
          return NextResponse.json(
            {
              error:
                'بيانات الأصناف غير صالحة: يجب تحديد المنتج والكمية وتكلفة الوحدة/الكيلو بشكل صحيح',
            },
            { status: 400 }
          );
        }

        const productName = item.productName || matchedProduct?.name || 'صنف توريد';
        const cleanQty = isUnitMode
          ? Math.round(qty)
          : Math.round(qty * 1000) / 1000;
        const rawScaleQty =
          item.actualScaleQty !== undefined && item.actualScaleQty !== null && item.actualScaleQty !== ''
            ? Number(item.actualScaleQty)
            : NaN;
        const cleanScaleQty =
          Number.isFinite(rawScaleQty) && rawScaleQty >= 0
            ? isUnitMode
              ? Math.round(rawScaleQty)
              : Math.round(rawScaleQty * 1000) / 1000
            : undefined;
        const weightVarianceKg =
          cleanScaleQty !== undefined
            ? Math.round((cleanScaleQty - cleanQty) * 1000) / 1000
            : undefined;
        const cleanCost = Math.round(cost * 100) / 100;
        const prevCost =
          matchedProduct?.lastPurchaseCostPerKg ??
          (isUnitMode ? matchedProduct?.unitCost ?? matchedProduct?.costPerKg : matchedProduct?.costPerKg) ??
          0;
        const priceChangePercent =
          prevCost > 0
            ? Math.round(((cleanCost - prevCost) / prevCost) * 1000) / 10
            : undefined;
        const effectiveBillingQty = cleanScaleQty !== undefined ? cleanScaleQty : cleanQty;
        const totalCost = Math.round(effectiveBillingQty * cleanCost * 100) / 100;

        validatedItems.push({
          productId: item.productId,
          productName,
          sellingMode: isUnitMode ? 'unit' : 'weight',
          unitLabel: isUnitMode
            ? item.unitLabel || matchedProduct?.unitLabel || 'قطعة'
            : 'كجم',
          quantityKg: cleanQty,
          actualScaleQty: cleanScaleQty,
          weightVarianceKg,
          unitsCount: isUnitMode ? cleanQty : undefined,
          costPerKg: cleanCost,
          previousUnitCost: prevCost > 0 ? prevCost : undefined,
          priceChangePercent,
          unitCost: isUnitMode ? cleanCost : undefined,
          totalCost,
        });
      }

      const totalAmount =
        Math.round(
          validatedItems.reduce((sum, item) => sum + item.totalCost, 0) * 100
        ) / 100;

      const invoiceId =
        'sup-inv-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const invoiceNumber =
        body.invoiceNumber && typeof body.invoiceNumber === 'string' && body.invoiceNumber.trim()
          ? body.invoiceNumber.trim()
          : nextDocumentSequence(db, 'supply_invoice', 'SUP');

      const supplierId =
        body.supplierId ||
        (auth.role === 'supplier' ? auth.username : undefined) ||
        db.settings?.supplierUsername ||
        'sup';
      const supplierName =
        body.supplierName ||
        (auth.role === 'supplier' ? auth.displayName : undefined) ||
        'مورد الفرع المعتمد';

      const canAutoApprove =
        body.autoApprove === true &&
        (auth.role === 'super_admin' || auth.role === 'admin');
      const nowIso = new Date().toISOString();

      const newInvoice: SupplyInvoice = {
        id: invoiceId,
        invoiceNumber,
        supplierId,
        supplierName,
        items: validatedItems,
        totalAmount,
        paidAmount: 0,
        returnedAmount: 0,
        remainingAmount: totalAmount,
        paymentStatus: 'unpaid',
        dueDate: typeof body.dueDate === 'string' && body.dueDate ? body.dueDate : undefined,
        status: canAutoApprove ? 'approved' : 'pending',
        createdAt: nowIso,
        reviewedAt: canAutoApprove ? nowIso : undefined,
        reviewedBy: canAutoApprove ? (auth.displayName || auth.username || 'مسؤول التوريدات') : undefined,
        notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
      };

      if (canAutoApprove) {
        const targetWh = body.warehouseId || 'wh-pos';
        for (const item of validatedItems) {
          const product = db.products.find((p) => p.id === item.productId);
          if (!product) continue;
          const isUnitProd = product.sellingMode === 'unit' || item.sellingMode === 'unit';
          const incomingQty = Math.max(
            0,
            Number(item.actualScaleQty ?? (isUnitProd ? item.unitsCount ?? item.quantityKg : item.quantityKg)) || 0
          );
          const incomingCost = Math.max(0, Number(isUnitProd ? item.unitCost ?? item.costPerKg : item.costPerKg) || 0);
          const createdBatch = createInventoryBatch(db, {
            product,
            warehouseId: targetWh,
            sourceType: 'supply',
            sourceReferenceId: invoiceNumber,
            qty: incomingQty,
            unitCost: incomingCost,
            receivedAt: nowIso,
            notes: `توريد مباشر فاتورة #${invoiceNumber} (${supplierName})`,
          });
          applyStockMovement(db, {
            product,
            warehouseId: targetWh,
            movementType: 'supply_in',
            qtyDelta: incomingQty,
            inboundUnitCost: incomingCost > 0 ? incomingCost : undefined,
            referenceType: 'supply_invoice',
            referenceId: invoiceNumber,
            batchId: createdBatch?.id,
            actorUsername: auth.username || 'admin',
            notes: `توريد مباشر فاتورة #${invoiceNumber} (${supplierName})`,
            createdAt: nowIso,
          });
        }
        try {
          postSupplyApprovalJournal(db, newInvoice, auth.displayName || auth.username || 'admin');
        } catch (jeErr) {
          console.warn('Auto-approve supply journal skipped:', jeErr);
        }
      }

      if (!Array.isArray(db.supplyInvoices)) {
        db.supplyInvoices = [];
      }
      db.supplyInvoices.unshift(newInvoice);

      const priceHikeAlerts = validatedItems
        .filter((it) => typeof it.priceChangePercent === 'number' && it.priceChangePercent > 5)
        .map((it) => ({
          productName: it.productName,
          previousUnitCost: it.previousUnitCost,
          newUnitCost: it.costPerKg,
          priceChangePercent: it.priceChangePercent,
        }));

      sendStoreTelegramAlert(db.settings, 'supply_invoice', newInvoice).catch((e) =>
        console.error('Telegram supply notification error:', e)
      );

      return NextResponse.json(
        {
          success: true,
          invoice: newInvoice,
          priceHikeAlerts,
          message: canAutoApprove
            ? 'تم تسجيل واعتماد فاتورة التوريد وتحديث المخزون وتاريخ الطزاجة فوراً'
            : 'تم إنشاء وإرسال فاتورة التوريد بنجاح وهي قيد مراجعة واعتماد الإدارة',
        },
        { status: 201 }
      );
    });
  } catch (err: any) {
    console.error('Error in POST /api/supply-invoices:', err);
    return NextResponse.json(
      { error: 'فشل في إنشاء فاتورة التوريد', details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/supply-invoices
 * Supports:
 * 1) Approving / Rejecting supply invoices (with WAC update for both weight & unit products)
 * 2) action === 'record_payment': Partial / Full supplier AP payment deducted from Treasury
 * 3) action === 'create_supply_return': Purchase return deducting stock & supplier payable balance
 */
export async function PATCH(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يتطلب تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    if (auth.role === 'cashier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: الكاشير غير مصرح له بمراجعة أو اعتماد فواتير التوريد (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role === 'supplier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: المورد غير مصرح له باعتماد أو رفض فواتير التوريد (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role === 'accountant') {
      return NextResponse.json(
        {
          error:
            'عزل الأدوار: المحاسب يتمتع بصلاحية تدقيق وقراءة فقط وممنوع من تعديل حالات فواتير التوريد (403 Forbidden)',
        },
        { status: 403 }
      );
    }

    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الإجراء مخصص لمدير النظام فقط (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const invoiceId = body.invoiceId || body.id;
    const action = body.action as string | undefined;
    const targetStatus = body.status;

    if (!invoiceId) {
      return NextResponse.json(
        { error: 'طلب غير صالح: يجب تحديد معرف الفاتورة' },
        { status: 400 }
      );
    }

    if (
      !action &&
      targetStatus !== 'approved' &&
      targetStatus !== 'rejected'
    ) {
      return NextResponse.json(
        { error: 'طلب غير صالح: يجب تحديد الحالة (approved أو rejected) أو نوع العملية' },
        { status: 400 }
      );
    }

    return await withDbTransaction(async (db) => {
      if (!Array.isArray(db.supplyInvoices)) {
        db.supplyInvoices = [];
      }
      if (!Array.isArray(db.supplierPayments)) {
        db.supplierPayments = [];
      }

      const invoice = db.supplyInvoices.find(
        (inv) => inv.id === invoiceId || inv.invoiceNumber === invoiceId
      );

      if (!invoice) {
        return NextResponse.json(
          { error: 'فاتورة التوريد المطلوبة غير موجودة (404 Not Found)' },
          { status: 404 }
        );
      }

      const reviewerLabel = auth.displayName || auth.username || 'super_admin';

      // Action 0: Full Edit of Supply Invoice (Header + Items with Automatic Stock & AP Delta Sync)
      if (action === 'edit_invoice') {
        const supLockErr = getAccountingLockError(
          invoice.createdAt,
          db.settings,
          `فاتورة التوريد #${invoice.invoiceNumber}`
        );
        if (supLockErr) {
          return NextResponse.json({ error: supLockErr }, { status: 403 });
        }
        const rawItems = Array.isArray(body.items) ? body.items : null;
        if (!rawItems || rawItems.length === 0) {
          return NextResponse.json(
            { error: 'يجب أن تحتوي الفاتورة على صنف واحد على الأقل عند التعديل' },
            { status: 400 }
          );
        }

        const oldTotal = Number(invoice.totalAmount) || 0;
        const oldItems = structuredClone(invoice.items || []);
        const nextItems: SupplyInvoiceItem[] = [];

        for (const raw of rawItems) {
          const matchedProduct = db.products.find((p) => p.id === raw.productId);
          const isUnitMode =
            raw.sellingMode === 'unit' || matchedProduct?.sellingMode === 'unit';
          const qty = Number(
            isUnitMode
              ? raw.unitsCount ?? raw.quantityUnits ?? raw.quantityKg
              : raw.quantityKg ?? raw.unitsCount
          );
          const cost = Number(
            isUnitMode
              ? raw.unitCost ?? raw.costPerKg
              : raw.costPerKg ?? raw.unitCost
          );
          const prodName = String(raw.productName || matchedProduct?.name || '').trim();
          const prodId = String(raw.productId || `custom-${Date.now()}`).trim();

          if (!prodName || isNaN(qty) || qty <= 0 || isNaN(cost) || cost < 0) {
            return NextResponse.json(
              { error: 'بيانات أحد بنود الفاتورة غير صالحة (تأكد من الاسم والكمية والتكلفة)' },
              { status: 400 }
            );
          }

          const cleanQty = isUnitMode
            ? Math.max(1, Math.round(qty))
            : Math.round(qty * 1000) / 1000;
          const cleanCost = Math.round(cost * 100) / 100;
          const lineTotal = Math.round(cleanQty * cleanCost * 100) / 100;

          nextItems.push({
            productId: prodId,
            productName: prodName,
            sellingMode: isUnitMode ? 'unit' : 'weight',
            unitLabel: isUnitMode ? raw.unitLabel || matchedProduct?.unitLabel || 'قطعة' : undefined,
            quantityUnits: isUnitMode ? cleanQty : undefined,
            unitsCount: isUnitMode ? cleanQty : undefined,
            unitCost: isUnitMode ? cleanCost : undefined,
            quantityKg: cleanQty,
            actualScaleQty: isUnitMode ? undefined : cleanQty,
            weightVarianceKg: isUnitMode ? undefined : 0,
            costPerKg: cleanCost,
            totalCost: lineTotal,
          });
        }

        // If invoice was already approved, reconcile physical inventory deltas cleanly
        if (invoice.status === 'approved') {
          const oldQtyByProd: Record<string, number> = {};
          for (const it of oldItems) {
            const p = db.products.find((x) => x.id === it.productId);
            if (!p) continue;
            const isU = p.sellingMode === 'unit' || it.sellingMode === 'unit';
            const q = Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
            oldQtyByProd[p.id] = (oldQtyByProd[p.id] || 0) + q;
          }

          const newQtyByProd: Record<string, number> = {};
          const newCostByProd: Record<string, number> = {};
          for (const it of nextItems) {
            const p = db.products.find((x) => x.id === it.productId);
            if (!p) continue;
            const isU = p.sellingMode === 'unit' || it.sellingMode === 'unit';
            const q = Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
            const c = Number(isU ? it.unitCost ?? it.costPerKg : it.costPerKg) || 0;
            newQtyByProd[p.id] = (newQtyByProd[p.id] || 0) + q;
            if (c > 0) newCostByProd[p.id] = c;
          }

          const allProdIds = new Set([...Object.keys(oldQtyByProd), ...Object.keys(newQtyByProd)]);
          for (const pid of allProdIds) {
            const prod = db.products.find((x) => x.id === pid);
            if (!prod) continue;
            const isU = prod.sellingMode === 'unit';
            const oldQty = oldQtyByProd[pid] || 0;
            const newQty = newQtyByProd[pid] || 0;
            const delta = newQty - oldQty;
            const curr = typeof prod.stockKg === 'number' ? prod.stockKg : 0;
            const currentWac = isU
              ? prod.unitCost ?? prod.costPerKg ?? 0
              : prod.costPerKg ?? 0;

            if (Math.abs(delta) > 0.0001) {
              const cleanDelta = isU ? Math.round(delta) : Math.round(delta * 1000) / 1000;
              applyStockMovement(db, {
                product: prod,
                warehouseId: 'wh-pos',
                movementType: 'stock_adjustment',
                qtyDelta: cleanDelta,
                referenceType: 'supply_invoice',
                referenceId: invoice.invoiceNumber,
                actorUsername: auth.username || reviewerLabel,
                notes: `تسوية تعديل فاتورة مشتريات #${invoice.invoiceNumber}`,
              });
            }
            if (newCostByProd[pid] && newCostByProd[pid] > 0) {
              const newUnitCost = newCostByProd[pid];
              prod.lastPurchaseCostPerKg = newUnitCost;
              // Preserve Weighted Average Cost across pre-existing stock instead of overwriting blindly
              const preExistingStock = Math.max(0, curr - oldQty);
              const combinedStock = preExistingStock + newQty;
              const recomputedWac =
                preExistingStock > 0 && currentWac > 0 && combinedStock > 0
                  ? Math.round(((preExistingStock * currentWac + newQty * newUnitCost) / combinedStock) * 100) / 100
                  : Math.round(newUnitCost * 100) / 100;
              prod.costPerKg = recomputedWac;
              if (isU) prod.unitCost = recomputedWac;
            }
          }
        }

        if (typeof body.invoiceNumber === 'string' && body.invoiceNumber.trim()) {
          invoice.invoiceNumber = body.invoiceNumber.trim();
        }
        if (typeof body.supplierName === 'string' && body.supplierName.trim()) {
          invoice.supplierName = body.supplierName.trim();
        }
        if (typeof body.createdAt === 'string' && !isNaN(Date.parse(body.createdAt))) {
          invoice.createdAt = new Date(body.createdAt).toISOString();
        }
        if (body.dueDate !== undefined) {
          invoice.dueDate = typeof body.dueDate === 'string' && body.dueDate.trim() ? body.dueDate.trim() : undefined;
        }
        if (typeof body.notes === 'string') {
          invoice.notes = body.notes.trim() || undefined;
        }
        if (typeof body.adminNotes === 'string') {
          invoice.adminNotes = body.adminNotes.trim() || undefined;
        }

        invoice.items = nextItems;
        invoice.totalAmount = Math.round(
          nextItems.reduce((sum, it) => sum + (Number(it.totalCost) || 0), 0) * 100
        ) / 100;
        syncInvoicePayableFields(invoice);

        if (invoice.status === 'approved') {
          try {
            reverseJournalEntriesForReference(
              db,
              ['supply_approve'],
              invoice.invoiceNumber,
              `تعديل فاتورة مشتريات #${invoice.invoiceNumber}`,
              reviewerLabel,
              { skipLockCheck: true }
            );
            postSupplyApprovalJournal(db, invoice, reviewerLabel);
          } catch (jeErr) {
            console.warn('Supply edit journal sync skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: auth.role || 'super_admin',
          action: 'supply_invoice_edit',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `تعديل فاتورة المشتريات #${invoice.invoiceNumber} (${invoice.supplierName}): الإجمالي ${oldTotal} ← ${invoice.totalAmount} ج.م (${nextItems.length} بند)`,
          beforeValue: { totalAmount: oldTotal, itemsCount: oldItems.length },
          afterValue: { totalAmount: invoice.totalAmount, itemsCount: nextItems.length },
        });

        return NextResponse.json({
          success: true,
          invoice,
          message: `تم حفظ تعديلات فاتورة المشتريات #${invoice.invoiceNumber} وتحديث المخزون والحسابات بنجاح`,
        });
      }

      // Action A: Record Supplier Payment (Partial or Full Settlement)
      if (action === 'record_payment') {
        const payLockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'سداد دفعة مورد');
        if (payLockErr) {
          return NextResponse.json({ error: payLockErr }, { status: 423 });
        }
        if (invoice.status !== 'approved') {
          return NextResponse.json(
            { error: 'لا يمكن سداد دفعة لفاتورة غير معتمدة بعد' },
            { status: 400 }
          );
        }

        syncInvoicePayableFields(invoice);
        const rawAmount = Math.round((Number(body.amount) || 0) * 100) / 100;
        if (rawAmount <= 0) {
          return NextResponse.json(
            { error: 'قيمة الدفعة يجب أن تكون أكبر من صفر' },
            { status: 400 }
          );
        }
        if ((invoice.remainingAmount || 0) <= 0) {
          return NextResponse.json(
            { error: 'هذه الفاتورة مسددة بالكامل بالفعل' },
            { status: 400 }
          );
        }

        const payAmount = Math.min(invoice.remainingAmount || rawAmount, rawAmount);
        const accountId: TreasuryAccountId = TREASURY_ACCOUNT_META[
          body.accountId as TreasuryAccountId
        ]
          ? (body.accountId as TreasuryAccountId)
          : 'main_safe';

        const methodMap: Record<
          TreasuryAccountId,
          SupplierPaymentRecord['paymentMethod']
        > = {
          main_safe: 'cash',
          instapay_bank: 'instapay',
          vodafone_wallet: 'vodafone_cash',
          card_bank: 'bank_transfer',
        };

        const paymentRec: SupplierPaymentRecord = {
          id: `sup-pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          supplierId: invoice.supplierId,
          supplierName: invoice.supplierName,
          amount: payAmount,
          paymentMethod: body.paymentMethod || methodMap[accountId] || 'cash',
          accountId,
          reference: typeof body.reference === 'string' ? body.reference.trim() : undefined,
          notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
          recordedBy: reviewerLabel,
          createdAt: new Date().toISOString(),
        };

        invoice.paidAmount = Math.round(((invoice.paidAmount || 0) + payAmount) * 100) / 100;
        if (!Array.isArray(invoice.payments)) invoice.payments = [];
        invoice.payments.unshift(paymentRec);
        syncInvoicePayableFields(invoice);
        db.supplierPayments.unshift(paymentRec);

        recordTreasuryTransaction(db, {
          accountId,
          direction: 'out',
          category: 'supplier_payment',
          amount: payAmount,
          referenceId: invoice.invoiceNumber,
          title: `سداد دفعة للمورد "${invoice.supplierName}" عن فاتورة #${invoice.invoiceNumber}`,
          notes: paymentRec.notes,
          recordedBy: reviewerLabel,
        });
        try {
          postSupplierPaymentJournal(
            db,
            invoice.invoiceNumber,
            invoice.supplierName,
            payAmount,
            accountId,
            reviewerLabel
          );
        } catch (jeErr) {
          console.warn('Supplier payment journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: auth.role || 'super_admin',
          action: 'supply_payment',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `صرف دفعة للمورد "${invoice.supplierName}" بقيمة ${payAmount} ج.م من "${TREASURY_ACCOUNT_META[accountId].label}" (المتبقي بالفاتورة: ${invoice.remainingAmount} ج.م)`,
        });

        return NextResponse.json({
          success: true,
          invoice,
          payment: paymentRec,
          message: `تم تسجيل دفعة بمبلغ ${payAmount} ج.م للمورد بنجاح`,
        });
      }

      // Action B: Create Purchase Return to Supplier (مرتجع مشتريات للمورد)
      if (action === 'create_supply_return') {
        const retLockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'مرتجع مشتريات للمورد');
        if (retLockErr) {
          return NextResponse.json({ error: retLockErr }, { status: 423 });
        }
        if (invoice.status !== 'approved') {
          return NextResponse.json(
            { error: 'لا يمكن عمل مرتجع مشتريات إلا لفاتورة توريد معتمدة' },
            { status: 400 }
          );
        }

        const rawReturnItems = Array.isArray(body.items) ? body.items : [];
        if (rawReturnItems.length === 0) {
          return NextResponse.json(
            { error: 'يرجى تحديد صنف واحد على الأقل لإرجاعه للمورد' },
            { status: 400 }
          );
        }

        syncInvoicePayableFields(invoice);
        const returnLines: SupplyReturnRecord['items'] = [];
        let totalReturnAmount = 0;

        for (const reqItem of rawReturnItems) {
          const invItem = invoice.items.find((it) => it.productId === reqItem.productId);
          if (!invItem) continue;
          const returnQty = Number(reqItem.returnQty ?? reqItem.quantity ?? reqItem.quantityKg);
          if (isNaN(returnQty) || returnQty <= 0) continue;

          // Check previously returned qty for this product on this invoice
          const existingReturns = invoice.supplyReturns || invoice.returns || [];
          const prevReturnedQty = existingReturns.reduce(
            (sum: number, sr: SupplyReturnRecord) => {
              const m = sr.items.find((x) => x.productId === invItem.productId);
              return sum + (m ? (m.returnQty ?? m.quantity ?? 0) : 0);
            },
            0
          );

          const effectiveReceivedQty =
            Number(
              invItem.actualScaleQty ??
                (invItem.sellingMode === 'unit'
                  ? invItem.unitsCount ?? invItem.quantityUnits ?? invItem.quantityKg
                  : invItem.quantityKg)
            ) || 0;
          const maxReturnable = Math.max(0, effectiveReceivedQty - prevReturnedQty);
          if (returnQty > maxReturnable + 0.001) {
            return NextResponse.json(
              {
                error: `الكمية المرتجعة من "${invItem.productName}" (${returnQty}) تتجاوز الكمية الموردة المتاحة للإرجاع (${maxReturnable})`,
              },
              { status: 400 }
            );
          }

          const product = db.products.find((p) => p.id === invItem.productId);
          const currentStock = typeof product?.stockKg === 'number' ? product.stockKg : 0;
          if (product && currentStock < returnQty) {
            return NextResponse.json(
              {
                error: `رصيد المخزن الحالي من "${invItem.productName}" (${currentStock}) لا يكفي لإخراج مرتجع المورد (${returnQty})`,
              },
              { status: 400 }
            );
          }

          if (product) {
            applyStockMovement(db, {
              product,
              warehouseId: 'wh-pos',
              movementType: 'supply_return_out',
              qtyDelta: -Math.abs(returnQty),
              referenceType: 'supply_invoice',
              referenceId: invoice.invoiceNumber,
              actorUsername: auth.username || reviewerLabel,
              notes: `مرتجع مشتريات للمورد "${invoice.supplierName}" على فاتورة #${invoice.invoiceNumber}`,
            });
          }

          const unitCost = invItem.unitCost ?? invItem.costPerKg;
          const lineTotalCost = Math.round(returnQty * unitCost * 100) / 100;
          totalReturnAmount = Math.round((totalReturnAmount + lineTotalCost) * 100) / 100;

          returnLines.push({
            productId: invItem.productId,
            productName: invItem.productName,
            sellingMode: invItem.sellingMode || (product?.sellingMode === 'unit' ? 'unit' : 'weight'),
            unitLabel: invItem.unitLabel,
            quantity: returnQty,
            returnQty,
            unitCost,
            totalCost: lineTotalCost,
          });
        }

        if (returnLines.length === 0 || totalReturnAmount <= 0) {
          return NextResponse.json(
            { error: 'يرجى تحديد كميات مرتجعة صالحة أكبر من صفر' },
            { status: 400 }
          );
        }

        const returnRec: SupplyReturnRecord = {
          id: `sup-ret-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          returnNumber: `SRET-${1001 + ((invoice.supplyReturns || invoice.returns)?.length || 0)}`,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          supplierId: invoice.supplierId,
          supplierName: invoice.supplierName,
          items: returnLines,
          totalReturnAmount,
          reason: typeof body.reason === 'string' ? body.reason.trim() : undefined,
          recordedBy: reviewerLabel,
          createdAt: new Date().toISOString(),
        };

        if (!Array.isArray(invoice.supplyReturns)) invoice.supplyReturns = [];
        invoice.supplyReturns.unshift(returnRec);
        invoice.returns = invoice.supplyReturns;
        if (!Array.isArray(db.supplyReturns)) db.supplyReturns = [];
        db.supplyReturns.unshift(returnRec);

        invoice.returnedAmount =
          Math.round(((invoice.returnedAmount || 0) + totalReturnAmount) * 100) / 100;

        // If invoice was already overpaid after return, optionally record cash refund from supplier to main_safe
        let cashRefundFromSupplier = 0;
        const netAfterReturn = Math.max(0, invoice.totalAmount - invoice.returnedAmount);
        if ((invoice.paidAmount || 0) > netAfterReturn) {
          cashRefundFromSupplier =
            Math.round(((invoice.paidAmount || 0) - netAfterReturn) * 100) / 100;
          invoice.paidAmount = netAfterReturn;
          recordTreasuryTransaction(db, {
            accountId: 'main_safe',
            direction: 'in',
            category: 'supplier_payment',
            amount: cashRefundFromSupplier,
            referenceId: returnRec.returnNumber,
            title: `استرداد نقدي من المورد "${invoice.supplierName}" مقابل مرتجع مشتريات #${returnRec.returnNumber}`,
            recordedBy: reviewerLabel,
          });
        }

        syncInvoicePayableFields(invoice);

        try {
          postSupplyReturnJournal(
            db,
            invoice.invoiceNumber,
            invoice.supplierName,
            totalReturnAmount,
            cashRefundFromSupplier,
            'main_safe',
            reviewerLabel
          );
        } catch (jeErr) {
          console.warn('Supply return journal skipped:', jeErr);
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: auth.role || 'super_admin',
          action: 'supply_return',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `مرتجع مشتريات للمورد "${invoice.supplierName}" بقيمة ${totalReturnAmount} ج.م على فاتورة #${invoice.invoiceNumber} وخصم الكميات من المخزون`,
        });

        return NextResponse.json({
          success: true,
          invoice,
          supplyReturn: returnRec,
          message: `تم تسجيل مرتجع المورد بقيمة ${totalReturnAmount} ج.م وخصمه من المخزون وكشف حساب المورد`,
        });
      }

      // Action C: Standard Approve / Reject Flow
      if (invoice.status === 'approved' && targetStatus === 'approved') {
        return NextResponse.json(
          { error: 'الفاتورة معتمدة بالفعل وتمت إضافة كمياتها للمخزون مسبقاً' },
          { status: 400 }
        );
      }

      if (targetStatus === 'approved') {
        const approveLockErr = getAccountingLockError(new Date().toISOString(), db.settings, `اعتماد فاتورة التوريد #${invoice.invoiceNumber}`);
        if (approveLockErr) {
          return NextResponse.json({ error: approveLockErr }, { status: 423 });
        }
        const approvedNowIso = new Date().toISOString();
        const targetWh = body.warehouseId || 'wh-pos';
        // Atomic stock increment via immutable ledger + FEFO batch + certified WAC update
        for (const item of invoice.items) {
          const product = db.products.find((p) => p.id === item.productId);
          if (product) {
            const isUnitProd = product.sellingMode === 'unit' || item.sellingMode === 'unit';
            const incomingQty = Math.max(
              0,
              Number(
                item.actualScaleQty ??
                  (isUnitProd ? item.unitsCount ?? item.quantityUnits ?? item.quantityKg : item.quantityKg)
              ) || 0
            );
            const incomingCost = Math.max(
              0,
              Number(isUnitProd ? item.unitCost ?? item.costPerKg : item.costPerKg) || 0
            );
            const createdBatch = createInventoryBatch(db, {
              product,
              warehouseId: targetWh,
              sourceType: 'supply',
              sourceReferenceId: invoice.invoiceNumber,
              qty: incomingQty,
              unitCost: incomingCost,
              receivedAt: approvedNowIso,
              notes: `اعتماد توريد فاتورة #${invoice.invoiceNumber} (${invoice.supplierName})`,
            });
            applyStockMovement(db, {
              product,
              warehouseId: targetWh,
              movementType: 'supply_in',
              qtyDelta: incomingQty,
              inboundUnitCost: incomingCost > 0 ? incomingCost : undefined,
              referenceType: 'supply_invoice',
              referenceId: invoice.invoiceNumber,
              batchId: createdBatch?.id,
              actorUsername: auth.username || reviewerLabel,
              notes: `اعتماد توريد فاتورة #${invoice.invoiceNumber} (${invoice.supplierName})`,
              createdAt: approvedNowIso,
            });
          }
        }

        invoice.status = 'approved';
        invoice.reviewedAt = new Date().toISOString();
        invoice.reviewedBy = reviewerLabel;
        if (typeof body.adminNotes === 'string') {
          invoice.adminNotes = body.adminNotes.trim();
        }
        syncInvoicePayableFields(invoice);

        try {
          postSupplyApprovalJournal(db, invoice, reviewerLabel);
        } catch (jeErr) {
          console.warn('Supply approval journal skipped:', jeErr);
        }

        // Optional immediate partial/full payment on approval
        const upfrontPaid = Math.max(0, Math.round((Number(body.paidAmount) || 0) * 100) / 100);
        if (upfrontPaid > 0) {
          const actualUpfront = Math.min(invoice.totalAmount, upfrontPaid);
          const rawAccount = (body.accountId || body.paymentAccountId) as TreasuryAccountId;
          const accountId: TreasuryAccountId = TREASURY_ACCOUNT_META[rawAccount]
            ? rawAccount
            : 'main_safe';
          const paymentRec: SupplierPaymentRecord = {
            id: `sup-pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            supplierId: invoice.supplierId,
            supplierName: invoice.supplierName,
            amount: actualUpfront,
            paymentMethod: accountId === 'main_safe' ? 'cash' : 'bank_transfer',
            accountId,
            notes: 'دفعة سداد فورية عند اعتماد التوريد',
            recordedBy: reviewerLabel,
            createdAt: new Date().toISOString(),
          };
          invoice.paidAmount = actualUpfront;
          invoice.payments = [paymentRec, ...(invoice.payments || [])];
          syncInvoicePayableFields(invoice);
          db.supplierPayments.unshift(paymentRec);
          recordTreasuryTransaction(db, {
            accountId,
            direction: 'out',
            category: 'supplier_payment',
            amount: actualUpfront,
            referenceId: invoice.invoiceNumber,
            title: `سداد دفعة عند اعتماد فاتورة توريد #${invoice.invoiceNumber} (${invoice.supplierName})`,
            recordedBy: reviewerLabel,
          });
          try {
            postSupplierPaymentJournal(
              db,
              invoice.invoiceNumber,
              invoice.supplierName,
              actualUpfront,
              accountId,
              reviewerLabel,
              paymentRec.createdAt
            );
          } catch (jeErr) {
            console.warn('Upfront supplier payment journal skipped:', jeErr);
          }
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: auth.role || 'super_admin',
          action: 'supply_invoice_approve',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `اعتماد فاتورة التوريد #${invoice.invoiceNumber} للمورد "${invoice.supplierName}" بقيمة ${invoice.totalAmount} ج.م وتحديث تكلفة WAC والمخزون`,
        });

        sendStoreTelegramAlert(db.settings, 'supply_invoice', invoice).catch((e) =>
          console.error('Telegram supply approval error:', e)
        );

        return NextResponse.json({
          success: true,
          invoice,
          message: 'تم اعتماد فاتورة التوريد وتحديث المخزون وتكلفة الأصناف بنجاح',
        });
      }

      if (targetStatus === 'rejected') {
        if (invoice.status === 'approved') {
          return NextResponse.json(
            {
              error:
                'لا يمكن رفض فاتورة توريد معتمدة ومضافة للمخزون بالفعل — يرجى استخدام مرتجع المشتريات أو حذف الفاتورة غير المسددة لضمان سلامة المخزون.',
            },
            { status: 400 }
          );
        }
        invoice.status = 'rejected';
        invoice.reviewedAt = new Date().toISOString();
        invoice.reviewedBy = reviewerLabel;
        if (typeof body.adminNotes === 'string') {
          invoice.adminNotes = body.adminNotes.trim();
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: auth.role || 'super_admin',
          action: 'supply_invoice_reject',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `رفض فاتورة التوريد #${invoice.invoiceNumber} للمورد "${invoice.supplierName}"`,
        });

        return NextResponse.json({
          success: true,
          invoice,
          message: 'تم رفض فاتورة التوريد دون تعديل المخزون',
        });
      }

      return NextResponse.json({ error: 'حالة غير مدعومة' }, { status: 400 });
    });
  } catch (err: any) {
    console.error('Error in PATCH /api/supply-invoices:', err);
    return NextResponse.json(
      { error: 'فشل في تحديث حالة فاتورة التوريد', details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/supply-invoices?invoiceId=...
 * Super Admin / Admin only. Safely reverses inventory for approved unpaid invoices before deletion.
 */
export async function DELETE(request: Request) {
  try {
    await getDbAsync();
    const auth = verifyAdminRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ error: 'غير مصرح بالوصول (401)' }, { status: 401 });
    }
    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: حذف فواتير المشتريات متاح لمدير النظام فقط (403)' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const invoiceId = searchParams.get('invoiceId') || searchParams.get('id');
    if (!invoiceId) {
      return NextResponse.json({ error: 'معرف الفاتورة مطلوب' }, { status: 400 });
    }

    return await withDbTransaction(async (db) => {
      if (!Array.isArray(db.supplyInvoices)) {
        db.supplyInvoices = [];
      }
      const idx = db.supplyInvoices.findIndex(
        (inv) => inv.id === invoiceId || inv.invoiceNumber === invoiceId
      );
      if (idx === -1) {
        return NextResponse.json({ error: 'فاتورة التوريد غير موجودة' }, { status: 404 });
      }
      const invoice = db.supplyInvoices[idx];
      const delLockErr = getAccountingLockError(
        invoice.reviewedAt || invoice.createdAt,
        db.settings,
        `حذف فاتورة التوريد #${invoice.invoiceNumber}`
      );
      if (delLockErr) {
        return NextResponse.json({ error: delLockErr }, { status: 423 });
      }
      if ((invoice.paidAmount || 0) > 0) {
        return NextResponse.json(
          {
            error: `لا يمكن حذف الفاتورة #${invoice.invoiceNumber} لأنها تحتوي على دفعات مسددة (${invoice.paidAmount} ج.م) — يمكنك تعديلها بدلاً من الحذف`,
          },
          { status: 400 }
        );
      }

      if (invoice.status === 'approved') {
        for (const it of invoice.items || []) {
          const prod = db.products.find((p) => p.id === it.productId);
          if (!prod) continue;
          const isU = prod.sellingMode === 'unit' || it.sellingMode === 'unit';
          const qty = Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
          if (qty > 0) {
            applyStockMovement(db, {
              product: prod,
              warehouseId: 'wh-pos',
              movementType: 'supply_return_out',
              qtyDelta: -Math.abs(isU ? Math.round(qty) : Math.round(qty * 1000) / 1000),
              referenceType: 'supply_invoice',
              referenceId: invoice.invoiceNumber,
              actorUsername: auth.username || 'super_admin',
              notes: `عكس مخزون حذف فاتورة مشتريات #${invoice.invoiceNumber}`,
            });
          }
        }
        try {
          reverseJournalEntriesForReference(
            db,
            ['supply_approve'],
            invoice.invoiceNumber,
            `حذف فاتورة مشتريات #${invoice.invoiceNumber}`,
            auth.displayName || auth.username || 'super_admin',
            { skipLockCheck: true }
          );
        } catch (jeErr) {
          console.warn('Supply delete journal reversal skipped:', jeErr);
        }
      }

      db.supplyInvoices.splice(idx, 1);

      appendAuditLog(db, {
        actorUsername: auth.displayName || auth.username || 'super_admin',
        actorRole: auth.role || 'super_admin',
        action: 'supply_invoice_edit',
        targetType: 'supply_invoice',
        targetId: invoice.invoiceNumber,
        summary: `حذف فاتورة المشتريات #${invoice.invoiceNumber} (${invoice.supplierName}) بقيمة ${invoice.totalAmount} ج.م وعكس أثرها المخزني`,
      });

      return NextResponse.json({
        success: true,
        message: `تم حذف فاتورة المشتريات #${invoice.invoiceNumber} وعكس أثرها على المخزون بنجاح`,
      });
    });
  } catch (err: any) {
    console.error('Error in DELETE /api/supply-invoices:', err);
    return NextResponse.json(
      { error: 'فشل حذف فاتورة التوريد', details: err?.message },
      { status: 500 }
    );
  }
}
