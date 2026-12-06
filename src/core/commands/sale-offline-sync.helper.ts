/**
 * Idempotent POS Offline Outbox Replay Helper (`src/core/commands/sale-offline-sync.helper.ts`)
 * Invoked exclusively by `executeSale` (`channel: 'offline_sync'`).
 * Enforces Accounting Period Lock + Atomic Treasury & Balanced Double-Entry GL (zero swallowed errors).
 */

import type {
  CartItem,
  DatabaseSchema,
  Order,
  PaymentMethod,
  PosPaymentSplit,
  PosShift,
} from '@/types/store';
import { calculateVipCashback } from '@/lib/pricing';
import { validateEgyptianPhone } from '@/lib/validation';
import { generateSecureOrderNumber } from '@/lib/security';
import { appendAuditLog } from '@/lib/audit-log';
import { applyOrderPackagingDeltaToShift } from '@/lib/packaging-custody';
import { postSaleOrderJournal } from '@/lib/journal-engine';
import { recordOrderElectronicTreasury, recordTreasuryTransaction } from '@/lib/treasury';
import { lookupIdempotencyKey, registerIdempotencyKey } from '@/lib/pg-targeted-tx';
import { computeExpectedDrawerCash, resolveActiveShift } from '@/services/pos/shift-helpers.service';
import type { LowStockAlertItem } from '@/lib/telegram';
import { assertAccountingPeriodOpen } from './pipeline';
import {
  countCupsSoldInItems,
  depletePosItemsStock,
  resolvePosItemServerValuation,
} from './sale-items.helper';

export interface OfflineSyncContext {
  db: DatabaseSchema;
  incomingInvoices: any[];
  registerId?: string;
  shiftId?: string;
  actorUsername: string;
  actorDisplayName: string;
  actorRole: string;
  clientIp: string;
  resolveValuation?: typeof resolvePosItemServerValuation;
  depleteStock?: typeof depletePosItemsStock;
  countCups?: typeof countCupsSoldInItems;
}

export interface OfflineSyncBatchResult {
  syncedOrders: Order[];
  duplicateCount: number;
  priceDiscrepanciesLogged: number;
  crossedLowStockAlerts: LowStockAlertItem[];
  activeShift: PosShift | undefined;
}

