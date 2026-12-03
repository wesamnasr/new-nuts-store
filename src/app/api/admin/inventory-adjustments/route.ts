import { NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { queryInventoryAndVelocityDirect } from '@/lib/relational-queries';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { appendAuditLog } from '@/lib/audit-log';
import { getAccountingLockError } from '@/lib/accounting-lock';
import { computeInventoryVelocities } from '@/lib/inventory-velocity';
import { applyStockMovement, nextDocumentSequence } from '@/lib/inventory-ledger';
import { createInventoryBatch } from '@/lib/batch-fefo';
import { postInventoryAdjustmentJournal } from '@/lib/journal-engine';
import {
  InventoryAdjustment,
  InventoryAdjustmentReason,
  RoastingBatch,
} from '@/types/store';

export const dynamic = 'force-dynamic';

const REASON_LABELS: Record<InventoryAdjustmentReason, string> = {
  physical_count_discrepancy: 'تسوية جرد دوري (عجز / زيادة)',
  roasting_shrinkage: 'هالك تحميص طبيعي (تبخر رطوبة)',
  damaged_spoilage: 'تالف / كسر / منتهي الصلاحية',
  sample_hospitality: 'ضيافة وتذوق بالفرع',
  correction: 'تصحيح خطأ إدخال رصيد سابق',
};

/**
 * GET /api/admin/inventory-adjustments
 * RBAC Matrix:
 * - Unauthenticated: 401 Unauthorized
 * - Cashier / Delivery Rider: 403 Forbidden
 * - Accountant: 200 OK (Read-Only Audit Ledger)
 * - Super Admin / Admin: 200 OK (Full Access)
 */
export async function GET(request: Request) {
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
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بالاطلاع على تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role === 'cashier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: كاشير الصالة غير مصرح له بالاطلاع على دفتر تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const { products, adjustments, roastingBatches, recent7DayOrders, settings } =
      await queryInventoryAndVelocityDirect();

    const canView =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      hasRolePermission(auth.role, 'accounting_portal', settings, auth.customRoleId) ||
      hasRolePermission(auth.role, 'operations', settings, auth.customRoleId);

    if (!canView) {
      return NextResponse.json(
        { error: 'عزل الأدوار: هذا الحساب غير مصرح له باستعراض دفتر تسويات الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    const velocities = computeInventoryVelocities(products, recent7DayOrders);

    return NextResponse.json({
      success: true,
      adjustments,
      roastingBatches,
      velocities,
      totalCount: adjustments.length,
      netCostImpact: Math.round(
        adjustments.reduce((sum, a) => sum + (a.totalCostImpact || 0), 0) * 100
      ) / 100,
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/inventory-adjustments:', err);
    return NextResponse.json(
      { error: 'فشل في استرجاع سجلات تسوية الجرد', details: err?.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/inventory-adjustments
 * RBAC Matrix:
 * - Unauthenticated: 401 Unauthorized
 * - Cashier / Delivery Rider / Supplier: 403 Forbidden
 * - Accountant: 403 Forbidden (Accountant is strictly Read-Only Auditor)
 * - Super Admin / Admin: 201 Created (Atomic Stock Adjustment)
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
        { error: 'عزل الأدوار: مندوب التوصيل غير مصرح له بإجراء تسويات جرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role === 'cashier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: كاشير الصالة غير مصرح له بتعديل أرصدة الجرد (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role === 'accountant') {
      return NextResponse.json(
        {
          error:
            'عزل الأدوار: المحاسب يتمتع بصلاحية تدقيق وقراءة فقط وممنوع من إنشاء تسويات جرد للمخزون (403 Forbidden)',
        },
        { status: 403 }
      );
    }

    if (auth.role === 'supplier') {
      return NextResponse.json(
        { error: 'عزل الأدوار: المورد غير مصرح له بإجراء تسويات جرد المخزون الداخلي (403 Forbidden)' },
        { status: 403 }
      );
    }

    if (auth.role !== 'super_admin' && auth.role !== 'admin') {
      return NextResponse.json(
        { error: 'عزل الأدوار: تسوية الجرد مخصصة لمدير النظام فقط (403 Forbidden)' },
        { status: 403 }
      );
    }

    const body = await request.json();

    // ─── ACTION A: BATCH PHYSICAL INVENTORY COUNT (جلسة الجرد الدوري الجماعية) ───
    if (body.action === 'batch_count') {
      const rawEntries = Array.isArray(body.entries) ? body.entries : [];
      if (rawEntries.length === 0) {
        return NextResponse.json(
          { error: 'يرجى إدخال رصيد فعلي لصنف واحد على الأقل لاعتماد جلسة الجرد الجماعي' },
          { status: 400 }
        );
      }
      const batchReason: InventoryAdjustmentReason =
        body.reason && REASON_LABELS[body.reason as InventoryAdjustmentReason]
          ? (body.reason as InventoryAdjustmentReason)
          : 'physical_count_discrepancy';
      const batchNotes = typeof body.notes === 'string' ? body.notes.trim() : '';

      return await withDbTransaction(async (db) => {
        const lockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'جلسة الجرد الجماعي');
        if (lockErr) {
          return NextResponse.json({ error: lockErr }, { status: 423 });
        }
        if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
        const batchNumber = `BC-${Math.floor(1000 + Math.random() * 9000)}`;
        const adjustedBy = auth.displayName || auth.username || 'إدارة المحمصة';
        const nowIso = new Date().toISOString();
        const createdAdjustments: InventoryAdjustment[] = [];
        let batchNetCostImpact = 0;

        for (const row of rawEntries) {
          const pid = typeof row?.productId === 'string' ? row.productId.trim() : '';
          const nextStock = Number(row?.newStockKg);
          if (!pid || !Number.isFinite(nextStock) || nextStock < 0) continue;
          const product = db.products.find((p) => p.id === pid);
          if (!product) continue;

          const prevStock = typeof product.stockKg === 'number' ? product.stockKg : 0;
          const targetStock = Math.round(nextStock * 1000) / 1000;
          const diffKg = Math.round((targetStock - prevStock) * 1000) / 1000;
          if (Math.abs(diffKg) < 0.0005) continue;

          const unitCost =
            typeof product.costPerKg === 'number' && product.costPerKg > 0
              ? product.costPerKg
              : typeof product.pricePerKg === 'number'
                ? Math.round(product.pricePerKg * 0.65)
                : 300;
          const costImpact = Math.round(diffKg * unitCost * 100) / 100;
          batchNetCostImpact = Math.round((batchNetCostImpact + costImpact) * 100) / 100;

          const adjNum = `${batchNumber}-${createdAdjustments.length + 1}`;
          applyStockMovement(db, {
            product,
            movementType: 'stock_adjustment',
            qtyDelta: diffKg,
            referenceType: 'adjustment',
            referenceId: adjNum,
            actorUsername: auth.username || adjustedBy,
            notes: batchNotes ? `[جلسة جرد ${batchNumber}] ${batchNotes}` : `جلسة جرد جماعي #${batchNumber}`,
            createdAt: nowIso,
          });

          const adj: InventoryAdjustment = {
            id: `adj-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            adjustmentNumber: `${batchNumber}-${createdAdjustments.length + 1}`,
            productId: product.id,
            productName: product.name,
            previousStockKg: prevStock,
            newStockKg: targetStock,
            differenceKg: diffKg,
            unitCostPerKg: unitCost,
            totalCostImpact: costImpact,
            reason: batchReason,
            reasonLabel: REASON_LABELS[batchReason],
            notes: batchNotes ? `[جلسة جرد ${batchNumber}] ${batchNotes}` : `جلسة جرد جماعي #${batchNumber}`,
            adjustedBy,
            adjustedByRole: auth.role || 'super_admin',
            createdAt: nowIso,
          };
          db.inventoryAdjustments.unshift(adj);
          try {
            postInventoryAdjustmentJournal(db, adj, adjustedBy);
          } catch (jeErr) {
            console.warn('Batch adjustment journal skipped:', jeErr);
          }
          createdAdjustments.push(adj);
        }

        if (createdAdjustments.length === 0) {
          return NextResponse.json(
            { error: 'لم يتم العثور على أي فروق جرد بين الأرصدة المدخلة والأرصدة الحالية' },
            { status: 400 }
          );
        }

        appendAuditLog(db, {
          action: 'inventory_adjustment',
          actorUsername: auth.username || 'admin',
          actorDisplayName: adjustedBy,
          actorRole: auth.role || 'super_admin',
          targetType: 'inventory_batch',
          targetId: batchNumber,
          summary: `اعتماد محضر جرد جماعي #${batchNumber} لـ ${createdAdjustments.length} صنف (صافي الأثر المالي: ${batchNetCostImpact} ج.م)`,
          afterValue: {
            batchNumber,
            updatedCount: createdAdjustments.length,
            netCostImpact: batchNetCostImpact,
          },
        });

        return NextResponse.json(
          {
            success: true,
            batchNumber,
            updatedCount: createdAdjustments.length,
            netCostImpact: batchNetCostImpact,
            adjustments: createdAdjustments,
            message: `تم اعتماد محضر الجرد الجماعي #${batchNumber} وتحديث ${createdAdjustments.length} صنف بنجاح (صافي الأثر: ${batchNetCostImpact} ج.م)`,
          },
          { status: 201 }
        );
      });
    }

    // ─── ACTION B: ROASTING PRODUCTION BATCH & SHRINKAGE (أمر تحميص وحساب الفاقد) ───
    if (body.action === 'roasting_batch') {
      const rawProductId = typeof body.rawProductId === 'string' ? body.rawProductId.trim() : '';
      const roastedProductId =
        typeof body.roastedProductId === 'string' && body.roastedProductId.trim()
          ? body.roastedProductId.trim()
          : rawProductId;
      const rawInputKg = Math.round((Number(body.rawInputKg) || 0) * 1000) / 1000;
      const roastedOutputKg = Math.round((Number(body.roastedOutputKg) || 0) * 1000) / 1000;
      const extraRoastingCostEgp = Math.max(
        0,
        Math.round((Number(body.extraRoastingCostEgp) || 0) * 100) / 100
      );
      const roastLevel = typeof body.roastLevel === 'string' ? body.roastLevel.trim() : undefined;
      const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;

      if (!rawProductId || rawInputKg <= 0 || roastedOutputKg <= 0) {
        return NextResponse.json(
          { error: 'يرجى تحديد الصنف الخام وإدخال الوزن الخام الداخل والوزن المحمص الناتج (> 0)' },
          { status: 400 }
        );
      }
      if (roastedOutputKg > rawInputKg) {
        return NextResponse.json(
          { error: 'الوزن المحمص الناتج لا يمكن أن يتجاوز الوزن الخام الداخل إلى المحمصة' },
          { status: 400 }
        );
      }

      return await withDbTransaction(async (db) => {
        const lockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'أمر التحميص الإنتاجي');
        if (lockErr) {
          return NextResponse.json({ error: lockErr }, { status: 423 });
        }
        const rawProd = db.products.find((p) => p.id === rawProductId);
        const roastedProd = db.products.find((p) => p.id === roastedProductId);
        if (!rawProd || !roastedProd) {
          return NextResponse.json({ error: 'الصنف الخام أو الصنف المحمص غير موجود' }, { status: 404 });
        }

        const prevRawStock = typeof rawProd.stockKg === 'number' ? Math.max(0, rawProd.stockKg) : 0;
        if (prevRawStock + 1e-6 < rawInputKg) {
          return NextResponse.json(
            {
              error: `رصيد الصنف الخام «${rawProd.name}» الحالي (${prevRawStock} كجم) أقل من كمية التحميص المطلوبة (${rawInputKg} كجم)`,
            },
            { status: 400 }
          );
        }

        const rawUnitCostPerKg =
          typeof rawProd.costPerKg === 'number' && rawProd.costPerKg > 0
            ? rawProd.costPerKg
            : typeof rawProd.pricePerKg === 'number'
              ? Math.round(rawProd.pricePerKg * 0.65)
              : 300;
        const shrinkageKg = Math.round((rawInputKg - roastedOutputKg) * 1000) / 1000;
        const shrinkagePercent = Math.round((shrinkageKg / rawInputKg) * 1000) / 10;
        const totalBatchInputCost = rawInputKg * rawUnitCostPerKg + extraRoastingCostEgp;
        const effectiveRoastedCostPerKg =
          Math.round((totalBatchInputCost / roastedOutputKg) * 100) / 100;

        const nowIso = new Date().toISOString();
        const performedBy = auth.displayName || auth.username || 'إدارة المحمصة';
        const batchNumber = nextDocumentSequence(db, 'roasting_batch', 'RST');

        // 1. Deduct raw input & add roasted output via immutable stock ledger + FEFO lot batch
        applyStockMovement(db, {
          product: rawProd,
          movementType: 'roasting_raw_out',
          qtyDelta: -rawInputKg,
          referenceType: 'roasting_batch',
          referenceId: batchNumber,
          actorUsername: auth.username || performedBy,
          notes: `سحب خام لأمر تحميص #${batchNumber}`,
          createdAt: nowIso,
        });
        const roastedLot = createInventoryBatch(db, {
          product: roastedProd,
          warehouseId: 'wh-pos',
          sourceType: 'roasting',
          sourceReferenceId: batchNumber,
          qty: roastedOutputKg,
          unitCost: effectiveRoastedCostPerKg,
          receivedAt: nowIso,
          roastedAt: nowIso,
          notes: `إنتاج محمص لأمر تحميص #${batchNumber} (فاقد ${shrinkagePercent}%)`,
        });
        applyStockMovement(db, {
          product: roastedProd,
          movementType: 'roasting_output_in',
          qtyDelta: roastedOutputKg,
          inboundUnitCost: effectiveRoastedCostPerKg,
          referenceType: 'roasting_batch',
          referenceId: batchNumber,
          batchId: roastedLot?.id,
          actorUsername: auth.username || performedBy,
          notes: `إنتاج محمص لأمر تحميص #${batchNumber} (فاقد ${shrinkagePercent}%)`,
          createdAt: nowIso,
        });

        const newBatch: RoastingBatch = {
          id: `rst-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          batchNumber,
          rawProductId: rawProd.id,
          rawProductName: rawProd.name,
          rawInputKg,
          rawUnitCostPerKg,
          roastedProductId: roastedProd.id,
          roastedProductName: roastedProd.name,
          roastedOutputKg,
          shrinkageKg,
          shrinkagePercent,
          extraRoastingCostEgp: extraRoastingCostEgp > 0 ? extraRoastingCostEgp : undefined,
          effectiveRoastedCostPerKg,
          roastLevel,
          notes,
          performedBy,
          createdAt: nowIso,
        };

        if (!Array.isArray(db.roastingBatches)) db.roastingBatches = [];
        db.roastingBatches.unshift(newBatch);

        // Also record roasting shrinkage in inventoryAdjustments for financial shrinkage reporting
        if (shrinkageKg > 0) {
          if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
          db.inventoryAdjustments.unshift({
            id: `adj-rst-${Date.now()}`,
            adjustmentNumber: batchNumber,
            productId: rawProd.id,
            productName: rawProd.name,
            previousStockKg: prevRawStock,
            newStockKg: typeof rawProd.stockKg === 'number' ? rawProd.stockKg : 0,
            differenceKg: -shrinkageKg,
            unitCostPerKg: rawUnitCostPerKg,
            totalCostImpact: Math.round(-shrinkageKg * rawUnitCostPerKg * 100) / 100,
            reason: 'roasting_shrinkage',
            reasonLabel: REASON_LABELS.roasting_shrinkage,
            notes: `فاقد تحميص دفعة #${batchNumber} (${rawInputKg} كجم خام ← ${roastedOutputKg} كجم محمص | فاقد ${shrinkagePercent}%)`,
            adjustedBy: performedBy,
            adjustedByRole: auth.role || 'super_admin',
            createdAt: nowIso,
          });
        }

        appendAuditLog(db, {
          action: 'roasting_batch',
          actorUsername: auth.username || 'admin',
          actorDisplayName: performedBy,
          actorRole: auth.role || 'super_admin',
          targetType: 'roasting_batch',
          targetId: batchNumber,
          summary: `أمر تحميص #${batchNumber}: ${rawInputKg} كجم «${rawProd.name}» ← ${roastedOutputKg} كجم «${roastedProd.name}» (فاقد ${shrinkageKg} كجم / ${shrinkagePercent}% • التكلفة الحقيقية: ${effectiveRoastedCostPerKg} ج.م/كجم)`,
          afterValue: {
            batchNumber,
            rawInputKg,
            roastedOutputKg,
            shrinkageKg,
            shrinkagePercent,
            effectiveRoastedCostPerKg,
          },
        });

        return NextResponse.json(
          {
            success: true,
            batch: newBatch,
            message: `تم اعتماد أمر التحميص #${batchNumber}: صافي المحمص ${roastedOutputKg} كجم بفاقد ${shrinkagePercent}% وتكلفة حقيقية ${effectiveRoastedCostPerKg} ج.م/كجم`,
          },
          { status: 201 }
        );
      });
    }

    const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
    const newStockKg = Number(body.newStockKg);
    const reason = body.reason as InventoryAdjustmentReason;

    if (!productId) {
      return NextResponse.json(
        { error: 'طلب غير صالح: يجب تحديد الصنف المراد تسوية جرده' },
        { status: 400 }
      );
    }

    if (isNaN(newStockKg) || newStockKg < 0) {
      return NextResponse.json(
        { error: 'طلب غير صالح: يجب أن يكون الرصيد الجديد رقماً موجباً بالكيلوجرام (>= 0)' },
        { status: 400 }
      );
    }

    if (!reason || !REASON_LABELS[reason]) {
      return NextResponse.json(
        {
          error:
            'طلب غير صالح: يجب اختيار سبب مشروع لتسوية الجرد (عجز جرد، هالك تحميص، تالف، ضيافة، أو تصحيح)',
        },
        { status: 400 }
      );
    }

    return await withDbTransaction(async (db) => {
      const lockErr = getAccountingLockError(new Date().toISOString(), db.settings, 'تسوية جرد المخزون');
      if (lockErr) {
        return NextResponse.json({ error: lockErr }, { status: 423 });
      }
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        return NextResponse.json(
          { error: 'الصنف المطلوب تسوية جرده غير موجود في قاعدة البيانات (404 Not Found)' },
          { status: 404 }
        );
      }

      const previousStockKg =
        typeof product.stockKg === 'number' ? product.stockKg : 0;
      const targetStockKg = Math.round(newStockKg * 1000) / 1000;
      const differenceKg = Math.round((targetStockKg - previousStockKg) * 1000) / 1000;

      const unitCostPerKg =
        typeof product.costPerKg === 'number' && product.costPerKg > 0
          ? product.costPerKg
          : typeof product.pricePerKg === 'number'
            ? Math.round(product.pricePerKg * 0.65)
            : 300;

      const totalCostImpact = Math.round(differenceKg * unitCostPerKg * 100) / 100;
      const adjustmentNumber = nextDocumentSequence(db, 'inventory_adjustment', 'ADJ');
      const adjustedBy = auth.displayName || auth.username || 'إدارة المحمصة';

      // Atomic mutation via immutable stock ledger
      applyStockMovement(db, {
        product,
        movementType: 'stock_adjustment',
        qtyDelta: differenceKg,
        referenceType: 'adjustment',
        referenceId: adjustmentNumber,
        actorUsername: auth.username || adjustedBy,
        notes: `${REASON_LABELS[reason]}${typeof body.notes === 'string' && body.notes.trim() ? ` — ${body.notes.trim()}` : ''}`,
      });

      const newAdjustment: InventoryAdjustment = {
        id: `adj-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        adjustmentNumber,
        productId: product.id,
        productName: product.name,
        previousStockKg,
        newStockKg: targetStockKg,
        differenceKg,
        unitCostPerKg,
        totalCostImpact,
        reason,
        reasonLabel: REASON_LABELS[reason],
        notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
        adjustedBy,
        adjustedByRole: auth.role || 'super_admin',
        createdAt: new Date().toISOString(),
      };

      if (!Array.isArray(db.inventoryAdjustments)) {
        db.inventoryAdjustments = [];
      }
      db.inventoryAdjustments.unshift(newAdjustment);
      try {
        postInventoryAdjustmentJournal(db, newAdjustment, adjustedBy);
      } catch (jeErr) {
        console.warn('Single adjustment journal skipped:', jeErr);
      }

      appendAuditLog(db, {
        action: 'inventory_adjustment',
        actorUsername: auth.username || 'admin',
        actorDisplayName: adjustedBy,
        actorRole: auth.role || 'super_admin',
        targetType: 'product',
        targetId: product.id,
        summary: `تسوية جرد #${adjustmentNumber} لصنف «${product.name}» (${previousStockKg} ← ${targetStockKg} كجم | ${REASON_LABELS[reason]})`,
        beforeValue: { stockKg: previousStockKg },
        afterValue: { stockKg: targetStockKg, differenceKg, totalCostImpact, reason },
      });

      // Instant Telegram Alert (non-blocking)
      sendStoreTelegramAlert(db.settings, 'inventory_adjustment', newAdjustment).catch((e) =>
        console.error('Telegram inventory adjustment alert error:', e)
      );

      return NextResponse.json(
        {
          success: true,
          adjustment: newAdjustment,
          product: {
            id: product.id,
            name: product.name,
            stockKg: product.stockKg,
            inStock: product.inStock,
            costPerKg: product.costPerKg,
          },
          message: `تم تسجيل حركة تسوية الجرد #${adjustmentNumber} لصنف «${product.name}» وتحديث الرصيد الفعلي إلى ${targetStockKg} كجم بنجاح`,
        },
        { status: 201 }
      );
    });
  } catch (err: any) {
    console.error('Error in POST /api/admin/inventory-adjustments:', err);
    return NextResponse.json(
      { error: 'فشل في تنفيذ تسوية الجرد', details: err?.message },
      { status: 500 }
    );
  }
}
