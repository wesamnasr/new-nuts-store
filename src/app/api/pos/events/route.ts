import { NextRequest } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/pos/events
 * Lightweight Server-Sent Events (SSE) push stream for POS terminals & Admin dashboards.
 * Streams real-time online order counts and catalog change hashes with zero leaked timers.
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
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      let lastPendingOnlineId = '';
      let lastOrdersCount = -1;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const pollOnce = async () => {
        if (closed) return;
        try {
          const liveDb = await getDbAsync();
          const orders = Array.isArray(liveDb.orders) ? liveDb.orders : [];
          const pendingOnline = orders.filter(
            (o) =>
              o.orderSource !== 'pos' &&
              !o.orderNumber?.startsWith('POS-') &&
              (o.status === 'pending' || o.status === 'confirmed')
          );
          const newestPending = pendingOnline[0];
          const newestId = newestPending?.id || '';

          if (lastOrdersCount === -1) {
            lastOrdersCount = orders.length;
            lastPendingOnlineId = newestId;
            sendEvent('connected', {
              ts: Date.now(),
              pendingOnlineCount: pendingOnline.length,
              totalOrders: orders.length,
            });
            return;
          }

          if (newestId && newestId !== lastPendingOnlineId) {
            lastPendingOnlineId = newestId;
            sendEvent('new_online_order', {
              orderId: newestPending.id,
              orderNumber: newestPending.orderNumber,
              customerName: newestPending.customerName,
              total: newestPending.total,
              pendingOnlineCount: pendingOnline.length,
            });
          } else if (orders.length !== lastOrdersCount) {
            lastOrdersCount = orders.length;
            sendEvent('orders_updated', {
              totalOrders: orders.length,
              pendingOnlineCount: pendingOnline.length,
            });
          } else {
            sendEvent('heartbeat', { ts: Date.now(), pendingOnlineCount: pendingOnline.length });
          }
        } catch {
          // Transient poll error; keep SSE alive
        }
      };

      await pollOnce();
      intervalId = setInterval(() => {
        void pollOnce();
      }, 6000);

      request.signal.addEventListener('abort', () => {
        closed = true;
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      closed = true;
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
