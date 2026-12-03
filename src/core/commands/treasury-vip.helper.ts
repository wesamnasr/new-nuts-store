/**
 * VIP Loyalty Wallet & PIN Operations Helper (`src/core/commands/treasury-vip.helper.ts`)
 * Invoked exclusively by `executeTreasury` (`mode: 'vip_wallet_op'`).
 * Closes Pre-Launch Gap #4: enforces `assertAccountingPeriodOpen` + atomic GL on `cashier_sync` (zero swallowed errors).
 */

import type { DatabaseSchema, VipMember } from '@/types/store';
import { validateEgyptianPhone } from '@/lib/validation';
import { calculateVipCashback } from '@/lib/pricing';
import {
  hashVipPin,
  sanitizeVipMember,
  validateVipPinFormat,
  verifyVipPin,
} from '@/lib/vip-pin';
import {
  countRecentAuditFailures,
  sanitizeVipMemberForPublic,
} from '@/lib/security';
import { postVipManualAdjustmentJournal } from '@/lib/journal-engine';
import { appendAuditLog } from '@/lib/audit-log';
import {
  CommandActor,
  CommandError,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
} from './pipeline';

export function runVipWalletOpInTx(
  db: DatabaseSchema,
  actor: CommandActor | null,
  body: Record<string, any>,
  clientIp: string
): { status: number; payload: Record<string, unknown> } {
  const action = body.action || 'register';
  if (!Array.isArray(db.vipMembers)) db.vipMembers = [];

  if (action === 'set_pin') {
    const phoneVal = validateEgyptianPhone(String(body.phone || ''));
    if (!phoneVal.isValid) {
      throw new CommandError(phoneVal.error || 'يرجى إدخال رقم موبايل مصري صحيح', 400);
    }
    const rawPin = String(body.pin || '').trim();
    if (!validateVipPinFormat(rawPin)) {
      throw new CommandError(
        'يجب أن يتكون الرمز السري لمحفظة VIP من 4 أرقام عددية فقط (مثال: 5599)',
        400
      );
    }

    const isSuperAdmin = Boolean(
      actor && (actor.role === 'super_admin' || actor.role === 'admin')
    );
    const isCashierStaff = Boolean(actor && actor.role === 'cashier');
    const isStaffAdmin = isSuperAdmin || isCashierStaff;
    const normalizedPhone = phoneVal.normalized;

    const recentFailures = countRecentAuditFailures(
      db,
      'vip_pin_failed',
      15 * 60 * 1000,
      (log) => log.targetId === normalizedPhone
    );
    if (!isStaffAdmin && recentFailures >= 5) {
      throw new CommandError(
        'تم إيقاف محاولات تغيير الرمز السري مؤقتاً لمدة 15 دقيقة لحماية المحفظة',
        429
      );
    }

    const member = db.vipMembers.find((m) => m.phone === normalizedPhone);
    if (!member) {
      const nowIso = new Date().toISOString();
      const newMember: VipMember = {
        phone: normalizedPhone,
        customerName: String(body.customerName || 'عضو نادي الولاء VIP').trim().slice(0, 80),
        pointsBalance: 0,
        walletBalance: 0,
        walletBalanceEgp: 0,
        totalSpent: 0,
        ordersCount: 0,
        tier: 'gold',
        qrCodeValue: `VIP-${normalizedPhone}`,
        joinedAt: nowIso,
        pinHash: hashVipPin(rawPin),
        transactions: [],
      };
      db.vipMembers.unshift(newMember);
      return {
        status: 200,
        payload: {
          success: true,
          isNew: true,
          message:
            'تم إنشاء محفظة VIP وتعيين الرمز السري بنجاح — اكسب 5% كاش باك مع كل طلب فوق 150 ج.م',
          member: isStaffAdmin
            ? sanitizeVipMember(newMember)
            : sanitizeVipMemberForPublic(newMember),
        },
      };
    }

    if (isCashierStaff && !isSuperAdmin && (member.pinHash || (member.pointsBalance || 0) > 0)) {
      assertManagerPinOrAdmin(
        db,
        body.managerPin,
        actor!,
        `تغيير رمز محفظة VIP (${normalizedPhone})`
      );
    }

    if (!member.pinHash && !isStaffAdmin && (member.pointsBalance || 0) > 0) {
      const verifyOrderNum = String(body.orderNumber || '')
        .replace(/^#/, '')
        .trim()
        .toLowerCase();
      const hasMatchingOrder =
        Boolean(verifyOrderNum) &&
        (db.orders || []).some(
          (o) =>
            o.customerPhone === normalizedPhone && o.orderNumber.toLowerCase() === verifyOrderNum
        );
      if (!hasMatchingOrder) {
        throw new CommandError(
          'لحماية رصيدك الحالي في المحفظة، يرجى تعيين الرمز السري لأول مرة من كاشير الفرع أو بإرسال رقم أحد طلباتك السابقة للتحقق.',
          403,
          { requiresOrderVerification: true }
        );
      }
    }

    if (member.pinHash && !isStaffAdmin) {
      const oldPin = String(body.oldPin || '').trim();
      if (!oldPin || !verifyVipPin(oldPin, member.pinHash)) {
        appendAuditLog(db, {
          action: 'vip_pin_failed',
          actorUsername: normalizedPhone,
          actorRole: 'customer',
          targetType: 'vip_wallet',
          targetId: normalizedPhone,
          summary: `محاولة رمز PIN خاطئ عند تحديث محفظة VIP (${normalizedPhone})`,
          ipAddress: clientIp,
        });
        throw new CommandError(
          'الرمز السري الحالي غير صحيح، يرجى إدخال الرمز السابق أو مراجعة كاشير الفرع لتصفيره',
          401
        );
      }
    }

    member.pinHash = hashVipPin(rawPin);
    if (isStaffAdmin && actor) {
      appendAuditLog(db, {
        action: 'vip_manual_adjustment',
        actorUsername: actor.username || 'staff',
        actorDisplayName: actor.displayName || 'موظف',
        actorRole: actor.role || 'cashier',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `تعيين / تصفير الرمز السري لمحفظة VIP (${normalizedPhone}) بواسطة الإدارة`,
        ipAddress: clientIp,
      });
    }
    return {
      status: 200,
      payload: {
        success: true,
        message: 'تم تحديث الرمز السري لمحفظة VIP بنجاح وتم تأمين رصيدك',
        member: isStaffAdmin ? sanitizeVipMember(member) : sanitizeVipMemberForPublic(member),
      },
    };
  }

  if (action === 'verify_pin') {
    const phoneVal = validateEgyptianPhone(String(body.phone || ''));
    if (!phoneVal.isValid) {
      throw new CommandError(phoneVal.error || 'رقم الموبايل غير صحيح', 400);
    }
    const normalizedPhone = phoneVal.normalized;
    const recentFailures = countRecentAuditFailures(
      db,
      'vip_pin_failed',
      15 * 60 * 1000,
      (log) => log.targetId === normalizedPhone
    );
    if (recentFailures >= 5) {
      throw new CommandError(
        'تم إيقاف محاولات التحقق من الرمز السري لمدة 15 دقيقة لحماية المحفظة',
        429,
        { valid: false }
      );
    }
    const member = db.vipMembers.find((m) => m.phone === normalizedPhone);
    if (!member) return { status: 200, payload: { found: false, hasPin: false, valid: false } };
    if (!member.pinHash) {
      return { status: 200, payload: { found: true, hasPin: false, valid: false } };
    }
    const rawPin = String(body.pin || '').trim();
    const isValid = verifyVipPin(rawPin, member.pinHash);
    if (!isValid) {
      appendAuditLog(db, {
        action: 'vip_pin_failed',
        actorUsername: normalizedPhone,
        actorRole: 'customer',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `محاولة تحقق PIN خاطئ لمحفظة VIP (${normalizedPhone})`,
        ipAddress: clientIp,
      });
    }
    return {
      status: 200,
      payload: {
        found: true,
        hasPin: true,
        valid: isValid,
        message: isValid ? 'الرمز السري صحيح' : 'الرمز السري غير صحيح',
      },
    };
  }

  if (action === 'cashier_sync') {
    if (!actor) {
      throw new CommandError('غير مصرح لك بتعديل أرصدة محفظة VIP (401 Unauthorized)', 401);
    }
    if (
      actor.role === 'accountant' ||
      actor.role === 'supplier' ||
      actor.role === 'delivery_rider'
    ) {
      throw new CommandError(
        'عزل الأدوار: هذا الدور غير مصرح له بتعديل أرصدة محفظة VIP (403 Forbidden)',
        403
      );
    }

    const phoneVal = validateEgyptianPhone(String(body.phone || ''));
    if (!phoneVal.isValid) {
      throw new CommandError(phoneVal.error || 'رقم الموبايل غير صحيح', 400);
    }

    const normalizedPhone = phoneVal.normalized;
    const nowIso = new Date().toISOString();
    const syncMode = body.syncMode || 'invoice_cashback';

    if (syncMode !== 'set_pin') {
      assertAccountingPeriodOpen(nowIso, db.settings, `تعديل رصيد محفظة الولاء VIP (${normalizedPhone})`, 423);
    }

    let memberIndex = db.vipMembers.findIndex((m) => m.phone === normalizedPhone);
    if (memberIndex === -1) {
      const newMember: VipMember = {
        phone: normalizedPhone,
        customerName: String(body.customerName || 'عميل المتجر').trim(),
        pointsBalance: 0,
        walletBalance: 0,
        walletBalanceEgp: 0,
        totalSpent: 0,
        ordersCount: 0,
        tier: 'gold',
        qrCodeValue: `VIP-${normalizedPhone}`,
        joinedAt: nowIso,
        transactions: [],
      };
      db.vipMembers.unshift(newMember);
      memberIndex = 0;
    }

    const member = db.vipMembers[memberIndex];
    if (!Array.isArray(member.transactions)) member.transactions = [];
    const isSuperAdmin = actor.role === 'super_admin' || actor.role === 'admin';

    if (
      !isSuperAdmin &&
      (syncMode === 'manual_add' || syncMode === 'invoice_cashback' || syncMode === 'set_pin')
    ) {
      assertManagerPinOrAdmin(
        db,
        body.managerPin,
        actor,
        `تعديل محفظة VIP (${syncMode} — ${normalizedPhone})`
      );
    }

    const prevBal = Number(member.pointsBalance ?? member.walletBalance ?? 0);
    const cashbackPct = db.settings.vipCashbackPercent ?? db.settings.vipCashbackPercentage ?? 5;

    if (syncMode === 'set_pin') {
      const rawPin = String(body.pin || '').trim();
      if (!validateVipPinFormat(rawPin)) {
        throw new CommandError('يجب أن يتكون الرمز السري من 4 أرقام عددية', 400);
      }
      member.pinHash = hashVipPin(rawPin);
      appendAuditLog(db, {
        action: 'vip_manual_adjustment',
        actorUsername: actor.username || 'admin',
        actorDisplayName: actor.displayName || 'إدارة الفرع',
        actorRole: actor.role || 'super_admin',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `تعيين / تصفير الرمز السري لمحفظة VIP (${normalizedPhone})`,
        ipAddress: clientIp,
      });
      return {
        status: 200,
        payload: {
          success: true,
          message: 'تم تعيين الرمز السري للعميل بنجاح',
          member: sanitizeVipMember(member),
        },
      };
    }

    if (syncMode === 'invoice_cashback') {
      const invoiceAmount = Math.max(0, Number(body.amount) || 0);
      if (invoiceAmount <= 0) {
        throw new CommandError('يرجى إدخال قيمة فاتورة صحيحة أكبر من صفر', 400);
      }
      const cashback = calculateVipCashback(
        invoiceAmount,
        db.settings.vipMinOrderForCashback || 150,
        cashbackPct
      );
      const pointsAdded =
        cashback > 0 ? cashback : Math.max(1, Math.round((invoiceAmount * cashbackPct) / 100));
      const nextBal = Math.round((prevBal + pointsAdded) * 100) / 100;
      member.pointsBalance = nextBal;
      member.walletBalance = nextBal;
      member.walletBalanceEgp = nextBal;
      member.totalSpent = Math.round(((member.totalSpent || 0) + invoiceAmount) * 100) / 100;
      member.ordersCount = (member.ordersCount || 0) + 1;
      if (member.totalSpent >= 1500) member.tier = 'platinum';
      member.transactions.unshift({
        id: `vip-pos-${Date.now()}`,
        type: 'earned',
        amount: pointsAdded,
        amountEgp: pointsAdded,
        description: body.description || `كاش باك مشتريات نقطة البيع (${invoiceAmount} ج.م)`,
        date: nowIso,
      });
      appendAuditLog(db, {
        action: 'vip_manual_adjustment',
        actorUsername: actor.username || 'admin',
        actorDisplayName: actor.displayName || 'إدارة الفرع',
        actorRole: actor.role || 'super_admin',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `إضافة كاش باك VIP يدوي (+${pointsAdded} ج.م) على رقم ${normalizedPhone} — الرصيد: ${prevBal} ← ${nextBal} ج.م`,
        beforeValue: { balance: prevBal },
        afterValue: { balance: nextBal, added: pointsAdded },
        ipAddress: clientIp,
      });
      postVipManualAdjustmentJournal(
        db,
        normalizedPhone,
        pointsAdded,
        'issue',
        `كاش باك VIP يدوي (${normalizedPhone})`,
        actor.displayName || actor.username || 'admin'
      );
    } else if (syncMode === 'redeem_points') {
      const redeemAmount = Math.max(0, Number(body.amount) || 0);
      if (redeemAmount <= 0 || redeemAmount > prevBal) {
        throw new CommandError(
          `رصيد العميل الحالي (${prevBal} ج.م) أقل من المبلغ المطلوب خصمه (${redeemAmount} ج.م)`,
          400
        );
      }
      const nextBal = Math.max(0, Math.round((prevBal - redeemAmount) * 100) / 100);
      member.pointsBalance = nextBal;
      member.walletBalance = nextBal;
      member.walletBalanceEgp = nextBal;
      member.transactions.unshift({
        id: `vip-pos-redeem-${Date.now()}`,
        type: 'redeemed',
        amount: redeemAmount,
        amountEgp: redeemAmount,
        description: body.description || `خصم فوري من نقطة البيع بقيمة ${redeemAmount} ج.م`,
        date: nowIso,
      });
      appendAuditLog(db, {
        action: 'vip_manual_adjustment',
        actorUsername: actor.username || 'cashier',
        actorDisplayName: actor.displayName || 'الكاشير',
        actorRole: actor.role || 'cashier',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `خصم استبدال رصيد VIP (-${redeemAmount} ج.م) للرقم ${normalizedPhone} — الرصيد: ${prevBal} ← ${nextBal} ج.م`,
        beforeValue: { balance: prevBal },
        afterValue: { balance: nextBal, redeemed: redeemAmount },
        ipAddress: clientIp,
      });
      postVipManualAdjustmentJournal(
        db,
        normalizedPhone,
        redeemAmount,
        'redeem',
        `استبدال رصيد VIP يدوي (${normalizedPhone})`,
        actor.displayName || actor.username || 'cashier'
      );
    } else if (syncMode === 'manual_add') {
      const bonusAmount = Math.max(0, Math.round((Number(body.amount) || 0) * 100) / 100);
      if (bonusAmount <= 0) {
        throw new CommandError('يرجى إدخال مبلغ صحيح أكبر من صفر', 400);
      }
      const nextBal = Math.round((prevBal + bonusAmount) * 100) / 100;
      member.pointsBalance = nextBal;
      member.walletBalance = nextBal;
      member.walletBalanceEgp = nextBal;
      member.transactions.unshift({
        id: `vip-pos-bonus-${Date.now()}`,
        type: 'manual_cashier',
        amount: bonusAmount,
        amountEgp: bonusAmount,
        description: body.description || `إضافة رصيد هدية من إدارة المتجر (${bonusAmount} ج.م)`,
        date: nowIso,
      });
      appendAuditLog(db, {
        action: 'vip_manual_adjustment',
        actorUsername: actor.username || 'admin',
        actorDisplayName: actor.displayName || 'إدارة الفرع',
        actorRole: actor.role || 'super_admin',
        targetType: 'vip_wallet',
        targetId: normalizedPhone,
        summary: `إضافة رصيد هدية VIP (+${bonusAmount} ج.م) للرقم ${normalizedPhone} — الرصيد: ${prevBal} ← ${nextBal} ج.م`,
        beforeValue: { balance: prevBal },
        afterValue: { balance: nextBal, bonusAmount },
        ipAddress: clientIp,
      });
      postVipManualAdjustmentJournal(
        db,
        normalizedPhone,
        bonusAmount,
        'issue',
        `إضافة رصيد هدية VIP (${normalizedPhone})`,
        actor.displayName || actor.username || 'admin'
      );
    }

    return { status: 200, payload: { success: true, member: sanitizeVipMember(member) } };
  }

  // Public `register`
  const phoneVal = validateEgyptianPhone(String(body.phone || ''));
  if (!phoneVal.isValid) {
    throw new CommandError(phoneVal.error || 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم)', 400);
  }
  const normalizedPhone = phoneVal.normalized;
  const existing = db.vipMembers.find((m) => m.phone === normalizedPhone);
  if (existing) {
    return {
      status: 200,
      payload: {
        found: true,
        isNew: false,
        member: sanitizeVipMemberForPublic(existing),
      },
    };
  }
  const nowIso = new Date().toISOString();
  const customerName = String(body.customerName || 'عضو نادي الولاء الذهبي').trim().slice(0, 80);
  const candidatePin = body.pin ? String(body.pin).trim() : undefined;
  const pinHash =
    candidatePin && validateVipPinFormat(candidatePin) ? hashVipPin(candidatePin) : undefined;
  const newMember: VipMember = {
    phone: normalizedPhone,
    customerName,
    pointsBalance: 0,
    totalSpent: 0,
    ordersCount: 0,
    tier: 'gold',
    qrCodeValue: `VIP-${normalizedPhone}`,
    joinedAt: nowIso,
    pinHash,
    transactions: [],
  };
  db.vipMembers.unshift(newMember);
  return {
    status: 201,
    payload: { found: true, isNew: true, member: sanitizeVipMemberForPublic(newMember) },
  };
}
