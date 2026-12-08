/**
 * Unified Command #4: `executeStockOps` (`src/core/commands/execute-stock-ops.ts`)
 *
 * Single authoritative entry point for ALL Inventory, Manufacturing & Catalog Stock mutations:
 *  - `single_adjustment`: Single product stocktake adjustment + atomic GL
 *  - `batch_count`: Batch physical inventory count + atomic GL
 *  - `roasting_batch`: Raw -> Roasted coffee production, shrinkage, WAC & atomic GL
 *  - `warehouse_transfer`: Paired inter-warehouse stock ledger transfer
 *  - `catalog_stock_sync`: Opening stock & stock edits from `PUT /api/store` + atomic GL
 *  - `erp_module_mutation`: Bulk price/cost update, ERP collections save, feature flags
 */

import type {
  InventoryAdjustment,
  InventoryAdjustmentReason,
  Product,
} from '@/types/store';
import { applyStockMovement, getProductEffectiveWac, nextDocumentSequence } from '@/lib/inventory-ledger';
import { postInventoryAdjustmentJournal } from '@/lib/journal-engine';
import { generateWeightsFromKiloPrice, getProductStockUnitLabel, isUnitProduct } from '@/lib/pricing';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { appendAuditLog } from '@/lib/audit-log';
import {
  CommandActor,
  CommandError,
  asAdminRole,
  assertAccountingPeriodOpen,
  executeAtomicCommand,
} from './pipeline';
import {
  ADJUSTMENT_REASON_LABELS,
  runRoastingBatchInTx,
  runWarehouseTransferInTx,
  syncCatalogProductsStockInTx,
} from './stock-roasting-sync.helper';
import { runStoreConfigUpdateInTx } from './store-update.helper';
import { recordCollectionDiffTombstones } from './desktop-sync-types.helper';

export { ADJUSTMENT_REASON_LABELS, syncCatalogProductsStockInTx };

export type StockOpsCommand =
  | {
      mode: 'single_adjustment';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'batch_count';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'roasting_batch';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'warehouse_transfer';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'catalog_stock_sync';
      actor: CommandActor;
      incomingProducts: Product[];
    }
  | {
      mode: 'erp_module_mutation';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'store_config_update';
      actor: CommandActor;
      body: Record<string, any>;
    };

