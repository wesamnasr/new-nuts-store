/**
 * Unified Command #3: `executeSupply` (`src/core/commands/execute-supply.ts`)
 *
 * Single authoritative entry point for ALL Procurement & Accounts Payable mutations:
 *  - `create_supply`: Create supply invoice (+ optional `autoApprove`, scale variance, >5% price-hike alert, WAC & GL)
 *  - `patch_supply`: Approve, reject, full edit, supplier payment, and purchase return
 *  - `delete_supply`: Delete unpaid supply invoice with full stock & GL reversal
 */

import type { Product, SupplierPaymentRecord, TreasuryAccountId } from '@/types/store';
import { sendStoreTelegramAlert } from '@/lib/telegram';
import { recordTreasuryTransaction, TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { appendAuditLog } from '@/lib/audit-log';
import { applyStockMovement } from '@/lib/inventory-ledger';
import {
  postSupplierPaymentJournal,
  postSupplyApprovalJournal,
  reverseJournalEntriesForReference,
} from '@/lib/journal-engine';
import { computeSupplyInvoiceTotals } from '@/core/domain/supply-pricing';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  executeAtomicCommand,
} from './pipeline';
import { runCreateSupplyInTx } from './supply-create.helper';
import { applySupplyInboundItemInTx } from './supply-new-product.helper';
import {
  runSupplierAccountFifoPaymentInTx,
  runSupplierPaymentInTx,
  runSupplyEditInTx,
  runSupplyReturnInTx,
  syncInvoicePayableFields,
} from './supply-edit-return.helper';
import { runImportSupplyBatchInTx } from './supply-import.helper';
import { recordDeletedSyncIds } from './desktop-sync-types.helper';

export type SupplyCommand =
  | {
      mode: 'create_supply';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'import_supply_batch';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'patch_supply';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      mode: 'delete_supply';
      actor: CommandActor;
      invoiceId: string;
    };

