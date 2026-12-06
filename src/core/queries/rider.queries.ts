/**
 * Rider Portal Read-Side Query Builder (`src/core/queries/rider.queries.ts`)
 * Extracted from `GET /api/rider/orders` so the route stays a thin controller (< 150 lines).
 */

import type { DatabaseSchema, Order } from '@/types/store';

function stripOrderCostsForRider(order: Order): Order {
  const copy = { ...order };
  delete copy.rawCostTotal;
  delete copy.netProfitEgp;
  if (Array.isArray(copy.items)) {
    copy.items = copy.items.map((item) => {
      const itemCopy = { ...item };
      delete itemCopy.rawCostEgp;
      return itemCopy;
    });
  }
  return copy;
}

export function buildRiderOrdersQueryPayload(
  db: DatabaseSchema,
  auth: {
    role?: string;
    staffId?: string;
    username?: string;
    displayName?: string;
  },
  searchParams: URLSearchParams
): { status: number; payload: Record<string, unknown> } {
  const isRider = auth.role === 'delivery_rider';
  const isAdmin = auth.role === 'super_admin' || auth.role === 'admin';
  if (!isRider && !isAdmin) {
    return {
      status: 403,
      payload: {
        error: 'عزل الأدوار: بوابة مندوب التوصيل تقتصر على المناديب والإدارة فقط (403 Forbidden)',
      },
    };
  }

  const filterType = searchParams.get('type') || 'all';
  const searchQuery = (searchParams.get('q') || '').trim().toLowerCase();
  const allOrders = Array.isArray(db.orders) ? db.orders : [];

  const isDeliveryOrder = (ord: Order): boolean => {
    if (ord.deliveryMethod === 'store_pickup') return false;
    if (ord.orderSource === 'pos' && ord.posOrderType !== 'phone_delivery') return false;
    return (
      ord.deliveryMethod === 'bandar_fast' ||
      ord.deliveryMethod === 'villages_scheduled' ||
      ord.posOrderType === 'phone_delivery' ||
      Boolean(ord.villageName) ||
      Boolean(ord.riderId)
    );
  };

  let riderOrders = allOrders.filter((ord) => {
    if (!isDeliveryOrder(ord)) return false;
    if (isRider) {
      const isAssigned =
        (Boolean(auth.staffId) && ord.riderId === auth.staffId) ||
        (Boolean(auth.username) && ord.riderName === auth.username) ||
        (Boolean(auth.displayName) && ord.riderName === auth.displayName);
      const isUnassigned = !ord.riderId && !ord.riderName;
      return isAssigned || (isUnassigned && ord.status !== 'cancelled');
    }
    return true;
  });

  if (filterType === 'bandar_fast') {
    riderOrders = riderOrders.filter(
      (o) =>
        (o.deliveryMethod === 'bandar_fast' || (!o.villageName && !o.deliverySlot)) &&
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed'
    );
  } else if (filterType === 'villages_scheduled') {
    riderOrders = riderOrders.filter(
      (o) =>
        (o.deliveryMethod === 'villages_scheduled' ||
          Boolean(o.villageName) ||
          Boolean(o.deliverySlot)) &&
        o.status !== 'delivered' &&
        o.status !== 'cancelled' &&
        o.status !== 'delivery_failed'
    );
  } else if (filterType === 'delivered') {
    riderOrders = riderOrders.filter((o) => o.status === 'delivered');
  } else if (filterType === 'failed') {
    riderOrders = riderOrders.filter((o) => o.status === 'delivery_failed');
  }

  if (searchQuery) {
    riderOrders = riderOrders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(searchQuery) ||
        (o.customerName || '').toLowerCase().includes(searchQuery) ||
        (o.customerPhone || '').toLowerCase().includes(searchQuery) ||
        (o.address || '').toLowerCase().includes(searchQuery) ||
        (o.villageName || '').toLowerCase().includes(searchQuery)
    );
  }

  const baseRiderPool = allOrders.filter((o) => {
    if (!isDeliveryOrder(o)) return false;
    if (isRider) {
      const isAssigned =
        (Boolean(auth.staffId) && o.riderId === auth.staffId) ||
        (Boolean(auth.username) && o.riderName === auth.username) ||
        (Boolean(auth.displayName) && o.riderName === auth.displayName);
      const isUnassigned = !o.riderId && !o.riderName;
      return isAssigned || (isUnassigned && o.status !== 'cancelled');
    }
    return true;
  });

  const isDeliveryCodEligible = (o: Order) =>
    o.status === 'delivered' &&
    o.paymentMethod === 'cod' &&
    (o.orderSource !== 'pos' || o.posOrderType === 'phone_delivery') &&
    o.riderPaymentMethod !== 'instapay' &&
    o.riderPaymentMethod !== 'vodafone_cash';
  const unsettledCodOrders = baseRiderPool.filter(
    (o) => isDeliveryCodEligible(o) && !o.riderCodSettled
  );

  return {
    status: 200,
    payload: {
      success: true,
      orders: riderOrders.map(stripOrderCostsForRider),
      stats: {
        totalAssigned: baseRiderPool.length,
        pendingDelivery: baseRiderPool.filter(
          (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'delivery_failed'
        ).length,
        deliveredToday: baseRiderPool.filter((o) => o.status === 'delivered').length,
        failedDeliveries: baseRiderPool.filter((o) => o.status === 'delivery_failed').length,
        totalCodToCollect: baseRiderPool
          .filter(
            (o) =>
              o.status !== 'delivered' &&
              o.status !== 'cancelled' &&
              o.status !== 'delivery_failed' &&
              o.paymentMethod === 'cod'
          )
          .reduce((sum, o) => sum + (o.total || 0), 0),
        unsettledCodBalance: unsettledCodOrders.reduce(
          (sum, o) => sum + Number(o.cashCollected ?? o.total ?? 0),
          0
        ),
        settledCodTotal: baseRiderPool
          .filter((o) => isDeliveryCodEligible(o) && o.riderCodSettled === true)
          .reduce((sum, o) => sum + Number(o.cashCollected ?? o.total ?? 0), 0),
        unsettledOrdersCount: unsettledCodOrders.length,
      },
      rider: {
        staffId: auth.staffId,
        username: auth.username,
        displayName: auth.displayName || auth.username || 'مندوب التوصيل',
        role: auth.role,
      },
    },
  };
}
