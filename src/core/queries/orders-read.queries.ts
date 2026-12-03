/**
 * Orders Read-Side Query Builder (`src/core/queries/orders-read.queries.ts`)
 * Extracted from `GET /api/orders` so the API route stays a thin controller (< 150 lines).
 */

import type { DatabaseSchema } from '@/types/store';
import { hasRolePermission } from '@/lib/auth';
import { stripOrderCosts } from '@/lib/order-sanitize';
import {
  checkMemoryRateLimit,
  sanitizeOrderForPublicTracking,
} from '@/lib/security';
import { queryOrdersDirect } from './orders.queries';

export async function buildOrdersGetPayload(params: {
  db: DatabaseSchema;
  auth: {
    isAuthenticated: boolean;
    role?: string;
    customRoleId?: string;
  };
  searchParams: URLSearchParams;
  clientIp: string;
}): Promise<{ status: number; payload: Record<string, unknown>; noStore?: boolean }> {
  const { db, auth, searchParams, clientIp } = params;
  const query = searchParams.get('q')?.trim();
  const phoneParam = (searchParams.get('phone') || searchParams.get('p') || '').trim();

  if (query) {
    if (auth.isAuthenticated && auth.role !== 'delivery_rider' && auth.role !== 'supplier') {
      const normalized = query.toLowerCase();
      const queryDigits = query.replace(/[\s\-\(\)\+]/g, '');
      const matched = db.orders
        .filter((o) => {
          const orderNumMatch = o.orderNumber.toLowerCase() === normalized;
          const orderPhoneDigits = o.customerPhone.replace(/[\s\-\(\)\+]/g, '');
          const phoneMatch =
            queryDigits.length >= 10 &&
            (orderPhoneDigits.endsWith(queryDigits) || queryDigits.endsWith(orderPhoneDigits));
          return orderNumMatch || phoneMatch;
        })
        .map((o) => (auth.role === 'cashier' ? stripOrderCosts(o) : o));
      return { status: 200, payload: { orders: matched } };
    }

    const rl = checkMemoryRateLimit('public-order-track', clientIp, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return {
        status: 429,
        payload: { error: 'تم تجاوز عدد محاولات البحث المسموح بها، يرجى الانتظار قليلاً' },
      };
    }

    const cleanOrderNum = query.replace(/^#/, '').trim().toLowerCase();
    const phoneDigits = phoneParam.replace(/\D/g, '');
    if (!cleanOrderNum || phoneDigits.length < 4) {
      return {
        status: 400,
        payload: {
          orders: [],
          requiresPhoneVerification: true,
          error: 'لحماية خصوصية طلبك، يرجى إدخال رقم الطلب مع آخر ٤ أرقام من الموبايل المسجل',
        },
      };
    }

    const matched = db.orders
      .filter((o) => {
        const orderNumMatch = o.orderNumber.toLowerCase() === cleanOrderNum;
        const orderPhoneDigits = String(o.customerPhone || '').replace(/\D/g, '');
        const phoneMatches =
          phoneDigits.length >= 10
            ? orderPhoneDigits === phoneDigits || orderPhoneDigits.endsWith(phoneDigits.slice(-10))
            : orderPhoneDigits.endsWith(phoneDigits);
        return orderNumMatch && phoneMatches;
      })
      .map(sanitizeOrderForPublicTracking);

    return { status: 200, payload: { orders: matched }, noStore: true };
  }

  if (auth.isAuthenticated) {
    if (
      (auth.role === 'supplier' &&
        !hasRolePermission('supplier', 'orders', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'accounting_portal', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'cashier_portal', db.settings, auth.customRoleId) &&
        !hasRolePermission('supplier', 'overview', db.settings, auth.customRoleId)) ||
      auth.role === 'delivery_rider'
    ) {
      return { status: 200, payload: { orders: [] } };
    }

    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');
    const sourceParam = searchParams.get('source') || undefined;
    const statusParam = searchParams.get('status') || undefined;
    const fromDate = searchParams.get('from') || undefined;
    const toDate = searchParams.get('to') || undefined;
    const searchParam = searchParams.get('search') || undefined;

    if (pageParam || limitParam || sourceParam || statusParam || fromDate || toDate || searchParam) {
      const paged = await queryOrdersDirect({
        page: pageParam ? Number(pageParam) : 1,
        limit: limitParam ? Number(limitParam) : 200,
        source: sourceParam,
        status: statusParam,
        fromDate,
        toDate,
        search: searchParam,
      });
      const safeOrders =
        auth.role === 'cashier' ? paged.orders.map(stripOrderCosts) : paged.orders;
      return {
        status: 200,
        payload: {
          orders: safeOrders,
          total: paged.total,
          page: paged.page,
          limit: paged.limit,
          hasMore: paged.hasMore,
        },
      };
    }

    if (auth.role === 'cashier') {
      return { status: 200, payload: { orders: db.orders.map(stripOrderCosts) } };
    }
    return { status: 200, payload: { orders: db.orders } };
  }

  return { status: 200, payload: { orders: [] } };
}
