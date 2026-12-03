/**
 * Official Suite 04 — Smoke Routes, Hafsa Roastery Identity & UX Constitution Guards
 * (`tests/04-smoke-routes.mjs`)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createTestHarness } from './lib/harness.mjs';

const requireFromCjs = createRequire(import.meta.url);
const h = createTestHarness('Suite 04: Smoke Routes, Hafsa Roastery Identity & UX Guards');

try {
  const { NextRequest } = h.require('next/server');
  const auth = h.loadSrc('lib/auth.ts');
  const seo = h.loadSrc('lib/seo.ts');
  const dbStore = h.loadSrc('infra/db/store.ts');
  const passwordHash = h.loadSrc('lib/password-hash.ts');
  const loginRoute = h.loadSrc('app/api/admin/login/route.ts');
  const posRoute = h.loadSrc('app/api/pos/route.ts');
  const ordersRoute = h.loadSrc('app/api/orders/route.ts');
  const backupRoute = h.loadSrc('app/api/admin/backup/route.ts');
  const resetRoute = h.loadSrc('app/api/admin/reset-transactions/route.ts');
  const managerPinMod = h.loadSrc('lib/manager-pin.ts');
  const offlineStateMod = h.loadSrc('lib/pos-offline-state.ts');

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

    const tailwindCfg = fs.readFileSync(path.join(h.ROOT_DIR, 'tailwind.config.js'), 'utf8');
    assert.ok(
      tailwindCfg.includes('./src/features/**/*.{js,ts,jsx,tsx,mdx}'),
      'tailwind.config.js must scan src/features/** so modular feature Tailwind classes compile into CSS'
    );
    const wsBodySrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/PosWorkspaceBody.tsx'), 'utf8');
    assert.ok(wsBodySrc.includes('--pos-catalog-w') && wsBodySrc.includes('onPointerDown'), 'POS split-pane must support dynamic width CSS vars and pointer dragging');

    // Guard against hijacking numeric typing via Math.max(5/10, ...) in scale/amount inputs + verify searchable weight dropdown
    const directSalesSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosDirectSalesPage.tsx'), 'utf8');
    const coffeeBlendSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosCoffeeBlendPage.tsx'), 'utf8');
    assert.equal(directSalesSrc.includes('setScaleTargetEgp(Math.max('), false, 'Sell-by-amount input must never clamp keystrokes via Math.max');
    assert.equal(directSalesSrc.includes('setScaleGrams(Math.max('), false, 'Sell-by-grams input must never clamp keystrokes via Math.max');
    assert.equal(coffeeBlendSrc.includes('setTargetEgp(Math.max('), false, 'Coffee sell-by-amount input must never clamp keystrokes via Math.max');
    assert.ok(directSalesSrc.includes('ScaleProductSearchSelect'), 'Weight/scale modal must use searchable product dropdown');

    const pricingModCheck = h.loadSrc('lib/pricing.ts');
    const sampleWeightProd = seedDb.products.find((p) => p.sellingMode !== 'unit');
    assert.ok(sampleWeightProd);
    assert.equal(pricingModCheck.calculatePosItemByGrams(sampleWeightProd, 3, 0).weightGrams, 3, 'Small weights (<5g) must not be silently forced to 5g');
    assert.equal(pricingModCheck.calculatePosItemByAmountEgp(sampleWeightProd, 2, 0).unitPrice, 2, 'Small amounts (<5 EGP) must not be silently forced to 5 EGP');

    // Guard against dashboard/accounting/permissions sidebars stretching on long/wide tables
    const adminShellSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/admin/AdminShellLayout.tsx'), 'utf8');
    const acctShellSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/AccountantShellChrome.tsx'), 'utf8');
    const accessSidebarSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/access/AccessDirectorySidebar.tsx'), 'utf8');
    assert.ok(adminShellSrc.includes('h-screen max-h-screen') && adminShellSrc.includes('shrink-0 lg:self-start'), 'Admin sidebar must stay locked to viewport height with shrink-0 and lg:self-start');
    assert.ok(acctShellSrc.includes('overflow-x-clip') && acctShellSrc.includes('lg:sticky') && acctShellSrc.includes('lg:self-start'), 'Accountant directory sidebar must stay viewport-locked & sticky without stretching on long tables');
    assert.ok(accessSidebarSrc.includes('lg:sticky') && accessSidebarSrc.includes('lg:self-start') && accessSidebarSrc.includes('lg:max-h-['), 'Access directory sidebar must stay viewport-locked & sticky without stretching on long tables');

    // Guard: global "جداول مضغوطة" header toggle removed & balanced medium-compact table density enforced
    assert.equal(adminShellSrc.includes('جداول مضغوطة'), false, 'Admin header must not render the removed جداول مضغوطة toggle button');
    assert.equal(adminShellSrc.includes('onToggleTableDensity'), false, 'AdminShellLayout must not accept removed onToggleTableDensity prop');
    const globalsCssSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/globals.css'), 'utf8');
    assert.ok(globalsCssSrc.includes('table:not(.sr-table):not(.pos-cart-table)'), 'globals.css must apply balanced medium-compact density across all operational tables');

    // Guard: POS Boxes & Coffee Blend pages must stay strictly contained inside split pane (no horizontal blowout)
    const boxesPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosBoxesPage.tsx'), 'utf8');
    assert.ok(wsBodySrc.includes('lg:max-w-[calc(var(--pos-catalog-w)-6px)]') && wsBodySrc.includes('overflow-x-hidden'), 'POS split-pane columns must hard-bound width and clip horizontal overflow');
    assert.equal(coffeeBlendSrc.includes('md:grid-cols-3'), false, 'Coffee blend options bar must not use overflowing 3-col grid inside split pane');
    assert.equal(boxesPageSrc.includes('lg:grid-cols-6'), false, 'Boxes slots grid must not crush 6 columns into narrow split pane');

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

  await h.runCheck('SMK-08: Stage 5 Desktop offline SQLite -> execute-sale E2E, 80mm thermal & Cash-Only drawer governance', async () => {
    // 1. Hardware Driver & Cash-Only Drawer Policy Verification (desktop/printer.js)
    const printerMod = requireFromCjs(path.join(h.ROOT_DIR, 'desktop', 'printer.js'));
    const {
      shouldAllowCashDrawerKick,
      isVirtualPrinterName,
      normalizeDrawerArgs,
      inlineReceiptImages,
    } = printerMod;

    // Cash-only positive cases
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'receipt', paymentMethod: 'cod', isReprint: false }), true);
    assert.equal(
      shouldAllowCashDrawerKick({
        openDrawer: true,
        mode: 'receipt',
        paymentMethod: 'split',
        paymentSplits: [{ method: 'card', amount: 100 }, { method: 'cod', amount: 50 }],
      }),
      true
    );
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'return', refundMethod: 'cash' }), true);

    // Non-cash / Reprint / Non-receipt MUST NEVER kick drawer
    for (const nonCash of ['card', 'vodafone_cash', 'instapay', 'credit', 'vip_wallet']) {
      assert.equal(
        shouldAllowCashDrawerKick({ openDrawer: true, mode: 'receipt', paymentMethod: nonCash }),
        false,
        `Drawer MUST NOT auto-kick for ${nonCash}`
      );
    }
    assert.equal(
      shouldAllowCashDrawerKick({
        openDrawer: true,
        mode: 'receipt',
        paymentMethod: 'split',
        paymentSplits: [{ method: 'card', amount: 100 }, { method: 'instapay', amount: 50 }],
      }),
      false,
      'Split without cash portion must NOT kick drawer'
    );
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'receipt', paymentMethod: 'cod', isReprint: true }), false);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'zreport', paymentMethod: 'cod' }), false);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'sticker', paymentMethod: 'cod' }), false);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'prep_ticket', paymentMethod: 'cod' }), false);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: false, mode: 'receipt', paymentMethod: 'cod' }), false);

    // Virtual printer guard & object-argument safety (no "[object Object]" printer name bug!)
    assert.equal(isVirtualPrinterName('Microsoft Print to PDF'), true);
    assert.equal(isVirtualPrinterName('OneNote (Desktop)'), true);
    assert.equal(isVirtualPrinterName('Fax'), true);
    assert.equal(isVirtualPrinterName('XP-80C'), false);
    assert.equal(isVirtualPrinterName('Rongta RP80'), false);
    assert.deepEqual(normalizeDrawerArgs({}), { printerName: '', profileId: 'strong_100ms' });
    assert.deepEqual(normalizeDrawerArgs({ printerName: 'XP-80C', profileId: 'max_200ms' }), {
      printerName: 'XP-80C',
      profileId: 'max_200ms',
    });

    // Offline 80mm thermal logo base64 inlining from local public/
    const sampleHtml = '<html><body><img src="/images/brand/hafsa-logo-icon.png" alt="logo" /></body></html>';
    const inlinedHtml = await inlineReceiptImages(sampleHtml, path.join(h.ROOT_DIR, 'public'));
    assert.ok(inlinedHtml.includes('data:image/png;base64,'), '80mm thermal receipt logo must inline to base64 offline');

    // Zero unguarded Ctrl+D / top-menu drawer bypasses
    const mainJsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/main.js'), 'utf8');
    const topMenuSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/desktop/DesktopTopRightMenus.tsx'), 'utf8');
    assert.equal(
      /!ev\.defaultPrevented\s*&&[\s\S]{0,80}openCashDrawer/.test(mainJsSrc),
      false,
      'desktop/main.js Ctrl+D must NEVER bypass Manager PIN & Audit Log'
    );
    assert.equal(
      /!ev\.defaultPrevented\s*&&[\s\S]{0,80}openCashDrawer/.test(topMenuSrc),
      false,
      'DesktopTopRightMenus.tsx must NEVER bypass Manager PIN & Audit Log'
    );

    // Desktop module size governance (all desktop/*.js <= 500 lines) & single NSIS installer config
    const desktopJsFiles = fs
      .readdirSync(path.join(h.ROOT_DIR, 'desktop'))
      .filter((f) => /\.(js|mjs)$/.test(f));
    for (const f of desktopJsFiles) {
      const lines = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop', f), 'utf8').split(/\r?\n/).length;
      assert.ok(lines <= 500, `desktop/${f} must stay <= 500 lines (currently ${lines})`);
    }
    const builderCfg = JSON.parse(fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/electron-builder.json'), 'utf8'));
    assert.equal(builderCfg.win.target.length, 1, 'electron-builder.json must emit ONE canonical Windows installer');
    assert.equal(builderCfg.win.target[0].target, 'nsis');

    // 2. End-to-End Desktop SQLite Outbox -> POST /api/pos (execute-sale offline_sync) Integration
    const { LocalOfflinePosStore } = requireFromCjs(path.join(h.ROOT_DIR, 'desktop', 'local-sqlite-store.js'));
    const tempOutboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-stage5-outbox-'));
    let store1 = null;
    let store2 = null;
    try {
      const freshDb = structuredClone(seedDb);
      const nowIso = new Date().toISOString();
      freshDb.staffAccounts = [
        {
          id: 'st-stage5-cash',
          username: 'stage5_cashier',
          displayName: 'كاشير المرحلة الخامسة',
          role: 'cashier',
          passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Stage5Pos2026'),
          active: true,
          isPrimary: true,
          createdAt: nowIso,
        },
      ];
      const prod = freshDb.products.find((p) => p.inStock && p.weights?.length > 0 && Number(p.stockKg) > 2);
      assert.ok(prod, 'Seed product with >2kg stock required for Stage 5 offline E2E');
      const wOpt = prod.weights[0];
      const stockBefore = Number(prod.stockKg);
      const qtyGrams = Number(wOpt.weightGrams || wOpt.grams || 250);
      dbStore.saveDb(freshDb);

      const loginReq = new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'stage5_cashier', password: 'Hafsa#Stage5Pos2026' }),
      });
      const loginRes = await loginRoute.POST(loginReq);
      const loginData = await loginRes.json();
      assert.equal(loginRes.status, 200);
      assert.ok(loginData.token);

      // Enqueue 2 invoices (1 cash + 1 card) in Desktop SQLite WAL store, then close & reopen (simulate reboot!)
      store1 = new LocalOfflinePosStore(tempOutboxDir);
      const invCash = {
        id: 'off-s5-1',
        orderNumber: 'POS-S5CASH1',
        clientIdempotencyKey: 'idem-stage5-cash-001',
        posOrderType: 'counter_takeaway',
        paymentMethod: 'cod',
        customerName: 'عميل أوفلاين نقدي',
        customerPhone: '01000000000',
        items: [{ productId: prod.id, productName: prod.name, weightLabel: wOpt.label, weightGrams: qtyGrams, roastOption: 'محمص', unitPrice: wOpt.price, quantity: 1 }],
        subtotal: wOpt.price,
        total: wOpt.price,
        createdAt: nowIso,
      };
      const invCard = {
        id: 'off-s5-2',
        orderNumber: 'POS-S5CARD2',
        clientIdempotencyKey: 'idem-stage5-card-002',
        posOrderType: 'counter_takeaway',
        paymentMethod: 'card',
        customerName: 'عميل أوفلاين فيزا',
        customerPhone: '01000000000',
        items: [{ productId: prod.id, productName: prod.name, weightLabel: wOpt.label, weightGrams: qtyGrams, roastOption: 'محمص', unitPrice: wOpt.price, quantity: 1 }],
        subtotal: wOpt.price,
        total: wOpt.price,
        createdAt: nowIso,
      };
      store1.enqueueInvoice(invCash);
      store1.enqueueInvoice(invCard);
      store1.close();
      store1 = null;

      // Reopen after simulated power loss
      store2 = new LocalOfflinePosStore(tempOutboxDir);
      const persistedQueue = store2.listInvoices();
      assert.equal(persistedQueue.length, 2, 'SQLite WAL outbox must survive process restart');

      const syncCall = async () => {
        const req = new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost:3000',
            Host: 'localhost:3000',
            Authorization: `Bearer ${loginData.token}`,
            'x-admin-token': loginData.token,
          },
          body: JSON.stringify({
            action: 'sync_offline_invoices',
            registerId: 'reg-1',
            invoices: persistedQueue,
          }),
        });
        const res = await posRoute.POST(req);
        return { status: res.status, data: await res.json() };
      };

      // First replay into unified executeSale({ channel: 'offline_sync' })
      const firstSync = await syncCall();
      assert.equal(firstSync.status, 200);
      assert.equal(firstSync.data.syncedCount, 2);
      assert.equal(firstSync.data.duplicateCount, 0);

      const dbAfterFirst = dbStore.getDb();
      const prodAfterFirst = dbAfterFirst.products.find((p) => p.id === prod.id);
      const expectedTotalKg = (qtyGrams * 2) / 1000;
      assert.ok(
        Math.abs(stockBefore - Number(prodAfterFirst.stockKg) - expectedTotalKg) < 0.001,
        'Offline sync must deduct exact grams via unified execute-sale'
      );

      // Every posted journal entry must remain strictly balanced (Debit === Credit)
      const syncedJournals = (dbAfterFirst.journalEntries || []).filter(
        (j) => j.referenceId === 'POS-S5CASH1' || j.referenceId === 'POS-S5CARD2'
      );
      assert.ok(syncedJournals.length >= 2, 'Offline sync must post double-entry GL journals');
      for (const j of syncedJournals) {
        assert.ok(Math.abs(Number(j.totalDebit) - Number(j.totalCredit)) < 0.01, `Unbalanced GL entry ${j.id}`);
      }

      // Second replay (network retry / duplicate click) MUST be 100% idempotent
      const secondSync = await syncCall();
      assert.equal(secondSync.status, 200);
      assert.equal(secondSync.data.duplicateCount, 2, 'Replayed offline batch must deduplicate 100%');
      const prodAfterSecond = dbStore.getDb().products.find((p) => p.id === prod.id);
      assert.equal(Number(prodAfterSecond.stockKg), Number(prodAfterFirst.stockKg), 'Duplicate replay must not double-deduct stock');

      // Clear synced keys from SQLite outbox
      const keysToRemove = firstSync.data.syncedOrders.flatMap((o) =>
        [o.orderNumber, o.id, o.clientIdempotencyKey].filter(Boolean)
      );
      const remaining = store2.removeInvoices(keysToRemove);
      assert.equal(remaining.length, 0, 'SQLite outbox must empty cleanly after verified sync');
      store2.close();
      store2 = null;
    } finally {
      try { store1?.close(); } catch {}
      try { store2?.close(); } catch {}
      try { fs.rmSync(tempOutboxDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
    }
  });

  await h.runCheck('SMK-09: Stage 6 Launch Gate — 10 UX Constitution controls, redacted backup & safe pre-launch purge', async () => {
    // 1. Structural verification of all mandatory UX Constitution launch controls
    const posSidebarSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosActiveInvoiceSidebar.tsx'), 'utf8');
    const posDirectSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosDirectSalesPage.tsx'), 'utf8');
    const mobileNavSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/MobileBottomNav.tsx'), 'utf8');
    const procSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/InternalProcurementStudio.tsx'), 'utf8');
    const opsStudioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/HafsaOperationsStudio.tsx'), 'utf8');
    const partnersSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/PartnersAndChannelsPanel.tsx'), 'utf8');

    assert.ok(posSidebarSrc.includes('isCashShort'), 'UX #6: POS cash credit-lock (isCashShort) must exist');
    assert.ok(posSidebarSrc.includes('showVip150Prompt'), 'UX #1/#6: POS 150 EGP VIP prompt must exist');
    assert.ok(posDirectSrc.includes('نفد المخزون'), 'UX #4: POS out-of-stock muscle-memory badge must exist');
    assert.ok(posDirectSrc.includes('sellByAmountMode'), 'UX #9: POS sell-by-amount audit tag must exist');
    assert.ok(mobileNavSrc.includes('grid-cols-5'), 'UX #2: Mobile 5-icon bottom nav must exist');
    assert.ok(procSrc.includes('isPriceHikeOver5'), 'UX #9: Procurement >5% price-hike alert must exist');
    assert.ok(opsStudioSrc.includes('18%'), 'UX #6: 18% minimum profit-margin floor UI must exist');
    assert.ok(partnersSrc.includes('25%'), 'UX #9: Accountant 4-partner 25% distribution panel must exist');

    // 2. Redacted Pre-Launch Reference Backup + Safe Pre-Launch Purge E2E
    const launchDb = structuredClone(seedDb);
    const nowIso = new Date().toISOString();
    launchDb.staffAccounts = [
      {
        id: 'st-launch-admin',
        username: 'launch_super',
        displayName: 'المدير العام للافتتاح',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Launch2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    if (Array.isArray(launchDb.coupons) && launchDb.coupons[0]) {
      launchDb.coupons[0].usedCount = 9;
    }
    launchDb.orders = [
      {
        id: 'ord-demo-launch-1',
        orderNumber: 'POS-DEMO01',
        orderSource: 'pos',
        status: 'delivered',
        customerName: 'عميل تجريبي',
        customerPhone: '01000000000',
        governorate: 'المنيا',
        address: 'فرع بني مزار',
        items: [],
        subtotal: 200,
        shippingCost: 0,
        discountAmount: 0,
        total: 200,
        paymentMethod: 'cod',
        createdAt: nowIso,
      },
    ];
    dbStore.saveDb(launchDb);

    const loginReq = new NextRequest('http://localhost:3000/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
      body: JSON.stringify({ username: 'launch_super', password: 'Hafsa#Launch2026!' }),
    });
    const loginData = await (await loginRoute.POST(loginReq)).json();
    assert.ok(loginData.token);

    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${loginData.token}`,
      'x-admin-token': loginData.token,
    };

    // Backup must carry Hafsa filename and redact all secrets & password hashes
    const bkpRes = await backupRoute.GET(new NextRequest('http://localhost:3000/api/admin/backup', { headers: adminHeaders }));
    assert.equal(bkpRes.status, 200);
    assert.ok((bkpRes.headers.get('content-disposition') || '').includes('hafsa-roastery-backup-'));
    const bkpPayload = await bkpRes.json();
    assert.equal(bkpPayload.redactedSecrets, true);
    assert.equal(bkpPayload.data.staffAccounts[0].passwordHash, undefined);
    assert.equal(bkpPayload.data.products.length, seedDb.products.length);

    // Purge must reject wrong password (403), then clear ALL invoice types & sequences with valid Super Admin password
    const badPurgeRes = await resetRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/reset-transactions', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          confirmationText: 'تصفير البرنامج للبدء من جديد',
          password: 'Wrong#Password999',
        }),
      })
    );
    assert.equal(badPurgeRes.status, 403, 'Pre-launch purge must reject wrong Super Admin password');

    const purgeRes = await resetRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/reset-transactions', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          confirmationText: 'تصفير البرنامج للبدء من جديد',
          password: 'Hafsa#Launch2026!',
        }),
      })
    );
    assert.equal(purgeRes.status, 200);
    const purgeJson = await purgeRes.json();
    assert.equal(purgeJson.success, true);
    assert.equal(purgeJson.preserved.productsCount, seedDb.products.length);
    assert.equal(purgeJson.preserved.categoriesCount, seedDb.categories.length);

    const afterDb = dbStore.getDb();
    assert.equal(afterDb.orders.length, 0);
    assert.equal((afterDb.posReturns || []).length, 0);
    assert.equal((afterDb.supplyInvoices || []).length, 0);
    assert.equal(Object.keys(afterDb.sequences || {}).length, 0, 'All invoice sequences must reset to 0');
    assert.equal(afterDb.journalEntries.length, 0);
    assert.equal(afterDb.stockMovements.length, 0);
    assert.equal(afterDb.coupons[0].usedCount, 0, 'Pre-launch purge must reset coupons[].usedCount to 0');
    assert.ok(afterDb.auditLogs.some((a) => a.action === 'system_reset'), 'Purge must record immutable system_reset audit log');
  });

  await h.runCheck('SMK-10: Full offline invoice + offline return (preset & manual reasons, PIN digest, SQLite WAL, live reports & offline print guard)', async () => {
    const { LocalOfflinePosStore } = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/local-sqlite-store.js'));
    const tempOutboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-offret-'));
    let store1 = null;
    let store2 = null;

    try {
      const freshDb = structuredClone(seedDb);
      const nowIso = new Date().toISOString();
      freshDb.settings = { ...(freshDb.settings || {}), managerPin: '7391' };
      freshDb.staffAccounts = [
        {
          id: 'st-offret-cashier',
          username: 'offret_cashier',
          displayName: 'كاشير اختبارات الأوفلاين والمرتجعات',
          role: 'cashier',
          passwordHash: passwordHash.hashPasswordScrypt('Hafsa#OffRet2026!'),
          active: true,
          isPrimary: false,
          createdAt: nowIso,
        },
      ];
      const baseShift = {
        id: 'shift-offret-1',
        shiftNumber: 'SH-OFFRET-1',
        registerId: 'reg-1',
        registerName: 'كاشير الفرع الرئيسي',
        cashierId: 'offret_cashier',
        cashierName: 'كاشير اختبارات الأوفلاين والمرتجعات',
        shiftPeriod: 'الوردية الصباحية',
        status: 'open',
        openingCash: 500,
        openingFloat: 500,
        cashSales: 0,
        cashSalesTotal: 0,
        cardSales: 0,
        cardSalesTotal: 0,
        vodafoneCashTotal: 0,
        instapayTotal: 0,
        expensesTotal: 0,
        cashReturnsTotal: 0,
        expectedCash: 500,
        expectedCashInDrawer: 500,
        ordersCount: 0,
        totalRevenue: 0,
        totalRawCost: 0,
        totalNetProfit: 0,
        openedAt: nowIso,
      };
      freshDb.posShifts = [baseShift];
      const prod = freshDb.products.find((p) => Number(p.stockKg || 0) >= 2 && Array.isArray(p.weights) && p.weights.length > 0);
      assert.ok(prod, 'Seed DB must have an in-stock product with weights');
      const wOpt = prod.weights[0];
      const stockBefore = Number(prod.stockKg);
      const qtyGrams = Number(wOpt.weightGrams || wOpt.grams || 250);
      const unitPrice = Number(wOpt.price);
      const expectedVerifier = managerPinMod.computeOfflineManagerPinVerifier(freshDb);
      dbStore.saveDb(freshDb);

      // 1. Login as cashier and verify GET /api/pos exposes one-way offlinePinVerifier (never plaintext PIN)
      const loginRes = await loginRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
          body: JSON.stringify({ username: 'offret_cashier', password: 'Hafsa#OffRet2026!' }),
        })
      );
      const loginData = await loginRes.json();
      assert.equal(loginRes.status, 200);
      const cashierHeaders = {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Host: 'localhost:3000',
        Authorization: `Bearer ${loginData.token}`,
        'x-admin-token': loginData.token,
      };

      const posGetRes = await posRoute.GET(new NextRequest('http://localhost:3000/api/pos', { headers: cashierHeaders }));
      assert.equal(posGetRes.status, 200);
      const posGetJson = await posGetRes.json();
      assert.equal(posGetJson.offlinePinVerifier?.verifier, expectedVerifier.verifier);
      assert.equal(posGetJson.managerPin, undefined, 'GET /api/pos must never expose plaintext managerPin');

      // 2. Create 1 offline invoice (qty 2) + 2 offline returns (1 preset restock + 1 custom manual damaged) in SQLite WAL
      const offlineInvoice = {
        id: 'off-ret-inv-1',
        orderNumber: 'POS-OFFRET1',
        clientIdempotencyKey: 'idem-offret-inv-1',
        shiftId: baseShift.id,
        registerId: 'reg-1',
        posOrderType: 'counter_takeaway',
        paymentMethod: 'cod',
        customerName: 'عميل تجربة المرتجع الأوفلاين',
        customerPhone: '01000000000',
        items: [
          {
            cartItemId: 'ci-offret-1',
            productId: prod.id,
            productName: prod.name,
            weightLabel: wOpt.label,
            customWeightGrams: qtyGrams,
            weightGrams: qtyGrams,
            roastOption: 'محمص',
            unitPrice,
            quantity: 2,
          },
        ],
        subtotal: unitPrice * 2,
        shippingCost: 0,
        discountAmount: 0,
        total: unitPrice * 2,
        createdAt: nowIso,
      };

      const presetReason = 'خطأ في الوزن أو الصنف';
      const manualReason = 'العميل طلب استبدال التحميص من غامق إلى وسط';
      const offlineReturnPreset = {
        id: 'ret-off-preset-1',
        returnNumber: 'RET-OFF-P1',
        clientIdempotencyKey: 'idem-offret-preset-1',
        orderId: offlineInvoice.id,
        orderNumber: offlineInvoice.orderNumber,
        shiftId: baseShift.id,
        registerId: 'reg-1',
        refundMethod: 'cash',
        totalRefundAmount: unitPrice,
        items: [
          {
            cartItemId: 'ci-offret-1',
            productId: prod.id,
            productName: prod.name,
            returnQty: 1,
            weightGrams: qtyGrams,
            unitLabel: wOpt.label,
            refundAmount: unitPrice,
            condition: 'restock',
          },
        ],
        reason: presetReason,
        processedBy: 'كاشير اختبارات الأوفلاين والمرتجعات',
        offlinePinDigest: expectedVerifier.verifier,
        managerPin: '7391', // Decoy: SQLite WAL store MUST strip plaintext managerPin!
        createdAt: nowIso,
      };
      const offlineReturnManual = {
        id: 'ret-off-manual-2',
        returnNumber: 'RET-OFF-M2',
        clientIdempotencyKey: 'idem-offret-manual-2',
        orderId: offlineInvoice.id,
        orderNumber: offlineInvoice.orderNumber,
        shiftId: baseShift.id,
        registerId: 'reg-1',
        refundMethod: 'cash',
        totalRefundAmount: unitPrice,
        items: [
          {
            cartItemId: 'ci-offret-1',
            productId: prod.id,
            productName: prod.name,
            returnQty: 1,
            weightGrams: qtyGrams,
            unitLabel: wOpt.label,
            refundAmount: unitPrice,
            condition: 'damaged',
          },
        ],
        reason: manualReason,
        processedBy: 'كاشير اختبارات الأوفلاين والمرتجعات',
        offlinePinDigest: expectedVerifier.verifier,
        createdAt: nowIso,
      };

      store1 = new LocalOfflinePosStore(tempOutboxDir);
      store1.enqueueInvoice(offlineInvoice);
      store1.enqueueReturn(offlineReturnPreset);
      store1.enqueueReturn(offlineReturnManual);
      store1.close();
      store1 = null;

      // Simulate PC reboot & reopen SQLite WAL store
      store2 = new LocalOfflinePosStore(tempOutboxDir);
      const persistedInvoices = store2.listInvoices();
      const persistedReturns = store2.listReturns();
      assert.equal(persistedInvoices.length, 1);
      assert.equal(persistedReturns.length, 2);
      assert.equal(store2.getEngineInfo().pendingReturnsCount, 2);
      assert.equal(
        persistedReturns.some((r) => 'managerPin' in r && r.managerPin),
        false,
        'Desktop SQLite store must strip plaintext managerPin before persistence'
      );

      // 3. Verify live offline overlay immediately projects into Invoices Table, Returns Ledger, Admin Reports & Shift Drawer
      const liveOrders = offlineStateMod.mergeOrdersWithOfflineOutbox([], persistedInvoices, persistedReturns);
      const liveReturns = offlineStateMod.mergeReturnsWithOfflineOutbox([], persistedReturns);
      const liveShift = offlineStateMod.applyOfflineDeltasToShift(baseShift, persistedInvoices, persistedReturns);
      assert.equal(liveOrders.length, 1, 'Offline invoice must appear immediately in POS & Admin orders');
      assert.equal(liveOrders[0].offlinePendingSync, true);
      assert.equal(liveOrders[0].returnedAmountTotal, unitPrice * 2, 'Offline returns must project onto parent invoice');
      assert.equal(liveReturns.length, 2, 'Both offline returns must appear immediately in Returns Ledger');
      assert.ok(liveReturns.some((r) => r.reason === presetReason));
      assert.ok(liveReturns.some((r) => r.reason === manualReason));
      assert.equal(
        liveShift.expectedCashInDrawer,
        500,
        'Live shift drawer must reflect +cashSale -cashReturns accurately while offline'
      );

      // 4. Sync invoice FIRST, then test security guards + sync both returns (preset & manual)
      const invSyncRes = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: cashierHeaders,
          body: JSON.stringify({ action: 'sync_offline_invoices', registerId: 'reg-1', invoices: persistedInvoices }),
        })
      );
      assert.equal(invSyncRes.status, 200);

      // Wrong offline PIN digest MUST be rejected (403)
      const badPinRes = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: cashierHeaders,
          body: JSON.stringify({
            action: 'sync_offline_returns',
            registerId: 'reg-1',
            returns: [{ ...persistedReturns[0], offlinePinDigest: '0'.repeat(64) }],
          }),
        })
      );
      assert.equal(badPinRes.status, 403, 'Invalid offline PIN digest must be rejected with 403');

      // Missing/blank return reason MUST be rejected (400)
      const blankReasonRes = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: cashierHeaders,
          body: JSON.stringify({
            action: 'sync_offline_returns',
            registerId: 'reg-1',
            returns: [{ ...persistedReturns[0], reason: ' ' }],
          }),
        })
      );
      assert.equal(blankReasonRes.status, 400, 'Blank return reason must be rejected with 400');

      // Valid replay of BOTH returns (preset restock + custom manual damaged)
      const syncReturnsOnce = async () => {
        const res = await posRoute.POST(
          new NextRequest('http://localhost:3000/api/pos', {
            method: 'POST',
            headers: cashierHeaders,
            body: JSON.stringify({ action: 'sync_offline_returns', registerId: 'reg-1', returns: persistedReturns }),
          })
        );
        return { status: res.status, data: await res.json() };
      };

      const retFirst = await syncReturnsOnce();
      assert.equal(retFirst.status, 200);
      assert.equal(retFirst.data.syncedCount, 2);
      assert.equal(retFirst.data.duplicateCount, 0);

      const dbAfterRet = dbStore.getDb();
      const prodAfterRet = dbAfterRet.products.find((p) => p.id === prod.id);
      const expectedNetDeductionKg = qtyGrams / 1000; // Sold 2, restocked 1, damaged 1 (not restocked)
      assert.ok(
        Math.abs(stockBefore - Number(prodAfterRet.stockKg) - expectedNetDeductionKg) < 0.001,
        'Restocked item must return to stock while damaged item must stay out of stock'
      );
      assert.ok(dbAfterRet.posReturns.some((r) => r.reason === presetReason), 'Preset reason must persist verbatim');
      assert.ok(dbAfterRet.posReturns.some((r) => r.reason === manualReason), 'Manual custom reason must persist verbatim');
      assert.ok(
        dbAfterRet.auditLogs.some((a) => String(a.summary || '').includes(manualReason)),
        'Custom manual return reason must be recorded in audit logs'
      );
      for (const j of dbAfterRet.journalEntries || []) {
        assert.ok(Math.abs(Number(j.totalDebit) - Number(j.totalCredit)) < 0.01, `Unbalanced GL entry ${j.id}`);
      }

      // Second replay MUST deduplicate 100% with zero double refund or double restock
      const retSecond = await syncReturnsOnce();
      assert.equal(retSecond.status, 200);
      assert.equal(retSecond.data.duplicateCount, 2, 'Replayed offline returns must deduplicate 100%');
      assert.equal(retSecond.data.syncedCount, 0);
      assert.equal(
        Number(dbStore.getDb().products.find((p) => p.id === prod.id).stockKg),
        Number(prodAfterRet.stockKg),
        'Duplicate offline return replay must not double-restock'
      );

      // Clear synced outboxes
      assert.equal(store2.removeInvoices([offlineInvoice.clientIdempotencyKey]).length, 0);
      assert.equal(store2.removeReturns(retFirst.data.syncedKeys).length, 0);
      store2.close();
      store2 = null;

      // 5. Structural guards for offline printing, live Admin report overlay & effortless Return UX
      const receiptSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/SupermarketReceiptModal.tsx'), 'utf8');
      const returnModalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/PosReturnModal.tsx'), 'utf8');
      const invTableSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosInvoicesTablePage.tsx'), 'utf8');
      const storeCtxSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/context/StoreContext.tsx'), 'utf8');

      assert.ok(receiptSrc.includes('silentPrintFailed'), 'Receipt modal must surface print failures instead of silently closing');
      assert.ok(receiptSrc.includes('isDesktopEnv'), 'Receipt modal must bypass network asset fetches on Desktop/offline');
      assert.ok(returnModalSrc.includes('استرجاع الفاتورة بالكامل'), 'POS Return modal must include 1-tap full invoice return');
      assert.ok(returnModalSrc.includes('+ سبب يدوي آخر'), 'POS Return modal must include dedicated custom manual reason flow');
      assert.ok(returnModalSrc.includes('initializedOrderIdRef'), 'POS Return modal must guard state against background polling resets');
      assert.equal(
        returnModalSrc.includes('}, [order, posReturns]);'),
        false,
        'POS Return modal must never re-zero quantities when posReturns reference changes on polling'
      );
      assert.ok(invTableSrc.includes('مرتجع آخر فاتورة'), 'POS Invoices page must include 1-tap last-invoice return shortcut');
      assert.ok(storeCtxSrc.includes('mergeOrdersWithOfflineOutbox'), 'StoreContext must overlay offline invoices/returns into Admin reports');
    } finally {
      try { store1?.close(); } catch {}
      try { store2?.close(); } catch {}
      try { fs.rmSync(tempOutboxDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
    }
  });

  await h.runCheck('SMK-11: Thermal receipt printing — zero top blank gap, zero bottom clipping (203-DPI ESC/POS raster + GDI CSS)', async () => {
    const escposWin = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/escpos-win.js'));
    const printerMod = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/printer.js'));

    // 1. Verify 203-DPI BGRA -> GS v 0 monochrome raster trims top/bottom blank margin & preserves 100% of tall content
    const width = 576; // 80mm thermal head (72 bytes/row)
    const height = 1400; // 175mm tall receipt bitmap
    const bitmap = Buffer.alloc(width * height * 4, 255); // pure opaque white BGRA
    const drawBlackRow = (y) => {
      for (let x = 20; x < width - 20; x++) {
        const idx = (y * width + x) * 4;
        bitmap[idx] = 0;     // B
        bitmap[idx + 1] = 0; // G
        bitmap[idx + 2] = 0; // R
        bitmap[idx + 3] = 255;
      }
    };
    // Leave 180 blank white rows at the very top, draw header at y=180, middle rows, and bottom footer at y=1250
    drawBlackRow(180);
    drawBlackRow(620);
    drawBlackRow(980);
    drawBlackRow(1250);

    const enc = escposWin.encodeBgraToEscPosRaster(bitmap, width, height, { cutPaper: true });
    assert.equal(enc.firstDarkRow, 180);
    assert.equal(enc.lastDarkRow, 1250);
    assert.ok(enc.trimmedTopRows >= 174, `Expected top blank gap trimmed (>=174 rows), got ${enc.trimmedTopRows}`);
    assert.ok(enc.heightDots >= 1250 - 180 + 1, 'Bottom rows must NEVER be clipped');
    assert.equal(enc.bytes[0], 0x1b, 'ESC/POS raster must start with ESC @ reset');
    assert.equal(enc.bytes[1], 0x40);
    // Verify GS v 0 header (1D 76 30 00 48 00 ...)
    assert.equal(enc.bytes[2], 0x1d);
    assert.equal(enc.bytes[3], 0x76);
    assert.equal(enc.bytes[4], 0x30);
    assert.equal(enc.bytes[6], 72, '80mm raster band width must be 72 bytes (576 dots)');
    // Verify partial cut command at tail (1D 56 42 08)
    const tail = Array.from(enc.bytes.slice(-4));
    assert.deepEqual(tail, [0x1d, 0x56, 0x42, 0x08], 'ESC/POS raster must end with clean feed + partial cut');

    // 2. Verify smart thermal vs virtual/A4 printer routing
    assert.equal(printerMod.isNonEscPosPrinterName('XP-80C'), false);
    assert.equal(printerMod.isNonEscPosPrinterName('Xprinter XP-N160II'), false);
    assert.equal(printerMod.isNonEscPosPrinterName('POS-80C'), false);
    assert.equal(printerMod.isNonEscPosPrinterName('EPSON TM-T20III'), false);
    assert.equal(printerMod.isNonEscPosPrinterName('Microsoft Print to PDF'), true);
    assert.equal(printerMod.isNonEscPosPrinterName('HP LaserJet Pro M404'), true);
    assert.equal(printerMod.isNonEscPosPrinterName('Canon LBP2900'), true);
    assert.equal(printerMod.isNonEscPosPrinterName('Epson L3150 EcoTank'), true);

    // 3. Verify exact @page injection replaces invalid `size: 80mm auto` and enforces overflow:visible
    const injected = printerMod.injectExactThermalPageStyle(
      '<html><head><style>@page{size:80mm auto;margin:0;}</style></head><body>ok</body></html>',
      80,
      185
    );
    assert.equal(/80mm\s+auto/i.test(injected), false, 'Invalid `80mm auto` must be stripped');
    assert.ok(injected.includes('size: 80mm 185mm'), 'Exact measured @page height must be injected');
    assert.ok(injected.includes('overflow: visible !important'));

    // 4. Structural guard across all receipt templates & print CSS (zero bottom-clipping rules)
    const docSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/receipt/ThermalReceiptDocument.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/globals.css'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/SupermarketReceiptModal.tsx'), 'utf8');
    const studioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/ReceiptSettingsStudio.tsx'), 'utf8');
    const printerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/printer.js'), 'utf8');

    assert.equal(/size\s*:\s*(80mm|58mm|\$\{m\.pageWidthCss\})\s+auto/i.test(docSrc), false, 'ThermalReceiptDocument must not emit invalid `@page size: ... auto`');
    assert.equal(docSrc.includes('overflow: hidden !important'), false, 'ThermalReceiptDocument must never clip receipt body with overflow:hidden');
    assert.equal(docSrc.includes('break-inside: avoid'), false, 'ThermalReceiptDocument must never put break-inside:avoid on body');
    assert.equal(/size\s*:\s*80mm\s+auto/i.test(cssSrc), false, 'globals.css must not emit invalid `@page size: 80mm auto`');
    assert.equal(/size\s*:\s*80mm\s+auto/i.test(printerSrc), false, 'desktop/printer.js test receipt must not emit invalid `@page size: 80mm auto`');
    assert.equal(modalSrc.includes("iframe.style.width = '0'"), false, 'SupermarketReceiptModal must not print inside a 0x0 collapsed iframe');
    assert.equal(studioSrc.includes("iframe.style.width = '0'"), false, 'ReceiptSettingsStudio must not print inside a 0x0 collapsed iframe');
  });

  await h.runCheck('SMK-12: Multiple Barcodes per Product — persistence, scanner/QR/variant resolution, collision guard, rapid append, CSV & POS checkout', async () => {
    const storeRoute = h.loadSrc('app/api/store/route.ts');
    const pricingMod = h.loadSrc('lib/pricing.ts');
    const csvMod = h.loadSrc('modules/catalog/catalog-csv.ts');
    const rapidHelpers = h.loadSrc('features/catalog/rapid-barcode/rapid-barcode.helpers.ts');

    const nowIso = new Date().toISOString();
    const freshDb = structuredClone(seedDb);
    freshDb.staffAccounts = [
      {
        id: 'st-multibc-admin',
        username: 'multibc_admin',
        displayName: 'اختبار تعدد الباركود',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#MultiBc2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    assert.ok(freshDb.products.length >= 2, 'Catalog must have at least 2 products');
    const targetOrig = structuredClone(freshDb.products[0]);
    targetOrig.stockKg = Math.max(10, Number(targetOrig.stockKg || 0));
    targetOrig.inStock = true;
    freshDb.products[0] = targetOrig;
    const otherProd = freshDb.products[1];
    dbStore.saveDb(freshDb);

    const primaryCode = '6223001110001';
    const extraCode1 = '6223001110002';
    const extraCode2Arabic = '٦٢٢٣٠٠١١١٠٠٠٣';
    const extraCode2Ascii = '6223001110003';
    const extraCode3Alpha = 'ALT-BATCH-99';
    const variant500Code = '6223001110500';
    const rapidAppendedCode = '6223001110004';

    const weightsWithVariantBc = (targetOrig.weights || []).map((w) =>
      (w.weightGrams || w.grams) === 500 ? { ...w, barcode: variant500Code } : { ...w }
    );
    const has500Variant = weightsWithVariantBc.some((w) => w.barcode === variant500Code);
    if (!has500Variant) {
      weightsWithVariantBc.push({
        id: 'w-500-mb',
        label: 'نصف كيلو (500 جم)',
        weightGrams: 500,
        grams: 500,
        price: Math.round((targetOrig.pricePerKg || 400) * 0.5),
        barcode: variant500Code,
      });
    }
    const variant500Obj = weightsWithVariantBc.find((w) => w.barcode === variant500Code);

    const updatedTarget = {
      ...targetOrig,
      barcode: primaryCode,
      // Include Eastern Arabic digits + intentional duplicate of primary & variant to verify server-side sanitization
      additionalBarcodes: [extraCode1, extraCode2Arabic, extraCode3Alpha, primaryCode, variant500Code],
      weights: weightsWithVariantBc,
    };

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'multibc_admin', password: 'Hafsa#MultiBc2026!' }),
      })
    );
    assert.equal(loginRes.status, 200);
    const { token: adminToken } = await loginRes.json();
    const adminHeaders = {
      'content-type': 'application/json',
      authorization: `Bearer ${adminToken}`,
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
    };

    // 1. Persist via PUT /api/store & reload via GET /api/store
    const putRes = await storeRoute.PUT(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          products: freshDb.products.map((p) => (p.id === targetOrig.id ? updatedTarget : p)),
        }),
      })
    );
    assert.equal(putRes.status, 200, 'PUT /api/store must persist multiple barcodes cleanly');

    const getRes = await storeRoute.GET(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'GET',
        headers: { authorization: `Bearer ${adminToken}` },
      })
    );
    assert.equal(getRes.status, 200);
    const reloadedStore = await getRes.json();
    const persisted = reloadedStore.products.find((p) => p.id === targetOrig.id);
    assert.ok(persisted, 'Updated product must exist after reload');
    assert.equal(persisted.barcode, primaryCode);
    assert.deepEqual(
      persisted.additionalBarcodes,
      [extraCode1, extraCode2Ascii, extraCode3Alpha],
      'Server must normalize Arabic digits and strip duplicates of primary/variant barcodes'
    );
    assert.equal(
      persisted.weights.find((w) => w.id === variant500Obj.id)?.barcode,
      variant500Code,
      'Per-weight variant barcode must persist cleanly'
    );
    assert.equal(pricingMod.getProductExtraBarcodesCount(persisted), 4, 'Must count 3 additional + 1 variant barcode');

    // 2. Scanner resolution via parseScaleBarcode (primary, all additional, Arabic digits, leading zero, QR, variant)
    const scanPrimary = pricingMod.parseScaleBarcode(primaryCode, reloadedStore.products);
    const scanExtra1 = pricingMod.parseScaleBarcode(extraCode1, reloadedStore.products);
    const scanExtra1LeadingZero = pricingMod.parseScaleBarcode(`0${extraCode1}`, reloadedStore.products);
    const scanExtra2Arabic = pricingMod.parseScaleBarcode(extraCode2Arabic, reloadedStore.products);
    const scanExtra3Lower = pricingMod.parseScaleBarcode(extraCode3Alpha.toLowerCase(), reloadedStore.products);
    const scanVariant500 = pricingMod.parseScaleBarcode(variant500Code, reloadedStore.products);
    const scanQrPipe = pricingMod.parseScaleBarcode(`SKU:${extraCode1}|W:350`, reloadedStore.products);
    const scanQrJson = pricingMod.parseScaleBarcode(
      JSON.stringify({ barcode: extraCode3Alpha, grams: 400 }),
      reloadedStore.products
    );

    assert.equal(scanPrimary?.product.id, targetOrig.id, 'Primary barcode must resolve');
    assert.equal(scanExtra1?.product.id, targetOrig.id, '1st additional barcode must resolve');
    assert.equal(scanExtra1?.calc.barcodeLabel, extraCode1);
    assert.equal(scanExtra1LeadingZero?.product.id, targetOrig.id, 'Leading-zero EAN/UPC variant of additional barcode must resolve');
    assert.equal(scanExtra2Arabic?.product.id, targetOrig.id, 'Eastern Arabic digits additional barcode must resolve');
    assert.equal(scanExtra3Lower?.product.id, targetOrig.id, 'Case-insensitive alphanumeric additional barcode must resolve');
    assert.equal(scanVariant500?.product.id, targetOrig.id, 'Per-weight variant barcode must resolve product');
    assert.equal(scanVariant500?.matchedVariant?.id, variant500Obj.id, 'Per-weight variant barcode must return matchedVariant');
    assert.equal(scanVariant500?.weightGrams, 500, 'Per-weight variant barcode must auto-select 500g');
    assert.equal(scanVariant500?.calc.unitPrice, variant500Obj.price, 'Per-weight variant barcode must auto-select exact variant price');
    assert.equal(scanQrPipe?.product.id, targetOrig.id);
    assert.equal(scanQrPipe?.weightGrams, 350, 'QR key-value using additional barcode must respect explicit weight');
    assert.equal(scanQrJson?.product.id, targetOrig.id);
    assert.equal(scanQrJson?.weightGrams, 400, 'JSON QR using additional barcode must respect explicit weight');

    // 3. Cross-product collision protection & substring search across ALL barcodes
    assert.equal(
      pricingMod.findProductBarcodeCollision(reloadedStore.products, otherProd.id, primaryCode)?.id,
      targetOrig.id
    );
    assert.equal(
      pricingMod.findProductBarcodeCollision(reloadedStore.products, otherProd.id, extraCode1)?.id,
      targetOrig.id,
      'Collision detector must catch duplicates against another product additionalBarcodes'
    );
    assert.equal(
      pricingMod.findProductBarcodeCollision(reloadedStore.products, otherProd.id, variant500Code)?.id,
      targetOrig.id,
      'Collision detector must catch duplicates against another product variant barcode'
    );
    assert.equal(
      pricingMod.findProductBarcodeCollision(reloadedStore.products, targetOrig.id, extraCode1),
      null,
      'Collision detector must ignore the product itself'
    );
    assert.equal(pricingMod.productMatchesBarcodeQuery(persisted, 'BATCH-99'), true);
    assert.equal(pricingMod.productMatchesBarcodeQuery(persisted, '١١١٠٠٠٣'), true);
    assert.equal(pricingMod.productMatchesBarcodeQuery(persisted, '1110500'), true);

    // 4. Rapid Barcode Tool append mode (adds 4th barcode without overwriting primary + stays pinned)
    const appendRes = rapidHelpers.processBindBarcodeUpdate({
      activeBindProduct: persisted,
      rawInputVal: rapidAppendedCode,
      bindPluValue: persisted.pluCode ? String(persisted.pluCode) : '',
      bindMode: 'append',
      stagedProducts: reloadedStore.products,
      filteredBindProducts: reloadedStore.products,
      sessionBoundIds: new Set(),
      bindFilter: 'all',
      bindSearch: '',
    });
    assert.equal(appendRes.ok, true, 'Rapid append mode must succeed');
    assert.equal(appendRes.stayPinned, true, 'Rapid append mode must keep the same product pinned');
    assert.equal(appendRes.nextCandidate?.id, targetOrig.id);
    const afterRapidAppend = appendRes.nextProducts.find((p) => p.id === targetOrig.id);
    assert.equal(afterRapidAppend.barcode, primaryCode, 'Append mode must preserve primary barcode');
    assert.ok(
      afterRapidAppend.additionalBarcodes.includes(rapidAppendedCode),
      'Append mode must add the new barcode into additionalBarcodes'
    );

    const dupAppendRes = rapidHelpers.processBindBarcodeUpdate({
      activeBindProduct: afterRapidAppend,
      rawInputVal: extraCode1,
      bindPluValue: '',
      bindMode: 'append',
      stagedProducts: appendRes.nextProducts,
      filteredBindProducts: appendRes.nextProducts,
      sessionBoundIds: appendRes.nextBound,
      bindFilter: 'all',
      bindSearch: '',
    });
    assert.equal(dupAppendRes.ok, false, 'Rapid append mode must reject already-bound barcode on same product');

    // 5. CSV export -> import round-trip preserves ALL additional barcodes
    const exportedCsv = csvMod.generateCatalogProductsCsv([afterRapidAppend], reloadedStore.categories);
    assert.ok(exportedCsv.includes('الباركودات الإضافية'), 'CSV export must include additional barcodes column');
    assert.ok(exportedCsv.includes(extraCode1) && exportedCsv.includes(rapidAppendedCode));
    const imported = csvMod.parseCatalogProductsCsv(exportedCsv, [], reloadedStore.categories);
    assert.equal(imported.createdCount, 1);
    const reimported = imported.mergedProducts[0];
    assert.equal(reimported.barcode, primaryCode);
    assert.ok(reimported.additionalBarcodes?.includes(extraCode1));
    assert.ok(reimported.additionalBarcodes?.includes(extraCode2Ascii));
    assert.ok(reimported.additionalBarcodes?.includes(extraCode3Alpha));
    assert.ok(reimported.additionalBarcodes?.includes(rapidAppendedCode));

    // 6. Real POS Checkout using scanned variant/additional barcode verifies end-to-end sale + balanced GL
    const openShiftRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-1',
          openingCash: 200,
          employeePassword: 'Hafsa#MultiBc2026!',
        }),
      })
    );
    assert.ok([200, 409].includes(openShiftRes.status));
    const stockBeforeSale = Number(dbStore.getDb().products.find((p) => p.id === targetOrig.id).stockKg || 0);
    const saleRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'create_pos_order',
          registerId: 'reg-1',
          clientIdempotencyKey: `idem-multibc-${Date.now()}`,
          paymentMethod: 'cod',
          posOrderType: 'counter_takeaway',
          paidAmount: scanVariant500.calc.unitPrice,
          items: [
            {
              cartItemId: `pos-sku-${persisted.id}-${scanVariant500.matchedVariant.id}`,
              productId: persisted.id,
              productName: persisted.name,
              weightId: scanVariant500.matchedVariant.id,
              weightLabel: scanVariant500.calc.weightLabel,
              customWeightGrams: scanVariant500.weightGrams,
              unitPrice: scanVariant500.calc.unitPrice,
              quantity: 1,
              barcodeLabel: scanVariant500.calc.barcodeLabel,
            },
          ],
        }),
      })
    );
    assert.ok([200, 201].includes(saleRes.status), `POS sale using scanned variant/multi-barcode must succeed (got ${saleRes.status})`);
    const dbAfterSale = dbStore.getDb();
    const stockAfterSale = Number(dbAfterSale.products.find((p) => p.id === targetOrig.id).stockKg || 0);
    assert.ok(
      Math.abs(stockBeforeSale - stockAfterSale - 0.5) < 0.001,
      'POS checkout via 500g variant barcode must deduct exactly 0.5 kg'
    );
    for (const j of dbAfterSale.journalEntries || []) {
      assert.ok(Math.abs(Number(j.totalDebit) - Number(j.totalCredit)) < 0.01, `Unbalanced GL entry ${j.id}`);
    }
  });

  await h.runCheck('SMK-13: Permanent Mandatory Shift Mode — multi-cashier staff creation, self-identity + password shift open & universal sale lock (Admin/Cashier/Accountant)', async () => {
    const staffRoute = h.loadSrc('app/api/admin/staff/route.ts');
    const storeRoute = h.loadSrc('app/api/store/route.ts');

    const nowIso = new Date().toISOString();
    const freshDb = structuredClone(seedDb);
    assert.equal(freshDb.settings.posWorkMode, 'shift', 'Seed store-db.json must lock posWorkMode to shift');

    const adminPass = 'Admin#Shift2026!';
    const accPass = 'Accountant#Shift2026!';
    const ahmedPass = 'Ahmed#Cash2026!';
    const mohamedPass = 'Mohamed#Cash2026!';

    freshDb.posShifts = [];
    freshDb.staffAccounts = [
      {
        id: 'st-shift-admin',
        username: 'shift_admin',
        displayName: 'مدير الفرع العام',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt(adminPass),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
      {
        id: 'st-shift-acc',
        username: 'shift_acc',
        displayName: 'المحاسب المالي',
        role: 'accountant',
        passwordHash: passwordHash.hashPasswordScrypt(accPass),
        active: true,
        isPrimary: false,
        createdAt: nowIso,
      },
    ];
    // Grant accountant cashier_portal permission to verify mandatory shift enforcement for Accountant too
    freshDb.settings = {
      ...(freshDb.settings || {}),
      posWorkMode: 'shift',
      rolePermissions: {
        ...(freshDb.settings?.rolePermissions || {}),
        accountant: ['overview', 'accounting_portal', 'cashier_portal', 'orders', 'products'],
      },
    };
    const testProd = freshDb.products.find((p) => Number(p.stockKg || 0) >= 2 && Array.isArray(p.weights) && p.weights.length > 0);
    assert.ok(testProd, 'Seed DB must have an in-stock product');
    testProd.stockKg = Math.max(10, Number(testProd.stockKg || 0));
    testProd.inStock = true;
    const testW = testProd.weights[0];
    dbStore.saveDb(freshDb);

    const loginAs = async (username, password) => {
      const res = await loginRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
          body: JSON.stringify({ username, password }),
        })
      );
      assert.equal(res.status, 200, `Login as ${username} must succeed`);
      const data = await res.json();
      return {
        'content-type': 'application/json',
        authorization: `Bearer ${data.token}`,
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
      };
    };

    const adminHeaders = await loginAs('shift_admin', adminPass);
    const accHeaders = await loginAs('shift_acc', accPass);

    // 1. Admin creates 2 separate Cashier employees via Accounts & Permissions API
    for (const emp of [
      { username: 'cashier_ahmed', displayName: 'أحمد الكاشير', password: ahmedPass },
      { username: 'cashier_mohamed', displayName: 'محمد الكاشير', password: mohamedPass },
    ]) {
      const createRes = await staffRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/staff', {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({ ...emp, role: 'cashier' }),
        })
      );
      assert.equal(createRes.status, 201, `Creating cashier ${emp.username} must succeed`);
    }

    const ahmedHeaders = await loginAs('cashier_ahmed', ahmedPass);
    const mohamedHeaders = await loginAs('cashier_mohamed', mohamedPass);

    // 2. Attempting to switch settings back to 'daily' MUST remain locked to 'shift'
    const dailyAttemptRes = await storeRoute.PUT(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ settings: { ...freshDb.settings, posWorkMode: 'daily' } }),
      })
    );
    assert.equal(dailyAttemptRes.status, 200);
    assert.equal(dbStore.getDb().settings.posWorkMode, 'shift', 'posWorkMode must remain permanently locked to shift');

    const makeSaleBody = (key) => ({
      action: 'create_pos_order',
      registerId: 'reg-1',
      clientIdempotencyKey: key,
      paymentMethod: 'cod',
      posOrderType: 'counter_takeaway',
      paidAmount: testW.price,
      items: [
        {
          cartItemId: `ci-${key}`,
          productId: testProd.id,
          productName: testProd.name,
          weightId: testW.id,
          weightLabel: testW.label,
          customWeightGrams: testW.weightGrams || testW.grams || 250,
          unitPrice: testW.price,
          quantity: 1,
        },
      ],
    });

    // 3. ALL roles (Admin, Cashier, Accountant) MUST be blocked from selling without an open shift
    for (const [label, hdrs] of [
      ['Admin', adminHeaders],
      ['Cashier Ahmed', ahmedHeaders],
      ['Accountant', accHeaders],
    ]) {
      const blockedSale = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify(makeSaleBody(`blocked-${label}`)),
        })
      );
      assert.equal(blockedSale.status, 400, `${label} must be blocked from selling without an open shift`);
      const blockedJson = await blockedSale.json();
      assert.equal(blockedJson.requiresOpenShift, true);
    }

    // 4. Shift open guards: missing password (400), wrong password (401), spoofing another user (403), missing openingCash (400)
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500 }) }))).status,
      400,
      'Missing password must be rejected with 400'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500, employeePassword: 'Wrong#Password99' }) }))).status,
      401,
      'Wrong password must be rejected with 401'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500, employeeUsername: 'cashier_mohamed', employeePassword: mohamedPass }) }))).status,
      403,
      'Opening shift under another employee username must be rejected with 403'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', employeePassword: ahmedPass }) }))).status,
      400,
      'Missing openingCash must be rejected with 400'
    );

    // 5. Cashier Ahmed opens shift with HIS OWN password -> locked to his real identity even if fake cashierName is sent
    const ahmedOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: ahmedHeaders,
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-1',
          openingCash: 500,
          cashierName: 'اسم مزيف لا يجب استخدامه',
          employeePassword: ahmedPass,
        }),
      })
    );
    assert.equal(ahmedOpenRes.status, 200);
    const ahmedOpenData = await ahmedOpenRes.json();
    assert.equal(ahmedOpenData.activeShift.cashierId, 'cashier_ahmed');
    assert.equal(ahmedOpenData.activeShift.cashierName, 'أحمد الكاشير', 'Shift must lock strictly to logged-in staff displayName');

    // Ahmed sells cleanly (201)
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify(makeSaleBody('ahmed-ok-1')) }))).status,
      201
    );

    // 6. Mohamed & Admin MUST be blocked (403) from selling while Ahmed's shift is still open on reg-1
    for (const [label, hdrs] of [['Cashier Mohamed', mohamedHeaders], ['Admin', adminHeaders]]) {
      const crossSale = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify(makeSaleBody(`cross-${label}`)),
        })
      );
      assert.equal(crossSale.status, 403, `${label} must not sell on Ahmed's open shift`);
      assert.equal((await crossSale.json()).requiresOwnShift, true);
    }

    // 7. Close Ahmed's shift -> Admin opens his own shift & sells -> Close -> Accountant opens his own shift & sells
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'close_shift', registerId: 'reg-1', actualCash: 500 + testW.price }) }))).status,
      200
    );

    const adminOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 300, employeePassword: adminPass }),
      })
    );
    assert.equal(adminOpenRes.status, 200);
    assert.equal((await adminOpenRes.json()).activeShift.cashierId, 'shift_admin');
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: adminHeaders, body: JSON.stringify(makeSaleBody('admin-ok-1')) }))).status,
      201
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ action: 'close_shift', registerId: 'reg-1', actualCash: 300 + testW.price }) }))).status,
      200
    );

    const accOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: accHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 0, employeePassword: accPass }),
      })
    );
    assert.equal(accOpenRes.status, 200);
    assert.equal((await accOpenRes.json()).activeShift.cashierId, 'shift_acc');
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: accHeaders, body: JSON.stringify(makeSaleBody('acc-ok-1')) }))).status,
      201
    );
  });
} finally {
  h.finish();
}
