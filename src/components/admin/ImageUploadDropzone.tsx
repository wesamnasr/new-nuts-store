'use client';

import React, { useState, useRef } from 'react';
import { Upload, Image as ImageIcon, CheckCircle2, X, AlertCircle } from 'lucide-react';
import { getSafeImageUrl } from '@/lib/defaults';

interface ImageUploadDropzoneProps {
  currentImage?: string;
  onImageSelected: (url: string) => void;
  label?: string;
  compact?: boolean;
}

interface CompressionStats {
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
}

export default function ImageUploadDropzone({
  currentImage,
  onImageSelected,
  label = 'صورة المنتج المضغوطة (WebP)',
  compact = false,
}: ImageUploadDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<CompressionStats | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processAndCompressFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPEG, PNG, WebP, إلخ)');
      return;
    }

    setIsProcessing(true);
    setError(null);

    const originalSize = file.size;
    const reader = new FileReader();

    reader.onload = (e) => {
      const src = String(e.target?.result || '');
      if (!src) {
        setIsProcessing(false);
        setError('تعذر قراءة ملف الصورة');
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 640;
        let width = img.width;
        let height = img.height;

        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          setIsProcessing(false);
          onImageSelected(src);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        let quality = 0.8;
        let webpDataUrl = canvas.toDataURL('image/webp', quality);

        // Fallback to jpeg if webp unsupported
        const mimeTarget = webpDataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
        if (mimeTarget === 'image/jpeg') {
          webpDataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        // Adaptively step down quality if compressed output still exceeds ~180KB
        while (Math.round((webpDataUrl.length * 3) / 4) > 180 * 1024 && quality > 0.45) {
          quality = Math.round((quality - 0.12) * 100) / 100;
          webpDataUrl = canvas.toDataURL(mimeTarget, quality);
        }

        // Estimate compressed bytes from base64 length
        const compressedBytes = Math.round((webpDataUrl.length * 3) / 4);
        const savedPercent =
          originalSize > 0
            ? Math.max(0, Math.round(((originalSize - compressedBytes) / originalSize) * 100))
            : 0;

        setStats({
          originalBytes: originalSize,
          compressedBytes,
          savedPercent,
        });

        // Attempt server-side persistence (Vercel Blob / /uploads/...) when admin session exists
        let token = '';
        if (typeof window !== 'undefined') {
          token = sessionStorage.getItem('admin_token') || localStorage.getItem('admin_token') || '';
          if (!token) {
            try {
              token = JSON.parse(localStorage.getItem('nuts_admin_session') || '{}')?.token || '';
            } catch {}
          }
        }

        if (token) {
          fetch('/api/admin/upload-image', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'x-admin-token': token,
            },
            body: JSON.stringify({ dataUrl: webpDataUrl }),
          })
            .then((r) => r.json().catch(() => null))
            .then((json) => {
              setIsProcessing(false);
              onImageSelected(json?.success && json?.url ? String(json.url) : webpDataUrl);
            })
            .catch(() => {
              setIsProcessing(false);
              onImageSelected(webpDataUrl);
            });
          return;
        }

        setIsProcessing(false);
        onImageSelected(webpDataUrl);
      };

      img.onerror = () => {
        setIsProcessing(false);
        setError('تعذر معالجة أبعاد الصورة');
      };

      img.src = src;
    };

    reader.onerror = () => {
      setIsProcessing(false);
      setError('خطأ أثناء قراءة الملف من الجهاز');
    };

    reader.readAsDataURL(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processAndCompressFile(file);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-2 font-cairo">
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-bold text-[#231710] flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-[#9A6836]" />
          <span>{label}</span>
        </label>
        {stats && (
          <span className="text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-2 py-0.5 rounded-full">
            وفر {stats.savedPercent}% من الحجم
          </span>
        )}
      </div>

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative border border-dashed rounded-2xl p-3 transition text-center cursor-pointer ${
          isDragging
            ? 'border-[#9A6836] bg-[#FAF6F0]'
            : 'border-[#E8E0D5] bg-[#FAF6F0]/70 hover:bg-[#FAF6F0] hover:border-[#C8B9A6]'
        }`}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              processAndCompressFile(file);
            }
          }}
        />

        {currentImage ? (
          <div className="flex items-center gap-4 text-right">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border border-[#E8E0D5] bg-white shrink-0 shadow-subtle">
              <img
                src={getSafeImageUrl(currentImage)}
                alt="معاينة الصورة"
                className="w-full h-full object-cover"
              />
              <div className="absolute top-1 right-1 bg-[#231710]/90 text-white text-[11px] font-mono px-1.5 rounded">
                WebP
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-1 text-xs font-bold text-[#231710]">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">الصورة محددة ومضغوطة بنجاح</span>
              </div>

              {stats ? (
                <div className="text-[11px] text-[#6B5644] space-y-0.5">
                  <div>الحجم الأصلي: <span className="font-mono">{formatFileSize(stats.originalBytes)}</span></div>
                  <div>الحجم بعد الضغط: <span className="font-mono font-bold text-emerald-700">{formatFileSize(stats.compressedBytes)}</span> (WebP)</div>
                </div>
              ) : (
                <div className="text-[11px] text-[#6B5644] truncate font-mono">
                  {currentImage.startsWith('data:') ? 'بيانات مضغوطة WebP Data URL' : currentImage}
                </div>
              )}

              <div className="text-[11px] text-[#9A6836] font-bold">
                انقر أو اسحب ملفاً جديداً لاستبدال الصورة
              </div>
            </div>
          </div>
        ) : (
          <div className="py-3 space-y-2">
            <div className="w-10 h-10 rounded-full bg-white border border-[#E8E0D5] text-[#231710] flex items-center justify-center mx-auto">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-extrabold text-brand-950 block">
                اضغط لاختيار صورة من الموبايل / الكمبيوتر
              </span>
              <span className="text-[11px] text-brand-600 block mt-0.5">
                أو اسحب ملف الصورة هنا (يتم الضغط والتحويل إلى WebP تلقائياً)
              </span>
            </div>
          </div>
        )}

        {isProcessing && (
          <div className="absolute inset-0 bg-white/80 rounded-2xl flex items-center justify-center">
            <div className="text-xs font-black text-brand-950 flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-brand-900 border-t-transparent rounded-full animate-spin" />
              <span>جاري ضغط وتحويل الصورة إلى WebP...</span>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-1.5 text-[11px] text-rose-700 font-bold bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
