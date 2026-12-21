import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getDbAsync } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/auth';
import {
  detectRasterMimeFromMagicBytes,
  SAFE_RASTER_MIME_TYPES,
  validateSafeImageDataUrl,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB limit
const MAX_INLINE_DATAURL_BYTES = 350 * 1024; // 350KB max when falling back to DB dataUrl
const ALLOWED_MIME_TYPES = Array.from(SAFE_RASTER_MIME_TYPES);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

async function persistUploadedImage(
  buffer: Buffer,
  filename: string,
  mime: string,
  fallbackDataUrl: string
): Promise<string> {
  const isLocalDesktop =
    process.env.HAFSA_DESKTOP_HUB === '1' || process.env.HAFSA_LOCAL_DB_ONLY === '1';

  // 0. Desktop Standalone Persistent Storage (`%APPDATA%/hafsa-roastery/data/uploads`) — survives .exe updates & zero internet
  if (isLocalDesktop) {
    const persistentUploadsDir =
      process.env.HAFSA_PERSISTENT_UPLOADS_DIR?.trim() ||
      (process.env.HAFSA_DB_PATH
        ? path.join(path.dirname(process.env.HAFSA_DB_PATH.trim()), 'uploads')
        : path.join(process.cwd(), 'data', 'uploads'));
    try {
      if (!fs.existsSync(persistentUploadsDir)) {
        fs.mkdirSync(persistentUploadsDir, { recursive: true });
      }
      fs.writeFileSync(path.join(persistentUploadsDir, filename), buffer);
      return `/api/uploads/${filename}`;
    } catch {
      // Fall through to local public/uploads or compact dataUrl
    }
  }

  // 1. Optional Vercel Blob direct REST upload (zero extra npm dependencies required — Cloud only)
  const blobToken = isLocalDesktop ? '' : process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (blobToken) {
    try {
      const blobRes = await fetch(`https://blob.vercel-storage.com/products/${filename}`, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${blobToken}`,
          'x-api-version': '7',
          'x-content-type': mime,
          'content-type': mime,
        },
        body: new Uint8Array(buffer),
      });
      if (blobRes.ok) {
        const blobJson = (await blobRes.json().catch(() => null)) as { url?: string } | null;
        if (blobJson?.url) {
          return blobJson.url;
        }
      }
    } catch {
      // Fall through to local disk or compact dataUrl
    }
  }

  // 2. Local writable disk (development / dedicated VPS)
  try {
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, filename);
    fs.writeFileSync(filePath, buffer);
    return `/uploads/${filename}`;
  } catch {
    // 3. Read-only serverless fallback: guard against multi-MB JSONB bloat
    if (buffer.length > MAX_INLINE_DATAURL_BYTES) {
      throw new Error(
        'حجم الصورة كبير للتخزين المباشر بدون خدمة تخزين سحابية (يرجى رفع صورة مضغوطة أقل من 350 كيلوبايت أو ضبط BLOB_READ_WRITE_TOKEN)'
      );
    }
    return fallbackDataUrl;
  }
}

export async function POST(request: NextRequest) {
  // 1. Hydrate DB on serverless cold-start then enforce strict Super Admin authentication
  await getDbAsync();
  const auth = verifyAdminRequest(request, ['super_admin', 'admin']);
  if (!auth.isAuthenticated) {
    return NextResponse.json(
      { error: auth.error || 'غير مصرح لك برفع الصور (صلاحية المدير العام مطلوبة)' },
      { status: auth.statusCode || 401 }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';

    // A. JSON Payload containing base64 dataUrl (strict raster magic-byte verification, blocks SVG/XSS)
    if (contentType.includes('application/json')) {
      const body = await request.json().catch(() => ({}));
      const validated = validateSafeImageDataUrl(body.dataUrl, MAX_IMAGE_BYTES);
      if (!validated.valid || !validated.buffer || !validated.mime || !validated.cleanDataUrl) {
        return NextResponse.json(
          { error: validated.error || 'تنسيق الصورة غير مدعوم. الأنواع المسموحة فقط: WebP, JPEG, PNG, AVIF' },
          { status: 400 }
        );
      }

      const mime = validated.mime;
      const buffer = validated.buffer;
      const ext = MIME_TO_EXT[mime] || 'webp';
      const randomSuffix = crypto.randomBytes(6).toString('hex');
      const filename = `hafsa-prod-${Date.now()}-${randomSuffix}.${ext}`;

      let finalUrl = validated.cleanDataUrl;
      try {
        finalUrl = await persistUploadedImage(buffer, filename, mime, validated.cleanDataUrl);
      } catch (persistErr: any) {
        return NextResponse.json(
          { error: persistErr?.message || 'تعذر حفظ الصورة' },
          { status: 413 }
        );
      }

      return NextResponse.json({
        success: true,
        url: finalUrl,
        filename,
        format: ext,
        sizeBytes: buffer.length,
        message: 'تم استلام وتجهيز الصورة بنجاح ✅',
      });
    }

    // B. Multipart/form-data upload (strict raster MIME + magic-byte verification)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');

      if (!file || typeof file === 'string' || !(file instanceof Blob)) {
        return NextResponse.json(
          { error: 'لم يتم العثور على ملف صورة صالح في الطلب' },
          { status: 400 }
        );
      }

      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        return NextResponse.json(
          { error: 'نوع الملف غير مدعوم. الأنواع المسموحة فقط: WebP, JPEG, PNG, AVIF' },
          { status: 400 }
        );
      }

      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'حجم ملف الصورة كبير جداً (الحد الأقصى 8 ميجابايت)' },
          { status: 400 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const detectedMime = detectRasterMimeFromMagicBytes(buffer);
      if (!detectedMime || !SAFE_RASTER_MIME_TYPES.has(detectedMime)) {
        return NextResponse.json(
          { error: 'محتوى الملف ليس صورة صالحة (يجب أن يكون JPEG أو PNG أو WebP أو AVIF)' },
          { status: 400 }
        );
      }

      const base64 = buffer.toString('base64');
      const dataUrl = `data:${detectedMime};base64,${base64}`;
      const randomSuffix = crypto.randomBytes(6).toString('hex');
      const extension = MIME_TO_EXT[detectedMime] || 'webp';
      const filename = `hafsa-prod-${Date.now()}-${randomSuffix}.${extension}`;

      let finalUrl = dataUrl;
      try {
        finalUrl = await persistUploadedImage(buffer, filename, detectedMime, dataUrl);
      } catch (persistErr: any) {
        return NextResponse.json(
          { error: persistErr?.message || 'تعذر حفظ الصورة' },
          { status: 413 }
        );
      }

      return NextResponse.json({
        success: true,
        url: finalUrl,
        filename,
        format: extension,
        originalSize: file.size,
        compressedSize: buffer.length,
        message: 'تم رفع الصورة وتجهيزها بنجاح ✅',
      });
    }

    return NextResponse.json(
      { error: 'نوع المحتوى (Content-Type) غير مدعوم. استخدم multipart/form-data أو application/json' },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('Error uploading product image:', err);
    return NextResponse.json(
      { error: 'تعذر رفع الصورة حالياً، يرجى المحاولة مجدداً' },
      { status: 500 }
    );
  }
}
