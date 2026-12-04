'use client';

import React, { useEffect, useState } from 'react';
import { HardDrive, KeyRound, Copy, Check, RefreshCw, ShieldOff, AlertTriangle } from 'lucide-react';

interface DesktopBackupKeyCardProps {
  adminToken: string;
}

export default function DesktopBackupKeyCard({ adminToken }: DesktopBackupKeyCardProps) {
  const [configured, setConfigured] = useState(false);
  const [maskedPreview, setMaskedPreview] = useState<string | null>(null);
  const [envOverrideActive, setEnvOverrideActive] = useState(false);
  const [freshSecret, setFreshSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const authHeaders: HeadersInit = {
    'Content-Type': 'application/json',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}`, 'x-admin-token': adminToken } : {}),
  };

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/admin/backup', {
        method: 'PATCH',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({ action: 'get_secret_status' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfigured(Boolean(data.configured));
        setMaskedPreview(data.maskedPreview || null);
        setEnvOverrideActive(Boolean(data.envOverrideActive));
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    loadStatus();
  }, [adminToken]);

  const handleRotate = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch('/api/admin/backup', {
        method: 'PATCH',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({ action: 'rotate_secret' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'فشل توليد رمز النسخ الاحتياطي');
      setConfigured(true);
      setFreshSecret(data.secret || null);
      setMaskedPreview(data.maskedPreview || null);
      setStatusMsg(data.message || 'تم توليد رمز جديد بنجاح');
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء التوليد');
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      setStatusMsg(null);
      const res = await fetch('/api/admin/backup', {
        method: 'PATCH',
        headers: authHeaders,
        credentials: 'include',
        body: JSON.stringify({ action: 'revoke_secret' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'فشل إلغاء الرمز');
      setConfigured(Boolean(data.configured));
      setFreshSecret(null);
      setMaskedPreview(null);
      setStatusMsg(data.message || 'تم إلغاء الرمز بنجاح');
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء الإلغاء');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!freshSecret) return;
    try {
      await navigator.clipboard.writeText(freshSecret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E8E0D5] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E0D5] pb-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FAF6F0] border border-[#E8E0D5] flex items-center justify-center text-[#9A6836] shrink-0">
            <HardDrive className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#231710]">
              النسخ الاحتياطي المحلي التلقائي على جهاز الديسكتوب (آخر 30 يوم)
            </h3>
            <p className="text-xs text-[#6B5644] mt-0.5 leading-relaxed">
              رمز أمان مخصص لخلفية برنامج الديسكتوب بالمحل لسحب نسخة محلية يومية (منزوعة كلمات المرور) على الهارد بدون منح حساب الكاشير أي صلاحية مالية أو أرباح.
            </p>
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
            configured
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {configured ? `مفعّل (${maskedPreview || 'مضبوط'})` : 'غير مفعّل بعد'}
        </span>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3 py-2 rounded-xl">
          {statusMsg}
        </div>
      )}

      {freshSecret && (
        <div className="bg-[#FAF6F0] border border-[#D4AF37]/50 rounded-xl p-3 space-y-2">
          <div className="text-[11px] font-bold text-[#231710]">
            انسخ هذا الرمز الآن وضعه في «معالج الأجهزة والنسخ الاحتياطي» ببرنامج الديسكتوب (يظهر مرة واحدة فقط):
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white border border-[#E8E0D5] rounded-lg px-3 py-2 text-xs font-mono text-[#231710] select-all overflow-x-auto dir-ltr text-left">
              {freshSecret}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={loading}
          onClick={handleRotate}
          className="bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-bold py-2.5 px-4 rounded-xl flex items-center gap-1.5 cursor-pointer"
        >
          {configured ? <RefreshCw className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
          <span>{configured ? 'تدوير وتوليد رمز جديد' : 'توليد رمز النسخ التلقائي للديسكتوب'}</span>
        </button>

        {configured && !envOverrideActive && (
          <button
            type="button"
            disabled={loading}
            onClick={handleRevoke}
            className="bg-white hover:bg-red-50 border border-red-200 text-red-700 disabled:opacity-50 text-xs font-bold py-2.5 px-3.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldOff className="w-3.5 h-3.5" />
            <span>إيقاف وإلغاء الرمز</span>
          </button>
        )}
      </div>
    </div>
  );
}
