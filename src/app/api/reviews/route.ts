import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { withDbTransaction } from '@/lib/db';
import { queryStorefrontDirect } from '@/lib/relational-queries';
import { ProductReview, ReviewSubmissionResponse } from '@/types/store';
import { validateReviewInput, recalculateProductRating } from '@/lib/reviews';
import { checkMemoryRateLimit, getTrustedClientIp } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get('productId');

    const db = await queryStorefrontDirect();
    if (productId) {
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        return NextResponse.json({ error: 'المنتج غير موجود' }, { status: 404 });
      }
      return NextResponse.json(
        { reviews: product.reviews || [], rating: product.rating, reviewsCount: product.reviewsCount },
        { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } }
      );
    }

    const sanitizedProducts = db.products.map((p) => {
      const copy = { ...p };
      delete copy.costPerKg;
      delete copy.unitCost;
      delete copy.packagingCost;
      return copy;
    });

    return NextResponse.json(
      { products: sanitizedProducts },
      { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'حدث خطأ أثناء جلب التقييمات' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getTrustedClientIp(request);
    const rl = checkMemoryRateLimit('public-reviews', clientIp, 3, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json<ReviewSubmissionResponse>(
        { success: false, error: 'تم إرسال عدة تقييمات خلال دقائق، يرجى المحاولة لاحقاً' },
        { status: 429 }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json<ReviewSubmissionResponse>(
        { success: false, error: 'طلب غير صالح (JSON غير صحيح)' },
        { status: 400 }
      );
    }

    const validation = validateReviewInput(body);
    if (!validation.isValid || !validation.sanitized) {
      return NextResponse.json<ReviewSubmissionResponse>(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const { productId, customerName, rating, comment } = validation.sanitized;
    const suppliedOrderNum =
      typeof body.orderNumber === 'string' ? body.orderNumber.replace(/^#/, '').trim().toLowerCase() : '';

    return await withDbTransaction(async (db) => {
      const product = db.products.find((p) => p.id === productId);
      if (!product) {
        return NextResponse.json<ReviewSubmissionResponse>({ success: false, error: 'معرف المنتج غير صالح' }, { status: 400 });
      }

      const isVerifiedBuyer =
        Boolean(suppliedOrderNum) &&
        (db.orders || []).some(
          (o) =>
            o.status !== 'cancelled' &&
            o.orderNumber.toLowerCase() === suppliedOrderNum &&
            Array.isArray(o.items) &&
            o.items.some((it) => it.productId === productId)
        );

      const { newRating, newCount } = recalculateProductRating(
        product.rating,
        product.reviewsCount,
        rating
      );

      const dateFormatted = new Intl.DateTimeFormat('ar-EG', {
        dateStyle: 'medium',
      }).format(new Date());

      const newReview: ProductReview = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        customerName,
        rating: Math.round(rating),
        comment,
        date: dateFormatted,
        verified: isVerifiedBuyer,
      };

      if (!Array.isArray(product.reviews)) {
        product.reviews = [];
      }
      product.reviews.unshift(newReview);
      product.rating = newRating;
      product.reviewsCount = newCount;
      if (process.env.HAFSA_DESKTOP_HUB !== '1') {
        try { revalidatePath('/product/[slug]', 'page'); } catch {}
      }

      return NextResponse.json<ReviewSubmissionResponse>(
        { success: true, review: newReview, rating: newRating, reviewsCount: newCount },
        { status: 201 }
      );
    });
  } catch (error: any) {
    console.error('Error processing review submission:', error);
    return NextResponse.json<ReviewSubmissionResponse>(
      { success: false, error: 'حدث خطأ غير متوقع أثناء معالجة التقييم' },
      { status: 500 }
    );
  }
}
