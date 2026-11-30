import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, withDbTransaction } from '@/lib/db';
import { validateEgyptianPhone } from '@/lib/validation';
import { calculateVipCashback } from '@/lib/pricing';
import { verifyAdminRequest } from '@/lib/auth';
import { VipMember } from '@/types/store';
import {
  validateVipPinFormat,
  hashVipPin,
  verifyVipPin,
  sanitizeVipMember,
} from '@/lib/vip-pin';
import { appendAuditLog } from '@/lib/audit-log';
import {
  checkMemoryRateLimit,
  countRecentAuditFailures,
  getTrustedClientIp,
  sanitizeVipMemberForPublic,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rawPhone = searchParams.get('phone')?.trim();
  const db = await getDbAsync();
  const auth = verifyAdminRequest(request);

  if (!rawPhone) {
    if (auth.isAuthenticated) {
      if (auth.role !== 'super_admin' && auth.role !== 'admin' && auth.role !== 'accountant') {
        return NextResponse.json(
          { error: 'عزل الأدوار: استعراض دليل أعضاء VIP بالكامل يقتصر على الإدارة والمحاسب فقط (403 Forbidden)' },
          { status: 403 }
        );
      }
      return NextResponse.json({
        vipMembers: (db.vipMembers || []).map(sanitizeVipMember),
      });
    }
    return NextResponse.json(
      { error: 'يرجى إدخال رقم الموبايل للاستعلام عن محفظة الولاء VIP' },
      { status: 400 }
    );
  }

  if (!auth.isAuthenticated) {
    const clientIp = getTrustedClientIp(request);
    const rl = checkMemoryRateLimit('vip-lookup', clientIp, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد الاستعلامات المسموح بها، يرجى الانتظار قليلاً' },
        { status: 429 }
      );
    }
  }

  const phoneVal = validateEgyptianPhone(rawPhone);
  const normalized = phoneVal.isValid ? phoneVal.normalized : rawPhone.replace(/\D/g, '');

  const member = (db.vipMembers || []).find(
    (m) => m.phone === normalized || m.qrCodeValue === rawPhone
  );

  if (!member) {
    return NextResponse.json(
      {
        found: false,
        phone: normalized,
        message: 'الرقم غير مسجل بعد في نادي الولاء VIP — يمكنك تفعيل محفظتك مجاناً الآن!',
      },
      { status: 200 }
    );
  }

  return NextResponse.json(
    {
      found: true,
      member: auth.isAuthenticated
        ? sanitizeVipMember(member)
        : sanitizeVipMemberForPublic(member),
    },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    await getDbAsync();

    const action = body.action || 'register';

    const clientIp = getTrustedClientIp(request);

    // 1. PIN Management (Set / Reset / Change 4-digit PIN)
    if (action === 'set_pin') {
      const rl = checkMemoryRateLimit('vip-set-pin', clientIp, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'تم تجاوز عدد المحاولات المسموح بها، يرجى الانتظار 15 دقيقة' },
          { status: 429 }
        );
      }

      const phoneVal = validateEgyptianPhone(String(body.phone || ''));
      if (!phoneVal.isValid) {
        return NextResponse.json(
          { error: phoneVal.error || 'يرجى إدخال رقم موبايل مصري صحيح' },
          { status: 400 }
        );
      }

      const rawPin = String(body.pin || '').trim();
      if (!validateVipPinFormat(rawPin)) {
        return NextResponse.json(
          { error: 'يجب أن يتكون الرمز السري لمحفظة VIP من 4 أرقام عددية فقط (مثال: 5599)' },
          { status: 400 }
        );
      }

      const auth = verifyAdminRequest(request);
      const isStaffAdmin = auth.isAuthenticated && (auth.role === 'super_admin' || auth.role === 'admin' || auth.role === 'cashier');

      return await withDbTransaction(async (db) => {
        if (!Array.isArray(db.vipMembers)) {
          db.vipMembers = [];
        }

        const normalizedPhone = phoneVal.normalized;
        const recentFailures = countRecentAuditFailures(
          db,
          'vip_pin_failed',
          15 * 60 * 1000,
          (log) => log.targetId === normalizedPhone
        );
        if (!isStaffAdmin && recentFailures >= 5) {
          return NextResponse.json(
            { error: 'تم إيقاف محاولات تغيير الرمز السري مؤقتاً لمدة 15 دقيقة لحماية المحفظة' },
            { status: 429 }
          );
        }

        let member = db.vipMembers.find((m) => m.phone === normalizedPhone);

        if (!member) {
          const nowIso = new Date().toISOString();
          const newMember: VipMember = {
            phone: normalizedPhone,
            customerName: String(body.customerName || 'عضو نادي الولاء VIP').trim().slice(0, 80),
            pointsBalance: 0,
            totalSpent: 0,
            ordersCount: 0,
            tier: 'gold',
            qrCodeValue: `VIP-${normalizedPhone}`,
            joinedAt: nowIso,
            pinHash: hashVipPin(rawPin),
            transactions: [],
          };
          db.vipMembers.unshift(newMember);
          return NextResponse.json({
            success: true,
            isNew: true,
            message: 'تم إنشاء محفظة VIP وتعيين الرمز السري بنجاح — اكسب 5% كاش باك مع كل طلب فوق 150 ج.م',
            member: isStaffAdmin ? sanitizeVipMember(newMember) : sanitizeVipMemberForPublic(newMember),
          });
        }

        // Prevent unauthenticated takeover of existing balance on members without a PIN yet
        if (!member.pinHash && !isStaffAdmin && (member.pointsBalance || 0) > 0) {
          const verifyOrderNum = String(body.orderNumber || '').replace(/^#/, '').trim().toLowerCase();
          const hasMatchingOrder =
            Boolean(verifyOrderNum) &&
            (db.orders || []).some(
              (o) =>
                o.customerPhone === normalizedPhone &&
                o.orderNumber.toLowerCase() === verifyOrderNum
            );
          if (!hasMatchingOrder) {
            return NextResponse.json(
              {
                error:
                  'لحماية رصيدك الحالي في المحفظة، يرجى تعيين الرمز السري لأول مرة من كاشير الفرع أو بإرسال رقم أحد طلباتك السابقة للتحقق.',
                requiresOrderVerification: true,
              },
              { status: 403 }
            );
          }
        }

        // If member already has a PIN and not called by staff, require oldPin for change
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
            return NextResponse.json(
              { error: 'الرمز السري الحالي غير صحيح، يرجى إدخال الرمز السابق أو مراجعة كاشير الفرع لتصفيره' },
              { status: 401 }
            );
          }
        }

        member.pinHash = hashVipPin(rawPin);
        return NextResponse.json({
          success: true,
          message: 'تم تحديث الرمز السري لمحفظة VIP بنجاح وتم تأمين رصيدك',
          member: isStaffAdmin ? sanitizeVipMember(member) : sanitizeVipMemberForPublic(member),
        });
      });
    }

    // 2. PIN Verification Probe (with persistent 5-attempt / 15-min lockout)
    if (action === 'verify_pin') {
      const rl = checkMemoryRateLimit('vip-verify-pin', clientIp, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: 'تم تجاوز عدد محاولات التحقق المسموح بها، يرجى الانتظار 15 دقيقة' },
          { status: 429 }
        );
      }

      const phoneVal = validateEgyptianPhone(String(body.phone || ''));
      if (!phoneVal.isValid) {
        return NextResponse.json(
          { error: phoneVal.error || 'رقم الموبايل غير صحيح' },
          { status: 400 }
        );
      }

      return await withDbTransaction(async (db) => {
        const normalizedPhone = phoneVal.normalized;
        const recentFailures = countRecentAuditFailures(
          db,
          'vip_pin_failed',
          15 * 60 * 1000,
          (log) => log.targetId === normalizedPhone
        );
        if (recentFailures >= 5) {
          return NextResponse.json(
            {
              error: 'تم إيقاف محاولات التحقق من الرمز السري لمدة 15 دقيقة لحماية المحفظة',
              valid: false,
            },
            { status: 429 }
          );
        }

        const member = (db.vipMembers || []).find((m) => m.phone === normalizedPhone);
        if (!member) {
          return NextResponse.json({ found: false, hasPin: false, valid: false });
        }

        if (!member.pinHash) {
          return NextResponse.json({ found: true, hasPin: false, valid: false });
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
        return NextResponse.json({
          found: true,
          hasPin: true,
          valid: isValid,
          message: isValid ? 'الرمز السري صحيح' : 'الرمز السري غير صحيح',
        });
      });
    }

    // 3. Cashier / Admin POS Sync inside Bani Mazar Store
    if (action === 'cashier_sync') {
      const auth = verifyAdminRequest(request);
      if (!auth.isAuthenticated) {
        return NextResponse.json(
          { error: 'غير مصرح لك بتعديل أرصدة محفظة VIP (401 Unauthorized)' },
          { status: 401 }
        );
      }
      if (auth.role === 'accountant' || auth.role === 'supplier' || auth.role === 'delivery_rider') {
        return NextResponse.json(
          { error: 'عزل الأدوار: هذا الدور غير مصرح له بتعديل أرصدة محفظة VIP (403 Forbidden)' },
          { status: 403 }
        );
      }

      const phoneVal = validateEgyptianPhone(String(body.phone || ''));
      if (!phoneVal.isValid) {
        return NextResponse.json(
          { error: phoneVal.error || 'رقم الموبايل غير صحيح' },
          { status: 400 }
        );
      }

      return await withDbTransaction(async (db) => {
        if (!Array.isArray(db.vipMembers)) {
          db.vipMembers = [];
        }

        const normalizedPhone = phoneVal.normalized;
        const nowIso = new Date().toISOString();
        let memberIndex = db.vipMembers.findIndex((m) => m.phone === normalizedPhone);

        if (memberIndex === -1) {
          const newMember: VipMember = {
            phone: normalizedPhone,
            customerName: String(body.customerName || 'عميل المتجر').trim(),
            pointsBalance: 0,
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
        if (!Array.isArray(member.transactions)) {
          member.transactions = [];
        }

        const syncMode = body.syncMode || 'invoice_cashback';
        if (syncMode === 'set_pin') {
          const rawPin = String(body.pin || '').trim();
          if (!validateVipPinFormat(rawPin)) {
            return NextResponse.json(
              { error: 'يجب أن يتكون الرمز السري من 4 أرقام عددية' },
              { status: 400 }
            );
          }
          member.pinHash = hashVipPin(rawPin);
          return NextResponse.json({
            success: true,
            message: 'تم تعيين الرمز السري للعميل بنجاح',
            member: sanitizeVipMember(member),
          });
        } else if (syncMode === 'invoice_cashback') {
          const invoiceAmount = Math.max(0, Number(body.amount) || 0);
          const cashback = calculateVipCashback(
            invoiceAmount,
            db.settings.vipMinOrderForCashback || 150,
            db.settings.vipCashbackPercentage || 5
          );
          const pointsAdded = cashback > 0 ? cashback : Math.max(1, Math.round(invoiceAmount * 0.05));
          member.pointsBalance += pointsAdded;
          member.totalSpent += invoiceAmount;
          member.ordersCount += 1;
          if (member.totalSpent >= 1500) member.tier = 'platinum';

          member.transactions.unshift({
            id: `vip-pos-${Date.now()}`,
            type: 'earned',
            amountEgp: pointsAdded,
            description:
              body.description ||
              `كاش باك مشتريات نقطة البيع (${invoiceAmount} ج.م)`,
            date: nowIso,
          });
        } else if (syncMode === 'redeem_points') {
          const redeemAmount = Math.max(0, Number(body.amount) || 0);
          if (redeemAmount > member.pointsBalance) {
            return NextResponse.json(
              { error: `رصيد العميل الحالي (${member.pointsBalance} ج.م) أقل من المبلغ المطلوب خصمه (${redeemAmount} ج.م)` },
              { status: 400 }
            );
          }
          member.pointsBalance -= redeemAmount;
          member.transactions.unshift({
            id: `vip-pos-redeem-${Date.now()}`,
            type: 'redeemed',
            amountEgp: redeemAmount,
            description:
              body.description ||
              `خصم فوري من نقطة البيع بقيمة ${redeemAmount} ج.م`,
            date: nowIso,
          });
        } else if (syncMode === 'manual_add') {
          const bonusAmount = Math.max(0, Number(body.amount) || 0);
          member.pointsBalance += bonusAmount;
          member.transactions.unshift({
            id: `vip-pos-bonus-${Date.now()}`,
            type: 'manual_cashier',
            amountEgp: bonusAmount,
            description:
              body.description ||
              `إضافة رصيد هدية من إدارة المتجر (${bonusAmount} ج.م)`,
            date: nowIso,
          });
        }

        return NextResponse.json({ success: true, member: sanitizeVipMember(member) });
      });
    }

    // 4. Public Customer Registration / Lookup in VIP Club (no unverified spendable bonus)
    const regLimit = checkMemoryRateLimit('vip-register', clientIp, 12, 10 * 60 * 1000);
    if (!regLimit.allowed) {
      return NextResponse.json(
        { error: 'تم تجاوز عدد المحاولات المسموح بها، يرجى الانتظار قليلاً' },
        { status: 429 }
      );
    }

    const phoneVal = validateEgyptianPhone(String(body.phone || ''));
    if (!phoneVal.isValid) {
      return NextResponse.json(
        { error: phoneVal.error || 'يرجى إدخال رقم موبايل مصري صحيح (11 رقم)' },
        { status: 400 }
      );
    }

    return await withDbTransaction(async (db) => {
      if (!Array.isArray(db.vipMembers)) {
        db.vipMembers = [];
      }

      const normalizedPhone = phoneVal.normalized;
      const existing = db.vipMembers.find((m) => m.phone === normalizedPhone);
      if (existing) {
        return NextResponse.json({
          found: true,
          isNew: false,
          member: sanitizeVipMemberForPublic(existing),
        });
      }

      const nowIso = new Date().toISOString();
      const customerName = String(body.customerName || 'عضو نادي الولاء الذهبي').trim().slice(0, 80);
      const candidatePin = body.pin ? String(body.pin).trim() : undefined;
      const pinHash = candidatePin && validateVipPinFormat(candidatePin) ? hashVipPin(candidatePin) : undefined;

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
      return NextResponse.json(
        { found: true, isNew: true, member: sanitizeVipMemberForPublic(newMember) },
        { status: 201 }
      );
    });
  } catch (error) {
    console.error('Error in VIP API:', error);
    return NextResponse.json({ error: 'حدث خطأ في خدمة محفظة الولاء VIP' }, { status: 500 });
  }
}
