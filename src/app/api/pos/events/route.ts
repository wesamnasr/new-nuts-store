import { NextRequest } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/auth';
import { queryLiveEventsDirect } from '@/core/queries/live-events.query';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SSE_STREAM_MS = 50_000;

/**
 * GET /api/pos/events
 * Lightweight Server-Sent Events (SSE) push stream for POS terminals & Admin dashboards.
 * Streams real-time online order arrivals and order updates, closing cleanly before
 * Vercel serverless timeout so EventSource auto-reconnects smoothly with zero 504 errors.
 */
export async function GET(request: NextRequest) {
  await getDbAsync();
  const auth = verifyAdminRequest(request);
  if (!auth.isAuthenticated) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const cleanup = () => {
    closed = true;
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (maxLifetimeTimer) {
      clearTimeout(maxLifetimeTimer);
      maxLifetimeTimer = null;
    }
  };

  const stream = new ReadableStream({
    async start(controller) {
      let lastPendingOnlineId = '';
      let lastOrdersSignature = '';
      let lastDbVersion: number | null = null;
      let lastPendingOnlineCount = 0;

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        sendRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      sendRaw('retry: 10000\n\n');

      const pollOnce = async () => {
        if (closed) return;
        try {
          const direct = await queryLiveEventsDirect(lastDbVersion);
          if (direct.version !== null) lastDbVersion = direct.version;
          if (direct.unchanged || !direct.snapshot) {
            sendEvent('heartbeat', { ts: Date.now(), pendingOnlineCount: lastPendingOnlineCount });
            return;
          }
          const snap = direct.snapshot;
          lastPendingOnlineCount = snap.pendingOnlineCount;
          const newestId = snap.newestPending?.id || '';

          if (!lastOrdersSignature) {
            lastOrdersSignature = snap.signature;
            lastPendingOnlineId = newestId;
            sendEvent('connected', {
              ts: Date.now(),
              pendingOnlineCount: snap.pendingOnlineCount,
              totalOrders: snap.totalOrders,
            });
            return;
          }

          if (snap.newestPending && newestId !== lastPendingOnlineId) {
            lastPendingOnlineId = newestId;
            lastOrdersSignature = snap.signature;
            sendEvent('new_online_order', {
              orderId: snap.newestPending.id,
              orderNumber: snap.newestPending.orderNumber,
              customerName: snap.newestPending.customerName,
              total: snap.newestPending.total,
              pendingOnlineCount: snap.pendingOnlineCount,
            });
          } else if (snap.signature !== lastOrdersSignature) {
            lastOrdersSignature = snap.signature;
            sendEvent('orders_updated', {
              totalOrders: snap.totalOrders,
              pendingOnlineCount: snap.pendingOnlineCount,
            });
          } else {
            sendEvent('heartbeat', { ts: Date.now(), pendingOnlineCount: snap.pendingOnlineCount });
          }
        } catch {
          // Transient poll error; keep SSE alive
        }
      };

      await pollOnce();
      intervalId = setInterval(() => {
        void pollOnce();
      }, 15000);

      maxLifetimeTimer = setTimeout(() => {
        cleanup();
        try {
          controller.close();
        } catch {}
      }, MAX_SSE_STREAM_MS);

      request.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      Connection: 'keep-alive',
    },
  });
}
