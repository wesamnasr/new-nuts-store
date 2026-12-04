/**
 * Chunked Chronological Offline Outbox Sync Runner (`src/lib/pos-offline-sync-runner.ts`)
 *
 * Designed for 1-day to 30+ day offline recovery (hundreds or thousands of queued records):
 * - Builds a chronologically ordered timeline: open_shift -> invoice -> add_expense -> cash_movement -> return -> close_shift.
 * - Uploads in safe 25-event chunks so serverless HTTP requests never time out.
 * - Checkpoints and removes each chunk from SQLite/localStorage/IndexedDB ONLY AFTER server confirmation.
 * - Never deletes outbox entries on 401 (expired 30-day token) or network errors.
 */

import type { Order } from '@/types/store';
import type { PosOfflineOpRecord } from './pos-offline-ops';
import type { PosOfflineReturnQueueItem } from './pos-offline-returns';

const CHUNK_SIZE = 25;

const KIND_ORDER: Record<string, number> = {
  open_shift: 0,
  invoice: 1,
  add_expense: 2,
  cash_movement: 3,
  return: 4,
  close_shift: 5,
};

interface TimelineItem {
  kind: 'open_shift' | 'invoice' | 'add_expense' | 'cash_movement' | 'return' | 'close_shift';
  clientIdempotencyKey: string;
  id?: string;
  clientShiftId?: string;
  shiftNumber?: string;
  registerId?: string;
  registerName?: string;
  createdAt: string;
  actorUsername?: string;
  actorDisplayName?: string;
  offlinePinDigest?: string;
  payload: Record<string, unknown>;
}

export interface SyncOfflineQueueResult {
  success: boolean;
  syncedCount: number;
  syncedReturnsCount: number;
  syncedOpsCount: number;
  remainingCount: number;
  requiresRelogin?: boolean;
  networkError?: boolean;
  error?: string;
}

export interface ChunkedSyncDeps {
  invoices: Order[];
  returnsQueue: PosOfflineReturnQueueItem[];
  opsQueue: PosOfflineOpRecord[];
  token?: string;
  context?: {
    registerId?: string;
    shiftId?: string;
    onProgress?: (progress: { done: number; total: number }) => void;
  };
  removeInvoices: (keys: string[]) => Promise<unknown[]>;
  removeReturns: (keys: string[]) => Promise<unknown[]>;
  removeOps: (keys: string[]) => Promise<unknown[]>;
}

function buildChronologicalTimeline(
  invoices: Order[],
  returnsQueue: PosOfflineReturnQueueItem[],
  opsQueue: PosOfflineOpRecord[]
): TimelineItem[] {
  const events: TimelineItem[] = [];

  for (const op of opsQueue) {
    if (op.opType === 'catalog_import') continue;
    events.push({
      kind: op.opType,
      clientIdempotencyKey: op.clientIdempotencyKey || op.id,
      id: op.id,
      clientShiftId: op.clientShiftId,
      shiftNumber: op.shiftNumber,
      registerId: op.registerId,
      registerName: op.registerName,
      createdAt: op.createdAt || op.queuedAt || new Date().toISOString(),
      actorUsername: op.actorUsername,
      actorDisplayName: op.actorDisplayName,
      offlinePinDigest: op.offlinePinDigest,
      payload: op.payload || {},
    });
  }

  for (const inv of invoices) {
    events.push({
      kind: 'invoice',
      clientIdempotencyKey: inv.clientIdempotencyKey || inv.orderNumber || inv.id,
      id: inv.id,
      registerId: inv.registerId,
      createdAt: inv.createdAt || new Date().toISOString(),
      payload: inv as unknown as Record<string, unknown>,
    });
  }

  for (const ret of returnsQueue) {
    events.push({
      kind: 'return',
      clientIdempotencyKey: ret.clientIdempotencyKey || ret.returnNumber || ret.id,
      id: ret.id,
      registerId: ret.registerId,
      createdAt: ret.createdAt || ret.queuedAt || new Date().toISOString(),
      payload: ret as unknown as Record<string, unknown>,
    });
  }

  events.sort((a, b) => {
    const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (tDiff !== 0) return tDiff;
    return (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9);
  });

  return events;
}

