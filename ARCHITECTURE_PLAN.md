# الخطة الهندسية الشاملة للإصلاح وإعادة المعمارية — محمصة حفصة (Hafsa Roastery)

تُعدّ هذه الوثيقة خارطة الطريق التنفيذية المعتمدة لإحكام البنية الهندسية، توحيد قاعدة البيانات، توحيد المحرك المالي والمخزني، وتفكيك الملفات العملاقة قبل الإطلاق الفعلي للنظام. القواعد الملزمة مشتقة ومتزامنة مع [`AGENTS.md`](./AGENTS.md) و[`UX_CONSTITUTION.md`](./UX_CONSTITUTION.md).

---

## 1. الثغرات الحرجة المرصودة قبل الإطلاق (Audited Pre-Launch Gaps)

1. **تعطيل فحوصات البناء الصارمة في `next.config.mjs`:** وجود `eslint.ignoreDuringBuilds: true` و`typescript.ignoreBuildErrors: true` يسمح بمرور بناء الإنتاج مع أخطاء كامنة.
2. **مسار الأبسيل (`/api/orders/upsell/route.ts`):** يخصم `stockKg` ويسجل حركة مخزون بدون فحص قفل الفترة المحاسبية (`getAccountingLockError`) وبدون ترحيل قيد يومية أو خزينة.
3. **أوامر التحميص والجرد الجماعي (`/api/admin/erp-modules/route.ts`):** تعدّل المخزون بدون ترحيل قيود هالك التحميص وفروقات الجرد تلقائياً في دفتر اليومية العام.
4. **مسارات المندوب والولاء (`/api/rider/orders/route.ts` و`/api/vip/route.ts`):** تُعدّل قيوداً وخزينة بدون التحقق الإلزامي من قفل الفترة المحاسبية.
5. **بقايا مسارات قديمة (`/api/store/route.ts` و`src/app/supplier/page.tsx`):** وجود مسار يمسّ `stockKg` خارج المحرك الموحد، وبقاء صفحة `/supplier` قديمة رغم تعطيل بوابة المورد الخارجي في `AGENTS.md`.

---

## 2. المعمارية المستهدفة (Clean Modular Monolith)

```text
Direction of Dependencies (Strict One-Way Rule):
  UI (src/features/) & HTTP Routes (src/app/api/)
        │  calls only
        ▼
  Application Use-Cases (src/core/commands/ & src/core/queries/)
        │  uses only
        ▼
  Pure Domain Rules (src/core/domain/: pricing, inventory, accounting, treasury, shift, shipping)
        │  persists via
        ▼
  Unified Persistence & Infra (src/infra/db/, src/infra/auth/, src/infra/hardware/, src/infra/integrations/)
```

### هيكل الملفات الهندسي المستهدف