export async function executeStockOps(command: StockOpsCommand): Promise<any> {
  if (command.mode === 'store_config_update') {
    const payload = await executeAtomicCommand({}, (db) =>
      runStoreConfigUpdateInTx(db, command.actor, command.body)
    );
    return { status: 200, payload };
  }
  if (command.mode === 'roasting_batch') {
    return await executeAtomicCommand({}, (db) =>
      runRoastingBatchInTx(db, command.actor, command.body)
    );
  }

  if (command.mode === 'warehouse_transfer') {
    return await executeAtomicCommand({}, (db) =>
      runWarehouseTransferInTx(db, command.actor, command.body)
    );
  }

  if (command.mode === 'catalog_stock_sync') {
    return await executeAtomicCommand({}, (db) => {
      syncCatalogProductsStockInTx(db, command.actor, command.incomingProducts);
      return { status: 200, payload: { success: true, products: db.products } };
    });
  }

  if (command.mode === 'erp_module_mutation') {
    const { actor, body } = command;
    const action = String(body.action || '');
    const isSuperAdmin = actor.role === 'super_admin' || actor.role === 'admin';

    return await executeAtomicCommand({}, (db) => {
      if ((action === 'bulk_price_update' || action === 'toggle_feature_flags') && !isSuperAdmin) {
        throw new CommandError(
          'عزل الأدوار: تعديل الأسعار الجماعي أو إعدادات الرقابة الحساسة متاح للمدير العام فقط (403)',
          403
        );
      }

      if (action === 'bulk_price_update') {
        const mode = body.mode === 'fixed' ? 'fixed' : 'percent';
        const value = Number(body.value || 0);
        const categoryId = String(body.categoryId || 'all');
        const targetField = body.targetField === 'cost' ? 'cost' : 'price';
        if (!Number.isFinite(value) || value === 0) {
          throw new CommandError('يرجى إدخال قيمة تعديل غير صفرية', 400);
        }
        if (targetField === 'cost') {
          assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'تعديل التكلفة الجماعي');
        }
        let updatedCount = 0;
        for (const prod of db.products) {
          if (categoryId !== 'all' && prod.categoryId !== categoryId) continue;
          if (isUnitProduct(prod)) {
            if (targetField === 'cost') {
              const curr = Number(prod.unitCost ?? prod.costPerKg ?? 0);
              const next = Math.max(
                0,
                Math.round(mode === 'percent' ? curr * (1 + value / 100) : curr + value)
              );
              prod.unitCost = next;
              prod.costPerKg = next;
            } else {
              const curr = Number(
                prod.unitPrice ?? prod.pricePerKg ?? prod.weights?.[0]?.price ?? 0
              );
              const next = Math.max(
                1,
                Math.round(mode === 'percent' ? curr * (1 + value / 100) : curr + value)
              );
              prod.unitPrice = next;
              prod.pricePerKg = next;
              if (Array.isArray(prod.weights) && prod.weights.length > 0) {
                prod.weights = prod.weights.map((w) => ({
                  ...w,
                  price: Math.max(1, Math.round((w.unitsCount || 1) * next)),
                }));
              }
            }
          } else if (targetField === 'cost') {
            const curr = Number(prod.costPerKg ?? 0);
            prod.costPerKg = Math.max(
              0,
              Math.round(mode === 'percent' ? curr * (1 + value / 100) : curr + value)
            );
          } else {
            const curr = Number(
              prod.pricePerKg ??
                prod.weights?.find((w) => (w.weightGrams || w.grams) === 1000)?.price ??
                0
            );
            const next = Math.max(
              1,
              Math.round(mode === 'percent' ? curr * (1 + value / 100) : curr + value)
            );
            prod.pricePerKg = next;
            prod.weights = generateWeightsFromKiloPrice(next, Math.round(next * 1.12));
          }
          updatedCount++;
        }
        appendAuditLog(db, {
          action: 'price_change',
          actorUsername: actor.username || 'admin',
          actorDisplayName: actor.displayName || 'الإدارة',
          actorRole: actor.role || 'super_admin',
          targetType: 'products',
          summary: `تعديل أسعار جماعي (${targetField === 'cost' ? 'التكلفة' : 'البيع'}) بقيمة ${value > 0 ? '+' : ''}${value}${mode === 'percent' ? '%' : ' ج.م'} على عدد (${updatedCount}) صنف`,
        });
        return { status: 200, payload: { success: true, updatedCount } };
      }

      if (action === 'save_collection') {
        const collection = String(body.collection || '');
        const items = body.items;
        if (!Array.isArray(items)) {
          throw new CommandError('قائمة العناصر غير صالحة', 400);
        }
        const allowed = new Set([
          'warehouses',
          'bomRecipes',
          'prepMethods',
          'productAddons',
          'deliveryCompanies',
          'suppliers',
          'employees',
          'diningHalls',
          'expenseCategories',
        ]);
        if (!allowed.has(collection)) {
          throw new CommandError('مجموعة بيانات غير معروفة', 400);
        }
        const prevCollectionItems = (db as unknown as Record<string, unknown>)[collection] as
          | Array<{ id?: string }>
          | undefined;
        recordCollectionDiffTombstones(
          db,
          collection,
          prevCollectionItems,
          items as Array<{ id?: string }>
        );
        (db as unknown as Record<string, unknown>)[collection] = items;
        appendAuditLog(db, {
          action: collection === 'bomRecipes' ? 'bom_update' : 'erp_master_update',
          actorUsername: actor.username || 'admin',
          actorDisplayName: actor.displayName || 'الإدارة',
          actorRole: actor.role || 'super_admin',
          targetType: collection,
          summary: `تحديث بيانات وحدة (${collection}) — عدد السجلات: ${items.length}`,
        });
        return { status: 200, payload: { success: true, collection, items } };
      }

      if (action === 'toggle_feature_flags') {
        db.settings = {
          ...db.settings,
          featureFlags: {
            ...(db.settings.featureFlags || {}),
            ...(typeof body.enableHallsAndTables === 'boolean'
              ? { enableHallsAndTables: body.enableHallsAndTables }
              : {}),
            ...(typeof body.enableBlindShiftClose === 'boolean'
              ? { enableBlindShiftClose: body.enableBlindShiftClose }
              : {}),
          },
        };
        return { status: 200, payload: { success: true, featureFlags: db.settings.featureFlags } };
      }

      throw new CommandError('عملية غير مدعومة', 400);
    });
  }

  if (command.mode === 'batch_count') {
    const { actor, body } = command;
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    if (rawEntries.length === 0) {
      throw new CommandError(
        'يرجى إدخال رصيد فعلي لصنف واحد على الأقل لاعتماد جلسة الجرد الجماعي',
        400
      );
    }
    const batchReason: InventoryAdjustmentReason =
      body.reason && ADJUSTMENT_REASON_LABELS[body.reason as InventoryAdjustmentReason]
        ? (body.reason as InventoryAdjustmentReason)
        : 'physical_count_discrepancy';
    const batchNotes = typeof body.notes === 'string' ? body.notes.trim() : '';

    return await executeAtomicCommand(
      { lockCheck: { contextLabel: 'جلسة الجرد الجماعي' } },
      (db) => {
        if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
        const batchNumber = nextDocumentSequence(db, 'inventory_batch_count', 'BC', 4);
        const adjustedBy = actor.displayName || actor.username || 'إدارة المحمصة';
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

          const wac = getProductEffectiveWac(product);
          const fallbackRetail = isUnitProduct(product)
            ? Number(product.unitPrice || product.pricePerKg || 0)
            : Number(product.pricePerKg || 0);
          const unitCost = wac > 0 ? wac : fallbackRetail > 0 ? Math.round(fallbackRetail * 0.65) : 300;
          const costImpact = Math.round(diffKg * unitCost * 100) / 100;
          batchNetCostImpact = Math.round((batchNetCostImpact + costImpact) * 100) / 100;

          const adjNum = `${batchNumber}-${createdAdjustments.length + 1}`;
          applyStockMovement(db, {
            product,
            movementType: 'stock_adjustment',
            qtyDelta: diffKg,
            referenceType: 'adjustment',
            referenceId: adjNum,
            actorUsername: actor.username || adjustedBy,
            notes: batchNotes
              ? `[جلسة جرد ${batchNumber}] ${batchNotes}`
              : `جلسة جرد جماعي #${batchNumber}`,
            createdAt: nowIso,
          });

          const adj: InventoryAdjustment = {
            id: `adj-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            adjustmentNumber: adjNum,
            productId: product.id,
            productName: product.name,
            previousStockKg: prevStock,
            newStockKg: targetStock,
            differenceKg: diffKg,
            unitCostPerKg: unitCost,
            totalCostImpact: costImpact,
            reason: batchReason,
            reasonLabel: ADJUSTMENT_REASON_LABELS[batchReason],
            notes: batchNotes
              ? `[جلسة جرد ${batchNumber}] ${batchNotes}`
              : `جلسة جرد جماعي #${batchNumber}`,
            adjustedBy,
            adjustedByRole: asAdminRole(actor.role),
            createdAt: nowIso,
          };
          db.inventoryAdjustments.unshift(adj);
          postInventoryAdjustmentJournal(db, adj, adjustedBy);
          createdAdjustments.push(adj);
        }

        if (createdAdjustments.length === 0) {
          throw new CommandError(
            'لم يتم العثور على أي فروق جرد بين الأرصدة المدخلة والأرصدة الحالية',
            400
          );
        }

        appendAuditLog(db, {
          action: 'inventory_adjustment',
          actorUsername: actor.username || 'admin',
          actorDisplayName: adjustedBy,
          actorRole: actor.role || 'super_admin',
          targetType: 'inventory_batch',
          targetId: batchNumber,
          summary: `اعتماد محضر جرد جماعي #${batchNumber} لـ ${createdAdjustments.length} صنف (صافي الأثر المالي: ${batchNetCostImpact} ج.م)`,
          afterValue: {
            batchNumber,
            updatedCount: createdAdjustments.length,
            netCostImpact: batchNetCostImpact,
          },
        });

        return {
          status: 201,
          payload: {
            success: true,
            batchNumber,
            updatedCount: createdAdjustments.length,
            netCostImpact: batchNetCostImpact,
            adjustments: createdAdjustments,
            message: `تم اعتماد محضر الجرد الجماعي #${batchNumber} وتحديث ${createdAdjustments.length} صنف بنجاح (صافي الأثر: ${batchNetCostImpact} ج.م)`,
          },
        };
      }
    );
  }

  // `single_adjustment`
  const { actor, body } = command;
  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const newStockKg = Number(body.newStockKg);
  const reason = body.reason as InventoryAdjustmentReason;
  if (!productId) {
    throw new CommandError('طلب غير صالح: يجب تحديد الصنف المراد تسوية جرده', 400);
  }
  if (isNaN(newStockKg) || newStockKg < 0) {
    throw new CommandError(
      'طلب غير صالح: يجب أن يكون الرصيد الجديد رقماً موجباً بالكيلوجرام (>= 0)',
      400
    );
  }
  if (!reason || !ADJUSTMENT_REASON_LABELS[reason]) {
    throw new CommandError(
      'طلب غير صالح: يجب اختيار سبب مشروع لتسوية الجرد (عجز جرد، هالك تحميص، تالف، ضيافة، أو تصحيح)',
      400
    );
  }

  const txOut = await executeAtomicCommand(
    { lockCheck: { contextLabel: 'تسوية جرد المخزون' } },
    (db) => {
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        throw new CommandError(
          'الصنف المطلوب تسوية جرده غير موجود في قاعدة البيانات (404 Not Found)',
          404
        );
      }

      const previousStockKg = typeof product.stockKg === 'number' ? product.stockKg : 0;
      const targetStockKg = Math.round(newStockKg * 1000) / 1000;
      const differenceKg = Math.round((targetStockKg - previousStockKg) * 1000) / 1000;
      if (Math.abs(differenceKg) < 0.0005) {
        throw new CommandError(
          'الرصيد الفعلي المدخل مطابق تماماً لرصيد السيستم الحالي (لا يوجد فارق للتسوية)',
          400
        );
      }
      const wac = getProductEffectiveWac(product);
      const fallbackRetail = isUnitProduct(product)
        ? Number(product.unitPrice || product.pricePerKg || 0)
        : Number(product.pricePerKg || 0);
      const unitCostPerKg =
        wac > 0 ? wac : fallbackRetail > 0 ? Math.round(fallbackRetail * 0.65) : 300;
      const unitLabel = getProductStockUnitLabel(product);
      const totalCostImpact = Math.round(differenceKg * unitCostPerKg * 100) / 100;
      const adjustmentNumber = nextDocumentSequence(db, 'inventory_adjustment', 'ADJ');
      const adjustedBy = actor.displayName || actor.username || 'إدارة المحمصة';

      applyStockMovement(db, {
        product,
        movementType: 'stock_adjustment',
        qtyDelta: differenceKg,
        referenceType: 'adjustment',
        referenceId: adjustmentNumber,
        actorUsername: actor.username || adjustedBy,
        notes: `${ADJUSTMENT_REASON_LABELS[reason]}${typeof body.notes === 'string' && body.notes.trim() ? ` — ${body.notes.trim()}` : ''}`,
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
        reasonLabel: ADJUSTMENT_REASON_LABELS[reason],
        notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
        adjustedBy,
        adjustedByRole: asAdminRole(actor.role),
        createdAt: new Date().toISOString(),
      };

      if (!Array.isArray(db.inventoryAdjustments)) db.inventoryAdjustments = [];
      db.inventoryAdjustments.unshift(newAdjustment);
      postInventoryAdjustmentJournal(db, newAdjustment, adjustedBy);

      appendAuditLog(db, {
        action: 'inventory_adjustment',
        actorUsername: actor.username || 'admin',
        actorDisplayName: adjustedBy,
        actorRole: actor.role || 'super_admin',
        targetType: 'product',
        targetId: product.id,
        summary: `تسوية جرد #${adjustmentNumber} لصنف «${product.name}» (${previousStockKg} ← ${targetStockKg} ${unitLabel} | ${ADJUSTMENT_REASON_LABELS[reason]})`,
        beforeValue: { stockKg: previousStockKg },
        afterValue: { stockKg: targetStockKg, differenceKg, totalCostImpact, reason },
      });

      return {
        settingsSnapshot: db.settings,
        newAdjustment,
        payload: {
          success: true,
          adjustment: newAdjustment,
          product: {
            id: product.id,
            name: product.name,
            stockKg: product.stockKg,
            inStock: product.inStock,
            costPerKg: product.costPerKg,
            unitCost: product.unitCost,
          },
          message: `تم تسجيل حركة تسوية الجرد #${adjustmentNumber} لصنف «${product.name}» وتحديث الرصيد الفعلي إلى ${targetStockKg} ${unitLabel} بنجاح`,
        },
      };
    }
  );

  sendStoreTelegramAlert(
    txOut.settingsSnapshot,
    'inventory_adjustment',
    txOut.newAdjustment
  ).catch((e) => console.error('Telegram inventory adjustment alert error:', e));

  return { status: 201, payload: txOut.payload };
}
