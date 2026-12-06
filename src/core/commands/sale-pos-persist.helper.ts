/**
 * POS Sale Persistence, Ledger Depletion, GL & Shift Update Helper (`src/core/commands/sale-pos-persist.helper.ts`)
 */

import type { DatabaseSchema, Order } from '@/types/store';
import { buildSignedEtaReceiptV12 } from '@/lib/eta-ereceipt';
import { registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { appendAuditLog } from '@/lib/audit-log';
import { recordOrderElectronicTreasury } from '@/lib/treasury';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import { applyOrderPackagingDeltaToShift } from '@/lib/packaging-custody';
import { computeExpectedDrawerCash } from '@/services/pos/shift-helpers.service';
import type { LowStockAlertItem } from '@/lib/telegram';
import type { CommandActor } from './pipeline';
import type { PreparedPosSale } from './sale-pos-checkout.helper';
import { countCupsSoldInItems, depletePosItemsStock } from './sale-items.helper';

export function persistPosSaleAndShift(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>,
  cleanClientOrderId: string,
  prep: PreparedPosSale
): { createdOrder: Order; crossedLowStockAlerts: LowStockAlertItem[] } {
  const { activeShift } = prep;
  const chairNumber = body.chairNumber ? (Number(body.chairNumber) as 1 | 2 | 3 | 4) : undefined;
  const addressLabel =
    prep.posOrderType === 'glass_bar_dine_in'
      ? `داخل صالة الفرع — طاولة/كرسي رقم ${chairNumber || 1}`
      : prep.posOrderType === 'whatsapp_online'
        ? body.address?.trim() ||
          `طلب واتساب / سوشيال أونلاين — ${db.settings.cityName || 'الفرع الرئيسي'}`
        : prep.posOrderType === 'phone_delivery'
          ? body.address || `توصيل دليفري سريع — ${db.settings.cityName || 'المدينة'}`
          : 'استلام فوري من كاشير الفرع';

  const actorUsername = actor.username || actor.staffId || activeShift?.cashierId || 'cash';
  const actorDisplayName =
    actor.displayName ||
    activeShift?.cashierName ||
    body.cashierName ||
    actor.username ||
    'كاشير نقطة البيع';

  const createdOrder: Order = {
    id: cleanClientOrderId || `pos-ord-${Date.now()}`,
    orderNumber: prep.orderNumber,
    orderSource: prep.isWhatsappOnline ? 'online' : 'pos',
    posOrderType: prep.posOrderType,
    chairNumber,
    registerId: activeShift?.registerId || body.registerId || 'reg-1',
    registerName: activeShift?.registerName || body.registerName,
    cashierId: actorUsername,
    cashierName: actorDisplayName,
    createdByUsername: actorUsername,
    createdByDisplayName: actorDisplayName,
    shiftId: activeShift?.id,
    customerName: prep.customerName,
    customerPhone: prep.customerPhone || '01000000000',
    governorate: db.settings.cityName || 'الفرع الرئيسي',
    address: addressLabel,
    notes: body.notes?.trim() || undefined,
    deliveryMethod:
      prep.posOrderType === 'phone_delivery' || prep.isWhatsappOnline
        ? 'bandar_fast'
        : 'store_pickup',
    items: prep.verifiedItems,
    subtotal: prep.subtotal,
    shippingCost: prep.shippingCost,
    discountAmount: prep.discountAmount,
    couponCode: prep.appliedCouponCode,
    ...(prep.isCashierManualDiscount
      ? {
          manualDiscountReason: prep.manualDiscountReason,
          manualDiscountApprovedBy: prep.manualDiscountApprovedBy,
        }
      : {}),
    ...(prep.outOfStockOverrideRequested && prep.depletedItemsNames.length > 0
      ? { allowOutOfStockOverride: true }
      : {}),
    vipRedeemedAmount: prep.vipWalletRedeemed,
    vipWalletRedeemed: prep.vipWalletRedeemed,
    vipCashbackEarned: prep.vipCashbackEarned,
    ...(prep.isPhoneDeliveryCod && prep.vipCashbackEarned > 0
      ? { vipCashbackPending: true, vipCashbackAwarded: false }
      : { vipCashbackPending: false, vipCashbackAwarded: prep.vipCashbackEarned > 0 }),
    ...(prep.taxBreakdown.taxEnabled
      ? {
          taxAmount: prep.taxBreakdown.taxAmount,
          taxRatePercent: prep.taxBreakdown.taxRatePercent,
          taxInclusive: prep.taxBreakdown.taxInclusive,
        }
      : {}),
    total: prep.finalTotal,
    cashTendered: prep.cashTendered,
    changeDue: prep.changeDue,
    rawCostTotal: prep.rawCostTotal,
    netProfitEgp: prep.netProfitEgp,
    paymentMethod: prep.paymentMethod,
    ...(prep.paymentMethod === 'split' ? { paymentSplits: prep.rawSplits } : {}),
    ...(prep.creditPortion > 0 ? { creditDueAmount: prep.creditPortion, creditPaidAmount: 0 } : {}),
    ...(prep.isPhoneDeliveryCod ? { riderCodSettled: false } : {}),
    paymentReference: body.paymentReference?.trim() || undefined,
    ...(cleanClientOrderId ? { clientIdempotencyKey: cleanClientOrderId } : {}),
    status:
      prep.posOrderType === 'phone_delivery' || prep.isWhatsappOnline
        ? 'roasting_packing'
        : 'delivered',
    createdAt: prep.nowIso,
  };

  if (prep.taxBreakdown.taxEnabled) {
    const prevEtaOrder = (db.orders || []).find((o) =>
      Boolean(o.etaCanonicalHash || o.etaReceiptUuid)
    );
    const previousUUID = prevEtaOrder?.etaCanonicalHash || prevEtaOrder?.etaReceiptUuid || '';
    const signedEta = buildSignedEtaReceiptV12(createdOrder, db.settings, previousUUID);
    createdOrder.etaReceiptUuid = signedEta.uuid;
    createdOrder.etaCanonicalHash = signedEta.uuid;
    createdOrder.etaPreviousUuid = previousUUID || undefined;
    createdOrder.etaSubmissionStatus = 'pending';
  }

  const crossedLowStockAlerts: LowStockAlertItem[] = [];
  depletePosItemsStock(
    db,
    prep.verifiedItems,
    crossedLowStockAlerts,
    createdOrder.warehouseId || 'wh-pos',
    createdOrder.orderNumber,
    actor.username || 'cashier'
  );

  db.orders.unshift(createdOrder);
  if (cleanClientOrderId) {
    registerIdempotencyKey(db, cleanClientOrderId, {
      referenceId: createdOrder.id,
      referenceNumber: createdOrder.orderNumber,
      scope: 'pos_sale',
    });
  }

  if (prep.isCashierManualDiscount) {
    appendAuditLog(db, {
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'كاشير الفرع',
      actorRole: actor.role || 'cashier',
      action: 'pos_manual_discount',
      targetType: 'order',
      targetId: prep.orderNumber,
      summary: `خصم استثنائي بقيمة ${prep.extraManualDiscount} ج.م على الفاتورة #${prep.orderNumber} (اعتماد: ${prep.manualDiscountApprovedBy})${
        prep.manualDiscountReason ? ` — السبب: ${prep.manualDiscountReason}` : ''
      }`,
      afterValue: {
        discountAmount: prep.discountAmount,
        extraManualDiscount: prep.extraManualDiscount,
        manualDiscountReason: prep.manualDiscountReason,
        manualDiscountApprovedBy: prep.manualDiscountApprovedBy,
      },
      ipAddress: actor.clientIp,
    });
  }
  if (prep.outOfStockOverrideRequested && prep.depletedItemsNames.length > 0) {
    appendAuditLog(db, {
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'كاشير الفرع',
      actorRole: actor.role || 'cashier',
      action: 'pos_out_of_stock_override',
      targetType: 'order',
      targetId: prep.orderNumber,
      summary: `تجاوز بيع صنف نافد المخزون في الفاتورة #${prep.orderNumber}: ${prep.depletedItemsNames.join('، ')}`,
      afterValue: { depletedItemsNames: prep.depletedItemsNames },
      ipAddress: actor.clientIp,
    });
  }
  const sellByAmountItems = prep.verifiedItems.filter((it) => it.sellByAmountMode);
  if (sellByAmountItems.length > 0) {
    appendAuditLog(db, {
      actorUsername: actor.username || 'cashier',
      actorDisplayName: actor.displayName || 'كاشير الفرع',
      actorRole: actor.role || 'cashier',
      action: 'pos_sell_by_amount',
      targetType: 'order',
      targetId: prep.orderNumber,
      summary: `وسم [بيع بالمبلغ] في الفاتورة #${prep.orderNumber}: ${sellByAmountItems
        .map((i) => `${i.productName} (${i.unitPrice} ج.م = ${i.customWeightGrams || 0} جم)`)
        .join(' + ')}`,
      afterValue: sellByAmountItems.map((i) => ({
        productName: i.productName,
        amountEgp: i.unitPrice,
        grams: i.customWeightGrams,
      })),
      ipAddress: actor.clientIp,
    });
  }

  // Atomic Treasury & Double-Entry GL Posting (ZERO swallowed errors!)
  const salePoster = actor.displayName || actor.username || 'cashier';
  if (createdOrder.status === 'delivered') {
    recordOrderElectronicTreasury(db, createdOrder, salePoster);
    postSaleOrderJournal(db, createdOrder, salePoster, {
      cashToMainSafe: !activeShift,
    });
  }

  if (activeShift) {
    const soldCups = countCupsSoldInItems(
      prep.verifiedItems,
      db.products,
      db.promotions || db.flashPromotions || []
    );
    if (soldCups > 0) {
      activeShift.cupsSoldCount = (activeShift.cupsSoldCount || 0) + soldCups;
      activeShift.cupsExpectedRemaining = Math.max(
        0,
        (activeShift.cupsOpeningCount || 0) - activeShift.cupsSoldCount
      );
    }
    applyOrderPackagingDeltaToShift(activeShift, prep.verifiedItems, db.products, 1, db.bomRecipes);
    activeShift.ordersCount += 1;
    activeShift.totalRevenue = Math.round((activeShift.totalRevenue + prep.finalTotal) * 100) / 100;
    activeShift.totalRawCost =
      Math.round((activeShift.totalRawCost + prep.rawCostTotal) * 100) / 100;
    activeShift.totalNetProfit =
      Math.round((activeShift.totalNetProfit + prep.netProfitEgp) * 100) / 100;
    activeShift.vipRedeemedTotal =
      Math.round((activeShift.vipRedeemedTotal + prep.vipWalletRedeemed) * 100) / 100;
    activeShift.vipCashbackIssuedTotal =
      Math.round((activeShift.vipCashbackIssuedTotal + prep.vipCashbackEarned) * 100) / 100;

    if (prep.paymentMethod === 'split') {
      for (const sp of prep.rawSplits) {
        if (sp.method === 'cod' && !prep.isPhoneDeliveryCod) {
          activeShift.cashSales = Math.round(((activeShift.cashSales || 0) + sp.amount) * 100) / 100;
          activeShift.cashSalesTotal =
            Math.round(((activeShift.cashSalesTotal || 0) + sp.amount) * 100) / 100;
        } else if (sp.method === 'card') {
          activeShift.cardSales = Math.round(((activeShift.cardSales || 0) + sp.amount) * 100) / 100;
          activeShift.cardSalesTotal =
            Math.round(((activeShift.cardSalesTotal || 0) + sp.amount) * 100) / 100;
        } else if (sp.method === 'vodafone_cash') {
          activeShift.vodafoneCashTotal =
            Math.round((activeShift.vodafoneCashTotal + sp.amount) * 100) / 100;
        } else if (sp.method === 'instapay') {
          activeShift.instapayTotal =
            Math.round((activeShift.instapayTotal + sp.amount) * 100) / 100;
        } else if (sp.method === 'credit') {
          activeShift.creditSalesTotal =
            Math.round(((activeShift.creditSalesTotal || 0) + sp.amount) * 100) / 100;
        }
      }
    } else if (prep.paymentMethod === 'cod' && !prep.isPhoneDeliveryCod) {
      activeShift.cashSales =
        Math.round(((activeShift.cashSales || 0) + prep.finalTotal) * 100) / 100;
      activeShift.cashSalesTotal =
        Math.round(((activeShift.cashSalesTotal || 0) + prep.finalTotal) * 100) / 100;
    } else if (prep.paymentMethod === 'card') {
      activeShift.cardSales =
        Math.round(((activeShift.cardSales || 0) + prep.finalTotal) * 100) / 100;
      activeShift.cardSalesTotal =
        Math.round(((activeShift.cardSalesTotal || 0) + prep.finalTotal) * 100) / 100;
    } else if (prep.paymentMethod === 'vodafone_cash') {
      activeShift.vodafoneCashTotal =
        Math.round((activeShift.vodafoneCashTotal + prep.finalTotal) * 100) / 100;
    } else if (prep.paymentMethod === 'instapay') {
      activeShift.instapayTotal =
        Math.round((activeShift.instapayTotal + prep.finalTotal) * 100) / 100;
    } else if (prep.paymentMethod === 'credit') {
      activeShift.creditSalesTotal =
        Math.round(((activeShift.creditSalesTotal || 0) + prep.finalTotal) * 100) / 100;
    }

    activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
    activeShift.expectedCashInDrawer = activeShift.expectedCash;
  }

  return { createdOrder, crossedLowStockAlerts };
}
