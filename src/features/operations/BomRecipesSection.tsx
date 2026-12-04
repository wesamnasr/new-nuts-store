'use client';

import React, { useMemo, useState } from 'react';
import { HelpCircle, Layers, Plus, Search, Trash2, X } from 'lucide-react';
import { isUnitProduct, productMatchesBarcodeQuery } from '@/lib/pricing';
import type { Product, ProductBomRecipe } from '@/types/store';

interface BomRecipesSectionProps {
  products: Product[];
  bomRecipes: ProductBomRecipe[];
  canMutate: boolean;
  saving: boolean;
  onSaveBomRecipes: (next: ProductBomRecipe[], successMsg: string) => Promise<boolean>;
}

function filterProductsByQuery(products: Product[], query: string): Product[] {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      (p.subCategory || '').toLowerCase().includes(q) ||
      productMatchesBarcodeQuery(p, q)
  );
}

export default function BomRecipesSection({
  products,
  bomRecipes,
  canMutate,
  saving,
  onSaveBomRecipes,
}: BomRecipesSectionProps) {
  const [bomParent, setBomParent] = useState('');
  const [bomRaw, setBomRaw] = useState('');
  const [bomGrams, setBomGrams] = useState('12');

  const [parentSearch, setParentSearch] = useState('');
  const [rawSearch, setRawSearch] = useState('');
  const [recipeSearch, setRecipeSearch] = useState('');

  const selectedParent = useMemo(
    () => products.find((p) => p.id === bomParent) || null,
    [products, bomParent]
  );
  const selectedRaw = useMemo(
    () => products.find((p) => p.id === bomRaw) || null,
    [products, bomRaw]
  );

  const filteredParents = useMemo(() => {
    const matches = filterProductsByQuery(products, parentSearch);
    if (selectedParent && !matches.some((p) => p.id === selectedParent.id)) {
      return [selectedParent, ...matches];
    }
    return matches;
  }, [products, parentSearch, selectedParent]);

  const filteredRaws = useMemo(() => {
    const matches = filterProductsByQuery(products, rawSearch).filter((p) => p.id !== bomParent);
    if (selectedRaw && selectedRaw.id !== bomParent && !matches.some((p) => p.id === selectedRaw.id)) {
      return [selectedRaw, ...matches];
    }
    return matches;
  }, [products, rawSearch, bomParent, selectedRaw]);

  const filteredRecipes = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    if (!q) return bomRecipes;
    return bomRecipes.filter(
      (rec) =>
        rec.parentProductName.toLowerCase().includes(q) ||
        rec.ingredients.some((ing) => ing.rawProductName.toLowerCase().includes(q))
    );
  }, [bomRecipes, recipeSearch]);

  const isSelfLinked = Boolean(bomParent && bomRaw && bomParent === bomRaw);
  const parsedQty = Number(bomGrams);
  const isQtyValid = Number.isFinite(parsedQty) && parsedQty > 0;
  const rawUnitLabel = selectedRaw
    ? isUnitProduct(selectedRaw)
      ? selectedRaw.unitLabel || 'وحدة'
      : 'جرام'
    : 'جرام / وحدة';

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParent || !selectedRaw || isSelfLinked || !isQtyValid) return;

    const existing = bomRecipes.find((r) => r.parentProductId === selectedParent.id);
    const newIng = {
      rawProductId: selectedRaw.id,
      rawProductName: selectedRaw.name,
      deductGramsOrUnits: parsedQty,
      isUnitRaw: isUnitProduct(selectedRaw),
    };

    const next: ProductBomRecipe[] = existing
      ? bomRecipes.map((r) =>
          r.parentProductId === selectedParent.id
            ? {
                ...r,
                ingredients: [
                  ...r.ingredients.filter((i) => i.rawProductId !== selectedRaw.id),
                  newIng,
                ],
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      : [
          {
            id: `bom-${Date.now()}`,
            parentProductId: selectedParent.id,
            parentProductName: selectedParent.name,
            ingredients: [newIng],
            updatedAt: new Date().toISOString(),
          },
          ...bomRecipes,
        ];

    const ok = await onSaveBomRecipes(
      next,
      'تم حفظ مكون الصنف وتفعيل الخصم التلقائي من المخزون عند البيع'
    );
    if (ok) {
      setBomRaw('');
      setRawSearch('');
    }
  };

  const handleRemoveIngredient = async (recipeId: string, rawProductId: string) => {
    const next = bomRecipes
      .map((rec) =>
        rec.id === recipeId
          ? {
              ...rec,
              ingredients: rec.ingredients.filter((i) => i.rawProductId !== rawProductId),
              updatedAt: new Date().toISOString(),
            }
          : rec
      )
      .filter((rec) => rec.ingredients.length > 0);

    await onSaveBomRecipes(next, 'تم حذف المكون من الوصفة');
  };

  return (
    <div className="space-y-4">
      {/* Clear 3-Step Guide */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center gap-2 font-cairo font-bold text-sm text-[#231710]">
          <HelpCircle className="w-4 h-4 text-[#9A6836] shrink-0" />
          <span>كيف تعمل مكونات الأصناف (الخصم التلقائي عند البيع)؟</span>
        </div>
        <p className="text-xs text-[#5C493C] leading-relaxed">
          هذه الأداة تربط الصنف الذي يشتريه العميل بالمواد الخام أو العبوات التي تُستهلك عند تجهيزه، فيقوم النظام بخصمها تلقائياً من المخزون مع كل فاتورة بيع.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
          <div className="bg-white/90 border border-amber-200/80 rounded-xl p-2.5">
            <span className="font-bold text-[#231710] block">١. الصنف المباع للعميل</span>
            <span className="text-[#6B5644]">مثل: فنجان قهوة تركي، كوب إسبريسو، أو بوكس هدايا جاهز.</span>
          </div>
          <div className="bg-white/90 border border-amber-200/80 rounded-xl p-2.5">
            <span className="font-bold text-[#231710] block">٢. المكون الخام المخصوم</span>
            <span className="text-[#6B5644]">مثل: بن تركي سادة، حبهان، أو كوب ورقي / كيس تغليف.</span>
          </div>
          <div className="bg-white/90 border border-amber-200/80 rounded-xl p-2.5">
            <span className="font-bold text-[#231710] block">٣. الكمية لكل وحدة مباعة</span>
            <span className="text-[#6B5644]">اكتب الجرامات لأصناف الوزن (مثلاً 12 جم) أو العدد للعبوات (مثلاً 1 كوب) ويمكن إضافة أكثر من مكون لنفس الصنف.</span>
          </div>
        </div>
      </div>

      {/* Link Ingredient Form with Searchable Pickers */}
      {canMutate && (
        <form
          onSubmit={handleAddIngredient}
          className="bg-[#FAF6F0] rounded-2xl p-4 border border-[#E8E0D5] space-y-3"
        >
          <h3 className="font-cairo font-bold text-sm text-[#231710] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#9A6836]" /> ربط مكون خام بصنف
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Step 1: Parent Product Search + Select */}
            <div className="bg-white rounded-xl p-3 border border-[#E8E0D5] space-y-2">
              <label className="text-[11px] font-bold text-[#231710] block">
                ١. اختر الصنف المباع (مشروب / بوكس / منتج نهائي) *
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={parentSearch}
                  onChange={(e) => setParentSearch(e.target.value)}
                  placeholder="ابحث باسم الصنف المباع أو الباركود..."
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-[#231710]"
                />
              </div>
              <select
                required
                value={bomParent}
                onChange={(e) => setBomParent(e.target.value)}
                className="w-full bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-2 text-xs font-bold"
              >
                <option value="">
                  — اختر الصنف المباع ({filteredParents.length} نتيجة) —
                </option>
                {filteredParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({isUnitProduct(p) ? p.unitLabel || 'قطعة' : 'بالوزن'})
                  </option>
                ))}
              </select>
            </div>

            {/* Step 2: Raw Ingredient Search + Select */}
            <div className="bg-white rounded-xl p-3 border border-[#E8E0D5] space-y-2">
              <label className="text-[11px] font-bold text-[#231710] block">
                ٢. اختر المكون الخام أو العبوة التي ستُخصم من المخزون *
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={rawSearch}
                  onChange={(e) => setRawSearch(e.target.value)}
                  placeholder="ابحث باسم الخام أو التغليف أو الباركود..."
                  className="w-full bg-[#FAF6F0] border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-[#231710]"
                />
              </div>
              <select
                required
                value={bomRaw}
                onChange={(e) => setBomRaw(e.target.value)}
                className="w-full bg-white border border-[#E8E0D5] rounded-lg px-2.5 py-2 text-xs font-bold"
              >
                <option value="">
                  — اختر المكون الخام ({filteredRaws.length} نتيجة) —
                </option>
                {filteredRaws.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — الرصيد: {p.stockKg ?? 0} {isUnitProduct(p) ? p.unitLabel || 'وحدة' : 'كجم'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 3: Quantity + Submit */}
          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="sm:w-64">
              <label className="text-[11px] font-bold text-[#231710] block mb-1">
                ٣. الكمية المخصومة لكل وحدة مباعة ({rawUnitLabel}) *
              </label>
              <input
                required
                type="number"
                min="0.1"
                step="any"
                value={bomGrams}
                onChange={(e) => setBomGrams(e.target.value)}
                placeholder={`مثال: ${selectedRaw && isUnitProduct(selectedRaw) ? '1' : '12'}`}
                className="w-full bg-white border border-[#9A6836] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
              />
            </div>

            <button
              disabled={saving || !selectedParent || !selectedRaw || isSelfLinked || !isQtyValid}
              type="submit"
              className="min-h-[40px] bg-[#231710] hover:bg-[#3A271C] disabled:opacity-45 disabled:cursor-not-allowed text-white px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري الحفظ...' : 'ربط المكون بالخصم التلقائي'}</span>
            </button>
          </div>

          {isSelfLinked && (
            <p className="text-[11px] font-bold text-red-700">
              لا يمكن ربط الصنف بنفسه كمكون خام — اختر مكوناً خاماً مختلفاً.
            </p>
          )}

          {selectedParent && selectedRaw && !isSelfLinked && isQtyValid && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-xs text-emerald-900 font-bold">
              معاينة الربط: عند بيع وحدة من «{selectedParent.name}» ← سيخصم النظام تلقائياً{' '}
              <span className="underline">{parsedQty} {rawUnitLabel}</span> من «{selectedRaw.name}».
            </div>
          )}
        </form>
      )}

      {/* Search Bar for Saved BOM Recipes */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF6F0] px-3.5 py-2.5 rounded-xl border border-[#E8E0D5]">
        <span className="text-xs font-bold text-[#231710]">
          الوصفات المرتبطة حالياً ({filteredRecipes.length} من {bomRecipes.length})
        </span>
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#6B5644] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={recipeSearch}
            onChange={(e) => setRecipeSearch(e.target.value)}
            placeholder="بحث في الوصفات باسم الصنف أو المكون..."
            className="w-full min-h-[36px] bg-white border border-[#E8E0D5] rounded-lg pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-[#231710]"
          />
        </div>
      </div>

      {/* Saved Recipes List */}
      <div className="space-y-2">
        {filteredRecipes.length === 0 ? (
          <div className="p-8 text-center bg-[#FAF6F0] rounded-xl text-xs text-[#6B5644]">
            {bomRecipes.length === 0
              ? 'لا توجد مكونات مرتبطة بعد — جرّب ربط «فنجان قهوة تركي» بـ 12 جرام من «بن تركي سادة» ليتم خصمها تلقائياً مع كل فاتورة.'
              : 'لا توجد نتائج مطابقة لبحثك في الوصفات المسجلة.'}
          </div>
        ) : (
          filteredRecipes.map((rec) => (
            <div
              key={rec.id}
              className="bg-white border border-[#E8E0D5] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-sm text-[#231710]">{rec.parentProductName}</div>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {rec.ingredients.map((ing) => (
                    <span
                      key={ing.rawProductId}
                      className="inline-flex items-center gap-1.5 bg-[#FAF6F0] border border-[#E8E0D5] px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#231710]"
                    >
                      <span>
                        {ing.rawProductName}: {ing.deductGramsOrUnits}{' '}
                        {ing.isUnitRaw ? 'وحدة' : 'جم'}
                      </span>
                      {canMutate && (
                        <button
                          type="button"
                          disabled={saving}
                          title="حذف هذا المكون فقط"
                          onClick={() => handleRemoveIngredient(rec.id, ing.rawProductId)}
                          className="text-red-600 hover:bg-red-100 rounded p-0.5 cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
              {canMutate && (
                <button
                  type="button"
                  disabled={saving}
                  title="حذف الوصفة بالكامل"
                  onClick={() =>
                    onSaveBomRecipes(
                      bomRecipes.filter((x) => x.id !== rec.id),
                      'تم حذف الوصفة بالكامل'
                    )
                  }
                  className="text-red-600 p-1.5 hover:bg-red-50 rounded-lg cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