export function processOfflineInvoiceSyncBatch(ctx: OfflineSyncContext): OfflineSyncBatchResult {
  const { db, incomingInvoices } = ctx;
  const resolveVal = ctx.resolveValuation || resolvePosItemServerValuation;
  const depleteFn = ctx.depleteStock || depletePosItemsStock;
  const countCupsFn = ctx.countCups || countCupsSoldInItems;

  const syncedOrders: Order[] = [];
  const crossedLowStockAlerts: LowStockAlertItem[] = [];
  let duplicateCount = 0;
  let priceDiscrepanciesLogged = 0;

  const activeShift = resolveActiveShift(
    db.posShifts || [],
    ctx.registerId,
    ctx.shiftId,
    ctx.actorUsername
  );

  for (const inv of incomingInvoices) {
    const idempKey =
      typeof inv.clientIdempotencyKey === 'string' ? inv.clientIdempotencyKey.trim() : '';
    const isWhatsappOffline = inv.posOrderType === 'whatsapp_online';
    const rawOrderNum = inv.orderNumber
      ? String(inv.orderNumber)
      : generateSecureOrderNumber(isWhatsappOffline ? 'WA' : 'POS');
    const orderNumber =
      isWhatsappOffline && rawOrderNum.startsWith('POS-')
        ? rawOrderNum.replace(/^POS-/, 'WA-')
        : rawOrderNum;

    if (idempKey) {
      const priorKey = lookupIdempotencyKey(db, idempKey);
      if (priorKey) {
        const existingByKey = db.orders.find(
          (o) => o.id === priorKey.referenceId || o.orderNumber === priorKey.referenceNumber
        );
        if (existingByKey) {
          syncedOrders.push(existingByKey);
          duplicateCount++;
          continue;
        }
      }
    }

    const existing = db.orders.find((o) => o.orderNumber === orderNumber || o.id === inv.id);
    if (existing) {
      syncedOrders.push(existing);
      duplicateCount++;
      continue;
    }

    const invoiceCreatedAt = inv.createdAt || new Date().toISOString();
    assertAccountingPeriodOpen(
      invoiceCreatedAt,
      db.settings,
      `مزامنة فاتورة أوفلاين #${orderNumber}`
    );

    const items: CartItem[] = Array.isArray(inv.items) ? inv.items : [];
    let serverSubtotal = 0;
    let rawCostTotal = 0;

    const verifiedItems = items.map((item) => {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const valuation = resolveVal(db, item, false);
      const unitPrice = valuation.unitPrice || Math.max(1, Math.round(Number(item.unitPrice) || 0));
      const unitRawCost = valuation.unitRawCost || Math.round(unitPrice * 0.7);
      serverSubtotal += unitPrice * qty;
      rawCostTotal += unitRawCost * qty;
      return {
        ...item,
        quantity: qty,
        unitPrice,
        rawCostEgp: unitRawCost,
        unitCostSnapshot: unitRawCost,
      };
    });

    serverSubtotal = Math.round(serverSubtotal * 100) / 100;
    rawCostTotal = Math.round(rawCostTotal * 100) / 100;

    const discountAmt = Math.max(0, Math.round((Number(inv.discountAmount) || 0) * 100) / 100);
    const shippingAmt = Math.max(0, Math.round((Number(inv.shippingCost) || 0) * 100) / 100);
    const vipRedeemed = Math.max(
      0,
      Math.round((Number(inv.vipWalletRedeemed ?? inv.vipRedeemedAmount) || 0) * 100) / 100
    );
    const taxExclusiveAdd = inv.taxInclusive === false ? Math.max(0, Number(inv.taxAmount) || 0) : 0;

    const serverExpectedTotal = Math.max(
      0,
      Math.round(
        (serverSubtotal + shippingAmt + taxExclusiveAdd - discountAmt - vipRedeemed) * 100
      ) / 100
    );
    const clientClaimedTotal =
      typeof inv.total === 'number' && Number.isFinite(inv.total) && inv.total >= 0
        ? Math.round(inv.total * 100) / 100
        : serverExpectedTotal;

    const priceDelta = Math.round((clientClaimedTotal - serverExpectedTotal) * 100) / 100;
    if (Math.abs(priceDelta) > 1) {
      priceDiscrepanciesLogged++;
      appendAuditLog(db, {
        action: 'pos_manual_discount',
        actorUsername: ctx.actorUsername,
        actorDisplayName: ctx.actorDisplayName,
        actorRole: ctx.actorRole,
        targetType: 'offline_sync_variance',
        targetId: orderNumber,
        summary: `تنبيه فرق تسعير بمزامنة الأوفلاين #${orderNumber}: سعر الخادم ${serverExpectedTotal} ج.م مقابل إجمالي الكاشير أوفلاين ${clientClaimedTotal} ج.م (فرق ${priceDelta} ج.م)`,
        beforeValue: { serverExpectedTotal, serverSubtotal },
        afterValue: { clientClaimedTotal, priceDelta },
        ipAddress: ctx.clientIp,
      });
    }

    const finalTotal =
      Math.abs(priceDelta) > 1 && clientClaimedTotal === 0 ? serverExpectedTotal : clientClaimedTotal;
    const paymentMethod: PaymentMethod = (
      String(inv.paymentMethod || 'cod') === 'cash' ? 'cod' : inv.paymentMethod || 'cod'
    ) as PaymentMethod;
    const paymentSplits: PosPaymentSplit[] | undefined = Array.isArray(inv.paymentSplits)
      ? inv.paymentSplits
      : undefined;
    const netProfitEgp = Math.round(
      finalTotal - shippingAmt - (Number(inv.taxAmount) || 0) - rawCostTotal
    );

    const origShift = inv.shiftId
      ? (db.posShifts || []).find((s) => s.id === inv.shiftId)
      : undefined;
    const targetShiftForSync =
      origShift && origShift.status === 'open' ? origShift : !origShift ? activeShift : undefined;
    const lateClosedNote =
      origShift && origShift.status === 'closed'
        ? ` [مزامنة متأخرة بعد إغلاق الوردية الأصلية ${origShift.shiftNumber}]`
        : '';

    const isDeliveryDispatchOffline = inv.posOrderType === 'phone_delivery' || isWhatsappOffline;
    const isDeliveryDispatchCodOffline =
      isDeliveryDispatchOffline &&
      (paymentMethod === 'cod' ||
        (paymentMethod === 'split' &&
          Array.isArray(paymentSplits) &&
          paymentSplits.some((sp) => sp.method === 'cod')));

    const newOrder: Order = {
      id: inv.id || `pos-ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderNumber,
      orderSource: isWhatsappOffline ? 'online' : 'pos',
      posOrderType: inv.posOrderType || 'counter_takeaway',
      chairNumber: inv.chairNumber,
      warehouseId: inv.warehouseId || 'wh-pos',
      registerId:
        inv.registerId || targetShiftForSync?.registerId || activeShift?.registerId || 'reg-1',
      registerName:
        inv.registerName || targetShiftForSync?.registerName || activeShift?.registerName,
      cashierId:
        inv.createdByUsername || inv.cashierId || ctx.actorUsername || targetShiftForSync?.cashierId || 'cash',
      cashierName:
        inv.createdByDisplayName ||
        inv.cashierName ||
        ctx.actorDisplayName ||
        targetShiftForSync?.cashierName ||
        'كاشير نقطة البيع',
      createdByUsername:
        inv.createdByUsername || inv.cashierId || ctx.actorUsername || targetShiftForSync?.cashierId || 'cash',
      createdByDisplayName:
        inv.createdByDisplayName ||
        inv.cashierName ||
        ctx.actorDisplayName ||
        targetShiftForSync?.cashierName ||
        'كاشير نقطة البيع',
      shiftId: origShift?.id || targetShiftForSync?.id,
      customerName: inv.customerName || 'عميل الفرع المباشر',
      customerPhone: inv.customerPhone || '01000000000',
      governorate: db.settings.cityName || 'الفرع الرئيسي',
      address:
        inv.address ||
        (isWhatsappOffline
          ? `طلب واتساب / سوشيال أونلاين — ${db.settings.cityName || 'الفرع الرئيسي'}`
          : 'استلام فوري من كاشير الفرع'),
      notes: `${inv.notes ? `[مزامنة طوارئ أوفلاين] ${inv.notes}` : '[مزامنة طوارئ أوفلاين]'}${lateClosedNote}`,
      deliveryMethod:
        inv.posOrderType === 'phone_delivery' || isWhatsappOffline ? 'bandar_fast' : 'store_pickup',
      items: verifiedItems,
      subtotal: serverSubtotal,
      shippingCost: shippingAmt,
      discountAmount: discountAmt,
      couponCode: inv.couponCode,
      vipRedeemedAmount: vipRedeemed,
      vipWalletRedeemed: vipRedeemed,
      vipCashbackEarned: Number(inv.vipCashbackEarned) || 0,
      taxAmount: inv.taxAmount,
      taxRatePercent: inv.taxRatePercent,
      taxInclusive: inv.taxInclusive,
      etaReceiptUuid: inv.etaReceiptUuid,
      clientIdempotencyKey: idempKey || undefined,
      total: finalTotal,
      cashTendered: inv.cashTendered || finalTotal,
      changeDue: inv.changeDue || 0,
      rawCostTotal,
      netProfitEgp,
      paymentMethod,
      paymentSplits,
      paymentReference: inv.paymentReference,
      ...(isDeliveryDispatchCodOffline ? { riderCodSettled: false } : {}),
      status: isDeliveryDispatchOffline ? 'roasting_packing' : 'delivered',
      createdAt: invoiceCreatedAt,
    };

    depleteFn(
      db,
      verifiedItems,
      crossedLowStockAlerts,
      newOrder.warehouseId || 'wh-pos',
      newOrder.orderNumber,
      ctx.actorUsername
    );

    const offlinePhoneCheck = validateEgyptianPhone(String(inv.customerPhone || ''));
    if (offlinePhoneCheck.isValid && offlinePhoneCheck.normalized !== '01000000000') {
      if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
      let member = db.vipMembers.find((m) => m.phone === offlinePhoneCheck.normalized);
      if (!member) {
        member = {
          id: `vip-${Date.now()}`,
          membershipCode: `VIP-${offlinePhoneCheck.normalized.slice(-4)}`,
          qrCodeValue: `VIP-${offlinePhoneCheck.normalized}`,
          name: newOrder.customerName,
          customerName: newOrder.customerName,
          phone: offlinePhoneCheck.normalized,
          walletBalance: 0,
          pointsBalance: 0,
          walletBalanceEgp: 0,
          totalSpent: 0,
          ordersCount: 0,
          tier: 'Gold VIP',
          joinedAt: new Date().toISOString(),
          transactions: [],
        };
        db.vipMembers.unshift(member);
      }
      const offlineCashbackPct =
        db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5;
      const offlineEarned =
        Number(inv.vipCashbackEarned) ||
        calculateVipCashback(
          Math.max(
            0,
            newOrder.subtotal - (newOrder.discountAmount || 0) - (newOrder.vipWalletRedeemed || 0)
          ),
          db.settings.vipMinOrderForCashback || 150,
          offlineCashbackPct
        );
      const offlineRedeemed = Math.min(
        Number(member.pointsBalance ?? member.walletBalance ?? 0),
        Math.max(0, Number(newOrder.vipWalletRedeemed || 0))
      );
      const nextBal = Math.max(
        0,
        Math.round(
          ((member.pointsBalance ?? member.walletBalance ?? 0) - offlineRedeemed + offlineEarned) *
            100
        ) / 100
      );
      member.pointsBalance = nextBal;
      member.walletBalance = nextBal;
      member.walletBalanceEgp = nextBal;
      member.totalSpent = Math.round(((member.totalSpent || 0) + finalTotal) * 100) / 100;
      member.ordersCount = (member.ordersCount || 0) + 1;
      newOrder.vipCashbackEarned = offlineEarned;
      newOrder.vipCashbackAwarded = true;
      newOrder.vipCashbackPending = false;
      if (offlineRedeemed > 0) {
        member.transactions.unshift({
          id: `vip-tx-off-red-${Date.now()}`,
          type: 'redeemed',
          amount: offlineRedeemed,
          amountEgp: offlineRedeemed,
          orderNumber,
          description: `استبدال رصيد VIP على فاتورة أوفلاين متزامنة #${orderNumber}`,
          date: newOrder.createdAt,
        });
      }
      if (offlineEarned > 0) {
        member.transactions.unshift({
          id: `vip-tx-off-${Date.now()}`,
          type: 'earned',
          amount: offlineEarned,
          amountEgp: offlineEarned,
          orderNumber,
          description: `كاش باك فاتورة أوفلاين متزامنة #${orderNumber}`,
          date: newOrder.createdAt,
        });
      }
      if (paymentMethod === 'credit' && finalTotal > 0) {
        member.creditBalanceDue =
          Math.round(((member.creditBalanceDue || 0) + finalTotal) * 100) / 100;
        member.creditBalance = member.creditBalanceDue;
        newOrder.creditDueAmount = finalTotal;
        newOrder.creditPaidAmount = 0;
        if (!Array.isArray(member.creditTransactions)) member.creditTransactions = [];
        member.creditTransactions.unshift({
          id: `cr-off-${Date.now()}`,
          date: newOrder.createdAt,
          type: 'credit_sale',
          amount: finalTotal,
          orderNumber,
          recordedBy: ctx.actorDisplayName || ctx.actorUsername,
          notes: `فاتورة آجل متزامنة أوفلاين #${orderNumber}`,
        });
      }
    }

    db.orders.unshift(newOrder);
    if (idempKey) {
      registerIdempotencyKey(db, idempKey, {
        referenceId: newOrder.id,
        referenceNumber: newOrder.orderNumber,
        scope: 'pos_offline_sync',
      });
    }

    const syncPoster = ctx.actorDisplayName || ctx.actorUsername;
    if (newOrder.status === 'delivered') {
      recordOrderElectronicTreasury(db, newOrder, syncPoster);
    }

    if (!targetShiftForSync && !isDeliveryDispatchCodOffline && newOrder.status === 'delivered') {
      let offlineCashAmt = 0;
      if (paymentMethod === 'split' && Array.isArray(paymentSplits)) {
        offlineCashAmt = paymentSplits
          .filter((sp) => sp.method === 'cod' || (sp.method as string) === 'cash')
          .reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
      } else if (paymentMethod === 'cod') {
        offlineCashAmt = finalTotal;
      }
      if (offlineCashAmt > 0) {
        recordTreasuryTransaction(db, {
          accountId: 'main_safe',
          direction: 'in',
          category: 'shift_close',
          amount: offlineCashAmt,
          referenceId: newOrder.orderNumber,
          title: `توريد نقدي مباشر لفاتورة أوفلاين #${newOrder.orderNumber}`,
          recordedBy: syncPoster,
        });
      }
    }

    if (newOrder.status === 'delivered') {
      postSaleOrderJournal(db, newOrder, syncPoster, {
        cashToMainSafe: !targetShiftForSync,
      });
    }

    if (targetShiftForSync) {
      const isPhoneDeliveryCod = isDeliveryDispatchCodOffline;
      const offlineCups = countCupsFn(
        verifiedItems,
        db.products,
        db.promotions || db.flashPromotions || []
      );
      if (offlineCups > 0) {
        targetShiftForSync.cupsSoldCount = (targetShiftForSync.cupsSoldCount || 0) + offlineCups;
        targetShiftForSync.cupsExpectedRemaining = Math.max(
          0,
          (targetShiftForSync.cupsOpeningCount || 0) - targetShiftForSync.cupsSoldCount
        );
      }
      applyOrderPackagingDeltaToShift(
        targetShiftForSync,
        verifiedItems,
        db.products,
        1,
        db.bomRecipes
      );
      targetShiftForSync.ordersCount += 1;
      targetShiftForSync.totalRevenue =
        Math.round((targetShiftForSync.totalRevenue + finalTotal) * 100) / 100;
      targetShiftForSync.totalRawCost =
        Math.round((targetShiftForSync.totalRawCost + rawCostTotal) * 100) / 100;
      targetShiftForSync.totalNetProfit =
        Math.round((targetShiftForSync.totalNetProfit + netProfitEgp) * 100) / 100;
      if (paymentMethod === 'split' && Array.isArray(paymentSplits)) {
        for (const sp of paymentSplits) {
          if (sp.method === 'cod' && !isPhoneDeliveryCod) {
            targetShiftForSync.cashSales =
              Math.round(((targetShiftForSync.cashSales || 0) + sp.amount) * 100) / 100;
            targetShiftForSync.cashSalesTotal =
              Math.round(((targetShiftForSync.cashSalesTotal || 0) + sp.amount) * 100) / 100;
          } else if (sp.method === 'card') {
            targetShiftForSync.cardSales =
              Math.round(((targetShiftForSync.cardSales || 0) + sp.amount) * 100) / 100;
            targetShiftForSync.cardSalesTotal =
              Math.round(((targetShiftForSync.cardSalesTotal || 0) + sp.amount) * 100) / 100;
          } else if (sp.method === 'vodafone_cash') {
            targetShiftForSync.vodafoneCashTotal =
              Math.round(((targetShiftForSync.vodafoneCashTotal || 0) + sp.amount) * 100) / 100;
          } else if (sp.method === 'instapay') {
            targetShiftForSync.instapayTotal =
              Math.round(((targetShiftForSync.instapayTotal || 0) + sp.amount) * 100) / 100;
          }
        }
      } else if (paymentMethod === 'cod' && !isPhoneDeliveryCod) {
        targetShiftForSync.cashSales =
          Math.round(((targetShiftForSync.cashSales || 0) + finalTotal) * 100) / 100;
        targetShiftForSync.cashSalesTotal =
          Math.round(((targetShiftForSync.cashSalesTotal || 0) + finalTotal) * 100) / 100;
      } else if (paymentMethod === 'card') {
        targetShiftForSync.cardSales =
          Math.round(((targetShiftForSync.cardSales || 0) + finalTotal) * 100) / 100;
        targetShiftForSync.cardSalesTotal =
          Math.round(((targetShiftForSync.cardSalesTotal || 0) + finalTotal) * 100) / 100;
      } else if (paymentMethod === 'vodafone_cash') {
        targetShiftForSync.vodafoneCashTotal =
          Math.round(((targetShiftForSync.vodafoneCashTotal || 0) + finalTotal) * 100) / 100;
      } else if (paymentMethod === 'instapay') {
        targetShiftForSync.instapayTotal =
          Math.round(((targetShiftForSync.instapayTotal || 0) + finalTotal) * 100) / 100;
      }
      targetShiftForSync.expectedCash = computeExpectedDrawerCash(targetShiftForSync);
      targetShiftForSync.expectedCashInDrawer = targetShiftForSync.expectedCash;
    }

    syncedOrders.push(newOrder);
  }

  return {
    syncedOrders,
    duplicateCount,
    priceDiscrepanciesLogged,
    crossedLowStockAlerts,
    activeShift,
  };
}
