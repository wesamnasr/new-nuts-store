/**
 * Unified Customer Credit FIFO Collection & Policy Helper (`src/core/commands/treasury-credit.helper.ts`)
 * Invoked exclusively by `executeTreasury`.
 */

import type { DatabaseSchema, PaymentMethod, TreasuryAccountId } from '@/types/store';
import { validateEgyptianPhone } from '@/lib/validation';
import { recordTreasuryTransaction, TREASURY_ACCOUNT_META } from '@/lib/treasury';
import { postCreditCollectionJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  computeExpectedDrawerCash,
  resolveActiveShift,
  sanitizeShiftForCashier,
} from '@/services/pos/shift-helpers.service';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
} from './pipeline';

export function runCustomerCreditCollectInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>,
  sourceChannel: 'admin_credit' | 'pos_counter'
): { status: number; payload: Record<string, unknown> } {
  assertAccountingPeriodOpen(new Date().toISOString(), db.settings, 'تحصيل ذمم عميل آجل', 423);
  const phoneCheck = validateEgyptianPhone(String(body.phone || ''));
  const rawAmount = Math.round((Number(body.amount) || 0) * 100) / 100;
  if (!phoneCheck.isValid || rawAmount <= 0) {
    throw new CommandError('يرجى إدخال هاتف العميل ومبلغ سداد أكبر من صفر', 400);
  }

  const member = (db.vipMembers || []).find((m) => m.phone === phoneCheck.normalized);
  const currentDebt = member ? Number(member.creditBalanceDue ?? member.creditBalance ?? 0) : 0;
  if (!member || currentDebt <= 0) {
    throw new CommandError('لا توجد مديونية قائمة على هذا العميل', 400);
  }

  const paidAmount = Math.min(currentDebt, rawAmount);
  const nextDebt = Math.max(0, Math.round((currentDebt - paidAmount) * 100) / 100);
  member.creditBalanceDue = nextDebt;
  member.creditBalance = nextDebt;

  let remainingToAllocate = paidAmount;
  const customerUnpaidOrders = (db.orders || [])
    .filter(
      (o) =>
        o.status !== 'cancelled' &&
        o.customerPhone === member.phone &&
        (Number(o.creditDueAmount) || 0) > (Number(o.creditPaidAmount) || 0)
    )
    .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));

  for (const ord of customerUnpaidOrders) {
    if (remainingToAllocate <= 0) break;
    const due = Number(ord.creditDueAmount) || 0;
    const alreadyPaid = Number(ord.creditPaidAmount) || 0;
    const openBalance = Math.max(0, Math.round((due - alreadyPaid) * 100) / 100);
    if (openBalance <= 0) continue;
    const applyAmt = Math.min(openBalance, remainingToAllocate);
    ord.creditPaidAmount = Math.round((alreadyPaid + applyAmt) * 100) / 100;
    remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - applyAmt) * 100) / 100);
  }

  const collector = actor.displayName || actor.username || 'كاشير الفرع';
  const notes = String(body.notes || '').trim();
  if (!Array.isArray(member.creditTransactions)) member.creditTransactions = [];

  if (sourceChannel === 'pos_counter') {
    const payMethod: PaymentMethod = body.paymentMethod || 'cod';
    const activeShift = resolveActiveShift(
      db.posShifts || [],
      body.registerId,
      body.shiftId,
      actor.username || actor.staffId
    );
    member.creditTransactions.unshift({
      id: `cr-pay-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'debt_payment',
      amount: paidAmount,
      paymentMethod: payMethod,
      shiftId: activeShift?.id,
      recordedBy: collector,
      notes: notes || 'سداد مديونية آجلة عبر الكاشير',
    });

    if (payMethod === 'cod' && activeShift) {
      activeShift.debtCollectionsCashTotal =
        Math.round(((activeShift.debtCollectionsCashTotal || 0) + paidAmount) * 100) / 100;
      activeShift.expectedCash = computeExpectedDrawerCash(activeShift);
      activeShift.expectedCashInDrawer = activeShift.expectedCash;
      postCreditCollectionJournal(
        db,
        member.phone,
        paidAmount,
        'drawer',
        `POS-DEBT-${Date.now().toString().slice(-5)}`,
        collector
      );
    } else {
      const targetAcc: TreasuryAccountId =
        payMethod === 'instapay'
          ? 'instapay_bank'
          : payMethod === 'vodafone_cash'
            ? 'vodafone_wallet'
            : payMethod === 'card'
              ? 'card_bank'
              : 'main_safe';
      const debtTx = recordTreasuryTransaction(db, {
        accountId: targetAcc,
        direction: 'in',
        category: 'customer_debt_collection',
        amount: paidAmount,
        referenceId: member.phone,
        title: `تحصيل مديونية آجلة من العميل «${member.customerName || member.name || member.phone}»`,
        recordedBy: collector,
      });
      postCreditCollectionJournal(
        db,
        member.phone,
        paidAmount,
        targetAcc,
        debtTx?.txNumber || member.phone,
        collector
      );
    }

    appendAuditLog(db, {
      action: 'credit_settlement',
      actorUsername: actor.username || 'cashier',
      actorDisplayName: collector,
      actorRole: actor.role || 'cashier',
      targetType: 'vip_member',
      targetId: member.phone,
      summary: `تحصيل مديونية آجلة بمبلغ ${paidAmount} ج.م من العميل «${member.customerName || member.phone}» — المتبقي: ${nextDebt} ج.م`,
    });

    const canSee = actor.role === 'super_admin' || actor.role === 'admin';
    const blind = db.settings?.featureFlags?.enableBlindShiftClose !== false;
    return {
      status: 200,
      payload: {
        success: true,
        paidAmount,
        remainingDebt: nextDebt,
        updatedVipMember: member,
        activeShift: canSee
          ? activeShift || null
          : sanitizeShiftForCashier(activeShift || null, blind),
      },
    };
  }

  // `admin_credit`
  const rawAcc = (body.accountId || 'main_safe') as TreasuryAccountId;
  const resolvedAccountId: TreasuryAccountId = TREASURY_ACCOUNT_META[rawAcc]
    ? rawAcc
    : 'main_safe';
  member.creditTransactions.unshift({
    id: `crd-pay-${Date.now()}`,
    date: new Date().toISOString(),
    type: 'debt_payment',
    amount: paidAmount,
    recordedBy: collector,
    notes:
      notes || `تحصيل بالإدارة (${TREASURY_ACCOUNT_META[resolvedAccountId]?.label || 'الخزينة'})`,
  });

  const tx = recordTreasuryTransaction(db, {
    accountId: resolvedAccountId,
    direction: 'in',
    category: 'customer_debt_collection',
    amount: paidAmount,
    referenceId: member.phone,
    title: `تحصيل مديونية عميل: ${member.customerName || member.name || member.phone}`,
    notes: notes || undefined,
    recordedBy: collector,
  });
  postCreditCollectionJournal(
    db,
    member.phone,
    paidAmount,
    resolvedAccountId,
    tx?.txNumber || member.phone,
    collector
  );
  appendAuditLog(db, {
    actorUsername: collector,
    actorRole: actor.role || 'super_admin',
    action: 'credit_settlement',
    targetType: 'vip_member',
    targetId: member.phone,
    summary: `تحصيل ${paidAmount} ج.م من مديونية العميل "${member.customerName}" وإيداعها في "${
      TREASURY_ACCOUNT_META[resolvedAccountId]?.label || 'الخزينة'
    }" (المتبقي: ${nextDebt} ج.م)`,
  });

  return {
    status: 200,
    payload: {
      success: true,
      paidAmount,
      remainingDebt: nextDebt,
      customer: member,
      transaction: tx,
    },
  };
}

