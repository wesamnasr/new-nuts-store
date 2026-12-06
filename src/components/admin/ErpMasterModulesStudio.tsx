'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Coffee,
  Layers,
  Lock,
  Plus,
  Trash2,
  Utensils,
} from 'lucide-react';
import type {
  DiningHall,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  ProductBomRecipe,
  Warehouse,
  WarehouseTransfer,
} from '@/types/store';
import { isUnitProduct } from '@/lib/pricing';
import {
  fetchErpModulesSnapshot,
  getErpAuthHeaders,
  saveErpCollection,
  type ErpModulesSnapshot,
} from '@/features/hr-delivery/erp-collections.api';
import BomRecipesSection from '@/features/operations/BomRecipesSection';
import PrepModifiersSection from '@/features/operations/PrepModifiersSection';

interface ErpMasterModulesStudioProps {
  products: Product[];
  currency: string;
  canMutate: boolean;
  enableHallsAndTables: boolean;
  enableBlindShiftClose: boolean;
  onRefreshStore: () => void;
  showToast: (title: string, subtitle?: string) => void;
}

type ErpSection = 'warehouses' | 'bom' | 'modifiers' | 'halls_controls';

export default function ErpMasterModulesStudio({
  products,
  currency,
  canMutate,
  enableHallsAndTables,
  enableBlindShiftClose,
  onRefreshStore,
  showToast,
}: ErpMasterModulesStudioProps) {
  const [section, setSection] = useState<ErpSection>('warehouses');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [transfers, setTransfers] = useState<WarehouseTransfer[]>([]);
  const [bomRecipes, setBomRecipes] = useState<ProductBomRecipe[]>([]);
  const [prepMethods, setPrepMethods] = useState<PrepMethodOption[]>([]);
  const [productAddons, setProductAddons] = useState<ProductAddonOption[]>([]);
  const [diningHalls, setDiningHalls] = useState<DiningHall[]>([]);

  const [hallsFlag, setHallsFlag] = useState(enableHallsAndTables);
  const [blindFlag, setBlindFlag] = useState(enableBlindShiftClose);

  // Warehouse forms
  const [newWhName, setNewWhName] = useState('');
  const [newWhAddr, setNewWhAddr] = useState('');
  const [trfFrom, setTrfFrom] = useState('');
  const [trfTo, setTrfTo] = useState('');
  const [trfProd, setTrfProd] = useState('');
  const [trfQty, setTrfQty] = useState('2');
  const [trfNotes, setTrfNotes] = useState('');

  // Halls forms
  const [hallName, setHallName] = useState('');
  const [tableName, setTableName] = useState('');
  const [selectedHallId, setSelectedHallId] = useState('');

  const fetchModules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchErpModulesSnapshot();
      if (res.ok && res.data) {
        setWarehouses(res.data.warehouses);
        setTransfers(res.data.warehouseTransfers);
        setBomRecipes(res.data.bomRecipes);
        setPrepMethods(res.data.prepMethods);
        setProductAddons(res.data.productAddons);
        setDiningHalls(res.data.diningHalls);
        if (res.data.warehouses.length >= 2) {
          setTrfFrom((prev) => prev || res.data!.warehouses[1].id);
          setTrfTo((prev) => prev || res.data!.warehouses[0].id);
        }
        if (res.data.diningHalls.length > 0) {
          setSelectedHallId((prev) => prev || res.data!.diningHalls[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  useEffect(() => {
    setHallsFlag(enableHallsAndTables);
    setBlindFlag(enableBlindShiftClose);
  }, [enableHallsAndTables, enableBlindShiftClose]);

  const saveCollection = async <T,>(
    collection: keyof ErpModulesSnapshot,
    items: T[],
    successMsg: string
  ): Promise<boolean> => {
    if (!canMutate || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await saveErpCollection(collection, items);
      if (!result.ok) {
        showToast('تعذر الحفظ', result.error || 'error');
        return false;
      }
      showToast(successMsg);
      await fetchModules();
      onRefreshStore();
      return true;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleTransferStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMutate || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/erp-modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getErpAuthHeaders() },
        body: JSON.stringify({
          action: 'transfer_stock',
          fromWarehouseId: trfFrom,
          toWarehouseId: trfTo,
          productId: trfProd,
          quantityKg: Number(trfQty),
          notes: trfNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر التحويل');
      showToast(`تم التحويل المخزني #${json.transfer.transferNumber} بنجاح`);
      setTrfNotes('');
      await fetchModules();
      onRefreshStore();
    } catch (e: unknown) {
      showToast('خطأ في التحويل المخزني', e instanceof Error ? e.message : 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSaveFlags = async () => {
    if (!canMutate || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/erp-modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getErpAuthHeaders() },
        body: JSON.stringify({
          action: 'toggle_feature_flags',
          enableHallsAndTables: hallsFlag,
          enableBlindShiftClose: blindFlag,
        }),
      });
      if (res.ok) {
        showToast('تم حفظ إعدادات التشغيل والرقابة بنجاح');
        onRefreshStore();
      } else {
        showToast('تعذر حفظ إعدادات التشغيل', 'error');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const tabs: Array<{ id: ErpSection; label: string; icon: React.ReactNode }> = [
    { id: 'warehouses', label: 'المخازن والتحويل المخزني', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'bom', label: 'وصفات ومكونات الأصناف', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'modifiers', label: 'طرق التجهيز والإضافات', icon: <Coffee className="w-3.5 h-3.5" /> },
    { id: 'halls_controls', label: 'الصالات والطاولات والتقفيل الأعمى', icon: <Utensils className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 bg-[#FAF6F0] p-1.5 rounded-xl border border-[#E8E0D5]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              section === t.id ? 'bg-[#231710] text-white' : 'text-[#6B5644] hover:text-[#231710]'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs font-bold text-[#6B5644]">جاري تحميل بيانات الوحدات...</div>
      ) : (
        <>
          {/* 1. Multi-Warehouses & Stock Transfers */}
          {section === 'warehouses' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
                  <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#9A6836]" /> تكويد المخازن والفروع ({warehouses.length})
                  </h3>
                  {canMutate && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newWhName.trim()) return;
                        const next: Warehouse[] = [
                          ...warehouses,
                          {
                            id: `wh-${Date.now()}`,
                            code: `WH-${warehouses.length + 1}`,
                            name: newWhName.trim(),
                            address: newWhAddr.trim(),
                            active: true,
                          },
                        ];
                        const ok = await saveCollection('warehouses', next, 'تم إضافة المخزن بنجاح');
                        if (ok) {
                          setNewWhName('');
                          setNewWhAddr('');
                        }
                      }}
                      className="flex flex-wrap gap-2"
                    >
                      <input
                        value={newWhName}
                        onChange={(e) => setNewWhName(e.target.value)}
                        placeholder="اسم المخزن (مثلاً: مخزن التوريد الخلفي)"
                        className="flex-1 min-w-[160px] bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
                      />
                      <input
                        value={newWhAddr}
                        onChange={(e) => setNewWhAddr(e.target.value)}
                        placeholder="الموقع / العنوان"
                        className="w-36 bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs"
                      />
                      <button
                        disabled={saving}
                        type="submit"
                        className="bg-[#231710] text-white px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> إضافة
                      </button>
                    </form>
                  )}
                  <div className="space-y-1.5">
                    {warehouses.map((w) => (
                      <div key={w.id} className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-[#E8E0D5] text-xs">
                        <div>
                          <span className="font-bold text-[#231710]">{w.name}</span>
                          <span className="mr-2 font-mono text-[10px] text-[#6B5644]">{w.code}</span>
                          {w.isPosBranch && (
                            <span className="mr-2 bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full text-[10px] font-bold">
                              نقطة البيع
                            </span>
                          )}
                        </div>
                        {canMutate && warehouses.length > 1 && !w.isPosBranch && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              saveCollection(
                                'warehouses',
                                warehouses.filter((x) => x.id !== w.id),
                                'تم حذف المخزن'
                              )
                            }
                            className="text-red-600 p-1 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleTransferStock} className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
                  <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
                    <ArrowLeftRight className="w-4 h-4 text-[#9A6836]" /> تنفيذ تحويل مخزني بين المخازن
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={trfFrom} onChange={(e) => setTrfFrom(e.target.value)} className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold">
                      <option value="">من مخزن...</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                    <select value={trfTo} onChange={(e) => setTrfTo(e.target.value)} className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-2 text-xs font-bold">
                      <option value="">إلى مخزن...</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  </div>
                  <select required value={trfProd} onChange={(e) => setTrfProd(e.target.value)} className="w-full bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold">
                    <option value="">اختر الصنف للتحويل...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (إجمالي الرصيد: {p.stockKg ?? 0} {isUnitProduct(p) ? p.unitLabel || 'قطعة' : 'كجم'})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      type="number"
                      step="0.05"
                      min="0.05"
                      value={trfQty}
                      onChange={(e) => setTrfQty(e.target.value)}
                      placeholder="الكمية (كجم أو قطعة)"
                      className="bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs font-bold"
                    />
                    <input
                      value={trfNotes}
                      onChange={(e) => setTrfNotes(e.target.value)}
                      placeholder="ملاحظة (تغذية بار العرض...)"
                      className="bg-white border border-[#E8E0D5] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  {canMutate && (
                    <button
                      disabled={saving}
                      type="submit"
                      className="w-full bg-[#231710] hover:bg-[#3A271C] text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      اعتماد التحويل المخزني فوراً
                    </button>
                  )}
                </form>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
                <table className="w-full text-right text-xs">
                  <thead className="bg-[#FAF6F0] border-b border-[#E8E0D5] font-bold">
                    <tr>
                      <th className="p-2.5">رقم التحويل</th>
                      <th className="p-2.5">الصنف</th>
                      <th className="p-2.5">من مخزن</th>
                      <th className="p-2.5">إلى مخزن</th>
                      <th className="p-2.5">الكمية</th>
                      <th className="p-2.5">بواسطة / التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2ECE2]">
                    {transfers.length === 0 ? (
                      <tr><td colSpan={6} className="p-6 text-center text-[#6B5644]">لا توجد حركات تحويل مخزني مسجلة بعد</td></tr>
                    ) : (
                      transfers.map((tr) => (
                        <tr key={tr.id}>
                          <td className="p-2.5 font-mono font-bold">{tr.transferNumber}</td>
                          <td className="p-2.5 font-bold">{tr.productName}</td>
                          <td className="p-2.5">{tr.fromWarehouseName}</td>
                          <td className="p-2.5 font-bold text-emerald-700">{tr.toWarehouseName}</td>
                          <td className="p-2.5 font-bold">{tr.quantityKg} {tr.unitLabel || 'كجم'}</td>
                          <td className="p-2.5 text-[#6B5644]">{tr.transferredBy} • {new Date(tr.createdAt).toLocaleString('ar-EG')}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. BOM Recipes */}
          {section === 'bom' && (
            <BomRecipesSection
              products={products}
              bomRecipes={bomRecipes}
              canMutate={canMutate}
              saving={saving}
              onSaveBomRecipes={(next, msg) => saveCollection('bomRecipes', next, msg)}
            />
          )}

          {/* 3. Prep Methods & Paid Add-ons */}
          {section === 'modifiers' && (
            <PrepModifiersSection
              prepMethods={prepMethods}
              productAddons={productAddons}
              currency={currency}
              canMutate={canMutate}
              saving={saving}
              onSavePrepMethods={(next, msg) => saveCollection('prepMethods', next, msg)}
              onSaveProductAddons={(next, msg) => saveCollection('productAddons', next, msg)}
              showToast={showToast}
            />
          )}

          {/* 4. Optional Halls/Tables & Blind Shift Close Control */}
          {section === 'halls_controls' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex items-start gap-3 bg-[#FAF6F0] p-4 rounded-2xl border border-[#E8E0D5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blindFlag}
                    disabled={!canMutate || saving}
                    onChange={(e) => setBlindFlag(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#231710]"
                  />
                  <div>
                    <div className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-[#B83B2B]" /> تفعيل التقفيل الأعمى الإجباري للشيفت (Blind Close)
                    </div>
                    <p className="text-xs text-[#6B5644] mt-1">
                      عند تفعيله، يختفي رصيد النقدية المتوقع في الدرج عن الكاشير تماماً أثناء تقفيل الوردية حتى يقوم بعدّ الدرج الفعلي وإدخاله أولاً، ثم يظهر الفارق للمدير والمحاسب فقط.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 bg-[#FAF6F0] p-4 rounded-2xl border border-[#E8E0D5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hallsFlag}
                    disabled={!canMutate || saving}
                    onChange={(e) => setHallsFlag(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#231710]"
                  />
                  <div>
                    <div className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
                      <Utensils className="w-4 h-4 text-[#9A6836]" /> تفعيل نظام الصالات والطاولات على الكاشير
                    </div>
                    <p className="text-xs text-[#6B5644] mt-1">
                      مخفي افتراضياً للمحامص العادية للحفاظ على سرعة الواجهة — فعّله لأي محمصة بها كافيه أو عند بيع النظام لمطعم أو كافيه.
                    </p>
                  </div>
                </label>
              </div>

              {canMutate && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveFlags}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#231710] hover:bg-[#3A271C] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
                    <span>{saving ? 'جاري الحفظ...' : 'حفظ إعدادات التشغيل والرقابة'}</span>
                  </button>
                </div>
              )}

              {hallsFlag && (
                <div className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
                  <h3 className="font-cairo font-bold text-sm flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-700" /> تكويد الصالات والطاولات</h3>
                  {canMutate && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!hallName.trim()) return;
                          const ok = await saveCollection(
                            'diningHalls',
                            [...diningHalls, { id: `hall-${Date.now()}`, name: hallName.trim(), tables: [], active: true }],
                            'تمت إضافة الصالة'
                          );
                          if (ok) setHallName('');
                        }}
                        className="flex gap-2"
                      >
                        <input required value={hallName} onChange={(e) => setHallName(e.target.value)} placeholder="اسم صالة جديدة (الصالة الداخلية...)" className="flex-1 bg-white border rounded-xl px-3 py-2 text-xs font-bold" />
                        <button type="submit" disabled={saving} className="bg-[#231710] text-white px-3.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50">إضافة صالة</button>
                      </form>

                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!tableName.trim() || !selectedHallId) return;
                          const next = diningHalls.map((h) =>
                            h.id === selectedHallId
                              ? { ...h, tables: [...h.tables, { id: `tbl-${Date.now()}`, name: tableName.trim(), capacity: 4, active: true }] }
                              : h
                          );
                          const ok = await saveCollection('diningHalls', next, 'تمت إضافة الطاولة');
                          if (ok) setTableName('');
                        }}
                        className="flex gap-2"
                      >
                        <select value={selectedHallId} onChange={(e) => setSelectedHallId(e.target.value)} className="bg-white border rounded-xl px-2 py-2 text-xs font-bold">
                          {diningHalls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                        </select>
                        <input required value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="اسم الطاولة (T1...)" className="flex-1 bg-white border rounded-xl px-3 py-2 text-xs font-bold" />
                        <button type="submit" disabled={saving} className="bg-[#9A6836] text-white px-3.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50">إضافة طاولة</button>
                      </form>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {diningHalls.map((h) => (
                      <div key={h.id} className="bg-white rounded-xl p-3 border border-[#E8E0D5]">
                        <div className="font-bold text-xs text-[#231710] mb-2">{h.name} ({h.tables.length} طاولة)</div>
                        <div className="flex flex-wrap gap-1.5">
                          {h.tables.map((t) => (
                            <span key={t.id} className="bg-[#FAF6F0] border border-[#E8E0D5] px-2.5 py-1 rounded-lg text-[11px] font-bold">
                              {t.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
