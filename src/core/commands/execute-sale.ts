/**
 * Unified Command #1: `executeSale` (`src/core/commands/execute-sale.ts`)
 *
 * Single authoritative entry point for ALL revenue & stock-depleting sales channels:
 *  - `pos_checkout`: In-store POS counter, dine-in, phone_delivery, whatsapp_online
 *  - `online_checkout`: Storefront customer checkout (`POST /api/orders`)
 *  - `upsell_addition`: 1-click post-checkout upsell (`POST /api/orders/upsell`)
 *  - `offline_sync`: Desktop SQLite Offline Outbox batch replay (`sync_offline_invoices`)
 */

import type { PosShift } from '@/types/store';
import { sendStoreTelegramAlert, type LowStockAlertItem } from '@/lib/telegram';
import { sendStoreWhatsAppAlert } from '@/lib/whatsapp-notify';
import { sendMetaCapiPurchase } from '@/lib/meta-capi';
import { lookupIdempotencyKey } from '@/lib/pg-targeted-tx';
import {
  resolveActiveShift,
  sanitizeOrderForCashier,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import { CommandActor, executeAtomicCommand } from './pipeline';
import { runOnlineCheckoutInTx, type OnlineCheckoutOutcome } from './sale-online.helper';
import { runOnlineUpsellInTx } from './sale-upsell.helper';
import { processOfflineInvoiceSyncBatch } from './sale-offline-sync.helper';
import {
  processOfflineTimelineBatch,
  type OfflineTimelineEvent,
} from './offline-timeline-sync.helper';
import { validateAndPreparePosSale } from './sale-pos-checkout.helper';
import { persistPosSaleAndShift } from './sale-pos-persist.helper';
import { runSalesExcelImportInTx } from './sale-excel-import.helper';

export type SaleCommand =
  | {
      channel: 'pos_checkout';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      channel: 'sales_excel_import';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      channel: 'online_checkout';
      body: Record<string, any>;
      clientIp: string;
      userAgent?: string;
      refererUrl?: string;
      scheduleBackground?: (task: () => Promise<void>) => void;
    }
  | {
      channel: 'upsell_addition';
      body: Record<string, any>;
      clientIp: string;
      scheduleBackground?: (task: () => Promise<void>) => void;
    }
  | {
      channel: 'offline_sync';
      actor: CommandActor;
      body: Record<string, any>;
    }
  | {
      channel: 'offline_timeline_sync';
      actor: CommandActor;
      body: Record<string, any>;
    };

export async function executeSale(command: SaleCommand): Promise<any> {
  if (command.channel === 'sales_excel_import') {
    const out = await executeAtomicCommand({}, (db) =>
      runSalesExcelImportInTx(db, command.actor, command.body)
    );
    return {
      status: 200,
      payload: {
        success: true,
        ...out,
        message:
          out.importedCount > 0
            ? `تم استيراد واستعادة ${out.importedCount} فاتورة مبيعات بنجاح${
                out.skippedExistingCount > 0
                  ? ` (وتخطي ${out.skippedExistingCount} فاتورة موجودة مسبقاً بدون تكرار)`
                  : ''
              }`
            : `جميع الفواتير في الملف (${out.skippedExistingCount}) موجودة بالفعل في قاعدة البيانات بدون أي تكرار`,
      },
    };
  }

  if (command.channel === 'online_checkout') {
    const cleanKey =
      typeof command.body.clientOrderId === 'string' && command.body.clientOrderId.trim()
        ? command.body.clientOrderId.trim().slice(0, 80)
        : typeof command.body.idempotencyKey === 'string' && command.body.idempotencyKey.trim()
          ? command.body.idempotencyKey.trim().slice(0, 80)
          : '';
    const outcome = await executeAtomicCommand<OnlineCheckoutOutcome>(
      {
        idempotency: cleanKey
          ? {
              key: cleanKey,
              scope: 'online_sale',
              extractRegistration: (res) =>
                res.deduplicated
                  ? undefined
                  : { referenceId: res.rawOrder.id, referenceNumber: res.rawOrder.orderNumber },
            }
          : undefined,
      },
      (db) => runOnlineCheckoutInTx(db, { body: command.body, clientIp: command.clientIp })
    );

    if (!outcome.deduplicated) {
      const dispatchOrderNotifications = async () => {
        const tasks: Array<Promise<unknown>> = [
          sendStoreTelegramAlert(outcome.settingsSnapshot, 'new_order', outcome.rawOrder).catch(
            (e) => console.error('Telegram notification error:', e)
          ),
          sendStoreWhatsAppAlert(outcome.settingsSnapshot, 'new_order', outcome.rawOrder).catch(
            (e) => console.error('WhatsApp notification error:', e)
          ),
          sendMetaCapiPurchase(outcome.settingsSnapshot, outcome.rawOrder, {
            eventId: outcome.metaEventId || outcome.rawOrder.metaEventId || outcome.rawOrder.id,
            eventSourceUrl:
              typeof command.body.eventSourceUrl === 'string' && command.body.eventSourceUrl.trim()
                ? command.body.eventSourceUrl.trim()
                : command.refererUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://hafsahnuts.com',
            clientIpAddress: command.clientIp !== 'local' ? command.clientIp : undefined,
            clientUserAgent: command.userAgent,
            fbp:
              typeof command.body.fbp === 'string' && command.body.fbp.trim()
                ? command.body.fbp.trim()
                : undefined,
            fbc:
              typeof command.body.fbc === 'string' && command.body.fbc.trim()
                ? command.body.fbc.trim()
                : undefined,
          }).catch((e) => console.error('Meta CAPI Purchase error:', e)),
        ];

        if (outcome.crossedLowStockAlerts.length > 0) {
          tasks.push(
            sendStoreTelegramAlert(outcome.settingsSnapshot, 'low_stock', {
              items: outcome.crossedLowStockAlerts,
              sourceLabel: `طلب إلكتروني رقم #${outcome.rawOrder.orderNumber}`,
            }).catch((e) => console.error('Telegram low-stock alert error:', e))
          );
        }

        await Promise.allSettled(tasks);
      };

      if (command.scheduleBackground) {
        command.scheduleBackground(dispatchOrderNotifications);
      } else {
        void dispatchOrderNotifications();
      }
    }

    return outcome.deduplicated
      ? { status: 200, payload: { order: outcome.order, deduplicated: true } }
      : { status: 201, payload: { order: outcome.order, upsellToken: outcome.upsellToken } };
  }

  if (command.channel === 'upsell_addition') {
    const outcome = await executeAtomicCommand({}, (db) =>
      runOnlineUpsellInTx(db, { body: command.body, clientIp: command.clientIp })
    );

    const dispatchUpsellNotifications = async () => {
      const payload = { order: outcome.rawOrder, addedItem: outcome.addedItem };
      await Promise.allSettled([
        sendStoreTelegramAlert(outcome.settingsSnapshot, 'order_upsell', payload).catch((e) =>
          console.error('Telegram upsell alert error:', e)
        ),
        sendStoreWhatsAppAlert(outcome.settingsSnapshot, 'order_upsell', payload).catch((e) =>
          console.error('WhatsApp upsell alert error:', e)
        ),
      ]);
    };

    if (command.scheduleBackground) {
      command.scheduleBackground(dispatchUpsellNotifications);
    } else {
      void dispatchUpsellNotifications();
    }

    return {
      status: 200,
      payload: {
        success: true,
        order: outcome.order,
        addedItem: outcome.addedItem,
        upsellPrice: outcome.upsellPrice,
        originalPrice: outcome.originalPrice,
      },
    };
  }

  if (command.channel === 'offline_timeline_sync') {
    const incomingEvents: OfflineTimelineEvent[] = Array.isArray(command.body.events)
      ? command.body.events
      : [];
    if (incomingEvents.length === 0) {
      return {
        status: 200,
        payload: {
          success: true,
          syncedCount: 0,
          syncedReturnsCount: 0,
          syncedOpsCount: 0,
          duplicateCount: 0,
          syncedOrders: [],
          syncedInvoiceKeys: [],
          syncedReturnKeys: [],
          syncedOpKeys: [],
        },
      };
    }
    const { actor, body } = command;
    const txOut = await executeAtomicCommand({}, (db) => {
      const outcome = processOfflineTimelineBatch(db, actor, incomingEvents, {
        registerId: body.registerId,
        shiftId: body.shiftId,
      });
      const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
      const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
      return {
        outcome,
        settingsSnapshot: db.settings,
        canSeeProfits,
        maskedShift: canSeeProfits
          ? outcome.activeShift || null
          : sanitizeShiftForCashier(outcome.activeShift || null, isBlindCloseEnabled),
      };
    });

    if (txOut.outcome.crossedLowStockAlerts.length > 0) {
      sendStoreTelegramAlert(txOut.settingsSnapshot, 'low_stock', {
        items: txOut.outcome.crossedLowStockAlerts,
        sourceLabel: `مزامنة كاشير أوفلاين متراكمة (${txOut.outcome.syncedOrders.length} فاتورة)`,
      }).catch((e) => console.error('Telegram offline timeline low_stock alert error:', e));
    }

    return {
      status: 200,
      payload: {
        success: true,
        syncedCount: txOut.outcome.syncedOrders.length,
        syncedReturnsCount: txOut.outcome.syncedReturnsCount,
        syncedOpsCount: txOut.outcome.syncedOpsCount,
        duplicateCount: txOut.outcome.duplicateCount,
        priceDiscrepanciesLogged: txOut.outcome.priceDiscrepanciesLogged,
        syncedOrders: txOut.canSeeProfits
          ? txOut.outcome.syncedOrders
          : txOut.outcome.syncedOrders.map(sanitizeOrderForCashier),
        syncedInvoiceKeys: txOut.outcome.syncedInvoiceKeys,
        syncedReturnKeys: txOut.outcome.syncedReturnKeys,
        syncedOpKeys: txOut.outcome.syncedOpKeys,
        activeShift: txOut.maskedShift,
      },
    };
  }

  if (command.channel === 'offline_sync') {
    const incomingInvoices = Array.isArray(command.body.invoices) ? command.body.invoices : [];
    if (incomingInvoices.length === 0) {
      return { status: 200, payload: { success: true, syncedCount: 0, syncedOrders: [] } };
    }
    const { actor, body } = command;
    const txOut = await executeAtomicCommand({}, (db) => {
      const syncOutcome = processOfflineInvoiceSyncBatch({
        db,
        incomingInvoices,
        registerId: body.registerId,
        shiftId: body.shiftId,
        actorUsername: actor.username || actor.staffId || 'cash',
        actorDisplayName: actor.displayName || actor.username || 'كاشير نقطة البيع',
        actorRole: actor.role || 'cashier',
        clientIp: actor.clientIp || 'local',
      });
      const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
      const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
      return {
        syncOutcome,
        settingsSnapshot: db.settings,
        canSeeProfits,
        maskedShift: canSeeProfits
          ? syncOutcome.activeShift || null
          : sanitizeShiftForCashier(syncOutcome.activeShift || null, isBlindCloseEnabled),
      };
    });

    if (txOut.syncOutcome.crossedLowStockAlerts.length > 0) {
      sendStoreTelegramAlert(txOut.settingsSnapshot, 'low_stock', {
        items: txOut.syncOutcome.crossedLowStockAlerts,
        sourceLabel: `مزامنة كاشير أوفلاين (${txOut.syncOutcome.syncedOrders.length} فاتورة)`,
      }).catch((e) => console.error('Telegram offline sync low_stock alert error:', e));
    }

    return {
      status: 200,
      payload: {
        success: true,
        syncedCount: txOut.syncOutcome.syncedOrders.length,
        duplicateCount: txOut.syncOutcome.duplicateCount,
        priceDiscrepanciesLogged: txOut.syncOutcome.priceDiscrepanciesLogged,
        syncedOrders: txOut.canSeeProfits
          ? txOut.syncOutcome.syncedOrders
          : txOut.syncOutcome.syncedOrders.map(sanitizeOrderForCashier),
        activeShift: txOut.maskedShift,
      },
    };
  }

  // `pos_checkout`
  const { actor, body } = command;
  const canSeeProfits = actor.role === 'super_admin' || actor.role === 'admin';
  const cleanClientOrderId =
    typeof body.clientOrderId === 'string' && body.clientOrderId.trim()
      ? body.clientOrderId.trim()
      : typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim()
        : typeof body.clientIdempotencyKey === 'string' && body.clientIdempotencyKey.trim()
          ? body.clientIdempotencyKey.trim()
          : '';

  const txResult = await executeAtomicCommand({}, (db) => {
    const isBlindCloseEnabled = db.settings?.featureFlags?.enableBlindShiftClose !== false;
    const maskShift = (s: PosShift | null) =>
      canSeeProfits ? s : sanitizeShiftForCashier(s, isBlindCloseEnabled);

    if (!Array.isArray(db.posShifts)) db.posShifts = [];
    if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
    if (!Array.isArray(db.orders)) db.orders = [];

    if (cleanClientOrderId) {
      const priorIdem = lookupIdempotencyKey(db, cleanClientOrderId);
      const existingIdempotent =
        db.orders.find(
          (o) => o.id === cleanClientOrderId || o.clientIdempotencyKey === cleanClientOrderId
        ) ||
        (priorIdem
          ? db.orders.find(
              (o) =>
                o.id === priorIdem.referenceId || o.orderNumber === priorIdem.referenceNumber
            )
          : undefined);
      if (existingIdempotent) {
        const shiftNow = resolveActiveShift(
          db.posShifts,
          body.registerId,
          body.shiftId,
          actor.username || actor.staffId
        );
        return {
          status: 200,
          crossedLowStockAlerts: [] as LowStockAlertItem[],
          settingsSnapshot: db.settings,
          orderNumber: existingIdempotent.orderNumber,
          payload: {
            success: true,
            deduplicated: true,
            order: canSeeProfits
              ? existingIdempotent
              : sanitizeOrderForCashier(existingIdempotent),
            activeShift: maskShift(shiftNow || null),
          },
        };
      }
    }

    const prep = validateAndPreparePosSale(db, actor, body);
    const { createdOrder, crossedLowStockAlerts } = persistPosSaleAndShift(
      db,
      actor,
      body,
      cleanClientOrderId,
      prep
    );

    return {
      status: 201,
      crossedLowStockAlerts,
      settingsSnapshot: db.settings,
      orderNumber: prep.orderNumber,
      payload: {
        success: true,
        order: canSeeProfits ? createdOrder : sanitizeOrderForCashier(createdOrder),
        updatedVipMember: prep.updatedVipMember,
        activeShift: maskShift(prep.activeShift || null),
      },
    };
  });

  if (txResult.crossedLowStockAlerts.length > 0) {
    sendStoreTelegramAlert(txResult.settingsSnapshot, 'low_stock', {
      items: txResult.crossedLowStockAlerts,
      sourceLabel: `فاتورة كاشير الفرع #${txResult.orderNumber}`,
    }).catch((e) => console.error('Telegram POS low-stock alert error:', e));
  }

  return { status: txResult.status, payload: txResult.payload };
}
