'use client';

import React, { useState } from 'react';
import { CloudDownload, KeyRound, Lock, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';

export interface DesktopSyncStateSnapshot {
  mode?: string;
  cloudReachable?: boolean;
  syncing?: boolean;
  paired?: boolean;
  bootstrapCompleted?: boolean;
  lastPullAt?: string;
  lastPushAt?: string;
  lastCloudOnlineAt?: string;
  lastSyncError?: string;
  localRevision?: number;
  lastPushedRevision?: number;
  pendingRevisions?: number;
  totalOnlineOrdersPulled?: number;
  totalPushesCompleted?: number;
  quarantine?: Array<{
    id: string;
    channel: string;
    summary: string;
    errorMessage: string;
    statusCode: number;
    payloadPreview: string;
    createdAt: string;
    attempts: number;
  }>;
  engine?: string;
  sqlitePath?: string;
  counts?: { products?: number; orders?: number; staffAccounts?: number };
}

interface DesktopActivationModalProps {
  open: boolean;
  defaultCloudUrl?: string;
  canDismiss?: boolean;
  onClose: () => void;
  onBootstrap: (payload: {
    username?: string;
    password?: string;
    syncSecret?: string;
    cloudUrl?: string;
  }) => Promise<{ ok: boolean; error?: string; counts?: { products?: number; orders?: number } }>;
  onStartOffline: () => Promise<void>;
}

export default function DesktopActivationModal({
  open,
  defaultCloudUrl = 'https://hafsahnuts.com',
  canDismiss = false,
  onClose,
  onBootstrap,
  onStartOffline,
}: DesktopActivationModalProps) {
  const [cloudUrl, setCloudUrl] = useState(defaultCloudUrl);
  const [authTab, setAuthTab] = useState<'credentials' | 'secret'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [syncSecret, setSyncSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (authTab === 'credentials' && (!username.trim() || !password.trim())) {
      setErrorMsg('يرجى إدخال اسم المستخدم وكلمة المرور لحساب المدير العام');
      return;
    }
    if (authTab === 'secret' && syncSecret.trim().length < 24) {
      setErrorMsg('يرجى لصق مفتاح المزامنة الكامل (٢٤ حرفاً على الأقل)');
      return;
    }
    setBusy(true);
    try {
      const res = await onBootstrap({
        cloudUrl: cloudUrl.trim() || 'https://hafsahnuts.com',
        ...(authTab === 'credentials'
          ? { username: username.trim(), password }
          : { syncSecret: syncSecret.trim() }),
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذر سحب البيانات من السحابة');
        return;
      }
      setPassword('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleOfflineContinue = async () => {
    setBusy(true);
    try {
      await onStartOffline();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#FAF6F0] border-2 border-[#D4AF37]/50 shadow-2xl overflow-hidden text-[#231710]">
        <div className="bg-[#231710] text-[#FAF6F0] px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
              <CloudDownload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-cairo font-extrabold text-base">
                تفعيل جهاز المحل المستقل (Local-First)
              </h2>
              <p className="text-[11px] text-[#FAF6F0]/75">
                سحب نسخة كاملة من السحابة لمرة واحدة — وبعدها يعمل المحل أوفلاين ١٠٠٪ للأبد
              </p>
            </div>
          </div>
          {canDismiss && (
            <button
              type="button"
              onClick={onClose}
              className="text-xs px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            >
              إغلاق
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              سيتم حفظ كل الأصناف وحسابات الموظفين والأرصدة داخل قاعدة بيانات <strong>SQLite WAL</strong> محلية مؤمّنة ضد انقطاع الكهرباء، مع مزامنة تلقائية في الخلفية لطلبات المتجر وتقارير الموبايل.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#231710]/5">
            <button
              type="button"
              onClick={() => setAuthTab('credentials')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authTab === 'credentials'
                  ? 'bg-[#231710] text-[#FAF6F0] shadow-sm'
                  : 'text-[#231710]/70 hover:text-[#231710]'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>دخول المدير العام (الأسهل)</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('secret')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authTab === 'secret'
                  ? 'bg-[#231710] text-[#FAF6F0] shadow-sm'
                  : 'text-[#231710]/70 hover:text-[#231710]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>مفتاح المزامنة اليدوي</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">رابط المتجر السحابي</label>
            <input
              type="url"
              dir="ltr"
              value={cloudUrl}
              onChange={(e) => setCloudUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#231710]/20 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              placeholder="https://hafsahnuts.com"
            />
          </div>

          {authTab === 'credentials' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">اسم مستخدم المدير</label>
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#231710]/20 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  placeholder="اسم المستخدم"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">كلمة المرور</label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#231710]/20 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                  placeholder="••••••••"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold mb-1">مفتاح المزامنة / النسخ الاحتياطي</label>
              <input
                type="password"
                dir="ltr"
                value={syncSecret}
                onChange={(e) => setSyncSecret(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#231710]/20 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                placeholder="HFSB-..."
              />
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-bold text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2e] text-[#231710] font-cairo font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition disabled:opacity-60 cursor-pointer"
            >
              {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
              <span>{busy ? 'جاري السحب والربط...' : 'ربط وسحب بيانات المحل الآن'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleOfflineContinue()}
              className="py-2.5 px-4 rounded-xl bg-[#231710]/10 hover:bg-[#231710]/15 text-[#231710] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>البدء أوفلاين الآن</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
