'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Edit3, Filter, Search, Trash2, Upload } from 'lucide-react';
import type { AdminRole, Category, Product } from '@/types/store';
import { formatCategoryName, getSafeImageUrl } from '@/lib/defaults';
import { matchesArabicQuery } from '@/lib/arabic-search';
import { preventEnterFormSubmit } from '@/lib/form-guards';
import {
  LOCAL_PRODUCT_IMAGES,
  readAndCompressImageFile,
} from '@/features/admin/admin.constants';

interface AdminCategoriesTabProps {
  categories: Category[];
  products: Product[];
  isFullAdmin: boolean;
  currentRole: AdminRole;
  saving: boolean;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  onOpenCategoryProducts: (categoryId: string) => void;
}

export default function AdminCategoriesTab({
  categories,
  products,
  isFullAdmin,
  saving,
  updateStorePayload,
  onOpenCategoryProducts,
}: AdminCategoriesTabProps) {
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryCountFilter, setCategoryCountFilter] = useState<
    'all' | 'with_products' | 'empty'
  >('all');
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catIcon] = useState('Nut');
  const [catImage, setCatImage] = useState('/images/products/royal-mix.jpg');

  const filteredCategories = useMemo(() => {
    return categories.filter((c) => {
      const prodCount = products.filter((p) => p.categoryId === c.id).length;
      if (categoryCountFilter === 'with_products' && prodCount === 0) return false;
      if (categoryCountFilter === 'empty' && prodCount > 0) return false;
      if (categorySearch.trim()) {
        return matchesArabicQuery(categorySearch, c.name, c.description, c.slug);
      }
      return true;
    });
  }, [categories, products, categoryCountFilter, categorySearch]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCategory) {
      const updated = categories.map((c) =>
        c.id === editingCategory.id ? editingCategory : c
      );
      await updateStorePayload({ categories: updated }, 'تم تحديث بيانات القسم');
      setEditingCategory(null);
      return;
    }

    if (!catName.trim()) return;
    const newCat: Category = {
      id: `cat-${Date.now()}`,
      name: catName.trim(),
      slug: catSlug.trim() || `cat-${Date.now()}`,
      description: catDesc.trim() || 'تشكيلة طازجة فاخرة',
      icon: catIcon || 'Nut',
      image: catImage,
    };
    await updateStorePayload(
      { categories: [...categories, newCat] },
      `تمت إضافة قسم "${newCat.name}"`
    );
    setCatName('');
    setCatSlug('');
    setCatDesc('');
  };

  const handleConfirmDeleteCategory = async (catId: string) => {
    const updated = categories.filter((c) => c.id !== catId);
    await updateStorePayload({ categories: updated }, 'تم حذف القسم');
    setPendingDeleteCategory(null);
    if (editingCategory?.id === catId) {
      setEditingCategory(null);
    }
  };

  return (
    <div className={`grid grid-cols-1 ${isFullAdmin ? 'lg:grid-cols-3' : ''} gap-4`}>
      {isFullAdmin && (
        <form
          onSubmit={handleSaveCategory}
          onKeyDown={preventEnterFormSubmit}
          className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E8E0D5] space-y-3 h-fit"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-[#231710]">
              {editingCategory ? `تعديل قسم: ${formatCategoryName(editingCategory.name)}` : 'إضافة قسم جديد'}
            </h3>
            {editingCategory && (
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="text-xs text-red-600 font-bold"
              >
                إلغاء
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 text-[#231710]">اسم القسم *</label>
            <input
              type="text"
              required
              value={editingCategory ? editingCategory.name : catName}
              onChange={(e) =>
                editingCategory
                  ? setEditingCategory({ ...editingCategory, name: e.target.value })
                  : setCatName(e.target.value)
              }
              placeholder="مثال: زبدة المكسرات الطبيعية"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1 text-[#231710]">وصف القسم</label>
            <textarea
              rows={2}
              value={editingCategory ? editingCategory.description : catDesc}
              onChange={(e) =>
                editingCategory
                  ? setEditingCategory({ ...editingCategory, description: e.target.value })
                  : setCatDesc(e.target.value)
              }
              placeholder="زبدة الفول السوداني وزبدة البندق والفستق"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-[#231710]">صورة القسم</label>
              <label className="text-xs bg-[#FAF6F0] hover:bg-[#F2EAE0] border border-[#E8E0D5] text-[#231710] font-bold px-2.5 py-1 rounded-lg cursor-pointer flex items-center gap-1 transition">
                <Upload className="w-3 h-3" />
                <span>رفع من الجهاز</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readAndCompressImageFile(file, (dataUrl) => {
                        if (editingCategory) {
                          setEditingCategory({ ...editingCategory, image: dataUrl });
                        } else {
                          setCatImage(dataUrl);
                        }
                      });
                    }
                  }}
                />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <img
                src={getSafeImageUrl(editingCategory ? editingCategory.image : catImage)}
                alt="معاينة القسم"
                className="w-9 h-9 rounded-lg object-cover border border-[#E8E0D5] shrink-0 bg-[#FAF6F0]"
              />
              <input
                type="text"
                value={editingCategory ? editingCategory.image : catImage}
                onChange={(e) =>
                  editingCategory
                    ? setEditingCategory({ ...editingCategory, image: e.target.value })
                    : setCatImage(e.target.value)
                }
                placeholder="/images/products/pistachio.jpg أو رابط صورة"
                className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#231710] outline-none focus:border-[#231710]"
              />
            </div>
            <div className="flex flex-wrap gap-1 mt-2">
              {LOCAL_PRODUCT_IMAGES.map((imgOpt) => {
                const activeImg = editingCategory ? editingCategory.image : catImage;
                return (
                  <button
                    key={imgOpt.url}
                    type="button"
                    onClick={() =>
                      editingCategory
                        ? setEditingCategory({ ...editingCategory, image: imgOpt.url })
                        : setCatImage(imgOpt.url)
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-bold transition ${
                      activeImg === imgOpt.url
                        ? 'bg-[#231710] text-white border-[#231710]'
                        : 'bg-[#FAF6F0] text-[#231710] border-[#E8E0D5] hover:bg-[#F2EAE0]'
                    }`}
                  >
                    <img
                      src={getSafeImageUrl(imgOpt.url)}
                      alt={imgOpt.label}
                      className="w-4 h-4 rounded object-cover"
                    />
                    <span>{imgOpt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-[#231710] hover:bg-[#3A271C] text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
          >
            {editingCategory ? 'حفظ تعديلات القسم' : 'إضافة القسم للكتالوج'}
          </button>
        </form>
      )}

      {/* Categories Filter Bar & Data Table */}
      <div className="lg:col-span-2 bg-white p-4 sm:p-5 rounded-2xl border border-[#E8E0D5] space-y-3 h-fit">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-[#9A6836]" />
            <h3 className="text-sm font-bold text-[#231710]">
              جدول الأقسام والتصنيفات ({filteredCategories.length} من {categories.length})
            </h3>
          </div>

          {(categorySearch || categoryCountFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setCategorySearch('');
                setCategoryCountFilter('all');
              }}
              className="text-xs bg-red-50 text-red-700 font-bold px-2.5 py-1 rounded-lg"
            >
              إعادة ضبط الفلتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B5A4E] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="ابحث باسم القسم أو الوصف..."
              className="w-full bg-white border border-[#E8E0D5] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>

          <select
            value={categoryCountFilter}
            onChange={(e) =>
              setCategoryCountFilter(
                e.target.value as 'all' | 'with_products' | 'empty'
              )
            }
            className="bg-white border border-[#E8E0D5] rounded-xl px-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            <option value="all">جميع الأقسام</option>
            <option value="with_products">أقسام تحتوي على منتجات</option>
            <option value="empty">أقسام فارغة (0 منتج)</option>
          </select>
        </div>

        {pendingDeleteCategory && (
          <div className="rounded-xl border border-red-200 bg-red-50/90 p-3.5 space-y-2.5">
            {(() => {
              const linkedCount = products.filter(
                (p) => p.categoryId === pendingDeleteCategory.id
              ).length;
              return (
                <>
                  <div className="flex items-start gap-2 text-xs text-red-900">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">
                        تأكيد حذف قسم «{formatCategoryName(pendingDeleteCategory.name)}»
                      </p>
                      <p className="text-[11px] text-red-800 leading-relaxed">
                        {linkedCount > 0
                          ? `تنبيه: يوجد ${linkedCount} صنف مرتبط بهذا القسم حالياً. حذفه نهائياً سيترك هذه الأصناف بدون قسم ظاهر، يمكنك إخفاؤه من قسم «المتجر الإلكتروني ← المنتجات والأقسام» كبديل آمن.`
                          : 'هذا القسم لا يحتوي على منتجات حالياً ويمكن حذفه بأمان.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleConfirmDeleteCategory(pendingDeleteCategory.id)}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      تأكيد الحذف نهائياً
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteCategory(null)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                <th className="p-2.5 whitespace-nowrap">الصورة</th>
                <th className="p-2.5 whitespace-nowrap">اسم القسم</th>
                <th className="p-2.5">الوصف</th>
                <th className="p-2.5 whitespace-nowrap text-center">عدد المنتجات</th>
                {isFullAdmin && (
                  <th className="p-2.5 whitespace-nowrap text-center">إجراءات</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D5]">
              {filteredCategories.map((cat) => {
                const prodCount = products.filter((p) => p.categoryId === cat.id).length;
                return (
                  <tr key={cat.id} className="hover:bg-[#FAF6F0]/70 transition">
                    <td className="p-2.5 whitespace-nowrap">
                      <img
                        src={getSafeImageUrl(cat.image)}
                        alt={formatCategoryName(cat.name)}
                        className="w-11 h-11 rounded-xl object-cover bg-[#FAF6F0] border border-[#E8E0D5]"
                      />
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <div className="font-bold text-[#231710]">
                        {formatCategoryName(cat.name)}
                      </div>
                    </td>
                    <td className="p-2.5 text-[11px] text-brand-700 max-w-xs">
                      {cat.description}
                    </td>
                    <td className="p-2.5 whitespace-nowrap text-center">
                      <button
                        type="button"
                        onClick={() => onOpenCategoryProducts(cat.id)}
                        className="text-[11px] bg-brand-100 hover:bg-brand-200 text-brand-900 px-2.5 py-1 rounded-lg font-extrabold transition"
                        title="عرض منتجات هذا القسم"
                      >
                        {prodCount} صنف ←
                      </button>
                    </td>
                    {isFullAdmin && (
                      <td className="p-2.5 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingCategory(cat)}
                            className="p-1.5 bg-amber-100 hover:bg-amber-200 text-brand-950 rounded-lg cursor-pointer"
                            title="تعديل القسم"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteCategory(cat)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                            title="حذف القسم"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
