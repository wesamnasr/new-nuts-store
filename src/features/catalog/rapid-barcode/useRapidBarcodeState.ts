'use client';

import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Category, Product, ProductSellingMode } from '@/types/store';
import {
  isBarcodeDirectMatch,
  isUnitProduct,
  normalizeBarcodeScanInput,
  productHasBarcode,
} from '@/lib/pricing';
import {
  exportCatalogCsvFile,
  exportCatalogTemplateFile,
  filterProductsForBind,
  isRealPrintedBarcode,
  processBindBarcodeUpdate,
  processSpreadsheetImportBuffer,
  RapidBindMode,
  sanitizeDecimalInput,
  SessionTab2LogEntry,
} from './rapid-barcode.helpers';
import { buildStagedRapidItemResult } from './rapid-barcode.staging';

interface UseRapidBarcodeStateParams {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: Category[];
  initialMode?: 'bind_existing' | 'new_and_csv';
  onSaveCatalog: (
    nextProducts: Product[],
    toastMsg: string,
    touchedProducts?: Product[]
  ) => Promise<boolean | void>;
}

export function useRapidBarcodeState({
  isOpen,
  onClose,
  products,
  categories,
  initialMode = 'bind_existing',
  onSaveCatalog,
}: UseRapidBarcodeStateParams) {
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const bindScanInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  const wasOpenRef = useRef(false);
  const hasUnsavedChangesRef = useRef(false);
  const lastBarcodeLookupTsRef = useRef(0);
  const lastLookedUpBarcodeRef = useRef('');
  const userPickedSellingModeRef = useRef(false);

  const [activeMode, setActiveMode] = useState<'bind_existing' | 'new_and_csv'>('bind_existing');
  const [stagedProducts, setStagedProducts] = useState<Product[]>(products);
  const [sessionBoundIds, setSessionBoundIds] = useState<Set<string>>(() => new Set());
  const [sessionCount, setSessionCount] = useState(0);
  const [feedback, setFeedback] = useState<string>('');
  const [feedbackTone, setFeedbackTone] = useState<'ok' | 'warn'>('ok');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const [bindFilter, setBindFilter] = useState<'uncoded' | 'all' | 'coded'>('uncoded');
  const [bindSearch, setBindSearch] = useState('');
  const [selectedBindProductId, setSelectedBindProductId] = useState<string>('');
  const [pinnedBindProductId, setPinnedBindProductId] = useState<string>('');
  const [bindScanValue, setBindScanValue] = useState('');
  const [bindPluValue, setBindPluValue] = useState('');
  const [bindMode, setBindMode] = useState<RapidBindMode>('replace');

  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [sellingMode, setSellingMode] = useState<ProductSellingMode>('unit');
  const [unitLabel, setUnitLabel] = useState('قطعة');
  const [costPrice, setCostPrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [stockQty, setStockQty] = useState('24');
  const [stockOperation, setStockOperation] = useState<'set' | 'increment'>('set');
  const [matchedExisting, setMatchedExisting] = useState<Product | null>(null);
  const [sessionTab2Log, setSessionTab2Log] = useState<SessionTab2LogEntry[]>([]);
  const touchedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      const emptyBound = new Set<string>();
      setStagedProducts(products);
      setSessionBoundIds(emptyBound);
      setCategoryId((prev) =>
        prev && categories.some((c) => c.id === prev) ? prev : categories[0]?.id || ''
      );
      setHasUnsavedChanges(false);
      hasUnsavedChangesRef.current = false;
      setConfirmCloseOpen(false);
      setSessionCount(0);
      setSessionTab2Log([]);
      setFeedback('');
      setFeedbackTone('ok');
      setBindFilter('uncoded'); setBindSearch(''); setPinnedBindProductId(''); setBindScanValue(''); setBindMode('replace');
      setBarcode(''); lastLookedUpBarcodeRef.current = ''; userPickedSellingModeRef.current = false;
      setName(''); setRetailPrice(''); setCostPrice(''); setStockQty('24'); setStockOperation('set'); setMatchedExisting(null);
      touchedIdsRef.current = new Set();
      const firstUncoded =
        products.find((p) => !isRealPrintedBarcode(p.barcode, p.id, emptyBound, p.additionalBarcodes)) || products[0];
      setSelectedBindProductId(firstUncoded?.id || '');
      setBindPluValue(firstUncoded?.pluCode ? String(firstUncoded.pluCode) : '');
      setActiveMode(initialMode);
      setTimeout(
        () => (initialMode === 'new_and_csv' ? barcodeInputRef.current : bindScanInputRef.current)?.focus(),
        80
      );
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      setConfirmCloseOpen(false);
    }
  }, [isOpen, products, categories, initialMode]);

  useEffect(() => {
    if (isOpen && wasOpenRef.current && !hasUnsavedChangesRef.current) {
      setStagedProducts(products);
    }
  }, [isOpen, products]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (hasUnsavedChangesRef.current) setConfirmCloseOpen(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const codedCount = useMemo(
    () =>
      stagedProducts.filter((p) =>
        isRealPrintedBarcode(p.barcode, p.id, sessionBoundIds, p.additionalBarcodes)
      ).length,
    [stagedProducts, sessionBoundIds]
  );

  const filteredBindProducts = useMemo(
    () => filterProductsForBind(stagedProducts, bindFilter, bindSearch, sessionBoundIds),
    [stagedProducts, bindFilter, bindSearch, sessionBoundIds]
  );

  const activeBindProduct = useMemo(() => {
    if (pinnedBindProductId) {
      const pinned = stagedProducts.find((p) => p.id === pinnedBindProductId);
      if (pinned) return pinned;
    }
    if (selectedBindProductId) {
      const exactInFiltered = filteredBindProducts.find((p) => p.id === selectedBindProductId);
      if (exactInFiltered) return exactInFiltered;
      const exactInAll = stagedProducts.find((p) => p.id === selectedBindProductId);
      if (exactInAll && filteredBindProducts.length === 0) return exactInAll;
    }
    return filteredBindProducts[0] || null;
  }, [stagedProducts, pinnedBindProductId, selectedBindProductId, filteredBindProducts]);

  useEffect(() => {
    if (isOpen && activeMode === 'bind_existing' && activeBindProduct) {
      setBindPluValue(activeBindProduct.pluCode ? String(activeBindProduct.pluCode) : '');
    }
  }, [isOpen, activeMode, activeBindProduct?.id, activeBindProduct?.pluCode]);

  const autoCostPreview = useMemo(() => {
    const p = Number(sanitizeDecimalInput(retailPrice));
    if (!Number.isFinite(p) || p <= 0) return null;
    return Math.round(p * 0.78 * 100) / 100;
  }, [retailPrice]);

  const handleRequestClose = () => {
    if (hasUnsavedChanges) setConfirmCloseOpen(true);
    else onClose();
  };

  const handleDiscardAndClose = () => {
    setConfirmCloseOpen(false);
    setHasUnsavedChanges(false);
    hasUnsavedChangesRef.current = false;
    onClose();
  };

  const handleSelectBindProduct = (prod: Product) => {
    setPinnedBindProductId('');
    setSelectedBindProductId(prod.id);
    setBindScanValue('');
    setBindPluValue(prod.pluCode ? String(prod.pluCode) : '');
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleClearActiveBarcode = () => {
    if (!activeBindProduct || !activeBindProduct.barcode) return;
    const clearedId = activeBindProduct.id;
    const nextBound = new Set(sessionBoundIds);
    nextBound.delete(clearedId);
    setPinnedBindProductId(clearedId);
    setSelectedBindProductId(clearedId);
    setSessionBoundIds(nextBound);
    setStagedProducts((prev) => prev.map((p) => (p.id === clearedId ? { ...p, barcode: undefined } : p)));
    touchedIdsRef.current.add(clearedId);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(`تم مسح الباركود القديم من «${activeBindProduct.name}» — يمكنك مسح باركود جديد الآن`);
    setBindScanValue('');
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleClearActivePlu = () => {
    if (!activeBindProduct || !activeBindProduct.pluCode) return;
    setStagedProducts((prev) =>
      prev.map((p) => (p.id === activeBindProduct.id ? { ...p, pluCode: undefined } : p))
    );
    setBindPluValue('');
    touchedIdsRef.current.add(activeBindProduct.id);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(`تم مسح رقم الميزان (PLU) من «${activeBindProduct.name}»`);
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleRemoveActiveAdditionalBarcode = (codeToRemove: string) => {
    if (!activeBindProduct) return;
    const targetId = activeBindProduct.id;
    const nextAdditional = (activeBindProduct.additionalBarcodes || []).filter(
      (bc) => !isBarcodeDirectMatch(bc, codeToRemove)
    );
    setPinnedBindProductId(targetId);
    setSelectedBindProductId(targetId);
    setStagedProducts((prev) =>
      prev.map((p) =>
        p.id === targetId
          ? { ...p, additionalBarcodes: nextAdditional.length > 0 ? nextAdditional : undefined }
          : p
      )
    );
    touchedIdsRef.current.add(targetId);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(`تم حذف الباركود الإضافي (${codeToRemove}) من «${activeBindProduct.name}»`);
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleApplyBindBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBindProduct) return;
    const res = processBindBarcodeUpdate({
      activeBindProduct,
      rawInputVal: bindScanInputRef.current?.value ?? bindScanValue,
      bindPluValue,
      bindMode,
      stagedProducts,
      filteredBindProducts,
      sessionBoundIds,
      bindFilter,
      bindSearch,
    });
    if (!res.ok) {
      setFeedbackTone('warn');
      setFeedback(res.warning);
      if (res.clearScan) setBindScanValue('');
      if (res.focusScan) bindScanInputRef.current?.focus();
      return;
    }
    setPinnedBindProductId(res.stayPinned && res.nextCandidate ? res.nextCandidate.id : '');
    setSessionBoundIds(res.nextBound);
    setStagedProducts(res.nextProducts);
    touchedIdsRef.current.add(activeBindProduct.id);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(res.message);
    setBindScanValue('');
    setSelectedBindProductId(res.nextCandidate?.id || '');
    setBindPluValue(res.nextCandidate?.pluCode ? String(res.nextCandidate.pluCode) : '');
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleLookupBarcode = (
    rawCode: string,
    options: { focusNext?: boolean } = { focusNext: true }
  ) => {
    const clean = normalizeBarcodeScanInput(rawCode).trim();
    setBarcode(clean);
    lastBarcodeLookupTsRef.current = Date.now();
    lastLookedUpBarcodeRef.current = clean;
    if (!clean) {
      setMatchedExisting(null);
      return;
    }
    const found = stagedProducts.find((p) => productHasBarcode(p, clean));
    if (found) {
      const unitMode = isUnitProduct(found);
      userPickedSellingModeRef.current = false;
      setMatchedExisting(found);
      setName(found.name);
      setCategoryId(found.categoryId);
      setSellingMode(unitMode ? 'unit' : 'weight');
      setUnitLabel(found.unitLabel || 'قطعة');
      setRetailPrice(
        String(
          unitMode
            ? (found.unitPrice ?? found.weights?.[0]?.price ?? found.pricePerKg ?? '')
            : (found.pricePerKg ?? '')
        )
      );
      setCostPrice(
        String(unitMode ? (found.unitCost ?? found.costPerKg ?? '') : (found.costPerKg ?? ''))
      );
      setStockQty(stockOperation === 'increment' ? '' : String(found.stockKg ?? 0));
      setFeedbackTone('ok');
      setFeedback(
        `تم العثور على الصنف المسجل «${found.name}» — راجع السعر والرصيد ثم اضغط «تحديث الصنف»`
      );
      if (options.focusNext) setTimeout(() => priceInputRef.current?.select(), 30);
    } else {
      const hadMatchedExisting = Boolean(matchedExisting);
      if (hadMatchedExisting) {
        setName('');
        setRetailPrice('');
        setCostPrice('');
        setStockQty('24');
        setStockOperation('set');
      }
      setMatchedExisting(null);
      if (/^(20|21|22)\d{4}$/.test(clean)) setSellingMode('weight');
      else if (hadMatchedExisting && !userPickedSellingModeRef.current) setSellingMode('unit');
      setFeedbackTone('ok');
      setFeedback('باركود جديد — اكتب اسم الصنف وسعر البيع ثم اضغط Enter للإضافة السريعة');
      if (options.focusNext) setTimeout(() => nameInputRef.current?.focus(), 30);
    }
  };

  const handleStageItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (Date.now() - lastBarcodeLookupTsRef.current < 180) return;

    const res = buildStagedRapidItemResult({
      rawBarcode: barcodeInputRef.current?.value ?? barcode,
      name,
      categoryId,
      sellingMode,
      retailPrice,
      costPrice,
      stockQty,
      unitLabel,
      stockOperation,
      matchedExisting,
      stagedProducts,
      categories,
      sessionBoundIds,
      prevLog: sessionTab2Log,
    });
    if (!res.ok) {
      setFeedbackTone('warn');
      setFeedback(res.warning);
      if (res.focusTarget === 'barcode') barcodeInputRef.current?.focus();
      if (res.focusTarget === 'price') priceInputRef.current?.focus();
      return;
    }

    setSessionBoundIds(res.nextBound);
    setStagedProducts(res.nextProducts);
    if (res.nextLog[0]?.productId) touchedIdsRef.current.add(res.nextLog[0].productId);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setSessionTab2Log(res.nextLog);
    setFeedbackTone('ok');
    setFeedback(res.message);

    setBarcode(''); lastLookedUpBarcodeRef.current = ''; userPickedSellingModeRef.current = false;
    setName(''); setRetailPrice(''); setCostPrice(''); setStockQty('24'); setStockOperation('set'); setMatchedExisting(null);
    setTimeout(() => barcodeInputRef.current?.focus(), 20);
  };

  const handleUndoTab2Entry = (entry: SessionTab2LogEntry) => {
    setStagedProducts((prev) =>
      entry.prevSnapshot
        ? prev.map((p) => (p.id === entry.productId ? entry.prevSnapshot! : p))
        : prev.filter((p) => p.id !== entry.productId)
    );
    if (!entry.prevSnapshot) {
      setSessionBoundIds((prev) => {
        const next = new Set(prev);
        next.delete(entry.productId);
        return next;
      });
    }
    setSessionTab2Log((prev) => prev.filter((item) => item.entryId !== entry.entryId));
    setSessionCount((c) => {
      const next = Math.max(0, c - Math.max(1, entry.editCount || 1));
      if (next === 0) {
        setHasUnsavedChanges(false);
        hasUnsavedChangesRef.current = false;
      }
      return next;
    });
    setFeedbackTone('ok');
    setFeedback(
      entry.prevSnapshot
        ? `تم التراجع عن تعديل «${entry.name}» وإعادته لحالته السابقة`
        : `تم حذف الصنف المضاف «${entry.name}» من القائمة المؤقتة`
    );
  };

  const handleExportTemplateCsv = () => exportCatalogCsvFile(stagedProducts, categories);
  const handleDownloadImportTemplate = () => exportCatalogTemplateFile(categories);

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const res = await processSpreadsheetImportBuffer({
        buf: ev.target?.result,
        stagedProducts,
        categories,
        sessionBoundIds,
        prevLog: sessionTab2Log,
      });
      if (!res.ok) {
        setFeedbackTone('warn');
        setFeedback(res.warning);
        return;
      }
      res.touchedProductIds.forEach((id) => touchedIdsRef.current.add(id));
      setSessionBoundIds(res.nextBound);
      setStagedProducts(res.mergedProducts);
      setSessionCount((c) => c + res.changedTotal);
      setHasUnsavedChanges(true);
      setSessionTab2Log(res.nextLog);
      setFeedbackTone('ok');
      setFeedback(res.message);
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleCommitAll = async () => {
    setConfirmCloseOpen(false);
    const touchedProducts = stagedProducts.filter((p) => touchedIdsRef.current.has(p.id));
    const result = await onSaveCatalog(
      stagedProducts,
      `تم حفظ ونشر المنتجات والباركودات ومزامنة الكاشير فوراً (${touchedProducts.length || stagedProducts.length} صنف)`,
      touchedProducts.length > 0 ? touchedProducts : undefined
    );
    if (result === false) {
      setFeedbackTone('warn');
      setFeedback('تعذر حفظ التعديلات حالياً — جميع المنتجات ما زالت محفوظة مؤقتاً هنا، حاول مجدداً');
      return;
    }
    setHasUnsavedChanges(false);
    hasUnsavedChangesRef.current = false;
    onClose();
  };

  return {
    barcodeInputRef, bindScanInputRef, nameInputRef, priceInputRef,
    lastLookedUpBarcodeRef, userPickedSellingModeRef,
    activeMode, setActiveMode, stagedProducts, sessionBoundIds, sessionCount,
    feedback, feedbackTone, hasUnsavedChanges, confirmCloseOpen, setConfirmCloseOpen,
    codedCount, bindFilter, setBindFilter, bindSearch, setBindSearch, setPinnedBindProductId,
    bindScanValue, setBindScanValue, bindPluValue, setBindPluValue, bindMode, setBindMode,
    filteredBindProducts, activeBindProduct,
    barcode, setBarcode, name, setName, categoryId, setCategoryId,
    sellingMode, setSellingMode, unitLabel, setUnitLabel,
    costPrice, setCostPrice, retailPrice, setRetailPrice,
    stockQty, setStockQty, stockOperation, setStockOperation,
    matchedExisting, setMatchedExisting, sessionTab2Log, autoCostPreview,
    handleRequestClose, handleDiscardAndClose, handleSelectBindProduct,
    handleClearActiveBarcode, handleClearActivePlu, handleRemoveActiveAdditionalBarcode, handleApplyBindBarcode,
    handleLookupBarcode, handleStageItem, handleUndoTab2Entry,
    handleExportTemplateCsv, handleDownloadImportTemplate, handleImportCsvFile, handleCommitAll,
  };
}
