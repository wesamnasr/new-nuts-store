'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  X,
} from 'lucide-react';
import {
  CMS_PREVIEW_READY_EVENT,
  CMS_PREVIEW_STATE_EVENT,
  type CmsPreviewSection,
  type CmsPreviewStoreOverride,
} from '@/features/storefront/cms/preview-protocol';

interface StorefrontLivePreviewPaneProps {
  section: CmsPreviewSection;
  payload: CmsPreviewStoreOverride;
  isDirty: boolean;
  saving?: boolean;
  onResetDraft?: () => void;
  onSaveDraft?: () => void;
}

const SECTION_META: Record<
  CmsPreviewSection,
  { title: string; routeHint: string }
> = {
  landing: {
    title: 'معاينة صفحة الهبوط الرئيسية',
    routeHint: 'الصفحة الرئيسية (/)',
  },
  theme: {
    title: 'معاينة الهوية والثيمات والبطاقات',
    routeHint: 'الهوية البصرية (/)',
  },
  products: {
    title: 'معاينة صفحة المنتجات والأقسام',
    routeHint: 'صفحة المتجر (/shop)',
  },
  local_delivery: {
    title: 'معاينة التوصيل المحلي والقرى',
    routeHint: 'إتمام الطلب — التوصيل (/checkout)',
  },
  checkout: {
    title: 'معاينة الدفع والشحن والمحافظات',
    routeHint: 'إتمام الطلب — الدفع والشحن (/checkout)',
  },
  content_pricing: {
    title: 'معاينة البوكسات والبن والأسئلة والفرع',
    routeHint: 'البوكسات • معمل البن • الفرع • الأسئلة الشائعة',
  },
};

export default function StorefrontLivePreviewPane({
  section,
  payload,
  isDirty,
  saving = false,
  onResetDraft,
  onSaveDraft,
}: StorefrontLivePreviewPaneProps) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [isExpanded, setIsExpanded] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [initialSection] = useState<CmsPreviewSection>(section);
  const [iframeReady, setIframeReady] = useState(false);
  const [modalIframeReady, setModalIframeReady] = useState(false);
  const [stageWidth, setStageWidth] = useState<number>(480);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const modalIframeRef = useRef<HTMLIFrameElement | null>(null);
  const latestStateRef = useRef({ section, payload });
  latestStateRef.current = { section, payload };

  // Observe available stage width for deterministic RTL-safe scaling
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setStageWidth(next);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const postToIframe = useCallback(
    (targetIframe: HTMLIFrameElement | null) => {
      if (!targetIframe?.contentWindow || typeof window === 'undefined') return;
      const { section: curSection, payload: curPayload } =
        latestStateRef.current;
      targetIframe.contentWindow.postMessage(
        {
          type: CMS_PREVIEW_STATE_EVENT,
          section: curSection,
          payload: curPayload,
        },
        window.location.origin
      );
    },
    []
  );

  // Handshake listener when either inline or fullscreen iframe finishes mounting
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== CMS_PREVIEW_READY_EVENT) return;

      if (event.source === iframeRef.current?.contentWindow) {
        setIframeReady(true);
        postToIframe(iframeRef.current);
      }
      if (event.source === modalIframeRef.current?.contentWindow) {
        setModalIframeReady(true);
        postToIframe(modalIframeRef.current);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [postToIframe]);

  // Debounced live state stream (~40ms) so rapid typing stays smooth and toggles feel instant
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (iframeReady) postToIframe(iframeRef.current);
      if (isExpanded && modalIframeReady) {
        postToIframe(modalIframeRef.current);
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [section, payload, iframeReady, isExpanded, modalIframeReady, postToIframe]);

  const virtualWidth = viewport === 'desktop' ? 1280 : 390;
  const virtualHeight = viewport === 'desktop' ? 1050 : 780;
  const availableStageWidth = Math.max(240, stageWidth - 16);
  const scale =
    viewport === 'desktop'
      ? Math.min(1, availableStageWidth / virtualWidth)
      : Math.min(1, (availableStageWidth - 16) / virtualWidth);
  const scaledWidth = Math.round(virtualWidth * scale);
  const scaledHeight = Math.round(virtualHeight * scale);

  const meta = SECTION_META[section];

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
        {/* Top Toolbar */}
        <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-cairo font-extrabold text-xs sm:text-sm text-slate-900 truncate">
                  {meta.title}
                </h3>
                <div className="text-[11px] text-slate-500 font-medium truncate">
                  القسم المعروض: {meta.routeHint}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  title="معاينة سطح المكتب"
                  className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition ${
                    viewport === 'desktop'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ديسكتوب</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  title="معاينة الموبايل"
                  className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition ${
                    viewport === 'mobile'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">موبايل</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIframeReady(false);
                  setIframeKey((k) => k + 1);
                }}
                title="إعادة تحميل المعاينة"
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalIframeReady(false);
                  setIsExpanded(true);
                }}
                title="تكبير المعاينة بملء الشاشة"
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Live Draft Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isDirty ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-extrabold">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                <span>معاينة حية للمسودة (قبل الحفظ والنشر)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>مطابق للموقع اللايف حالياً</span>
              </span>
            )}

            {isDirty && (
              <div className="flex items-center gap-1.5">
                {onResetDraft && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onResetDraft}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>تراجع</span>
                  </button>
                )}
                {onSaveDraft && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onSaveDraft}
                    className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3 h-3" />
                    <span>{saving ? 'جاري النشر...' : 'حفظ ونشر'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Scaled Miniature Stage */}
        <div
          ref={stageRef}
          className="bg-slate-100 p-2 sm:p-3 flex justify-center items-start overflow-hidden"
        >
          <div
            className={
              viewport === 'mobile'
                ? 'rounded-[28px] border-[6px] border-slate-900 bg-slate-900 shadow-lg overflow-hidden'
                : 'rounded-xl border border-slate-300 bg-white shadow-sm overflow-hidden'
            }
          >
            <div
              dir="ltr"
              style={{
                width: `${scaledWidth}px`,
                height: `${scaledHeight}px`,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <iframe
                key={iframeKey}
                ref={iframeRef}
                src={`/storefront-preview?section=${initialSection}`}
                title={meta.title}
                onLoad={() => postToIframe(iframeRef.current)}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${virtualWidth}px`,
                  height: `${virtualHeight}px`,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  border: 0,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Preview Modal */}
      {isExpanded && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 flex flex-col"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl flex-1 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-blue-700" />
                <span className="font-cairo font-extrabold text-sm text-slate-900">
                  {meta.title} — وضع الاختبار الموسّع
                </span>
                {isDirty ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                    مسودة غير محفوظة
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                    لايف
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      viewport === 'desktop'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>ديسكتوب</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('mobile')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      viewport === 'mobile'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>موبايل (390px)</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>إغلاق</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 p-3 sm:p-5 flex justify-center overflow-auto">
              <div
                className={
                  viewport === 'mobile'
                    ? 'w-[390px] h-full min-h-[680px] rounded-[30px] border-[6px] border-slate-900 bg-white overflow-hidden shadow-xl shrink-0'
                    : 'w-full h-full rounded-xl border border-slate-300 bg-white overflow-hidden shadow-md'
                }
              >
                <iframe
                  ref={modalIframeRef}
                  src={`/storefront-preview?section=${section}`}
                  title={`${meta.title} (موسّع)`}
                  onLoad={() => postToIframe(modalIframeRef.current)}
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