export async function executeSupply(command: SupplyCommand): Promise<any> {
  if (command.mode === 'import_supply_batch') {
    const out = await executeAtomicCommand({}, (db) =>
      runImportSupplyBatchInTx(db, command.actor, command.body)
    );
    return {
      status: 200,
      payload: {
        success: true,
        ...out,
        message: `تم حقن ${out.importedCount} فاتورة شراء جديدة${
          out.updatedCount > 0 ? ` وتحديث ${out.updatedCount} فاتورة` : ''
        }${out.skippedExistingCount > 0 ? ` (تم تخطي ${out.skippedExistingCount} مكررة)` : ''}`,
      },
    };
  }

  if (command.mode === 'create_supply') {
    const clientKey =
      typeof command.body?.clientIdempotencyKey === 'string'
        ? command.body.clientIdempotencyKey.trim()
        : '';
    const txOut = await executeAtomicCommand<
      ReturnType<typeof runCreateSupplyInTx> & { duplicate?: boolean }
    >(
      clientKey
        ? {
            idempotency: {
              key: clientKey,
              scope: 'supply_create',
              resolveDuplicate: (db, prior) => {
                const existing = (db.supplyInvoices || []).find(
                  (inv) => inv.id === prior.referenceId
                );
                if (!existing) return undefined;
                return {
                  newInvoice: existing,
                  priceHikeAlerts: [],
                  createdProducts: [],
                  canAutoApprove: existing.status === 'approved',
                  settingsSnapshot: db.settings,
                  duplicate: true,
                };
              },
              extractRegistration: (out: { newInvoice?: { id?: string; invoiceNumber?: string } }) =>
                out?.newInvoice?.id
                  ? {
                      referenceId: out.newInvoice.id,
                      referenceNumber: out.newInvoice.invoiceNumber,
                    }
                  : undefined,
            },
          }
        : {},
      (db) => runCreateSupplyInTx(db, command.actor, command.body)
    );
    if (!txOut.duplicate) {
      sendStoreTelegramAlert(txOut.settingsSnapshot, 'supply_invoice', txOut.newInvoice).catch((e) =>
        console.error('Telegram supply notification error:', e)
      );
    }
    const createdCount = txOut.createdProducts?.length || 0;
    return {
      status: 201,
      payload: {
        success: true,
        invoice: txOut.newInvoice,
        priceHikeAlerts: txOut.priceHikeAlerts,
        createdProducts: txOut.createdProducts,
        message: txOut.canAutoApprove
          ? createdCount > 0
            ? `تم تسجيل واعتماد فاتورة التوريد وإضافة ${createdCount} منتج جديد للكتالوج وتحديث المخزون فوراً`
            : 'تم تسجيل واعتماد فاتورة التوريد وتحديث المخزون وتاريخ الطزاجة فوراً'
          : 'تم إنشاء وإرسال فاتورة التوريد بنجاح وهي قيد مراجعة واعتماد الإدارة',
      },
    };
  }

  if (command.mode === 'patch_supply') {
    const { actor, body } = command;
    const invoiceId = body.invoiceId || body.id;
    const action = body.action as string | undefined;
    const targetStatus = body.status;

    if (action === 'record_supplier_account_payment') {
      return await executeAtomicCommand({}, (db) =>
        runSupplierAccountFifoPaymentInTx(db, actor, body)
      );
    }

    if (!invoiceId) {
      throw new CommandError('طلب غير صالح: يجب تحديد معرف الفاتورة', 400);
    }
    if (!action && targetStatus !== 'approved' && targetStatus !== 'rejected') {
      throw new CommandError(
        'طلب غير صالح: يجب تحديد الحالة (approved أو rejected) أو نوع العملية',
        400
      );
    }

    const txOut = await executeAtomicCommand({}, (db) => {
      if (!Array.isArray(db.supplyInvoices)) db.supplyInvoices = [];
      if (!Array.isArray(db.supplierPayments)) db.supplierPayments = [];

      const invoice = db.supplyInvoices.find(
        (inv) => inv.id === invoiceId || inv.invoiceNumber === invoiceId
      );
      if (!invoice) {
        throw new CommandError('فاتورة التوريد المطلوبة غير موجودة (404 Not Found)', 404);
      }

      if (action === 'edit_invoice') {
        return { res: runSupplyEditInTx(db, actor, invoice, body), notifyApproved: false as const };
      }
      if (action === 'record_payment') {
        return {
          res: runSupplierPaymentInTx(db, actor, invoice, body),
          notifyApproved: false as const,
        };
      }
      if (action === 'create_supply_return') {
        return {
          res: runSupplyReturnInTx(db, actor, invoice, body),
          notifyApproved: false as const,
        };
      }

      const reviewerLabel = actor.displayName || actor.username || 'super_admin';
      if (invoice.status === 'approved' && targetStatus === 'approved') {
        throw new CommandError('الفاتورة معتمدة بالفعل وتمت إضافة كمياتها للمخزون مسبقاً', 400);
      }

      if (targetStatus === 'approved') {
        const approvedNowIso = new Date().toISOString();
        assertAccountingPeriodOpen(
          approvedNowIso,
          db.settings,
          `اعتماد فاتورة التوريد #${invoice.invoiceNumber}`
        );
        const targetWh = body.warehouseId || 'wh-pos';
        const materializedByTempId = new Map<string, Product>();
        const createdProducts: Array<{ id: string; name: string }> = [];
        const approvalSubtotal =
          typeof invoice.subtotalAmount === 'number'
            ? invoice.subtotalAmount
            : (invoice.items || []).reduce((s, it) => s + (Number(it.totalCost) || 0), 0);
        const approvalPricing = computeSupplyInvoiceTotals({
          subtotalAmount: approvalSubtotal,
          discountType: invoice.discountType,
          discountValue: invoice.discountValue ?? invoice.discountAmount,
          taxRatePercent: invoice.taxRatePercent,
        });

        for (const item of invoice.items) {
          const { createdProduct } = applySupplyInboundItemInTx(db, item, {
            nowIso: approvedNowIso,
            actor,
            invoiceNumber: invoice.invoiceNumber,
            supplierName: invoice.supplierName,
            targetWh,
            notesPrefix: 'اعتماد توريد فاتورة',
            materializedByTempId,
            landedCostFactor: approvalPricing.landedCostFactor,
          });
          if (createdProduct) {
            createdProducts.push({ id: createdProduct.id, name: createdProduct.name });
          }
        }

        invoice.status = 'approved';
        invoice.reviewedAt = approvedNowIso;
        invoice.reviewedBy = reviewerLabel;
        invoice.reviewedByUsername = actor.username || undefined;
        if (typeof body.adminNotes === 'string') invoice.adminNotes = body.adminNotes.trim();
        syncInvoicePayableFields(invoice);

        postSupplyApprovalJournal(db, invoice, reviewerLabel);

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
            createdAt: approvedNowIso,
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
          postSupplierPaymentJournal(
            db,
            invoice.invoiceNumber,
            invoice.supplierName,
            actualUpfront,
            accountId,
            reviewerLabel,
            paymentRec.createdAt
          );
        }

        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: actor.role || 'super_admin',
          action: 'supply_invoice_approve',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `اعتماد فاتورة التوريد #${invoice.invoiceNumber} للمورد "${invoice.supplierName}" بقيمة ${invoice.totalAmount} ج.م وتحديث تكلفة WAC والمخزون`,
        });

        return {
          res: {
            status: 200,
            payload: {
              success: true,
              invoice,
              createdProducts,
              message:
                createdProducts.length > 0
                  ? `تم اعتماد فاتورة التوريد وإضافة ${createdProducts.length} منتج جديد للكتالوج وتحديث المخزون والتكلفة بنجاح`
                  : 'تم اعتماد فاتورة التوريد وتحديث المخزون وتكلفة الأصناف بنجاح',
            },
          },
          notifyApproved: true as const,
          settingsSnapshot: db.settings,
          invoiceSnapshot: invoice,
        };
      }

      if (targetStatus === 'rejected') {
        if (invoice.status === 'approved') {
          throw new CommandError(
            'لا يمكن رفض فاتورة توريد معتمدة ومضافة للمخزون بالفعل — يرجى استخدام مرتجع المشتريات أو حذف الفاتورة غير المسددة لضمان سلامة المخزون.',
            400
          );
        }
        invoice.status = 'rejected';
        invoice.reviewedAt = new Date().toISOString();
        invoice.reviewedBy = reviewerLabel;
        invoice.reviewedByUsername = actor.username || undefined;
        if (typeof body.adminNotes === 'string') invoice.adminNotes = body.adminNotes.trim();
        appendAuditLog(db, {
          actorUsername: reviewerLabel,
          actorRole: actor.role || 'super_admin',
          action: 'supply_invoice_reject',
          targetType: 'supply_invoice',
          targetId: invoice.invoiceNumber,
          summary: `رفض فاتورة التوريد #${invoice.invoiceNumber} للمورد "${invoice.supplierName}"`,
        });
        return {
          res: {
            status: 200,
            payload: {
              success: true,
              invoice,
              message: 'تم رفض فاتورة التوريد دون تعديل المخزون',
            },
          },
          notifyApproved: false as const,
        };
      }

      throw new CommandError('حالة غير مدعومة', 400);
    });

    if (txOut.notifyApproved) {
      sendStoreTelegramAlert(txOut.settingsSnapshot, 'supply_invoice', txOut.invoiceSnapshot).catch(
        (e) => console.error('Telegram supply approval error:', e)
      );
    }
    return txOut.res;
  }

  // `delete_supply`
  const { actor, invoiceId } = command;
  if (!invoiceId) throw new CommandError('معرف الفاتورة مطلوب', 400);

  return await executeAtomicCommand({}, (db) => {
    if (!Array.isArray(db.supplyInvoices)) db.supplyInvoices = [];
    const idx = db.supplyInvoices.findIndex(
      (inv) => inv.id === invoiceId || inv.invoiceNumber === invoiceId
    );
    if (idx === -1) throw new CommandError('فاتورة التوريد غير موجودة', 404);
    const invoice = db.supplyInvoices[idx];
    assertAccountingPeriodOpen(
      invoice.reviewedAt || invoice.createdAt,
      db.settings,
      `حذف فاتورة التوريد #${invoice.invoiceNumber}`
    );
    if ((invoice.paidAmount || 0) > 0) {
      throw new CommandError(
        `لا يمكن حذف الفاتورة #${invoice.invoiceNumber} لأنها تحتوي على دفعات مسددة (${invoice.paidAmount} ج.م) — يمكنك تعديلها بدلاً من الحذف`,
        400
      );
    }

    if (invoice.status === 'approved') {
      for (const it of invoice.items || []) {
        const prod = db.products.find((p) => p.id === it.productId);
        if (!prod) continue;
        const isU = prod.sellingMode === 'unit' || it.sellingMode === 'unit';
        const qty =
          Number(it.actualScaleQty ?? (isU ? it.unitsCount ?? it.quantityKg : it.quantityKg)) || 0;
        if (qty > 0) {
          applyStockMovement(db, {
            product: prod,
            warehouseId: 'wh-pos',
            movementType: 'supply_return_out',
            qtyDelta: -Math.abs(isU ? Math.round(qty) : Math.round(qty * 1000) / 1000),
            referenceType: 'supply_invoice',
            referenceId: invoice.invoiceNumber,
            actorUsername: actor.username || 'super_admin',
            notes: `عكس مخزون حذف فاتورة مشتريات #${invoice.invoiceNumber}`,
          });
        }
      }
      reverseJournalEntriesForReference(
        db,
        ['supply_approve'],
        invoice.invoiceNumber,
        `حذف فاتورة مشتريات #${invoice.invoiceNumber}`,
        actor.displayName || actor.username || 'super_admin',
        { skipLockCheck: true }
      );
    }

    db.supplyInvoices.splice(idx, 1);
    recordDeletedSyncIds(db, 'supplyInvoices', [invoice.id]);
    appendAuditLog(db, {
      actorUsername: actor.displayName || actor.username || 'super_admin',
      actorRole: actor.role || 'super_admin',
      action: 'supply_invoice_edit',
      targetType: 'supply_invoice',
      targetId: invoice.invoiceNumber,
      summary: `حذف فاتورة المشتريات #${invoice.invoiceNumber} (${invoice.supplierName}) بقيمة ${invoice.totalAmount} ج.م وعكس أثرها المخزني`,
    });

    return {
      status: 200,
      payload: {
        success: true,
        message: `تم حذف فاتورة المشتريات #${invoice.invoiceNumber} وعكس أثرها على المخزون بنجاح`,
      },
    };
  });
}