```text
hafsa-roastery/
├── src/
│   ├── core/
│   │   ├── domain/                   # قواعد رياضية ومحاسبية صافية (صفر UI، صفر HTTP)
│   │   │   ├── pricing.ts
│   │   │   ├── inventory.ts          # WAC + FEFO + BOM
│   │   │   ├── accounting.ts         # COA + Double-Entry GL + Period Locks + Partner 25% Split
│   │   │   ├── treasury.ts
│   │   │   ├── shift.ts              # 2-step blind close + empty cups counter
│   │   │   ├── shipping.ts           # Bandar zones + village 200 EGP batches
│   │   │   └── types/                # تقسيم types/store.ts (1,343 سطر) إلى 6 ملفات حسب المجال
│   │   ├── commands/                 # البوابة الوحيدة لأي كتابة مالية أو مخزنية
│   │   │   ├── pipeline.ts           # الماسورة الذرية الـ 7 خطوات
│   │   │   ├── execute-sale.ts
│   │   │   ├── execute-return.ts
│   │   │   ├── execute-supply.ts
│   │   │   ├── execute-stock-ops.ts
│   │   │   ├── execute-treasury.ts
│   │   │   └── execute-shift.ts
│   │   └── queries/                  # استعلامات SQL مباشرة (بدون سقف 2000/3000 سجل)
│   │       ├── catalog.queries.ts
│   │       ├── orders.queries.ts
│   │       ├── accounting.queries.ts
│   │       └── inventory.queries.ts
│   ├── infra/
│   │   ├── db/                       # client.ts + schema.sql + migrations/ + transaction.ts + seed.ts
│   │   ├── auth/                     # HMAC sessions, scrypt, RBAC, Manager PIN, CSRF
│   │   ├── hardware/                 # ESC/POS printer, scale PLU EAN-13, barcode SVG
│   │   └── integrations/             # Telegram, Meta CAPI, ETA e-Receipt v1.2, CSV
│   ├── features/                     # واجهات مقسمة بالوظيفة (هدف <= 500 سطر، سقف أقصى 800)
│   │   ├── storefront/
│   │   ├── pos/
│   │   ├── admin-overview/
│   │   ├── orders/
│   │   ├── catalog/
│   │   ├── accounting/
│   │   ├── procurement/
│   │   ├── rider/
│   │   └── settings/
│   ├── shared/                       # ui/, context/, utils/
│   └── app/                          # صفحات وتوجيه رفيع + Thin API Routes (< 150 سطر)
├── desktop/                          # Electron Outbox أوفلاين + طباعة صامتة + درج + نسخ احتياطي
├── data/store-db.json                # بذرة أولية (Seed) فقط
└── tests/                            # 4 مجموعات اختبارات رسمية فقط
    ├── 01-domain-invariants.mjs
    ├── 02-auth-rbac.mjs
    ├── 03-unified-engine-e2e.mjs
    └── 04-smoke-routes.mjs
```

---

## 3. المراحل التنفيذية السبع (7-Stage Execution Roadmap)

> **أولوية الإطلاق:** المراحل **٠ إلى ٣** إلزامية قبل الإطلاق الفعلي لتأمين المال والمخزون والداتابيز. المراحل **٤ إلى ٦** تُكمل إعادة الهيكلة الشاملة وتجهيز الديسك توب وبوابة الافتتاح.

### المرحلة ٠ — تفعيل الصمّام الصارم للبناء والأمان (نصف يوم)
- إلغاء `ignoreBuildErrors` و`ignoreDuringBuilds` من `next.config.mjs`.
- تحويل `/supplier` (`src/app/supplier/page.tsx`) إلى إعادة توجيه فورية لـ `/admin` وفق `AGENTS.md`.
- تقسيم `src/types/store.ts` إلى ملفات مجال تحت `src/core/domain/types/` مع الإبقاء على `src/types/store.ts` كـ barrel مؤقت.
- **معيار القبول:** `npx tsc --noEmit` + `npm run build` بدون تجاهل أخطاء يمرّان بصفر أخطاء.

### المرحلة ١ — توحيد قاعدة البيانات وإلغاء الازدواجية (١ – ١.٥ يوم)
- نقل طبقة البيانات إلى `src/infra/db/` مع `schema.sql` الصريح (الجداول الـ ٢٢ + قيود التوازن والفهارس والعدّادات) وملفات ترحيل منظمة.
- توحيد بيئة التطوير والإنتاج على PostgreSQL، ومنع السقوط الصامت لـ `data/store-db.json` في الإنتاج (حصره كبذرة أولية فقط).
- نقل تقارير ميزان المراجعة، الأستاذ العام، كارت الصنف، وسجل التدقيق إلى استعلامات SQL مباشرة في `src/core/queries/` لتجاوز سقف الـ ٢٠٠٠/٣٠٠٠ سجل في الذاكرة.
- حصر `desktop/local-sqlite-store.js` في دور **صندوق صادر أوفلاين (Offline Outbox)** + لقطة كتالوج للقراءة فقط.
- **معيار القبول:** بيئة محلية وسحابية متطابقتان تماماً + نجاح اختبارات التزامن والتقارير على أكثر من ٣٠٠٠ حركة.