export function runCustomerCreditPolicyInTx(
  db: DatabaseSchema,
  actor: CommandActor,
  body: Record<string, any>
): { status: number; payload: Record<string, unknown> } {
  const actorName = actor.displayName || actor.username || 'super_admin';
  if (body.action === 'toggle_master_credit') {
    const nextEnable = Boolean(body.enableCreditSales);
    const nextReqApproval =
      body.creditSalesRequireApproval !== undefined
        ? Boolean(body.creditSalesRequireApproval)
        : db.settings.creditSalesRequireApproval !== false;
    db.settings = {
      ...db.settings,
      enableCreditSales: nextEnable,
      creditSalesRequireApproval: nextReqApproval,
    };
    appendAuditLog(db, {
      actorUsername: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'settings_update',
      targetType: 'credit_policy',
      summary: `${nextEnable ? 'تفعيل' : 'قفل وإيقاف'} نظام البيع الآجل بالكاشير (${
        nextReqApproval ? 'للعملاء المعتمدين فقط' : 'مسموح لكافة المسجلين'
      })`,
    });
    return {
      status: 200,
      payload: {
        success: true,
        enableCreditSales: nextEnable,
        creditSalesRequireApproval: nextReqApproval,
      },
    };
  }

  if (body.action === 'update_customer_credit') {
    const phoneCheck = validateEgyptianPhone(body.phone || '');
    if (!phoneCheck.isValid) {
      throw new CommandError('يرجى إدخال رقم هاتف مصري صحيح للعميل (010/011/012/015)', 400);
    }
    if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
    const cleanLimit = Math.max(0, Math.round(Number(body.creditLimit) || 0));
    const allowCredit = Boolean(body.allowCredit);
    const customerName = (body.customerName || '').trim() || 'عميل معتمد';

    let member = db.vipMembers.find((m) => m.phone === phoneCheck.normalized);
    if (!member) {
      member = {
        id: `vip-${Date.now()}`,
        phone: phoneCheck.normalized,
        customerName,
        name: customerName,
        membershipCode: `VIP-${phoneCheck.normalized.slice(-4)}`,
        pointsBalance: 0,
        walletBalance: 0,
        totalSpent: 0,
        ordersCount: 0,
        tier: 'Gold VIP',
        allowCredit,
        creditLimit: cleanLimit,
        creditBalanceDue: 0,
        creditBalance: 0,
        joinedAt: new Date().toISOString(),
        transactions: [],
        creditTransactions: [],
      };
      db.vipMembers.unshift(member);
    } else {
      if (body.customerName?.trim()) {
        member.customerName = body.customerName.trim();
        member.name = body.customerName.trim();
      }
      member.allowCredit = allowCredit;
      member.creditLimit = cleanLimit;
    }
    appendAuditLog(db, {
      actorUsername: actorName,
      actorRole: actor.role || 'super_admin',
      action: 'settings_update',
      targetType: 'vip_member',
      targetId: member.phone,
      summary: `تحديث اعتماد البيع الآجل للعميل "${member.customerName}" (${member.phone}): ${
        allowCredit ? `معتمد بحد ${cleanLimit} ج.م` : 'موقوف'
      }`,
    });
    return { status: 200, payload: { success: true, customer: member } };
  }

  throw new CommandError('إجراء غير معروف', 400);
}
