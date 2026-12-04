import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync } from '@/lib/db';
import { queryAuditLogsDirect } from '@/lib/relational-queries';
import { hasRolePermission, verifyAdminRequest } from '@/lib/auth';
import { AUDIT_ACTION_LABELS_AR, generateAuditLogsCsv } from '@/lib/audit-log';
import { createXlsxHttpResponse, csvTextToXlsxUint8Array } from '@/lib/excel-export';
import { AuditActionType, AuditLogEntry } from '@/types/store';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/audit-logs
 * Strictly accessible to Super Admin / Admin and Accountant (or roles explicitly granted accounting_portal/settings).
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDbAsync();
    const auth = verifyAdminRequest(request);

    if (!auth.isAuthenticated) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول: يلزم تسجيل الدخول (401 Unauthorized)' },
        { status: 401 }
      );
    }

    const canAudit =
      auth.role === 'super_admin' ||
      auth.role === 'admin' ||
      auth.role === 'accountant' ||
      (auth.role &&
        auth.role !== 'delivery_rider' &&
        (hasRolePermission(auth.role, 'accounting_portal', db.settings, auth.customRoleId) ||
          hasRolePermission(auth.role, 'settings', db.settings, auth.customRoleId)));

    if (!canAudit) {
      return NextResponse.json(
        { error: 'عزل الأدوار: سجل الرقابة الأمني متاح للإدارة والمحاسب فقط (403 Forbidden)' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const actionFilter = (url.searchParams.get('action') || '').trim();
    const actorFilter = (url.searchParams.get('actor') || '').trim();
    const fromDate = (url.searchParams.get('from') || '').trim() || undefined;
    const toDate = (url.searchParams.get('to') || '').trim() || undefined;
    const queryFilter = (url.searchParams.get('q') || '').trim().toLowerCase();
    const format = (url.searchParams.get('format') || '').trim().toLowerCase();
    const pageParam = Number(url.searchParams.get('page') || 1);
    const limitParam = Number(url.searchParams.get('limit') || 300);
    const page = Number.isFinite(pageParam) && pageParam > 0 ? Math.floor(pageParam) : 1;
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 500) : 300;

    // Query Postgres `audit_logs` directly across unlimited historical rows (fallback to local JSON automatically)
    const directResult = await queryAuditLogsDirect({
      page: queryFilter ? 1 : page,
      limit: queryFilter ? 500 : limit,
      action: actionFilter || undefined,
      actor: actorFilter || undefined,
      fromDate,
      toDate,
    });

    let logs: AuditLogEntry[] = directResult.logs;

    if (actionFilter && actionFilter !== 'all') {
      logs = logs.filter((l) => l.action === (actionFilter as AuditActionType));
    }

    if (queryFilter) {
      logs = logs.filter(
        (l) =>
          l.summary?.toLowerCase().includes(queryFilter) ||
          l.actorUsername?.toLowerCase().includes(queryFilter) ||
          l.actorDisplayName?.toLowerCase().includes(queryFilter) ||
          l.targetId?.toLowerCase().includes(queryFilter) ||
          l.targetType?.toLowerCase().includes(queryFilter)
      );
    }

    const sliced = logs.slice(0, limit);

    if (format === 'csv' || format === 'xlsx') {
      const csv = generateAuditLogsCsv(sliced);
      if (format === 'xlsx') {
        return createXlsxHttpResponse(
          csvTextToXlsxUint8Array(csv, 'سجل الرقابة', [0, 7, 9]),
          `audit-logs-${new Date().toISOString().slice(0, 10)}.xlsx`
        );
      }
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      logs: sliced,
      totalCount: queryFilter ? logs.length : directResult.total,
      page: directResult.page,
      hasMore: queryFilter ? false : directResult.hasMore,
      actionLabels: AUDIT_ACTION_LABELS_AR,
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/audit-logs:', err);
    return NextResponse.json(
      { error: 'فشل في تحميل سجل الرقابة الأمني', details: err?.message },
      { status: 500 }
    );
  }
}
