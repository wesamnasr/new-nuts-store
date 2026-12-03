'use client';

import React, { useMemo, useState } from 'react';
import { Filter, Search, Star, Trash2 } from 'lucide-react';
import type { Product, ProductReview } from '@/types/store';
import { stripUiEmojis } from '@/lib/defaults';
import { preventEnterFormSubmit } from '@/lib/form-guards';

interface AdminReviewsTabProps {
  products: Product[];
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
}

export default function AdminReviewsTab({
  products,
  updateStorePayload,
}: AdminReviewsTabProps) {
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewProductFilter, setReviewProductFilter] = useState<string>('all');
  const [reviewRatingFilter, setReviewRatingFilter] = useState<'all' | '5' | '4' | '3_or_less'>('all');
  const [newReviewProdId, setNewReviewProdId] = useState<string>('');
  const [newReviewCustomer, setNewReviewCustomer] = useState<string>('');
  const [newReviewRating, setNewReviewRating] = useState<number>(5);
  const [newReviewComment, setNewReviewComment] = useState<string>('');

  const allReviewsFlattened = useMemo(() => {
    const list: Array<{ product: Product; review: ProductReview }> = [];
    for (const prod of products) {
      if (Array.isArray(prod.reviews)) {
        for (const rev of prod.reviews) {
          if (reviewProductFilter !== 'all' && prod.id !== reviewProductFilter) continue;
          if (reviewRatingFilter === '5' && rev.rating !== 5) continue;
          if (reviewRatingFilter === '4' && rev.rating !== 4) continue;
          if (reviewRatingFilter === '3_or_less' && rev.rating > 3) continue;
          if (reviewSearch.trim()) {
            const q = reviewSearch.trim().toLowerCase();
            const matches =
              rev.customerName.toLowerCase().includes(q) ||
              rev.comment.toLowerCase().includes(q) ||
              prod.name.toLowerCase().includes(q);
            if (!matches) continue;
          }
          list.push({ product: prod, review: rev });
        }
      }
    }
    return list;
  }, [products, reviewProductFilter, reviewRatingFilter, reviewSearch]);

  const handleDeleteReview = async (productId: string, reviewId: string) => {
    const updatedProducts = products.map((p) => {
      if (p.id !== productId) return p;
      const remaining = (p.reviews || []).filter((r) => r.id !== reviewId);
      const newCount = remaining.length;
      const newRating =
        newCount > 0
          ? Math.round((remaining.reduce((s, r) => s + r.rating, 0) / newCount) * 10) / 10
          : 5.0;
      return {
        ...p,
        reviews: remaining,
        reviewsCount: newCount,
        rating: newRating,
      };
    });
    await updateStorePayload({ products: updatedProducts }, 'تم حذف التقييم وتحديث متوسط المنتج');
  };

  const handleAddAdminReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProdId = newReviewProdId || products[0]?.id;
    if (!targetProdId || !newReviewCustomer.trim() || !newReviewComment.trim()) return;

    const newRev: ProductReview = {
      id: `rev-admin-${Date.now()}`,
      customerName: newReviewCustomer.trim(),
      rating: Number(newReviewRating) || 5,
      comment: newReviewComment.trim(),
      date: new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium' }).format(new Date()),
      verified: true,
    };

    const updatedProducts = products.map((p) => {
      if (p.id !== targetProdId) return p;
      const updatedReviews = [newRev, ...(p.reviews || [])];
      const newCount = (p.reviewsCount || 0) + 1;
      const newRating =
        Math.round((((p.rating || 5) * (p.reviewsCount || 0) + newRev.rating) / newCount) * 10) /
        10;
      return {
        ...p,
        reviews: updatedReviews,
        reviewsCount: newCount,
        rating: newRating,
      };
    });

    await updateStorePayload({ products: updatedProducts }, 'تمت إضافة التقييم للمنتج بنجاح');
    setNewReviewCustomer('');
    setNewReviewComment('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Add Review Form */}
      <form
        onSubmit={handleAddAdminReview}
        onKeyDown={preventEnterFormSubmit}
        className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E8E0D5] space-y-3 h-fit"
      >
        <h3 className="text-sm font-bold text-[#231710]">إضافة تقييم عميل موثق</h3>
        <div>
          <label className="block text-xs font-bold mb-1 text-[#231710]">المنتج *</label>
          <select
            value={newReviewProdId || products[0]?.id || ''}
            onChange={(e) => setNewReviewProdId(e.target.value)}
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold mb-1 text-[#231710]">اسم العميل *</label>
            <input
              type="text"
              required
              value={newReviewCustomer}
              onChange={(e) => setNewReviewCustomer(e.target.value)}
              placeholder="أحمد محمود"
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1 text-[#231710]">التقييم (1 - 5)</label>
            <select
              value={newReviewRating}
              onChange={(e) => setNewReviewRating(Number(e.target.value))}
              className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            >
              <option value={5}>5 نجوم</option>
              <option value={4}>4 نجوم</option>
              <option value={3}>3 نجوم</option>
              <option value={2}>نجمتان</option>
              <option value={1}>نجمة واحدة</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1 text-[#231710]">نص التعليق *</label>
          <textarea
            rows={2}
            required
            value={newReviewComment}
            onChange={(e) => setNewReviewComment(e.target.value)}
            placeholder="اكتب رأي العميل..."
            className="w-full bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs text-[#231710] outline-none focus:border-[#231710]"
          />
        </div>

        <button
          type="submit"
          className="w-full bg-[#231710] hover:bg-[#3A271C] text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
        >
          إضافة ونشر التقييم
        </button>
      </form>

      {/* Reviews Filter Bar & Data Table */}
      <div className="lg:col-span-2 bg-white p-4 sm:p-5 rounded-2xl border border-[#E8E0D5] space-y-3 h-fit">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-[#9A6836]" />
            <h3 className="text-sm font-bold text-[#231710]">
              جدول تقييمات وآراء العملاء ({allReviewsFlattened.length})
            </h3>
          </div>

          {(reviewSearch ||
            reviewProductFilter !== 'all' ||
            reviewRatingFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setReviewSearch('');
                setReviewProductFilter('all');
                setReviewRatingFilter('all');
              }}
              className="text-xs bg-red-50 text-red-700 font-bold px-2.5 py-1 rounded-lg"
            >
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B5A4E] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={reviewSearch}
              onChange={(e) => setReviewSearch(e.target.value)}
              placeholder="ابحث باسم العميل أو نص التعليق..."
              className="w-full bg-white border border-[#E8E0D5] rounded-xl pr-8 pl-3 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
            />
          </div>

          <select
            value={reviewProductFilter}
            onChange={(e) => setReviewProductFilter(e.target.value)}
            className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            <option value="all">جميع المنتجات</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={reviewRatingFilter}
            onChange={(e) =>
              setReviewRatingFilter(
                e.target.value as 'all' | '5' | '4' | '3_or_less'
              )
            }
            className="bg-white border border-[#E8E0D5] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#231710] outline-none focus:border-[#231710]"
          >
            <option value="all">كل التقييمات (1 - 5 نجوم)</option>
            <option value="5">5 نجوم فقط</option>
            <option value="4">4 نجوم فقط</option>
            <option value="3_or_less">3 نجوم فأقل</option>
          </select>
        </div>

        {allReviewsFlattened.length === 0 ? (
          <p className="text-xs text-[#6B5A4E] py-6 text-center">
            لا توجد تقييمات مطابقة للفلاتر المحددة حالياً.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E8E0D5]">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF6F0] text-[#231710] font-bold border-b border-[#E8E0D5]">
                  <th className="p-2.5 whitespace-nowrap">اسم العميل</th>
                  <th className="p-2.5 whitespace-nowrap">المنتج</th>
                  <th className="p-2.5 whitespace-nowrap">التقييم</th>
                  <th className="p-2.5">نص التعليق</th>
                  <th className="p-2.5 whitespace-nowrap">التاريخ</th>
                  <th className="p-2.5 whitespace-nowrap text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E0D5]">
                {allReviewsFlattened.map(({ product, review }) => (
                  <tr
                    key={`${product.id}-${review.id}`}
                    className="hover:bg-[#FAF6F0]/70 transition"
                  >
                    <td className="p-2.5 whitespace-nowrap">
                      <div className="font-bold text-[#231710]">
                        {review.customerName}
                      </div>
                      {review.verified && (
                        <span className="text-[11px] text-pistachio-700 font-bold">
                          مشتري موثق
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span className="text-xs bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] px-2 py-0.5 rounded font-bold">
                        {product.name}
                      </span>
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1 font-bold text-[#9A6836]">
                        <Star className="w-3.5 h-3.5 fill-[#9A6836] text-[#9A6836]" />
                        <span>{review.rating} / 5</span>
                      </div>
                    </td>
                    <td className="p-2.5 text-xs text-[#231710] max-w-xs">
                      {stripUiEmojis(review.comment || '')}
                    </td>
                    <td className="p-2.5 whitespace-nowrap text-[11px] text-[#6B5A4E]">
                      {review.date}
                    </td>
                    <td className="p-2.5 whitespace-nowrap text-center">
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(product.id, review.id)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg inline-flex"
                        title="حذف التقييم"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
