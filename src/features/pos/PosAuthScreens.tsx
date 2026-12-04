'use client';

import React from 'react';
import Link from 'next/link';
import { Scale } from 'lucide-react';

export function PosAuthCheckingScreen() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <div className="w-11 h-11 rounded-2xl bg-white border border-[#E8E0D5] text-[#9A6836] flex items-center justify-center mx-auto">
          <Scale className="w-5 h-5" />
        </div>
        <p className="font-cairo font-medium text-sm text-[#6B5A4E]">
          جاري التحقق من صلاحية الكاشير وعزل الأدوار...
        </p>
      </div>
    </div>
  );
}

interface PosLoginScreenProps {
  storeName: string;
  username: string;
  password: string;
  error: string;
  pendingOfflineCount?: number;
  onUsernameChange: (v: string) => void;
  onPasswordChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function PosLoginScreen({
  storeName,
  username,
  password,
  error,
  pendingOfflineCount = 0,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}: PosLoginScreenProps) {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231710] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white text-[#231710] rounded-2xl border border-[#E8E0D5] p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] flex items-center justify-center mx-auto">
            <Scale className="w-5 h-5" />
          </div>
          <h1 className="font-cairo font-bold text-xl text-[#231710]">
            نقطة البيع والكاشير — {storeName}
          </h1>
          <p className="text-xs text-[#6B5A4E] leading-relaxed">
            تسجيل دخول الكاشير ونقطة البيع المباشرة
          </p>
        </div>

        {pendingOfflineCount > 0 && (
          <div className="bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold p-3 rounded-xl leading-relaxed">
            يوجد {pendingOfflineCount} عملية محفوظة بأمان على الجهاز من فترة انقطاع الإنترنت — سجّل الدخول الآن لرفعها ودمجها تلقائياً مع السحابة فوراً.
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              اسم المستخدم
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => onUsernameChange(e.target.value)}
              placeholder="أدخل اسم المستخدم"
              className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#231710] mb-1.5">
              كلمة المرور
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder="أدخل كلمة المرور"
              className="w-full bg-[#FAF6F0] border border-[#E8E0D5] focus:border-[#231710] focus:bg-white rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition"
            />
          </div>

          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium p-3 rounded-xl">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-[#231710] hover:bg-[#3A271C] text-white font-cairo font-bold text-sm py-3 rounded-xl transition cursor-pointer"
          >
            تسجيل الدخول
          </button>
        </form>

        <div className="pt-4 border-t border-[#E8E0D5] flex items-center justify-between text-xs font-medium text-[#6B5A4E]">
          <Link href="/" className="hover:text-[#231710] transition">
            العودة للمتجر
          </Link>
          <Link href="/admin" className="hover:text-[#231710] transition">
            لوحة الإدارة
          </Link>
        </div>
      </div>
    </div>
  );
}
