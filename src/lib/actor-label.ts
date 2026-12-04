import type {
  Order,
  PosReturnRecord,
  SupplyInvoice,
  SupplyReturnRecord,
} from '@/types/store';

export interface ResolvedActorLabel {
  displayName: string;
  username?: string;
  formatted: string;
}

function cleanStr(val?: string | null): string {
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Formats a staff actor consistently so both display name and login username are visible
 * without redundant duplication when both values match.
 */
export function formatActorDisplay(
  displayName?: string | null,
  username?: string | null,
  fallback = 'غير محدد'
): ResolvedActorLabel {
  const name = cleanStr(displayName);
  const user = cleanStr(username);
  if (name && user) {
    if (name.toLowerCase() === user.toLowerCase() || name.includes(`@${user}`) || name.includes(`(${user})`)) {
      return { displayName: name, username: user, formatted: name };
    }
    return {
      displayName: name,
      username: user,
      formatted: `${name} (@${user})`,
    };
  }
  if (user) {
    return { displayName: user, username: user, formatted: `@${user}` };
  }
  if (name) {
    return { displayName: name, formatted: name };
  }
  return { displayName: fallback, formatted: fallback };
}

export function getOrderCreatorActor(order: Order): ResolvedActorLabel {
  const isPosOrStaff =
    order.orderSource === 'pos' ||
    Boolean(order.orderNumber?.startsWith('POS-')) ||
    Boolean(order.createdByUsername) ||
    Boolean(order.cashierId) ||
    Boolean(order.cashierName);
  if (!isPosOrStaff) {
    return { displayName: 'عميل المتجر الأونلاين', formatted: 'عميل المتجر الأونلاين' };
  }
  return formatActorDisplay(
    order.createdByDisplayName || order.cashierName,
    order.createdByUsername || order.cashierId,
    'كاشير الفرع'
  );
}

export function getReturnRecordActor(
  ret: Pick<PosReturnRecord, 'processedBy' | 'processedByUsername'>
): ResolvedActorLabel {
  return formatActorDisplay(ret.processedBy, ret.processedByUsername, 'غير محدد');
}

export function getOrderReturnOrCancelActor(
  order: Order
): (ResolvedActorLabel & { kind: 'return' | 'cancel' }) | null {
  const latestRet = Array.isArray(order.returnRecords) && order.returnRecords.length > 0
    ? order.returnRecords[0]
    : undefined;
  if (latestRet) {
    return { ...getReturnRecordActor(latestRet), kind: 'return' };
  }
  if (order.lastReturnedByUsername || order.lastReturnedByDisplayName) {
    return {
      ...formatActorDisplay(order.lastReturnedByDisplayName, order.lastReturnedByUsername),
      kind: 'return',
    };
  }
  if (order.cancelledByUsername || order.cancelledByDisplayName) {
    return {
      ...formatActorDisplay(order.cancelledByDisplayName, order.cancelledByUsername),
      kind: 'cancel',
    };
  }
  return null;
}

export function getSupplyInvoiceCreatorActor(inv: SupplyInvoice): ResolvedActorLabel {
  return formatActorDisplay(
    inv.createdByDisplayName || inv.reviewedBy,
    inv.createdByUsername || inv.reviewedByUsername,
    'غير محدد'
  );
}

export function getSupplyInvoiceReviewerActor(inv: SupplyInvoice): ResolvedActorLabel | null {
  if (!inv.reviewedBy && !inv.reviewedByUsername) return null;
  return formatActorDisplay(inv.reviewedBy, inv.reviewedByUsername);
}

export function getSupplyReturnActor(
  ret: Pick<SupplyReturnRecord, 'recordedBy' | 'recordedByUsername'>
): ResolvedActorLabel {
  return formatActorDisplay(ret.recordedBy, ret.recordedByUsername, 'غير محدد');
}