export async function runChunkedTimelineSync(deps: ChunkedSyncDeps): Promise<SyncOfflineQueueResult> {
  const { invoices, returnsQueue, opsQueue, token, context } = deps;
  const catalogImportOps = opsQueue.filter((op) => op.opType === 'catalog_import');
  const timeline = buildChronologicalTimeline(invoices, returnsQueue, opsQueue);
  const totalEvents = catalogImportOps.length + timeline.length;

  if (totalEvents === 0) {
    return {
      success: true,
      syncedCount: 0,
      syncedReturnsCount: 0,
      syncedOpsCount: 0,
      remainingCount: 0,
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-token'] = token;
  }

  let syncedCount = 0;
  let syncedReturnsCount = 0;
  let syncedOpsCount = 0;
  let doneCount = 0;

  try {
    // Step 0 (FIRST): Replay queued offline catalog product imports BEFORE POS sales
    // so offline invoices selling newly imported barcodes find those products in Cloud PostgreSQL.
    for (const catOp of catalogImportOps) {
      context?.onProgress?.({ done: doneCount, total: totalEvents });
      const opKey = catOp.clientIdempotencyKey || catOp.id;
      const products = Array.isArray(catOp.payload?.products) ? catOp.payload.products : [];
      if (products.length === 0) {
        await deps.removeOps([opKey]);
        doneCount += 1;
        continue;
      }

      const catRes = await fetch('/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          catalogImportBatch: {
            clientIdempotencyKey: opKey,
            source: String(catOp.payload?.source || 'excel_import'),
            products,
          },
        }),
      });

      if (!catRes.ok) {
        const errData = await catRes.json().catch(() => ({}));
        const requiresRelogin = catRes.status === 401;
        return {
          success: false,
          syncedCount,
          syncedReturnsCount,
          syncedOpsCount,
          remainingCount: Math.max(0, totalEvents - doneCount),
          requiresRelogin,
          error: requiresRelogin
            ? 'انتهت جلسة تسجيل الدخول بعد فترة الانقطاع — سجّل الدخول أونلاين لاستكمال رفع المنتجات والعمليات تلقائياً دون فقدان أي بيانات.'
            : errData.error || 'تعذر مزامنة دفعة المنتجات المستوردة مع السحابة',
        };
      }

      await deps.removeOps([opKey]);
      try {
        const rawLocal = localStorage.getItem('hafsa_catalog_offline_batches_v1');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) {
            const nextLocal = parsed.filter((b: { clientIdempotencyKey?: string }) => b?.clientIdempotencyKey !== opKey);
            localStorage.setItem('hafsa_catalog_offline_batches_v1', JSON.stringify(nextLocal));
          }
        }
      } catch {}
      syncedOpsCount += 1;
      doneCount += 1;
      context?.onProgress?.({ done: doneCount, total: totalEvents });
    }

    for (let i = 0; i < timeline.length; i += CHUNK_SIZE) {
      const chunk = timeline.slice(i, i + CHUNK_SIZE);
      context?.onProgress?.({ done: doneCount, total: totalEvents });

      const res = await fetch('/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'sync_offline_timeline',
          registerId: context?.registerId || undefined,
          shiftId: context?.shiftId || undefined,
          events: chunk,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const requiresRelogin = res.status === 401;
        return {
          success: false,
          syncedCount,
          syncedReturnsCount,
          syncedOpsCount,
          remainingCount: Math.max(0, totalEvents - doneCount),
          requiresRelogin,
          error: requiresRelogin
            ? 'انتهت جلسة تسجيل الدخول بعد فترة الانقطاع — سجّل الدخول أونلاين لاستكمال المزامنة التلقائية دون فقدان أي بيانات.'
            : errData.error || 'تعذر إتمام مزامنة هذه الدفعة مع السحابة',
        };
      }

      const data = await res.json();
      const invKeys: string[] = Array.isArray(data.syncedInvoiceKeys) ? data.syncedInvoiceKeys : [];
      const retKeys: string[] = Array.isArray(data.syncedReturnKeys) ? data.syncedReturnKeys : [];
      const opKeys: string[] = Array.isArray(data.syncedOpKeys) ? data.syncedOpKeys : [];

      for (const o of (data.syncedOrders || []) as Order[]) {
        if (o.orderNumber) invKeys.push(o.orderNumber);
        if (o.id) invKeys.push(o.id);
        if (o.clientIdempotencyKey) invKeys.push(o.clientIdempotencyKey);
      }

      // Immediately checkpoint & remove confirmed chunk items from crash-safe SQLite outbox
      if (invKeys.length > 0) await deps.removeInvoices(invKeys);
      if (retKeys.length > 0) await deps.removeReturns(retKeys);
      if (opKeys.length > 0) await deps.removeOps(opKeys);

      syncedCount += Number(data.syncedCount) || 0;
      syncedReturnsCount += Number(data.syncedReturnsCount) || 0;
      syncedOpsCount += Number(data.syncedOpsCount) || 0;
      doneCount = Math.min(totalEvents, catalogImportOps.length + i + chunk.length);
      context?.onProgress?.({ done: doneCount, total: totalEvents });
    }

    return {
      success: true,
      syncedCount,
      syncedReturnsCount,
      syncedOpsCount,
      remainingCount: 0,
    };
  } catch (err: any) {
    console.error('runChunkedTimelineSync network error:', err);
    return {
      success: false,
      syncedCount,
      syncedReturnsCount,
      syncedOpsCount,
      remainingCount: Math.max(0, totalEvents - doneCount),
      networkError: true,
      error: err?.message || 'انقطع الاتصال أثناء المزامنة — ستُستكمل تلقائياً من آخر دفعة فور عودة الإنترنت',
    };
  }
}
