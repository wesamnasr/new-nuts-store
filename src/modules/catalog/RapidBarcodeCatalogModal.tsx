'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  Download,
  Eraser,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { Category, Product, ProductSellingMode } from '@/types/store';
import {
  isBarcodeDirectMatch,
  isUnitProduct,
  normalizeBarcodeScanInput,
} from '@/lib/pricing';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import {
  generateCatalogProductsCsv,
  parseCatalogProductsCsv,
  upsertRapidScannedProduct,
} from '@/modules/catalog/catalog-csv';

interface RapidBarcodeCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: Category[];
  saving?: boolean;
  onSaveCatalog: (nextProducts: Product[], toastMsg: string) => Promise<boolean | void>;
}

interface SessionTab2LogEntry {
  entryId: string;
  productId: string;
  name: string;
  barcode: string;
  retailPrice: number;
  costPrice: number;
  stockQty: number;
  isUpdate: boolean;
  editCount: number;
  prevSnapshot: Product | null;
}

function isRealPrintedBarcode(
  barcode?: string,
  productId?: string,
  sessionBoundIds?: Set<string>
): boolean {
  const clean = normalizeBarcodeScanInput(barcode || '').trim();
  if (!clean) return false;
  // Any non-empty code explicitly bound by the user during this session counts as coded
  if (productId && sessionBoundIds?.has(productId)) return true;
  // Auto-generated placeholder codes from initial seed look like 200001..209999 or 290001..299999
  if (/^(20|29)\d{4}$/.test(clean)) return false;
  return clean.length >= 1;
}

function sanitizeDecimalInput(raw: string): string {
  const normalized = normalizeBarcodeScanInput(raw).replace(/[٫,]/g, '.');
  let out = '';
  let dotSeen = false;
  for (const ch of normalized) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '.' && !dotSeen) {
      out += '.';
      dotSeen = true;
    }
  }
  return out;
}

function sanitizeIntegerInput(raw: string): string {
  return normalizeBarcodeScanInput(raw).replace(/\D/g, '');
}