### المرحلة ٢ — بناء محرك العمليات الموحد وإغلاق الثغرات الـ ٥ (١.٥ – ٢ يوم)
- بناء `src/core/commands/pipeline.ts` والأوامر الستة (`execute-sale`, `execute-return`, `execute-supply`, `execute-stock-ops`, `execute-treasury`, `execute-shift`).
- إغلاق الثغرات الخمس المرصودة:
  - إدخال `upsell` و`offline-sync` في `execute-sale`.
  - ترحيل قيود هالك التحميص وفروقات الجرد في `execute-stock-ops`.
  - فرض `getAccountingLockError` في حركات المندوب (`rider`) ومحفظة `vip`.
  - إزالة أي تعديل مباشر على `stockKg` في `api/store/route.ts`.
- تحويل المسارات الضخمة (`api/pos/route.ts`، `api/orders/route.ts`، `api/supply-invoices/route.ts`) إلى موجّهات رفيعة (`< 150` سطر).
- **معيار القبول:** صفر تعديلات على المخزون أو الخزينة أو القيود خارج `src/core/commands/` + دورة يوم كاملة متطابقة بدقة `0.000` جم و`0.00` ج.م وتوازن `المدين === الدائن`.

### المرحلة ٣ — توحيد الاختبارات الرسمية وتنظيف السكربتات (نصف يوم)
- استبدال الـ ٣١ سكربت المتبعثر في `scripts/` بـ ٤ مجموعات رسمية في `tests/` مربوطة بـ `npm test` (إصلاح اختبار RBAC ليستخدم `scrypt` الحقيقي، وتحديث فحص المسارات لهوية محمصة حفصة الرسمية).
- حذف السكربتات التجريبية المؤقتة مع الإبقاء على `scripts/launch_hafsa_pos_kiosk.bat`.
- **معيار القبول:** `npm test` يشغّل المجموعات الأربع في أقل من دقيقة ويمر ١٠٠٪.

### المرحلة ٤ — إعادة تقسيم الواجهات والملفات العملاقة (٢ – ٣ أيام)
تنفيذ تدريجي ملفاً بملف (نقل كود بدون تغيير منطق أو تصميم، يليه `tsc` + `build` + `test` وحفظ في Git لكل خطوة):
1. `src/app/admin/page.tsx` (٩,٠٤٠ سطر) ⬅️ غلاف `< 400` سطر + ٨ وحدات في `src/features/`.
2. `src/app/pos/page.tsx` (٤,٠٣٨ سطر) ⬅️ مكونات متخصصة داخل `src/features/pos/`.
3. `src/components/admin/AccountantIsolationPortal.tsx` (٣,٨٢٠ سطر) ⬅️ `src/features/accounting/`.
4. `src/components/admin/AccountsAndPermissionsWorkspace.tsx` (٢,٥٢٠ سطر) ⬅️ `src/features/settings/access/`.
5. `TreasuryAndLedgersModule.tsx` + `RapidBarcodeCatalogModal.tsx` ⬅️ تفكيك إلى مكونات `< 500` سطر.
6. `src/app/checkout/page.tsx` + `src/app/rider/page.tsx` ⬅️ `src/features/storefront/checkout/` و`src/features/rider/`.

### المرحلة ٥ — مراجعة الديسك توب والهاردوير وتثبيت الحوكمة (نصف يوم)
- التحقق من ربط الأوفلاين على الديسك توب بأمر `execute-sale` الموحد واختبار الطابعة الحرارية 80mm وفتح الدرج للنقدي فقط.
- تنظيف `dist-desktop/` من الإصدارات القديمة وإصدار نسخة تثبيت واحدة موقّعة بـ SHA256.

### المرحلة ٦ — بوابة الإطلاق الفعلي لمحمصة حفصة (نصف يوم)
- تنفيذ الاختبارات الميدانية العشرة من [`UX_CONSTITUTION.md`](./UX_CONSTITUTION.md).
- مراجعة متغيرات بيئة الإنتاج في Vercel وتدوير كلمات مرور الموظفين الأساسية.
- تشغيل أداة تصفير العمليات التجريبية مع الحفاظ على الكتالوج والإعدادات وأخذ نسخة احتياطية مرجعية قبل أول فاتورة حقيقية.
