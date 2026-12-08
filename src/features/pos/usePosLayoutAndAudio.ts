'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isAudioMuted } from '@/lib/audio-chime';
import { useBrowserUrlSync } from '@/lib/url-sync';
import {
  POS_AUTO_PRINT_STORAGE_KEY,
  POS_SPLIT_PCT_STORAGE_KEY,
  type PosInvoiceSourceFilter,
  type PosOnlineDeliveryFilter,
  type PosPageId,
} from './pos.types';

export function usePosLayoutAndAudio(params: {
  isEmbeddedInAdmin: boolean;
  posAuthenticated: boolean;
  onRequestDesktopDrawerOpen: () => void;
}) {
  const { isEmbeddedInAdmin, posAuthenticated, onRequestDesktopDrawerOpen } = params;
  const [activePage, setActivePage] = useState<PosPageId>('direct_sales');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [boxTab, setBoxTab] = useState<'ready' | 'touch_builder'>('ready');
  const [coffeeTab, setCoffeeTab] = useState<'ready' | 'custom_bag'>('ready');
  const [invoiceSourceFilter, setInvoiceSourceFilter] = useState<PosInvoiceSourceFilter>('all_pos');
  const [onlineDeliveryFilter, setOnlineDeliveryFilter] = useState<PosOnlineDeliveryFilter>('all');
  const [isPosAudioMuted, setIsPosAudioMuted] = useState(false);
  const [isPosAutoPrint, setIsPosAutoPrint] = useState(false);
  const [isAdminFocusMode, setIsAdminFocusMode] = useState(false);
  const [catalogWidthPct, setCatalogWidthPct] = useState(58);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playCashierBeep = useCallback((freq = 880, duration = 0.15) => {
    try {
      if (isAudioMuted()) return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {}
  }, []);

  useBrowserUrlSync((urlParams) => {
    const rawPg = urlParams.get('posPage');
    const pg = (rawPg === 'shift_summary' ? 'shift_expenses' : rawPg) as PosPageId | null;
    const validPages: PosPageId[] = [
      'direct_sales',
      'boxes',
      'coffee_blend',
      'invoices_table',
      'shift_expenses',
      'online_orders',
    ];
    setActivePage(pg && validPages.includes(pg) ? pg : 'direct_sales');
    const sub = urlParams.get('posSub');
    if (pg === 'boxes' && (sub === 'ready' || sub === 'touch_builder')) setBoxTab(sub);
    else if (pg === 'coffee_blend' && (sub === 'ready' || sub === 'custom_bag')) setCoffeeTab(sub);
    else if (
      pg === 'invoices_table' &&
      sub &&
      ['all_pos', 'counter_takeaway', 'glass_bar_dine_in', 'phone_delivery', 'online', 'all'].includes(sub)
    ) {
      setInvoiceSourceFilter(sub as PosInvoiceSourceFilter);
    } else if (
      pg === 'online_orders' &&
      sub &&
      ['all', 'bandar_fast', 'villages_scheduled', 'governorate_shipping', 'store_pickup'].includes(sub)
    ) {
      setOnlineDeliveryFilter(sub as PosOnlineDeliveryFilter);
    } else if (!pg || pg === 'direct_sales') {
      setSelectedCategoryId(sub || 'all');
    }
  });

  useEffect(() => {
    setIsPosAudioMuted(isAudioMuted());
    try {
      setIsPosAutoPrint(localStorage.getItem(POS_AUTO_PRINT_STORAGE_KEY) === '1');
      const savedPct = Number(localStorage.getItem(POS_SPLIT_PCT_STORAGE_KEY));
      if (Number.isFinite(savedPct) && savedPct >= 28 && savedPct <= 72) {
        setCatalogWidthPct(Math.round(savedPct));
      }
    } catch {}
  }, []);

  const updateCatalogSplitPct = useCallback((nextPct: number) => {
    const clamped = Math.min(72, Math.max(28, Math.round(nextPct)));
    setCatalogWidthPct(clamped);
    try {
      localStorage.setItem(POS_SPLIT_PCT_STORAGE_KEY, String(clamped));
    } catch {}
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';

    const updateFromClientX = (clientX: number) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const isRtl = window.getComputedStyle(el).direction !== 'ltr';
        const rawPct = isRtl
          ? ((rect.right - clientX) / rect.width) * 100
          : ((clientX - rect.left) / rect.width) * 100;
        updateCatalogSplitPct(rawPct);
      }
    };
    const handlePointerMove = (e: PointerEvent) => {
      e.preventDefault();
      updateFromClientX(e.clientX);
    };
    const handleMouseMove = (e: MouseEvent) => updateFromClientX(e.clientX);
    const handleEnd = () => setIsDraggingSplit(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleEnd);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleEnd);
    };
  }, [isDraggingSplit, updateCatalogSplitPct]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isEmbeddedInAdmin) return;
    window.dispatchEvent(new CustomEvent('hafsa:admin-pos-focus', { detail: { focus: isAdminFocusMode } }));
  }, [isAdminFocusMode, isEmbeddedInAdmin]);

  useEffect(() => {
    if (!posAuthenticated || typeof window === 'undefined') return;
    const onDesktopDrawerReq = (ev: Event) => {
      ev.preventDefault();
      onRequestDesktopDrawerOpen();
    };
    window.addEventListener('mizan:request-manual-drawer-open', onDesktopDrawerReq);
    return () => window.removeEventListener('mizan:request-manual-drawer-open', onDesktopDrawerReq);
  }, [posAuthenticated, onRequestDesktopDrawerOpen]);

  return {
    activePage,
    setActivePage,
    selectedCategoryId,
    setSelectedCategoryId,
    boxTab,
    setBoxTab,
    coffeeTab,
    setCoffeeTab,
    invoiceSourceFilter,
    setInvoiceSourceFilter,
    onlineDeliveryFilter,
    setOnlineDeliveryFilter,
    isPosAudioMuted,
    setIsPosAudioMuted,
    isPosAutoPrint,
    setIsPosAutoPrint,
    isAdminFocusMode,
    setIsAdminFocusMode,
    catalogWidthPct,
    updateCatalogSplitPct,
    isDraggingSplit,
    setIsDraggingSplit,
    splitContainerRef,
    playCashierBeep,
  };
}
