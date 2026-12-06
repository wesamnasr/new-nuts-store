/**
 * POS Checkout VIP Wallet, Split Tender, Cash Credit-Lock & Credit Limit Helper
 * (`src/core/commands/sale-pos-vip-credit.helper.ts`)
 */

import type {
  DatabaseSchema,
  PaymentMethod,
  PosOrderType,
  PosPaymentSplit,
  VipMember,
} from '@/types/store';
import { calculateVipCashback } from '@/lib/pricing';
import { validateEgyptianPhone } from '@/lib/validation';
import { generateSecureOrderNumber } from '@/lib/security';
import { CommandActor, CommandError } from './pipeline';

export function resolvePosPaymentVipAndCreditInTx(params: {
  db: DatabaseSchema;
  actor: CommandActor;
  body: Record<string, any>;
  nowIso: string;
  subtotal: number;
  discountAmount: number;
  totalBeforeWallet: number;
  paymentMethod: PaymentMethod;
  rawSplits: PosPaymentSplit[];
}) {
  const {
    db,
    actor,
    body,
    nowIso,
    subtotal,
    discountAmount,
    totalBeforeWallet,
    paymentMethod,
    rawSplits,
  } = params;

  const posOrderType: PosOrderType = body.posOrderType || 'counter_takeaway';
  const isWhatsappOnline = posOrderType === 'whatsapp_online';
  let customerPhone = (body.customerPhone || '').trim();
  const customerName = (body.customerName || 'عميل الفرع المباشر').trim();
  let vipWalletRedeemed = 0;
  let vipCashbackEarned = 0;
  let updatedVipMember: VipMember | null = null;

  const requestedOrderNum =
    typeof body.clientOrderNumber === 'string' &&
    /^(POS|WA)-[A-Z0-9-]{4,22}$/i.test(body.clientOrderNumber.trim())
      ? body.clientOrderNumber.trim().toUpperCase()
      : '';
  let orderNumber =
    requestedOrderNum && !db.orders.some((o) => o.orderNumber === requestedOrderNum)
      ? requestedOrderNum
      : generateSecureOrderNumber(isWhatsappOnline ? 'WA' : 'POS');
  while (db.orders.some((o) => o.orderNumber === orderNumber)) {
    orderNumber = generateSecureOrderNumber(isWhatsappOnline ? 'WA' : 'POS');
  }

  if (!Array.isArray(db.vipMembers)) db.vipMembers = [];
  const phoneCheck = customerPhone ? validateEgyptianPhone(customerPhone) : null;
  if (phoneCheck?.isValid) customerPhone = phoneCheck.normalized;

  if (customerPhone) {
    let memberIdx = db.vipMembers.findIndex((m) => m.phone === customerPhone);
    if (memberIdx === -1 && phoneCheck?.isValid) {
      const newMember: VipMember = {
        id: `vip-${Date.now()}`,
        membershipCode: `VIP-${customerPhone.slice(-4)}`,
        qrCodeValue: `VIP-${customerPhone}`,
        name: customerName,
        customerName,
        phone: customerPhone,
        walletBalance: 0,
        pointsBalance: 0,
        walletBalanceEgp: 0,
        totalSpent: 0,
        ordersCount: 0,
        tier: 'Gold VIP',
        joinedAt: nowIso,
        transactions: [],
      };
      db.vipMembers.unshift(newMember);
      memberIdx = 0;
    }
    if (memberIdx !== -1) {
      const member = db.vipMembers[memberIdx];
      const currentBal = member.pointsBalance ?? member.walletBalance ?? 0;
      const splitVipAmount =
        paymentMethod === 'split'
          ? rawSplits.filter((s) => s.method === 'vip_wallet').reduce((sum, s) => sum + s.amount, 0)
          : 0;
      if (splitVipAmount > 0) {
        if (splitVipAmount > currentBal) {
          throw new CommandError(
            `رصيد محفظة العميل (${currentBal} ج.م) أقل من المبلغ المطلوب خصمه (${splitVipAmount} ج.م)`,
            400
          );
        }
        vipWalletRedeemed = splitVipAmount;
      } else if ((body.useVipWallet || paymentMethod === 'vip_wallet') && currentBal > 0) {
        vipWalletRedeemed = Math.min(currentBal, totalBeforeWallet);
      }
      updatedVipMember = member;
    }
  }

  const finalTotal =
    paymentMethod === 'split'
      ? totalBeforeWallet
      : Math.max(0, Math.round((totalBeforeWallet - vipWalletRedeemed) * 100) / 100);

  if (paymentMethod === 'split') {
    if (rawSplits.length < 2) {
      throw new CommandError('الدفع المقسم يتطلب توزيع المبلغ على وسيلتي دفع على الأقل', 400);
    }
    const splitSum = Math.round(rawSplits.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    if (Math.abs(splitSum - finalTotal) > 0.5) {
      throw new CommandError(
        `مجموع مبالغ الدفع المقسم (${splitSum} ج.م) لا يطابق إجمالي الفاتورة (${finalTotal} ج.م)`,
        400
      );
    }
  }

  const cashPortion =
    paymentMethod === 'cod'
      ? finalTotal
      : paymentMethod === 'split'
        ? rawSplits.filter((s) => s.method === 'cod').reduce((sum, s) => sum + s.amount, 0)
        : 0;
  const hasCashTenderedInput =
    body.cashTendered !== undefined &&
    body.cashTendered !== null &&
    String(body.cashTendered).trim() !== '' &&
    Number.isFinite(Number(body.cashTendered)) &&
    Number(body.cashTendered) >= 0;

  if (hasCashTenderedInput && posOrderType !== 'phone_delivery') {
    const tenderedNum = Math.round(Number(body.cashTendered) * 100) / 100;
    if (paymentMethod === 'cod' && tenderedNum + 0.01 < finalTotal) {
      throw new CommandError(
        `المبلغ المدفوع نقداً (${tenderedNum} ج.م) أقل من إجمالي الفاتورة (${finalTotal} ج.م) — استخدم الدفع المقسم أو استكمل التحصيل`,
        400
      );
    }
    if (paymentMethod === 'split' && cashPortion > 0 && tenderedNum + 0.01 < cashPortion) {
      throw new CommandError(
        `المبلغ المدفوع نقداً (${tenderedNum} ج.م) أقل من الجزء النقدي المطلوب (${cashPortion} ج.م)`,
        400
      );
    }
  }

  const creditPortion =
    paymentMethod === 'credit'
      ? finalTotal
      : paymentMethod === 'split'
        ? rawSplits.filter((s) => s.method === 'credit').reduce((sum, s) => sum + s.amount, 0)
        : 0;

  if (creditPortion > 0) {
    if (!db.settings?.enableCreditSales) {
      throw new CommandError(
        'البيع الآجل متوقف ومقفل حالياً بقرار الإدارة — لا يمكن إصدار فاتورة آجلة إلا بعد تفعيل الميزة من إعدادات الأدمن.',
        403
      );
    }
    if (!phoneCheck?.isValid || !updatedVipMember) {
      throw new CommandError('يتطلب البيع الآجل إدخال رقم هاتف مصري صحيح مسجل للعميل', 400);
    }
    if (db.settings.creditSalesRequireApproval !== false && !updatedVipMember.allowCredit) {
      throw new CommandError(
        `العميل «${updatedVipMember.customerName || updatedVipMember.phone}» غير معتمد للبيع الآجل — يجب تفعيل صلاحية الآجل له من لوحة الإدارة أولاً.`,
        403
      );
    }
    const currentDebt = Number(updatedVipMember.creditBalanceDue || 0);
    const maxLimit = Number(updatedVipMember.creditLimit || 0);
    if (maxLimit > 0 && currentDebt + creditPortion > maxLimit) {
      throw new CommandError(
        `تجاوز الحد الائتماني المسموح للعميل (${maxLimit} ج.م) — المديونية الحالية: ${currentDebt} ج.م والمطلوب إضافته: ${creditPortion} ج.م`,
        400
      );
    }
    updatedVipMember.creditBalanceDue = Math.round((currentDebt + creditPortion) * 100) / 100;
    if (!Array.isArray(updatedVipMember.creditTransactions)) {
      updatedVipMember.creditTransactions = [];
    }
    updatedVipMember.creditTransactions.unshift({
      id: `cr-sale-${Date.now()}`,
      date: nowIso,
      type: 'credit_sale',
      amount: creditPortion,
      orderNumber,
      recordedBy: actor.displayName || actor.username || 'كاشير الفرع',
      notes: `فاتورة مبيعات آجلة #${orderNumber}`,
    });
  }

  const isDeliveryDispatch = posOrderType === 'phone_delivery' || isWhatsappOnline;
  const isPhoneDeliveryCod =
    isDeliveryDispatch &&
    (paymentMethod === 'cod' ||
      (paymentMethod === 'split' && rawSplits.some((sp) => sp.method === 'cod')));
  const cashbackPct = db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5;
  if (updatedVipMember) {
    const currentBal = updatedVipMember.pointsBalance ?? updatedVipMember.walletBalance ?? 0;
    const paidNow = Math.max(
      0,
      finalTotal - creditPortion - (paymentMethod === 'split' ? vipWalletRedeemed : 0)
    );
    const eligibleForCashback = Math.max(
      0,
      subtotal - discountAmount - vipWalletRedeemed - creditPortion
    );
    vipCashbackEarned = calculateVipCashback(
      eligibleForCashback,
      db.settings.vipMinOrderForCashback || 150,
      cashbackPct
    );
    const instantCashback = isPhoneDeliveryCod ? 0 : vipCashbackEarned;
    const newBalance = Math.max(
      0,
      Math.round((currentBal - vipWalletRedeemed + instantCashback) * 100) / 100
    );
    updatedVipMember.pointsBalance = newBalance;
    updatedVipMember.walletBalance = newBalance;
    updatedVipMember.walletBalanceEgp = newBalance;
    updatedVipMember.totalSpent =
      Math.round(((updatedVipMember.totalSpent || 0) + paidNow) * 100) / 100;
    updatedVipMember.ordersCount = (updatedVipMember.ordersCount || 0) + 1;
    if (customerName && customerName !== 'عميل الفرع المباشر') {
      updatedVipMember.name = customerName;
      updatedVipMember.customerName = customerName;
    }
    if (updatedVipMember.totalSpent >= 1500) updatedVipMember.tier = 'Royal Platinum';
    if (vipWalletRedeemed > 0) {
      updatedVipMember.transactions.unshift({
        id: `tx-pos-red-${Date.now()}`,
        date: nowIso,
        type: 'cashier_debit',
        amount: vipWalletRedeemed,
        amountEgp: vipWalletRedeemed,
        orderNumber,
        description: `خصم رصيد محفظة VIP على كاشير المحل (${orderNumber})`,
      });
    }
    if (instantCashback > 0) {
      updatedVipMember.transactions.unshift({
        id: `tx-pos-earn-${Date.now() + 1}`,
        date: nowIso,
        type: 'cashier_credit',
        amount: instantCashback,
        amountEgp: instantCashback,
        orderNumber,
        description: `إضافة ${cashbackPct}% كاش باك فوري من كاشير المحل (${orderNumber})`,
      });
    }
  }

  const cashTendered =
    paymentMethod === 'cod'
      ? hasCashTenderedInput
        ? Math.round(Number(body.cashTendered) * 100) / 100
        : finalTotal
      : paymentMethod === 'split'
        ? hasCashTenderedInput
          ? Math.round(Number(body.cashTendered) * 100) / 100
          : cashPortion
        : finalTotal;
  const changeDue =
    paymentMethod === 'cod'
      ? Math.max(0, Math.round((cashTendered - finalTotal) * 100) / 100)
      : paymentMethod === 'split'
        ? Math.max(0, Math.round((cashTendered - cashPortion) * 100) / 100)
        : 0;

  return {
    posOrderType,
    isWhatsappOnline,
    isPhoneDeliveryCod,
    orderNumber,
    customerPhone,
    customerName,
    finalTotal,
    cashTendered,
    changeDue,
    creditPortion,
    vipWalletRedeemed,
    vipCashbackEarned,
    updatedVipMember,
  };
}
