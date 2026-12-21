import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDbAsync, saveDb, withDbTransaction } from '@/lib/db';
import { generateAdminToken, normalizeAdminRole } from '@/lib/auth';
import { initialDatabase, normalizeDatabase } from '@/infra/db/seed';
import {
  getLocalSqliteEngineInfo,
  isLocalSqliteModeEnabled,
  listSyncQuarantine,
  readLocalSyncMeta,
  recordSyncQuarantine,
  removeSyncQuarantineItem,
  updateLocalSyncMeta,
} from '@/infra/db/sqlite-local';
import {
  createLocalSqliteVaultBackup,
  type VaultBackupReason,
} from '@/infra/db/sqlite-vault-backup';
import {
  applyCloudPullToLocalDb,
  buildDesktopPushPayload,
  buildRedactedLocalBackupPayload,
  CloudPullPayload,
  hasPendingCloudPullChanges,
  mergeLocalUnsyncedIntoBootstrapSnapshot,
} from '@/core/commands/desktop-sync.helper';
import type { DatabaseSchema } from '@/types/store';

export const dynamic = 'force-dynamic';

function isAuthorizedLocalIpc(request: NextRequest): boolean {
  if (!isLocalSqliteModeEnabled()) return false;
  const expected = (process.env.HAFSA_LOCAL_IPC_SECRET || '').trim();
  const provided = (request.headers.get('x-local-ipc-secret') || '').trim();
  if (expected.length < 16 || provided.length < 16) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Localhost-Only Single-Writer IPC Endpoint (`http://127.0.0.1:3456/api/desktop-sync/local`)
 * Used exclusively by Electron Main (`desktop/sync-engine.js` & `desktop/backup-manager.js`)
 * so ALL mutations to `hafsa-local.sqlite` flow through Next.js's single serialized `withDbTransaction`.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorizedLocalIpc(request)) {
    return NextResponse.json({ error: 'Local Desktop IPC only' }, { status: 403 });
  }
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || 'status';

  if (action === 'redacted_backup') {
    const db = await getDbAsync();
    return NextResponse.json(buildRedactedLocalBackupPayload(db), {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  }

  if (action === 'full_vault_backup') {
    const rawReason = url.searchParams.get('reason') || 'auto';
    const reason: VaultBackupReason =
      rawReason === 'boot' ||
      rawReason === 'shift_close' ||
      rawReason === 'shutdown' ||
      rawReason === 'manual'
        ? rawReason
        : 'auto';
    const explicitDir = url.searchParams.get('dir') || undefined;
    const db = await getDbAsync();
    const vault = createLocalSqliteVaultBackup(reason, explicitDir);
    return NextResponse.json(
      {
        ok: true,
        vault,
        redactedBackup: buildRedactedLocalBackupPayload(db),
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }

  const meta = readLocalSyncMeta();
  const quarantine = listSyncQuarantine();
  const engineInfo = getLocalSqliteEngineInfo();
  const db = await getDbAsync();
  const pendingRevisions = Math.max(0, meta.localRevision - meta.lastPushedRevision);

  return NextResponse.json(
    {
      ok: true,
      engineInfo,
      meta,
      pendingRevisions,
      quarantine,
      counts: {
        products: db.products?.length || 0,
        orders: db.orders?.length || 0,
        staffAccounts: db.staffAccounts?.length || 0,
      },
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedLocalIpc(request)) {
    return NextResponse.json({ error: 'Local Desktop IPC only' }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || '');

    if (action === 'apply_cloud_pull') {
      const pull = body.pull as CloudPullPayload;
      const forcePush = body.forcePush === true;
      const hubVersion = String(body.hubVersion || '2.1.0');

      let pullResult: ReturnType<typeof applyCloudPullToLocalDb> = {
        newlyPulledOnlineOrders: [],
        updatedOnlineOrdersCount: 0,
        cmsApplied: false,
        reviewsMergedCount: 0,
        operationalMergedCount: 0,
      };
      let pushPayload: ReturnType<typeof buildDesktopPushPayload> | null = null;
      const prevMeta = readLocalSyncMeta();
      const hadLocalChangesBeforePull = prevMeta.localRevision > prevMeta.lastPushedRevision;
      const previewDb = await getDbAsync();
      const hasPullChanges = hasPendingCloudPullChanges(previewDb, pull, {
        hadLocalChangesBeforePull,
      });

      if (hasPullChanges) {
        await withDbTransaction((localDb) => {
          pullResult = applyCloudPullToLocalDb(localDb, pull, {
            localLastPushAtIso: prevMeta.lastPushAt,
            hadLocalChangesBeforePull,
          });
        });
      }

      const refreshedMeta = readLocalSyncMeta();
      const localRevision = refreshedMeta.localRevision;
      const needsPush = forcePush || hadLocalChangesBeforePull;

      const effectivePullAt = pull?.serverNow || new Date().toISOString();
      if (needsPush) {
        const latestDb = await getDbAsync();
        pushPayload = buildDesktopPushPayload(latestDb, hubVersion, effectivePullAt);
      }

      const nextMeta = updateLocalSyncMeta({
        ...(hasPullChanges && !needsPush ? { lastPushedRevision: localRevision } : {}),
        lastPullAt: effectivePullAt,
        lastCloudOnlineAt: new Date().toISOString(),
        lastSyncError: '',
        totalOnlineOrdersPulled:
          refreshedMeta.totalOnlineOrdersPulled + pullResult.newlyPulledOnlineOrders.length,
      });

      return NextResponse.json({
        ok: true,
        pullResult,
        localRevision,
        needsPush,
        pushPayload,
        meta: nextMeta,
      });
    }

    if (action === 'ack_push') {
      const pushedRevision = Number(body.pushedRevision) || 0;
      const prev = readLocalSyncMeta();
      const nextMeta = updateLocalSyncMeta({
        lastPushedRevision: Math.max(prev.lastPushedRevision, pushedRevision),
        lastPushAt: new Date().toISOString(),
        lastCloudOnlineAt: new Date().toISOString(),
        lastSyncError: '',
        totalPushesCompleted: prev.totalPushesCompleted + 1,
      });
      return NextResponse.json({ ok: true, meta: nextMeta });
    }

    if (action === 'apply_bootstrap') {
      const snapshot = body.snapshot as DatabaseSchema;
      const requestedUser = String(body.username || '').trim().toLowerCase();
      if (!snapshot || !Array.isArray(snapshot.products) || !snapshot.settings) {
        return NextResponse.json({ error: 'نسخة التفعيل غير مكتملة' }, { status: 400 });
      }
      const prevMeta = readLocalSyncMeta();
      const existingLocalDb = await getDbAsync();
      const normalizedCloud = normalizeDatabase(snapshot);
      const { mergedSnapshot, preservedRecordsCount } = mergeLocalUnsyncedIntoBootstrapSnapshot({
        cloudSnapshot: normalizedCloud,
        localDb: existingLocalDb,
        localMeta: prevMeta,
        seedDb: initialDatabase,
      });
      const normalized = normalizeDatabase(mergedSnapshot);
      const needsImmediatePush = preservedRecordsCount > 0;
      const nextRev = needsImmediatePush ? 2 : 1;
      saveDb(normalized, { setRevision: nextRev });
      const nowIso = new Date().toISOString();
      const nextMeta = updateLocalSyncMeta({
        localRevision: nextRev,
        lastPushedRevision: 1,
        bootstrapCompletedAt: nowIso,
        lastPullAt: nowIso,
        lastPushAt: needsImmediatePush ? prevMeta.lastPushAt || '' : nowIso,
        lastCloudOnlineAt: nowIso,
        lastSyncError: '',
      });
      removeSyncQuarantineItem('*');

      // Issue a fresh valid local session token signed with the newly bootstrapped staff passwordHash
      // so an already-open screen never hits 401/empty-public-data after Bootstrap replaces staffAccounts!
      const matchedStaff =
        (normalized.staffAccounts || []).find(
          (a) =>
            a.active !== false &&
            requestedUser &&
            a.username.trim().toLowerCase() === requestedUser
        ) ||
        (normalized.staffAccounts || []).find(
          (a) => a.active !== false && normalizeAdminRole(a.role) === 'super_admin'
        );
      const resolvedRole = matchedStaff ? normalizeAdminRole(matchedStaff.role) : 'super_admin';
      const freshSession = matchedStaff
        ? generateAdminToken(matchedStaff.passwordHash, resolvedRole, {
            staffId: matchedStaff.id,
            username: matchedStaff.username,
            displayName: matchedStaff.displayName,
          })
        : null;

      return NextResponse.json({
        ok: true,
        meta: nextMeta,
        preservedLocalRecordsCount: preservedRecordsCount,
        needsImmediatePush,
        ...(freshSession ? { freshSession } : {}),
        counts: {
          products: normalized.products.length,
          orders: normalized.orders.length,
          staffAccounts: normalized.staffAccounts?.length || 0,
        },
      });
    }

    if (action === 'mark_offline_started') {
      const nextMeta = updateLocalSyncMeta({
        bootstrapCompletedAt: readLocalSyncMeta().bootstrapCompletedAt || new Date().toISOString(),
      });
      return NextResponse.json({ ok: true, meta: nextMeta });
    }

    if (action === 'record_quarantine') {
      recordSyncQuarantine({
        id: String(body.id || `q-${Date.now()}`),
        channel: body.channel === 'pull' || body.channel === 'bootstrap' ? body.channel : 'push',
        summary: String(body.summary || 'فشل مزامنة حزمة'),
        errorMessage: String(body.errorMessage || 'خطأ غير معروف'),
        statusCode: Number(body.statusCode) || 0,
        payloadPreview: String(body.payloadPreview || ''),
        createdAt: new Date().toISOString(),
      });
      updateLocalSyncMeta({ lastSyncError: String(body.errorMessage || '') });
      return NextResponse.json({ ok: true, quarantine: listSyncQuarantine() });
    }

    if (action === 'clear_quarantine') {
      removeSyncQuarantineItem(String(body.id || '*'));
      updateLocalSyncMeta({ lastSyncError: '' });
      return NextResponse.json({ ok: true, quarantine: listSyncQuarantine() });
    }

    if (action === 'update_meta') {
      const patch = (body.patch && typeof body.patch === 'object' ? body.patch : {}) as Record<
        string,
        unknown
      >;
      const nextMeta = updateLocalSyncMeta(patch);
      return NextResponse.json({ ok: true, meta: nextMeta });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (error) {
    console.error('POST /api/desktop-sync/local error:', error);
    return NextResponse.json({ error: 'Local sync IPC error' }, { status: 500 });
  }
}