function filterProductsForBind(
  list: Product[],
  filter: 'uncoded' | 'all' | 'coded',
  search: string,
  sessionBoundIds: Set<string>
): Product[] {
  const q = search.trim().toLowerCase();
  const qNorm = normalizeBarcodeScanInput(search).trim().toLowerCase();
  return list.filter((p) => {
    const coded = isRealPrintedBarcode(p.barcode, p.id, sessionBoundIds);
    if (filter === 'uncoded' && coded) return false;
    if (filter === 'coded' && !coded) return false;
    if (q) {
      const bc = normalizeBarcodeScanInput(p.barcode || '').toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        bc.includes(qNorm || q) ||
        (p.pluCode ? String(p.pluCode).includes(qNorm || q) : false) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export default function RapidBarcodeCatalogModal({
  isOpen,
  onClose,
  products,
  categories,
  saving = false,
  onSaveCatalog,
}: RapidBarcodeCatalogModalProps) {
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

  // Mode 1: Fast Real Barcode Binding for Existing Products
  const [bindFilter, setBindFilter] = useState<'uncoded' | 'all' | 'coded'>('uncoded');
  const [bindSearch, setBindSearch] = useState('');
  const [selectedBindProductId, setSelectedBindProductId] = useState<string>('');
  const [pinnedBindProductId, setPinnedBindProductId] = useState<string>('');
  const [bindScanValue, setBindScanValue] = useState('');
  const [bindPluValue, setBindPluValue] = useState('');

  // Mode 2: Rapid New Product / CSV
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

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  // Initialize ONLY on modal open transition (false -> true) so background polling / window focus
  // refreshes NEVER wipe unsaved barcode scans, imported CSVs, or active tab state!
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
      setBindFilter('uncoded');
      setBindSearch('');
      setPinnedBindProductId('');
      setBindScanValue('');
      setBarcode('');
      lastLookedUpBarcodeRef.current = '';
      userPickedSellingModeRef.current = false;
      setName('');
      setRetailPrice('');
      setCostPrice('');
      setStockQty('24');
      setStockOperation('set');
      setMatchedExisting(null);
      const firstUncoded =
        products.find((p) => !isRealPrintedBarcode(p.barcode, p.id, emptyBound)) || products[0];
      if (firstUncoded) {
        setSelectedBindProductId(firstUncoded.id);
        setBindPluValue(firstUncoded.pluCode ? String(firstUncoded.pluCode) : '');
      } else {
        setSelectedBindProductId('');
        setBindPluValue('');
      }
      setActiveMode('bind_existing');
      setTimeout(() => bindScanInputRef.current?.focus(), 80);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      setConfirmCloseOpen(false);
    }
  }, [isOpen, products, categories]);

  // If products refresh while modal is open AND user has ZERO unsaved changes, sync gently
  // without resetting activeMode, filters, search, or selection.
  useEffect(() => {
    if (isOpen && wasOpenRef.current && !hasUnsavedChangesRef.current) {
      setStagedProducts(products);
    }
  }, [isOpen, products]);

  // Close safely on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (hasUnsavedChangesRef.current) {
          setConfirmCloseOpen(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const codedCount = useMemo(
    () =>
      stagedProducts.filter((p) => isRealPrintedBarcode(p.barcode, p.id, sessionBoundIds)).length,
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

  if (!isOpen) return null;

  const handleRequestClose = () => {
    if (hasUnsavedChanges) {
      setConfirmCloseOpen(true);
      return;
    }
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
    const nextProducts = stagedProducts.map((p) =>
      p.id === clearedId ? { ...p, barcode: undefined } : p
    );
    // Keep this exact product pinned in the scanner station even if current filter is "coded"
    // so scanning the replacement barcode right away binds to THIS product, never another!
    setPinnedBindProductId(clearedId);
    setSelectedBindProductId(clearedId);
    setSessionBoundIds(nextBound);
    setStagedProducts(nextProducts);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(`تم مسح الباركود القديم من «${activeBindProduct.name}» — يمكنك مسح باركود جديد الآن`);
    setBindScanValue('');
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleClearActivePlu = () => {
    if (!activeBindProduct || !activeBindProduct.pluCode) return;
    const nextProducts = stagedProducts.map((p) =>
      p.id === activeBindProduct.id ? { ...p, pluCode: undefined } : p
    );
    setStagedProducts(nextProducts);
    setBindPluValue('');
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(`تم مسح رقم الميزان (PLU) من «${activeBindProduct.name}»`);
    setTimeout(() => bindScanInputRef.current?.focus(), 30);
  };

  const handleApplyBindBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBindProduct) return;

    const rawInputVal = bindScanInputRef.current?.value ?? bindScanValue;
    const cleanCode = normalizeBarcodeScanInput(rawInputVal).trim();
    const cleanPluDigits = sanitizeIntegerInput(bindPluValue);
    const cleanPluNum = cleanPluDigits ? parseInt(cleanPluDigits, 10) : undefined;
    const existingPlu = activeBindProduct.pluCode;
    const pluChanged =
      !isUnitProduct(activeBindProduct) &&
      ((cleanPluNum !== undefined && Number.isFinite(cleanPluNum) && cleanPluNum > 0 && cleanPluNum !== existingPlu) ||
        (cleanPluNum === undefined && existingPlu !== undefined));

    // Guard: prevent accidental empty Enter on weighted products that already have a prefilled PLU
    if (!cleanCode && !pluChanged) {
      setFeedbackTone('warn');
      setFeedback('امسح الباركود المطبوع على العبوة أو عدّل رقم PLU الميزان أولاً');
      bindScanInputRef.current?.focus();
      return;
    }

    // Normalized duplicate barcode check (case-insensitive & leading-zero aware, identical to POS)
    if (cleanCode) {
      const duplicate = stagedProducts.find(
        (p) => p.id !== activeBindProduct.id && isBarcodeDirectMatch(p.barcode, cleanCode)
      );
      if (duplicate) {
        setFeedbackTone('warn');
        setFeedback(
          `تنبيه: الباركود (${cleanCode}) مربوط بالفعل بصنف «${duplicate.name}» — تأكد من العبوة أو امسح باركوداً آخر`
        );
        setBindScanValue('');
        bindScanInputRef.current?.focus();
        return;
      }
    }

    // Duplicate PLU check across weighted products
    if (cleanPluNum && Number.isFinite(cleanPluNum) && cleanPluNum > 0 && cleanPluNum !== existingPlu) {
      const dupPlu = stagedProducts.find(
        (p) => p.id !== activeBindProduct.id && p.pluCode === cleanPluNum
      );
      if (dupPlu) {
        setFeedbackTone('warn');
        setFeedback(
          `تنبيه: رقم الميزان PLU #${cleanPluNum} مستخدم بالفعل لصنف «${dupPlu.name}» — اختر رقماً مختلفاً لمنع تداخل الميزان`
        );
        return;
      }
    }

    const nextBound = new Set(sessionBoundIds);
    if (cleanCode) {
      nextBound.add(activeBindProduct.id);
    }

    const nextProducts = stagedProducts.map((p) => {
      if (p.id !== activeBindProduct.id) return p;
      const nextProd: Product = {
        ...p,
        ...(cleanCode ? { barcode: cleanCode } : {}),
      };
      if (!isUnitProduct(activeBindProduct)) {
        if (cleanPluNum && Number.isFinite(cleanPluNum) && cleanPluNum > 0) {
          nextProd.pluCode = cleanPluNum;
        } else if (cleanPluNum === undefined && existingPlu !== undefined) {
          nextProd.pluCode = undefined;
        }
      }
      return nextProd;
    });

    const curIdxInList = filteredBindProducts.findIndex((p) => p.id === activeBindProduct.id);
    const nextFiltered = filterProductsForBind(nextProducts, bindFilter, bindSearch, nextBound);
    const stillVisibleIdx = nextFiltered.findIndex((p) => p.id === activeBindProduct.id);

    let nextCandidate: Product | null = null;
    if (nextFiltered.length > 0) {
      if (stillVisibleIdx !== -1) {
        nextCandidate = nextFiltered[stillVisibleIdx + 1] || nextFiltered[0];
      } else {
        nextCandidate =
          nextFiltered[curIdxInList] ||
          nextFiltered[curIdxInList - 1] ||
          nextFiltered[0];
      }
    }

    setPinnedBindProductId('');
    setSessionBoundIds(nextBound);
    setStagedProducts(nextProducts);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setFeedbackTone('ok');
    setFeedback(
      `تم ربط «${activeBindProduct.name}»${
        cleanCode ? ` بالباركود (${cleanCode})` : ''
      }${
        pluChanged
          ? cleanPluNum
            ? ` • PLU #${cleanPluNum}`
            : ' • تم مسح رقم PLU'
          : ''
      }${nextCandidate && nextCandidate.id !== activeBindProduct.id ? ' — تم الانتقال للصنف التالي' : ''}`
    );
    setBindScanValue('');

    if (nextCandidate) {
      setSelectedBindProductId(nextCandidate.id);
      setBindPluValue(nextCandidate.pluCode ? String(nextCandidate.pluCode) : '');
    } else {
      setSelectedBindProductId('');
      setBindPluValue('');
    }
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

    const found = stagedProducts.find(
      (p) => p.barcode && isBarcodeDirectMatch(p.barcode, clean)
    );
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
            ? found.unitPrice ?? found.weights?.[0]?.price ?? found.pricePerKg ?? ''
            : found.pricePerKg ?? ''
        )
      );
      setCostPrice(
        String(unitMode ? found.unitCost ?? found.costPerKg ?? '' : found.costPerKg ?? '')
      );
      setStockQty(stockOperation === 'increment' ? '' : String(found.stockKg ?? 0));
      setFeedbackTone('ok');
      setFeedback(
        `تم العثور على الصنف المسجل «${found.name}» — راجع السعر والرصيد ثم اضغط «تحديث الصنف»`
      );
      if (options.focusNext) {
        setTimeout(() => priceInputRef.current?.select(), 30);
      }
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
      if (/^(20|21|22)\d{4}$/.test(clean)) {
        setSellingMode('weight');
      } else if (hadMatchedExisting && !userPickedSellingModeRef.current) {
        setSellingMode('unit');
      }
      setFeedbackTone('ok');
      setFeedback('باركود جديد — اكتب اسم الصنف وسعر البيع ثم اضغط Enter للإضافة السريعة');
      if (options.focusNext) {
        setTimeout(() => nameInputRef.current?.focus(), 30);
      }
    }
  };

  const handleStageItem = (e: React.FormEvent) => {
    e.preventDefault();
    // Guard against scanner double-Enter submitting immediately on the same tick as barcode lookup
    if (Date.now() - lastBarcodeLookupTsRef.current < 180) {
      return;
    }

    const cleanCode = normalizeBarcodeScanInput(barcodeInputRef.current?.value ?? barcode).trim();
    const cleanPriceStr = sanitizeDecimalInput(retailPrice);
    const cleanCostStr = sanitizeDecimalInput(costPrice);
    const cleanStockStr = sanitizeDecimalInput(stockQty);

    const priceNum = cleanPriceStr ? Number(cleanPriceStr) : NaN;
    const costNum = cleanCostStr !== '' ? Number(cleanCostStr) : undefined;
    const stockNum = cleanStockStr !== '' ? Number(cleanStockStr) : undefined;

    if (!name.trim() && !cleanCode) {
      setFeedbackTone('warn');
      setFeedback('يرجى مسح الباركود أو كتابة اسم الصنف أولاً');
      barcodeInputRef.current?.focus();
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFeedbackTone('warn');
      setFeedback('يرجى إدخال سعر بيع صحيح أكبر من صفر');
      priceInputRef.current?.focus();
      return;
    }
    if (costNum !== undefined && (!Number.isFinite(costNum) || costNum < 0)) {
      setFeedbackTone('warn');
      setFeedback('يرجى إدخال سعر تكلفة صحيح أو تركه فارغاً للحساب التلقائي (78%)');
      return;
    }
    if (matchedExisting && stockOperation === 'increment' && (stockNum === undefined || stockNum <= 0)) {
      setFeedbackTone('warn');
      setFeedback('يرجى إدخال الكمية المضافة فوق الرصيد الحالي (أكبر من صفر)');
      return;
    }

    const existingBefore = cleanCode
      ? stagedProducts.find((p) => p.barcode && isBarcodeDirectMatch(p.barcode, cleanCode)) || null
      : stagedProducts.find((p) => p.name.trim() === name.trim()) || null;

    const effectiveCost =
      costNum !== undefined
        ? costNum
        : existingBefore
          ? undefined
          : Math.round(priceNum * 0.78 * 100) / 100;

    const res = upsertRapidScannedProduct(
      {
        barcode: cleanCode,
        name: name.trim() || `صنف ${cleanCode}`,
        categoryId,
        sellingMode,
        retailPrice: priceNum,
        costPrice: effectiveCost,
        stockQty:
          stockNum !== undefined && Number.isFinite(stockNum) && stockNum >= 0
            ? stockNum
            : existingBefore
              ? undefined
              : 0,
        unitLabel,
        stockOperation: existingBefore ? stockOperation : 'set',
      },
      stagedProducts,
      categories
    );

    const nextBound = new Set(sessionBoundIds);
    if (res.product.barcode) {
      nextBound.add(res.product.id);
    }

    const savedCost = isUnitProduct(res.product)
      ? res.product.unitCost ?? res.product.costPerKg ?? 0
      : res.product.costPerKg ?? 0;

    setSessionBoundIds(nextBound);
    setStagedProducts(res.nextProducts);
    setSessionCount((c) => c + 1);
    setHasUnsavedChanges(true);
    setSessionTab2Log((prev) => {
      const prevEntry = prev.find((item) => item.productId === res.product.id);
      const rest = prev.filter((item) => item.productId !== res.product.id);
      return [
        {
          entryId: prevEntry?.entryId || `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: res.product.id,
          name: res.product.name,
          barcode: res.product.barcode || 'بدون باركود',
          retailPrice: priceNum,
          costPrice: savedCost,
          stockQty: res.product.stockKg ?? 0,
          isUpdate: prevEntry ? prevEntry.isUpdate : res.isUpdate,
          editCount: (prevEntry?.editCount || 0) + 1,
          prevSnapshot: prevEntry
            ? prevEntry.prevSnapshot
            : existingBefore
              ? structuredClone(existingBefore)
              : null,
        },
        ...rest,
      ];
    });
    setFeedbackTone('ok');
    setFeedback(
      res.isUpdate
        ? `تم تحديث «${res.product.name}» (تكلفة ${savedCost} ج.م • رصيد ${res.product.stockKg ?? 0}) — امسح الصنف التالي`
        : `تمت إضافة «${res.product.name}» (${res.product.barcode || 'بدون باركود'} • تكلفة ${savedCost} ج.م) — امسح الصنف التالي`
    );

    setBarcode('');
    lastLookedUpBarcodeRef.current = '';
    userPickedSellingModeRef.current = false;
    setName('');
    setRetailPrice('');
    setCostPrice('');
    setStockQty('24');
    setStockOperation('set');
    setMatchedExisting(null);
    setTimeout(() => barcodeInputRef.current?.focus(), 20);
  };

  const handleUndoTab2Entry = (entry: SessionTab2LogEntry) => {
    setStagedProducts((prev) => {
      if (entry.prevSnapshot) {
        return prev.map((p) => (p.id === entry.productId ? entry.prevSnapshot! : p));
      }
      return prev.filter((p) => p.id !== entry.productId);
    });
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

  const handleExportTemplateCsv = () => {
    const csv = generateCatalogProductsCsv(stagedProducts, categories);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().split('T')[0];
    const link = document.createElement('a');
    link.href = url;
    link.download = `mizan-catalog-products-${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const buf = ev.target?.result;
      let text = '';
      let usedWin1256 = false;
      if (buf instanceof ArrayBuffer) {
        const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
        if (utf8Text.includes('\uFFFD')) {
          try {
            text = new TextDecoder('windows-1256').decode(buf);
            usedWin1256 = true;
          } catch {
            text = utf8Text;
          }
        } else {
          text = utf8Text;
        }
      } else {
        text = String(buf || '');
      }

      const prevById = new Map(stagedProducts.map((p) => [p.id, p]));
      const parsed = parseCatalogProductsCsv(text, stagedProducts, categories);
      const changedTotal = parsed.createdCount + parsed.updatedCount;

      if (changedTotal === 0) {
        setFeedbackTone('warn');
        setFeedback(
          parsed.warning ||
            `لم يتم استيراد أي صنف صالح (تم تخطي ${parsed.skippedCount} سطر) — تعديلاتك السابقة ما زالت محفوظة كما هي`
        );
        return;
      }

      const nextBound = new Set(sessionBoundIds);
      const csvBatchMap = new Map<string, SessionTab2LogEntry>();
      parsed.touchedProducts.forEach((t, idx) => {
        if (t.product.barcode) nextBound.add(t.product.id);
        const unitMode = isUnitProduct(t.product);
        const rPrice = unitMode
          ? t.product.unitPrice ?? t.product.pricePerKg ?? 0
          : t.product.pricePerKg ?? 0;
        const cPrice = unitMode
          ? t.product.unitCost ?? t.product.costPerKg ?? 0
          : t.product.costPerKg ?? 0;
        const existingInBatch = csvBatchMap.get(t.product.id);
        csvBatchMap.set(t.product.id, {
          entryId: existingInBatch?.entryId || `csv-${Date.now()}-${idx}`,
          productId: t.product.id,
          name: t.product.name,
          barcode: t.product.barcode || 'بدون باركود',
          retailPrice: rPrice,
          costPrice: cPrice,
          stockQty: t.product.stockKg ?? 0,
          isUpdate: existingInBatch ? existingInBatch.isUpdate : t.isUpdate,
          editCount: (existingInBatch?.editCount || 0) + 1,
          prevSnapshot: existingInBatch
            ? existingInBatch.prevSnapshot
            : t.isUpdate && prevById.has(t.product.id)
              ? structuredClone(prevById.get(t.product.id)!)
              : null,
        });
      });

      setSessionBoundIds(nextBound);
      setStagedProducts(parsed.mergedProducts);
      setSessionCount((c) => c + changedTotal);
      // NEVER overwrite existing hasUnsavedChanges with false!
      setHasUnsavedChanges(true);
      setSessionTab2Log((prev) => {
        const merged = new Map<string, SessionTab2LogEntry>();
        prev.forEach((entry) => merged.set(entry.productId, entry));
        csvBatchMap.forEach((incoming, pid) => {
          const older = merged.get(pid);
          merged.set(pid, {
            ...incoming,
            entryId: older?.entryId || incoming.entryId,
            isUpdate: older ? older.isUpdate : incoming.isUpdate,
            editCount: (older?.editCount || 0) + incoming.editCount,
            prevSnapshot: older ? older.prevSnapshot : incoming.prevSnapshot,
          });
        });
        return Array.from(merged.values()).reverse();
      });
      setFeedbackTone('ok');
      setFeedback(
        `تم استيراد الشيت${usedWin1256 ? ' (ترميز ويندوز عربي)' : ''}: ${parsed.createdCount} صنف جديد • ${parsed.updatedCount} صنف محدّث${
          parsed.skippedCount > 0 ? ` • تم تخطي ${parsed.skippedCount} سطر فارغ/غير صالح` : ''
        } — اضغط «حفظ ونشر الباركودات فوراً» بالأسفل`
      );
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleCommitAll = async () => {
    setConfirmCloseOpen(false);
    const result = await onSaveCatalog(
      stagedProducts,
      `تم حفظ ونشر باركودات الكتالوج ومزامنة الكاشير فوراً (${stagedProducts.length} صنف)`
    );
    // Only clear staged state and close modal if save actually succeeded!
    if (result === false) {
      setFeedbackTone('warn');
      setFeedback(
        'تعذر حفظ التعديلات على الخادم (تحقق من الاتصال أو الصلاحية) — جميع الباركودات ما زالت محفوظة مؤقتاً هنا، حاول الضغط على الحفظ مجدداً'
      );
      return;
    }
    setHasUnsavedChanges(false);
    hasUnsavedChangesRef.current = false;
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تكويد باركودات المحل الحقيقية بالماسح السريع واستيراد Excel"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto font-cairo"
    >
      <div className="bg-[var(--theme-surface)] text-[var(--theme-text)] rounded-3xl border border-[var(--theme-border)] w-[95vw] lg:w-[82vw] max-w-[1360px] max-h-[90vh] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="bg-[#231710] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 text-[#D4AF37] flex items-center justify-center shrink-0">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                تكويد باركودات المحل الحقيقية بالماسح السريع & استيراد Excel
              </h3>
              <p className="text-[11px] text-white/75 mt-0.5">
                اختر الصنف وامسح الباركود المطبوع على العبوة، ثم اضغط «حفظ ونشر الباركودات» بالأسفل لتأكيد الحفظ ومزامنة الكاشير
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="bg-white/10 border border-white/15 px-3 py-1 rounded-full text-xs font-bold tabular-nums">
              مكوّد فعلياً: <strong className="text-[#D4AF37]">{codedCount}</strong> / {stagedProducts.length}
            </span>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="إغلاق نافذة التكويد السريع"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Exit Confirmation Banner */}
        {confirmCloseOpen && hasUnsavedChanges && (
          <div className="px-5 sm:px-6 py-3 bg-amber-500/15 border-b border-amber-500/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--theme-text)]">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                لديك ({sessionCount}) تعديل غير محفوظ بعد — إذا أغلقت الآن ستضيع الباركودات والأصناف التي سجلتها!
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleCommitAll}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
              >
                حفظ ونشر الآن
              </button>
              <button
                type="button"
                onClick={() => setConfirmCloseOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
              >
                العودة للمتابعة
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCloseOpen(false);
                  setHasUnsavedChanges(false);
                  hasUnsavedChangesRef.current = false;
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                تجاهل التعديلات والإغلاق
              </button>
            </div>
          </div>
        )}

        {/* Mode Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveMode('bind_existing');
                setTimeout(() => bindScanInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeMode === 'bind_existing'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-[var(--theme-surface)] text-[var(--theme-text)] border border-[var(--theme-border)] hover:opacity-90'
              }`}
            >
              1. تكويد المنتجات الموجودة بالباركود الحقيقي ({Math.max(0, stagedProducts.length - codedCount)} متبقي)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode('new_and_csv');
                setTimeout(() => barcodeInputRef.current?.focus(), 40);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeMode === 'new_and_csv'
                  ? 'bg-[#231710] text-white shadow-subtle'
                  : 'bg-[var(--theme-surface)] text-[var(--theme-text)] border border-[var(--theme-border)] hover:opacity-90'
              }`}
            >
              2. إضافة صنف جديد أو استيراد Excel / CSV
              {sessionTab2Log.length > 0 && (
                <span className="mr-1.5 bg-emerald-600 text-white px-1.5 py-0.5 rounded-full text-[10px]">
                  {sessionTab2Log.length}
                </span>
              )}
            </button>
          </div>

          {feedback && (
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                feedbackTone === 'warn'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <span>{feedback}</span>
              {sessionCount > 0 && (
                <span className="bg-emerald-700 text-white px-2 py-0.5 rounded-full text-[10px] shrink-0">
                  +{sessionCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[var(--theme-surface)]">
          {activeMode === 'bind_existing' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* RIGHT: Active Selected Product Scanner Station */}
              <div className="lg:col-span-5 bg-[var(--theme-bg)] border-2 border-[var(--theme-border)] rounded-2xl p-4 space-y-4 lg:sticky lg:top-0">
                {activeBindProduct ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      <img
                        src={getSafeImageUrl(activeBindProduct.image)}
                        alt={activeBindProduct.name}
                        className="w-24 h-24 rounded-2xl object-cover border border-[var(--theme-border)] bg-[var(--theme-surface)] shrink-0 shadow-subtle"
                      />
                      <div className="min-w-0 space-y-1 flex-1">
                        <span className="inline-block text-[10px] font-bold bg-[var(--theme-surface)] border border-[var(--theme-border)] text-[var(--theme-accent)] px-2 py-0.5 rounded-full">
                          {isUnitProduct(activeBindProduct) ? 'منتج بالقطعة / العبوة' : 'منتج بالوزن / الميزان'}
                        </span>
                        <h4 className="font-extrabold text-sm sm:text-base text-[var(--theme-text)] leading-snug">
                          {activeBindProduct.name}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--theme-text-muted)] tabular-nums">
                          <span>
                            الكود الحالي:{' '}
                            <span dir="ltr" className="font-mono text-[var(--theme-text)]">
                              {activeBindProduct.barcode || 'لا يوجد'}
                            </span>
                          </span>
                          {activeBindProduct.barcode && (
                            <button
                              type="button"
                              onClick={handleClearActiveBarcode}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 text-[10px] font-bold cursor-pointer"
                              title="مسح الباركود المسجل على هذا الصنف"
                            >
                              <Eraser className="w-3 h-3" />
                              <span>مسح الكود</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <form onSubmit={handleApplyBindBarcode} className="space-y-3">
                      <div>
                        <label className="block text-xs font-extrabold text-[var(--theme-text)] mb-1.5">
                          وجّه قارئ الباركود نحو العبوة وامسح الآن (أو اكتب الكود واضغط Enter):
                        </label>
                        <input
                          ref={bindScanInputRef}
                          type="text"
                          dir="ltr"
                          value={bindScanValue}
                          onChange={(e) => setBindScanValue(normalizeBarcodeScanInput(e.target.value))}
                          placeholder="622300..."
                          className="w-full min-h-[48px] bg-[var(--theme-input)] border-2 border-[#9A6836] focus:border-[var(--theme-accent)] rounded-xl px-4 py-2.5 text-base font-mono font-extrabold text-[var(--theme-text)] outline-none shadow-subtle"
                        />
                      </div>

                      {!isUnitProduct(activeBindProduct) && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-bold text-[var(--theme-text-muted)]">
                              رقم PLU على الميزان الإلكتروني (اختياري لأصناف الوزن):
                            </label>
                            {activeBindProduct.pluCode && (
                              <button
                                type="button"
                                onClick={handleClearActivePlu}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                              >
                                <Eraser className="w-3 h-3" />
                                <span>مسح PLU</span>
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={bindPluValue}
                            onChange={(e) => setBindPluValue(sanitizeIntegerInput(e.target.value).slice(0, 5))}
                            placeholder="مثال: 15 أو 102"
                            className="w-full min-h-[40px] bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full min-h-[44px] bg-[#9A6836] hover:bg-[#7F5429] text-white text-xs sm:text-sm font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition shadow-subtle"
                      >
                        <Check className="w-4 h-4" />
                        <span>ربط الباركود والانتقال تلقائياً للصنف التالي (Enter)</span>
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <div className="text-xs font-extrabold text-[var(--theme-text)]">
                      {bindFilter === 'uncoded' && !bindSearch
                        ? 'ممتاز! تم تكويد جميع الأصناف في المتجر بباركود فعلي'
                        : 'لا توجد أصناف محددة في هذا الفلتر حالياً'}
                    </div>
                    {bindFilter === 'uncoded' && !bindSearch && (
                      <button
                        type="button"
                        onClick={() => setBindFilter('all')}
                        className="px-3 py-1.5 rounded-lg bg-[#231710] text-white text-xs font-bold cursor-pointer"
                      >
                        عرض جميع الأصناف
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* LEFT: Full Visual Existing Products List (Filter Uncoded vs Coded) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-4 h-4 text-[var(--theme-text-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={bindSearch}
                      onChange={(e) => {
                        setPinnedBindProductId('');
                        setBindSearch(e.target.value);
                      }}
                      placeholder="ابحث باسم الصنف أو الباركود أو رقم PLU..."
                      className="w-full min-h-[38px] bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl pr-9 pl-3 py-1.5 text-xs font-bold text-[var(--theme-text)] outline-none"
                    />
                  </div>
                  <div className="flex items-center bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-xl p-0.5 gap-0.5">
                    {[
                      {
                        id: 'uncoded' as const,
                        label: `مؤقت / بدون (${Math.max(0, stagedProducts.length - codedCount)})`,
                      },
                      { id: 'all' as const, label: `الكل (${stagedProducts.length})` },
                      { id: 'coded' as const, label: `مكوّد (${codedCount})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setPinnedBindProductId('');
                          setBindFilter(f.id);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          bindFilter === f.id
                            ? 'bg-[#231710] text-white'
                            : 'text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredBindProducts.length === 0 ? (
                  <div className="bg-[var(--theme-bg)] border border-dashed border-[var(--theme-border)] rounded-2xl p-8 text-center space-y-2.5">
                    <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                    <div className="text-sm font-extrabold text-[var(--theme-text)]">
                      {bindFilter === 'uncoded' && !bindSearch
                        ? 'تم تكويد جميع أصناف المتجر بباركود فعلي بنجاح!'
                        : bindSearch
                          ? `لا توجد أصناف مطابقة لعبارة البحث «${bindSearch}»`
                          : 'لا توجد أصناف مكوّدة بعد في هذه القائمة'}
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      {bindSearch && (
                        <button
                          type="button"
                          onClick={() => setBindSearch('')}
                          className="px-3 py-1.5 rounded-lg bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
                        >
                          مسح البحث
                        </button>
                      )}
                      {bindFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setBindFilter('all')}
                          className="px-3 py-1.5 rounded-lg bg-[#231710] text-white text-xs font-bold cursor-pointer"
                        >
                          عرض الكل ({stagedProducts.length})
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[54vh] overflow-y-auto pl-1">
                    {filteredBindProducts.map((prod) => {
                      const isSelected = activeBindProduct?.id === prod.id;
                      const coded = isRealPrintedBarcode(prod.barcode, prod.id, sessionBoundIds);
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleSelectBindProduct(prod)}
                          className={`w-full text-right p-2.5 rounded-xl border flex items-center gap-3 transition cursor-pointer ${
                            isSelected
                              ? 'bg-[#231710] text-white border-[#231710] shadow-md'
                              : coded
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/15 text-[var(--theme-text)] border-emerald-500/35'
                                : 'bg-[var(--theme-surface)] hover:bg-[var(--theme-bg)] text-[var(--theme-text)] border-[var(--theme-border)]'
                          }`}
                        >
                          <img
                            src={getSafeImageUrl(prod.image)}
                            alt={prod.name}
                            className="w-14 h-14 rounded-xl object-cover shrink-0 border border-black/10 bg-[var(--theme-bg)]"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-bold text-xs leading-snug line-clamp-2">
                              {prod.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                dir="ltr"
                                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                  isSelected
                                    ? 'bg-white/15 text-[#F6E2A5]'
                                    : coded
                                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {prod.barcode || 'بدون كود'}
                              </span>
                              {prod.pluCode && (
                                <span
                                  dir="ltr"
                                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                                    isSelected
                                      ? 'bg-white/10 text-white/90'
                                      : 'bg-[var(--theme-bg)] text-[var(--theme-text-muted)] border border-[var(--theme-border)]'
                                  }`}
                                >
                                  PLU #{prod.pluCode}
                                </span>
                              )}
                              {coded ? (
                                <span
                                  className={`text-[10px] font-bold ${
                                    isSelected ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'
                                  }`}
                                >
                                  فعلي ✓
                                </span>
                              ) : (
                                <span
                                  className={`text-[10px] font-bold ${
                                    isSelected ? 'text-amber-300' : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  مؤقت
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Bulk CSV Bar */}
              <div className="bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--theme-text)]">
                  <FileSpreadsheet className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
                  <span>استيراد أو تصدير جميع أصناف المحل دفعة واحدة (Excel CSV — يدعم UTF-8 وويندوز العربي)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportTemplateCsv}
                    className="px-3 py-1.5 rounded-xl bg-[var(--theme-surface)] hover:opacity-90 border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--theme-accent)]" />
                    <span>تصدير الكتالوج (CSV)</span>
                  </button>
                  <label className="px-3 py-1.5 rounded-xl bg-[#231710] hover:bg-[#3A271C] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>استيراد ملف CSV</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleImportCsvFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Rapid Scanner Form */}
              <form
                onSubmit={handleStageItem}
                className="space-y-3 bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-2xl p-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      1. امسح الباركود هنا (Datalogic / USB Scanner)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={barcodeInputRef}
                        type="text"
                        dir="ltr"
                        value={barcode}
                        onChange={(e) => {
                          const nextVal = normalizeBarcodeScanInput(e.target.value);
                          setBarcode(nextVal);
                          if (
                            lastLookedUpBarcodeRef.current &&
                            !isBarcodeDirectMatch(lastLookedUpBarcodeRef.current, nextVal.trim())
                          ) {
                            lastLookedUpBarcodeRef.current = '';
                          }
                          // Immediately clear stale matchedExisting if user edits barcode away
                          if (
                            matchedExisting &&
                            (!nextVal.trim() ||
                              !isBarcodeDirectMatch(matchedExisting.barcode, nextVal.trim()))
                          ) {
                            setMatchedExisting(null);
                            setStockOperation('set');
                          }
                        }}
                        onBlur={(e) => {
                          const v = normalizeBarcodeScanInput(e.currentTarget.value).trim();
                          if (!v) return;
                          // Skip duplicate lookup if Enter already looked up this exact barcode
                          if (
                            lastLookedUpBarcodeRef.current &&
                            isBarcodeDirectMatch(lastLookedUpBarcodeRef.current, v)
                          ) {
                            return;
                          }
                          if (!matchedExisting || !isBarcodeDirectMatch(matchedExisting.barcode, v)) {
                            handleLookupBarcode(v, { focusNext: false });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleLookupBarcode(e.currentTarget.value, { focusNext: true });
                          }
                        }}
                        placeholder="622300..."
                        className="flex-1 bg-[var(--theme-input)] border-2 border-[#9A6836] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleLookupBarcode(barcodeInputRef.current?.value ?? barcode, { focusNext: true })}
                        className="px-3 py-2 rounded-xl bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] hover:opacity-90 cursor-pointer shrink-0"
                        title="فحص الباركود في الكتالوج"
                      >
                        فحص
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-7">
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      2. اسم الصنف التجاري
                    </label>
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مثال: نسكافيه جولد 100 جم / كيس مكرونة الملكة 400 جم..."
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-bold text-[var(--theme-text)] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      سعر البيع للجمهور
                    </label>
                    <input
                      ref={priceInputRef}
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={retailPrice}
                      onChange={(e) => setRetailPrice(sanitizeDecimalInput(e.target.value))}
                      placeholder="0.00"
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      سعر التكلفة (الجملة)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={costPrice}
                      onChange={(e) => setCostPrice(sanitizeDecimalInput(e.target.value))}
                      placeholder={autoCostPreview ? `تلقائي 78% (${autoCostPreview})` : 'تلقائي 78%'}
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                    />
                    {!costPrice.trim() && autoCostPreview !== null && !matchedExisting && (
                      <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        سيُحسب تلقائياً: {autoCostPreview} ج.م
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      {matchedExisting && stockOperation === 'increment' ? 'الكمية المضافة' : 'الرصيد الافتتاحي'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={stockQty}
                      onChange={(e) => setStockQty(sanitizeDecimalInput(e.target.value))}
                      placeholder={matchedExisting && stockOperation === 'increment' ? 'أدخل الكمية المضافة...' : '0'}
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] focus:border-[var(--theme-accent)] rounded-xl px-3 py-2 text-sm font-mono font-bold text-[var(--theme-text)] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      طريقة البيع
                    </label>
                    <select
                      value={sellingMode}
                      onChange={(e) => {
                        userPickedSellingModeRef.current = true;
                        setSellingMode(e.target.value as ProductSellingMode);
                      }}
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-2.5 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
                    >
                      <option value="unit">بالقطعة / العبوة (ماركت)</option>
                      <option value="weight">بالوزن / الكيلو</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                      القسم
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-2.5 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {formatCategoryName(c.name)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {sellingMode === 'unit' ? (
                    <div>
                      <label className="block text-xs font-bold text-[var(--theme-text)] mb-1">
                        اسم الوحدة على البون
                      </label>
                      <input
                        type="text"
                        value={unitLabel}
                        onChange={(e) => setUnitLabel(e.target.value)}
                        placeholder="قطعة / علبة / كيس / زجاجة"
                        className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-3 py-2 text-xs font-bold text-[var(--theme-text)] outline-none"
                      />
                    </div>
                  ) : (
                    <div className="text-[11px] text-[var(--theme-text-muted)] bg-[var(--theme-surface)] px-3 py-2 rounded-xl border border-[var(--theme-border)]">
                      يتم توليد أوزان (ثمن / ربع / نصف / كيلو) تلقائياً
                    </div>
                  )}

                  <button
                    type="submit"
                    className="min-h-[40px] w-full bg-[#9A6836] hover:bg-[#7F5429] text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{matchedExisting ? 'تحديث الصنف ومسح التالي (Enter)' : 'إضافة الصنف ومسح التالي (Enter)'}</span>
                  </button>
                </div>

                {matchedExisting && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--theme-border)] text-xs">
                    <span className="font-bold text-[var(--theme-text-muted)]">معاملة الرصيد للصنف المسجل مسبقاً:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[var(--theme-text)]">
                      <input
                        type="radio"
                        checked={stockOperation === 'set'}
                        onChange={() => {
                          setStockOperation('set');
                          setStockQty(String(matchedExisting.stockKg ?? 0));
                        }}
                      />
                      <span>تعيين الرصيد الفعلي مباشرة</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-[var(--theme-text)]">
                      <input
                        type="radio"
                        checked={stockOperation === 'increment'}
                        onChange={() => {
                          setStockOperation('increment');
                          // Clear input instead of leaving full current stock so stock never doubles accidentally!
                          setStockQty('');
                        }}
                      />
                      <span>إضافة الكمية فوق الرصيد الحالي ({matchedExisting.stockKg ?? 0})</span>
                    </label>
                  </div>
                )}
              </form>

              {/* Session Staged Additions / Updates Preview Table with Per-Row Undo */}
              {sessionTab2Log.length > 0 && (
                <div className="bg-[var(--theme-bg)] border border-[var(--theme-border)] rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[var(--theme-border)] flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[var(--theme-text)]">
                      سجل الأصناف المضافة والمحدّثة في هذه الجلسة ({sessionTab2Log.length}) — قيد الحفظ
                    </span>
                    <span className="text-[11px] font-bold text-[var(--theme-text-muted)]">
                      راجع الأسعار والتكلفة قبل الضغط على «حفظ ونشر»
                    </span>
                  </div>
                  <div className="max-h-[200px] overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-[var(--theme-surface)] text-[var(--theme-text-muted)] border-b border-[var(--theme-border)] sticky top-0">
                        <tr>
                          <th className="px-3 py-2 font-bold">الصنف</th>
                          <th className="px-3 py-2 font-bold">الباركود</th>
                          <th className="px-3 py-2 font-bold">سعر البيع</th>
                          <th className="px-3 py-2 font-bold">التكلفة</th>
                          <th className="px-3 py-2 font-bold">الرصيد</th>
                          <th className="px-3 py-2 font-bold">الحالة</th>
                          <th className="px-3 py-2 font-bold">تراجع</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--theme-border)]">
                        {sessionTab2Log.map((entry) => (
                          <tr key={entry.entryId} className="hover:bg-[var(--theme-surface)]/70">
                            <td className="px-3 py-2 font-bold text-[var(--theme-text)]">{entry.name}</td>
                            <td className="px-3 py-2 font-mono text-[11px] text-[var(--theme-text-muted)]" dir="ltr">
                              {entry.barcode}
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-[var(--theme-text)]">
                              {entry.retailPrice} ج.م
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              {entry.costPrice} ج.م
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-[var(--theme-text)]">
                              {entry.stockQty}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  entry.isUpdate
                                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {entry.isUpdate ? 'تحديث' : 'جديد'}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <button
                                type="button"
                                onClick={() => handleUndoTab2Entry(entry)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 text-[10px] font-bold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>تراجع</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Commit Bar */}
        <div className="px-5 sm:px-6 py-3.5 bg-[var(--theme-bg)] border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-bold text-[var(--theme-text-muted)]">
            إجمالي الأصناف: <span className="text-[var(--theme-text)] font-mono">{stagedProducts.length}</span> • مكوّد بباركود فعلي:{' '}
            <span className="text-emerald-700 dark:text-emerald-400 font-mono">{codedCount}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRequestClose}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--theme-surface)] border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-text)] cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={saving || !hasUnsavedChanges}
              onClick={handleCommitAll}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-subtle"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {saving
                  ? 'جاري الحفظ والمزامنة...'
                  : hasUnsavedChanges
                    ? `حفظ ونشر الباركودات فوراً (${sessionCount} تعديل)`
                    : 'حفظ ونشر الباركودات فوراً'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
