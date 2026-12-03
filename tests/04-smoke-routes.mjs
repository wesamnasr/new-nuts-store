/**
 * Official Suite 04 — Smoke Routes, Hafsa Roastery Identity & UX Constitution Guards
 * (`tests/04-smoke-routes.mjs`)
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTestHarness } from './lib/harness.mjs';

const h = createTestHarness('Suite 04: Smoke Routes, Hafsa Roastery Identity & UX Guards');

try {
  const { NextRequest } = h.require('next/server');
  const auth = h.loadSrc('lib/auth.ts');
  const seo = h.loadSrc('lib/seo.ts');
  const dbStore = h.loadSrc('infra/db/store.ts');
  const ordersRoute = h.loadSrc('app/api/orders/route.ts');

  const seedDbRaw = fs.readFileSync(path.join(h.ROOT_DIR, 'data', 'store-db.json'), 'utf8');
  const seedDb = JSON.parse(seedDbRaw);

  await h.runCheck('SMK-01: Official Hafsa Roastery branding & SEO metadata (zero legacy brand regressions)', async () => {
    assert.equal(seo.CANONICAL_HOST, 'hafsahnuts.com');
    assert.equal(seo.SITE_URL, 'https://hafsahnuts.com');
    assert.ok(seo.BRAND_NAME_AR.includes('محمصة حفصة'), 'BRAND_NAME_AR must be Hafsa Roastery');
    assert.ok(seo.STORE_GEO.localityAr.includes('بني مزار'), 'STORE_GEO must target Bani Mazar');
    assert.ok(seedDb.settings.storeName.includes('محمصة حفصة'), 'Seed storeName must reflect Hafsa Roastery');
    assert.equal(seedDb.settings.storeName.includes('ميزان كلاود'), false, 'Legacy brand must not appear in storeName');

    const layoutSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/layout.tsx'), 'utf8');
    assert.ok(layoutSrc.includes('محمصة حفصة'), 'Root layout metadata must brand Hafsa Roastery');
    assert.ok(layoutSrc.includes('hafsahnuts.com'), 'Root layout must reference official domain hafsahnuts.com');
    assert.equal(/new\s*nuts/i.test(layoutSrc), false, 'Root layout must not contain legacy New Nuts brand');
  });

  await h.runCheck('SMK-02: All canonical storefront, portal & API route files exist + /supplier permanently redirects to /admin', async () => {
    const requiredRoutes = [
      'src/app/page.tsx',
      'src/app/shop/page.tsx',
      'src/app/product/[slug]/page.tsx',
      'src/app/cart/page.tsx',
      'src/app/checkout/page.tsx',
      'src/app/build-box/page.tsx',
      'src/app/coffee-blender/page.tsx',
      'src/app/track/page.tsx',
      'src/app/vip/page.tsx',
      'src/app/about/page.tsx',
      'src/app/admin/page.tsx',
      'src/app/pos/page.tsx',
      'src/app/rider/page.tsx',
      'src/app/supplier/page.tsx',
      'src/app/api/store/route.ts',
      'src/app/api/orders/route.ts',
      'src/app/api/orders/upsell/route.ts',
      'src/app/api/pos/route.ts',
      'src/app/api/supply-invoices/route.ts',
      'src/app/api/rider/orders/route.ts',
      'src/app/api/vip/route.ts',
      'src/app/api/admin/login/route.ts',
      'src/app/api/admin/accounting/route.ts',
      'src/app/api/admin/treasury/route.ts',
      'src/app/api/admin/credit/route.ts',
      'src/app/api/admin/inventory-adjustments/route.ts',
      'src/app/api/admin/erp-modules/route.ts',
      'src/app/api/admin/reset-transactions/route.ts',
    ];
    for (const rel of requiredRoutes) {
      assert.equal(fs.existsSync(path.join(h.ROOT_DIR, rel)), true, `Missing required route file: ${rel}`);
    }

    const supplierPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/supplier/page.tsx'), 'utf8');
    assert.ok(
      supplierPageSrc.includes("redirect('/admin"),
      '/supplier must permanently redirect to /admin (external supplier login disabled per AGENTS.md)'
    );
  });

  await h.runCheck('SMK-03: Seed catalog integrity (weight tiers, multi-image galleries & public sanitization)', async () => {
    assert.ok(Array.isArray(seedDb.products) && seedDb.products.length >= 20, 'Seed must contain catalog products');
    assert.ok(Array.isArray(seedDb.categories) && seedDb.categories.length >= 3, 'Seed must contain categories');

    const weightProducts = seedDb.products.filter((p) => p.sellingMode !== 'unit');
    assert.ok(weightProducts.length > 0);
    for (const p of weightProducts) {
      const grams = (p.weights || []).map((w) => w.grams || w.weightGrams);
      assert.deepEqual(grams, [125, 250, 500, 1000], `Weight tiers must stay intact on ${p.id}`);
    }

    const productsWithImages = seedDb.products.filter((p) => typeof p.image === 'string' && p.image.trim().length > 0);
    assert.equal(productsWithImages.length, seedDb.products.length, 'Every seed product must define a valid image');

    const sanitized = auth.sanitizePublicStoreData(seedDb);
    assert.ok(Array.isArray(sanitized.products[0].gallery), 'Public sanitization must preserve product.gallery array');
    assert.equal(sanitized.products[0].costPerKg, undefined);
  });

  await h.runCheck('SMK-04: Direct storefront POST /api/orders normalizes Eastern Arabic phone & deducts exact stock atomically', async () => {
    const isolatedSeed = structuredClone(seedDb);
    const targetProduct = isolatedSeed.products.find((p) => p.inStock && p.sellingMode !== 'unit' && p.stockKg >= 2);
    assert.ok(targetProduct, 'Expected an in-stock weight product in seed catalog');
    const chosenWeight = targetProduct.weights.find((w) => (w.grams || w.weightGrams) === 500) || targetProduct.weights[0];
    const stockBefore = targetProduct.stockKg;
    dbStore.saveDb(isolatedSeed);

    const req = new NextRequest('http://localhost:3000/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Host: 'localhost:3000',
      },
      body: JSON.stringify({
        customerName: 'عميل طلب مباشر',
        customerPhone: '٠١٠١٢٣٤٥٦٧٨',
        governorate: 'المنطقة المركزية ومحيط الفرع',
        deliveryMethod: 'bandar_fast',
        address: 'بني مزار — شارع الجمهورية',
        paymentMethod: 'cod',
        items: [
          {
            cartItemId: `smoke-${targetProduct.id}-${chosenWeight.id}`,
            productId: targetProduct.id,
            productName: targetProduct.name,
            productImage: targetProduct.image,
            weightId: chosenWeight.id,
            weightLabel: chosenWeight.label,
            customWeightGrams: chosenWeight.weightGrams || chosenWeight.grams || 500,
            roastOption: targetProduct.roastOptions?.[0] || '',
            unitPrice: chosenWeight.price,
            quantity: 1,
          },
        ],
      }),
    });

    const res = await ordersRoute.POST(req);
    assert.equal(res.status, 201, 'Direct storefront POST /api/orders must return 201');
    const data = await res.json();
    assert.ok(data.order?.orderNumber);
    assert.ok(data.upsellToken);
    assert.equal(data.order.customerPhone, '01012345678');

    const updatedDb = dbStore.getDb();
    const updatedProd = updatedDb.products.find((p) => p.id === targetProduct.id);
    const expectedDeltaKg = (chosenWeight.weightGrams || chosenWeight.grams || 500) / 1000;
    assert.ok(Math.abs(stockBefore - updatedProd.stockKg - expectedDeltaKg) < 0.001);
  });

  await h.runCheck('SMK-05: UX Constitution Royal Gold (#D4AF37) contrast guard forbids white text on gold buttons', async () => {
    const forbiddenGoldWhite = /bg-\[#D4AF37\][^"'\n]*text-white|text-white[^"'\n]*bg-\[#D4AF37\]/i;
    function walkFiles(dirAbs) {
      if (!fs.existsSync(dirAbs)) return [];
      const out = [];
      for (const e of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, e.name);
        if (e.isDirectory()) out.push(...walkFiles(full));
        else if (e.isFile() && /\.(tsx|ts|css)$/.test(e.name)) out.push(full);
      }
      return out;
    }
    for (const file of walkFiles(path.join(h.ROOT_DIR, 'src'))) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(h.ROOT_DIR, file).replace(/\\/g, '/');
      assert.equal(
        forbiddenGoldWhite.test(content),
        false,
        `UX Constitution violation in ${rel}: Royal Gold (#D4AF37) must use Deep Espresso (#231710), NEVER white text`
      );
    }
  });

  await h.runCheck('SMK-06: Strict build config guard & clean scripts/ directory (no throwaway stress scripts)', async () => {
    const nextConfigSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'next.config.mjs'), 'utf8');
    assert.equal(/ignoreBuildErrors\s*:\s*true/.test(nextConfigSrc), false, 'next.config.mjs must NEVER ignoreBuildErrors');
    assert.equal(/ignoreDuringBuilds\s*:\s*true/.test(nextConfigSrc), false, 'next.config.mjs must NEVER ignoreDuringBuilds');

    const scriptsDir = path.join(h.ROOT_DIR, 'scripts');
    assert.equal(fs.existsSync(path.join(scriptsDir, 'launch_hafsa_pos_kiosk.bat')), true, 'Kiosk launcher script must be preserved');
    const leftoverJunk = fs
      .readdirSync(scriptsDir)
      .filter((f) => /^(challenger_|adversarial_|empirical_|tier5_|verify)/i.test(f));
    assert.deepEqual(leftoverJunk, [], `Throwaway scripts must not linger in scripts/: ${leftoverJunk.join(', ')}`);
  });

  await h.runCheck('SMK-07: Stage 4 modular UI governance locks all 8 refactored shells and src/features/** strictly <= 500 lines', async () => {
    const stage4Shells = [
      'src/app/admin/page.tsx',
      'src/app/pos/page.tsx',
      'src/components/admin/AccountantIsolationPortal.tsx',
      'src/components/admin/AccountsAndPermissionsWorkspace.tsx',
      'src/components/admin/TreasuryAndLedgersModule.tsx',
      'src/modules/catalog/RapidBarcodeCatalogModal.tsx',
      'src/app/checkout/page.tsx',
      'src/app/rider/page.tsx',
    ];

    function walkFeatureFiles(dirAbs) {
      if (!fs.existsSync(dirAbs)) return [];
      const out = [];
      for (const e of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, e.name);
        if (e.isDirectory()) out.push(...walkFeatureFiles(full));
        else if (e.isFile() && /\.(tsx|ts)$/.test(e.name)) out.push(full);
      }
      return out;
    }

    const featureFiles = walkFeatureFiles(path.join(h.ROOT_DIR, 'src/features')).map((abs) =>
      path.relative(h.ROOT_DIR, abs).replace(/\\/g, '/')
    );
    assert.ok(featureFiles.length >= 40, `Expected modular src/features/ hierarchy (>=40 files), found ${featureFiles.length}`);

    const violations = [];
    for (const rel of [...stage4Shells, ...featureFiles]) {
      const abs = path.join(h.ROOT_DIR, rel);
      assert.equal(fs.existsSync(abs), true, `Missing Stage 4 file: ${rel}`);
      const lineCount = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length;
      if (lineCount > 500) {
        violations.push(`${rel} (${lineCount} lines)`);
      }
    }
    assert.deepEqual(
      violations,
      [],
      `AGENTS.md §3 violation — Stage 4 shells and src/features/** must stay <= 500 lines: ${violations.join(', ')}`
    );
  });
} finally {
  h.finish();
}
