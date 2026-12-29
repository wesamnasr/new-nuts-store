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

    // Guard: Supply invoices shortage PO uses Checklist + PDF/Excel export (WhatsApp PO permanently removed)
    const procurementSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/InternalProcurementStudio.tsx'), 'utf8');
    const shortagePanelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/procurement/ShortagePurchaseOrderPanel.tsx'), 'utf8');
    const shortageTableSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/procurement/ShortageChecklistTable.tsx'), 'utf8');
    assert.equal(procurementSrc.includes('wa.me'), false, 'Supply invoices shortage PO must not use WhatsApp links');
    assert.equal(procurementSrc.includes('واتساب'), false, 'Supply invoices shortage PO must remove WhatsApp labels');
    assert.ok(procurementSrc.includes('ShortagePurchaseOrderPanel'), 'InternalProcurementStudio must render ShortagePurchaseOrderPanel');
    assert.ok(shortagePanelSrc.includes('exportShortagePoPdf') && shortagePanelSrc.includes('exportShortagePoExcel') && shortageTableSrc.includes('type="checkbox"'), 'Shortage PO panel must provide product checklist + PDF and Excel export');

    // Guard: Suppliers are 100% dynamic from the Suppliers table (zero hardcoded supplier names)
    assert.equal(procurementSrc.includes('عرفات لتجارة المكسرات والبن'), false, 'No hardcoded supplier names in InternalProcurementStudio');
    assert.equal(procurementSrc.includes('مورد محمصة حفصة الرئيسي'), false, 'No hardcoded supplier names in InternalProcurementStudio');
    assert.ok(procurementSrc.includes('SuppliersDirectoryPanel'), 'InternalProcurementStudio must wire SuppliersDirectoryPanel');
    const stockOpsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/core/commands/execute-stock-ops.ts'), 'utf8');
    assert.ok(stockOpsSrc.includes("'suppliers'"), 'execute-stock-ops save_collection must support dynamic suppliers table');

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

    // Positive cases: ANY fresh invoice (all payment methods), return, expense, or purchase/supply invoice opens the drawer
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
    for (const method of ['card', 'vodafone_cash', 'instapay', 'credit', 'vip_wallet']) {
      assert.equal(
        shouldAllowCashDrawerKick({ openDrawer: true, mode: 'receipt', paymentMethod: method }),
        true,
        `Drawer must auto-kick on fresh invoice issued via ${method}`
      );
    }
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'return', refundMethod: 'cash' }), true);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'return', refundMethod: 'cash_drawer' }), true);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'expense' }), true);
    assert.equal(shouldAllowCashDrawerKick({ openDrawer: true, mode: 'supply' }), true);

    // Every ESC p / DLE DC4 drawer pulse byte MUST stay <= 0x78 (< 128) and MUST NOT prepend ESC @ (1B 40) reset
    for (const [pKey, pDef] of Object.entries(printerMod.DRAWER_PROFILES)) {
      if (!pDef.hexBytes) continue;
      assert.equal(
        pDef.hexBytes.startsWith('1B,40'),
        false,
        `Drawer profile ${pKey} must not prepend ESC @ reset before ESC p kick`
      );
      for (const hex of pDef.hexBytes.split(',')) {
        const val = parseInt(hex.trim(), 16);
        assert.ok(val < 0x80, `Drawer profile ${pKey} byte 0x${hex} must be < 0x80 for signed-char firmware safety`);
      }
    }

    // Reprints & non-financial printouts (Z-report / Sticker / Barista Prep) MUST NEVER auto-kick drawer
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
    assert.equal(builderCfg.appId, 'com.hafsaroastery.pos.desktop', 'appId must stay stable so every new installer upgrades in place');
    assert.equal(builderCfg.nsis.perMachine, true, 'NSIS must install per-machine (no per-user/all-users choice page) so upgrades replace the previous copy instead of duplicating it');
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
    const offersBundleFormSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/offers/OffersBundleForm.tsx'), 'utf8');
    const partnersSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/PartnersAndChannelsPanel.tsx'), 'utf8');

    assert.ok(posSidebarSrc.includes('isCashShort'), 'UX #6: POS cash credit-lock (isCashShort) must exist');
    assert.ok(posSidebarSrc.includes('showVip150Prompt'), 'UX #1/#6: POS 150 EGP VIP prompt must exist');
    assert.ok(posDirectSrc.includes('نفد المخزون'), 'UX #4: POS out-of-stock muscle-memory badge must exist');
    assert.ok(posDirectSrc.includes('sellByAmountMode'), 'UX #9: POS sell-by-amount audit tag must exist');
    assert.ok(mobileNavSrc.includes('grid-cols-5'), 'UX #2: Mobile 5-icon bottom nav must exist');
    assert.ok(procSrc.includes('isPriceHikeOver5'), 'UX #9: Procurement >5% price-hike alert must exist');
    assert.ok(offersBundleFormSrc.includes('18%'), 'UX #6: 18% minimum profit-margin floor UI must exist');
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

      // Missing/blank return reason MUST be rejected (400) — returns no longer require Manager PIN for cashiers, only a mandatory reason & actor audit
      const blankReasonRes = await posRoute.POST(
        new NextRequest('http://localhost:3000/api/pos', {
          method: 'POST',
          headers: cashierHeaders,
          body: JSON.stringify({
            action: 'sync_offline_returns',
            registerId: 'reg-1',
            returns: [{ ...persistedReturns[0], clientIdempotencyKey: 'idem-blank-reason-check', returnNumber: 'RET-BLANK-CHK', id: 'ret-blank-chk', reason: ' ' }],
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
    const targetIdx = freshDb.products.findIndex((p) => p.showInPos !== false && p.sellingMode !== 'unit');
    assert.ok(targetIdx >= 0, 'Catalog must have at least one POS-visible weight product');
    const targetOrig = structuredClone(freshDb.products[targetIdx]);
    targetOrig.stockKg = Math.max(10, Number(targetOrig.stockKg || 0));
    targetOrig.inStock = true;
    freshDb.products[targetIdx] = targetOrig;
    const otherProd = freshDb.products.find((p, i) => i !== targetIdx && p.showInPos !== false);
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
      managerPin: '9988',
      rolePermissions: {
        ...(freshDb.settings?.rolePermissions || {}),
        accountant: ['overview', 'accounting_portal', 'cashier_portal', 'orders', 'products'],
      },
    };
    const testProd = freshDb.products.find((p) => p.showInPos !== false && Number(p.stockKg || 0) >= 2 && Array.isArray(p.weights) && p.weights.length > 0);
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

    // 4. Shift open guards: unauthenticated (401), wrong explicit password (401), spoofing another user (403), missing openingCash (400)
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500 }) }))).status,
      401,
      'Unauthenticated shift open must be rejected with 401'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500, employeePassword: 'Wrong#Password99' }) }))).status,
      401,
      'Explicit wrong password must be rejected with 401'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500, employeeUsername: 'cashier_mohamed', employeePassword: mohamedPass }) }))).status,
      403,
      'Opening shift under another employee username must be rejected with 403'
    );
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1' }) }))).status,
      400,
      'Missing openingCash must be rejected with 400'
    );

    // 5. Cashier Ahmed opens shift instantly via his authenticated session (NO second password prompt!) -> locked to his real identity even if fake cashierName is sent
    const ahmedOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: ahmedHeaders,
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-1',
          openingCash: 500,
          cashierName: 'اسم مزيف لا يجب استخدامه',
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

    // 6. Per-User Parallel Shifts & No Duplicate Shifts for Same User:
    //    - Ahmed CANNOT open a 2nd shift while his first shift is still open (400).
    //    - Mohamed sees activeShift === null (directed to Open New Shift) until he opens his own parallel shift!
    //    - Mohamed opens his own parallel shift while Ahmed's shift remains open (2 open shifts in parallel!).
    const ahmedDupOpen = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: ahmedHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 200 }),
      })
    );
    assert.equal(ahmedDupOpen.status, 400, 'Same user must NEVER be allowed to have two open shifts simultaneously');

    const mohamedBeforeOpenGet = await (
      await posRoute.GET(new NextRequest('http://localhost:3000/api/pos?registerId=reg-1', { headers: mohamedHeaders }))
    ).json();
    assert.equal(mohamedBeforeOpenGet.activeShift, null, 'Cashier Mohamed without his own shift must see activeShift === null so UI routes to Open New Shift');
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: mohamedHeaders, body: JSON.stringify(makeSaleBody('mohamed-blocked-before-open')) }))).status,
      400,
      'Cashier Mohamed must open his own shift before selling'
    );

    const mohamedOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 500 }),
      })
    );
    assert.equal(mohamedOpenRes.status, 200, 'Cashier Mohamed must open a parallel shift while Ahmed shift is still open');
    const mohamedOpenData = await mohamedOpenRes.json();
    assert.equal(mohamedOpenData.activeShift.cashierId, 'cashier_mohamed');
    assert.equal(mohamedOpenData.openShifts.length, 2, 'Both Ahmed and Mohamed shifts must coexist in parallel');

    // Mohamed cannot close Ahmed's shift (403)
    assert.equal(
      (
        await posRoute.POST(
          new NextRequest('http://localhost:3000/api/pos', {
            method: 'POST',
            headers: mohamedHeaders,
            body: JSON.stringify({ action: 'close_shift', shiftId: ahmedOpenData.activeShift.id, actualCash: 500 }),
          })
        )
      ).status,
      403,
      'Cashier Mohamed must not be allowed to close Cashier Ahmed parallel shift'
    );

    // Mohamed sells on his own parallel shift (2 cash sales so 1 stays cash and 1 is reclassified to card + returned)
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: mohamedHeaders, body: JSON.stringify(makeSaleBody('mohamed-cash-1')) }))).status,
      201
    );
    const mohamedCrossSale = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify(makeSaleBody('cross-mohamed')),
      })
    );
    assert.equal(mohamedCrossSale.status, 201, 'Cashier Mohamed must sell on his own parallel shift');
    const mohamedSaleJson = await mohamedCrossSale.json();
    assert.equal(mohamedSaleJson.order.createdByUsername, 'cashier_mohamed', 'Invoice must record Mohamed as performing cashier');
    assert.equal(mohamedSaleJson.order.shiftId, mohamedOpenData.activeShift.id, 'Mohamed sale must attach strictly to Mohamed parallel shift');

    // 7. Cashier Direct Operations Policy: Expense (>100 EGP), Payment Correction, Return & Close Shift work WITHOUT Manager PIN (audited by actor),
    //    while Manual Discount & Manual Drawer Open strictly REQUIRE Manager PIN, and Expected Drawer Cash is visible to Cashier (without profits)
    const expNoPinRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({
          action: 'add_expense',
          registerId: 'reg-1',
          title: 'أكياس تغليف للوردية',
          amount: 250,
          category: 'packaging',
        }),
      })
    );
    assert.equal(expNoPinRes.status, 200, 'Cashier must record shift expenses directly without Manager PIN');

    const reclassNoPinRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({
          action: 'correct_payment_method',
          orderId: mohamedSaleJson.order.id,
          newPaymentMethod: 'card',
        }),
      })
    );
    assert.equal(reclassNoPinRes.status, 200, 'Cashier must fix payment method in open shift without Manager PIN');

    const retNoPinRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({
          action: 'create_return',
          registerId: 'reg-1',
          orderId: mohamedSaleJson.order.id,
          refundMethod: 'original_electronic',
          reason: 'استبدال صنف',
          items: [{ productId: testProd.id, returnQty: 1, condition: 'restock' }],
        }),
      })
    );
    assert.equal(retNoPinRes.status, 201, 'Cashier must process POS return directly without Manager PIN');

    // Manual discount & manual drawer open MUST still require Manager PIN for cashier
    const discountWithoutPin = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({ ...makeSaleBody('disc-no-pin'), cashierDiscount: 15, manualDiscountReason: 'خصم' }),
      })
    );
    assert.equal(discountWithoutPin.status, 403, 'Manual invoice discount without Manager PIN must be rejected with 403');

    const drawerWithoutPin = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: mohamedHeaders,
        body: JSON.stringify({ action: 'authorize_manual_drawer_open', registerId: 'reg-1', reason: 'فكة' }),
      })
    );
    assert.equal(drawerWithoutPin.status, 403, 'Manual drawer open without Manager PIN must be rejected with 403');

    // Cashier GET /api/pos exposes expectedCashInDrawer for Mohamed's own shift, while hiding totalNetProfit & totalRawCost
    const cashierPosGet = await (
      await posRoute.GET(new NextRequest('http://localhost:3000/api/pos?registerId=reg-1', { headers: mohamedHeaders }))
    ).json();
    const expectedCashNow = 500 + testW.price - 250;
    assert.equal(cashierPosGet.activeShift.id, mohamedOpenData.activeShift.id);
    assert.equal(cashierPosGet.activeShift.expectedCashInDrawer, expectedCashNow, 'Cashier must see accurate expectedCashInDrawer on their own shift');
    assert.equal(cashierPosGet.activeShift.totalNetProfit, undefined, 'Cashier must never see totalNetProfit');
    assert.equal(cashierPosGet.activeShift.totalRawCost, undefined, 'Cashier must never see totalRawCost');

    // Mohamed closes his parallel shift while Ahmed's shift is still open -> Ahmed's shift remains untouched!
    assert.equal(
      (
        await posRoute.POST(
          new NextRequest('http://localhost:3000/api/pos', {
            method: 'POST',
            headers: mohamedHeaders,
            body: JSON.stringify({
              action: 'close_shift',
              registerId: 'reg-1',
              actualCash: expectedCashNow,
              floatCarriedForward: 250,
            }),
          })
        )
      ).status,
      200,
      'Cashier Mohamed must close his own shift directly without Manager PIN'
    );
    const ahmedStillOpenGet = await (
      await posRoute.GET(new NextRequest('http://localhost:3000/api/pos?registerId=reg-1', { headers: ahmedHeaders }))
    ).json();
    assert.equal(ahmedStillOpenGet.activeShift?.id, ahmedOpenData.activeShift.id, 'Ahmed parallel shift must remain open after Mohamed closes his shift');

    // Admin opens a parallel shift while Ahmed's shift is still open, sells, and closes both!
    const adminOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 300 }),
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
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: ahmedHeaders, body: JSON.stringify({ action: 'close_shift', registerId: 'reg-1', actualCash: 500 + testW.price }) }))).status,
      200
    );

    const accOpenRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: accHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 0 }),
      })
    );
    assert.equal(accOpenRes.status, 200);
    assert.equal((await accOpenRes.json()).activeShift.cashierId, 'shift_acc');
    assert.equal(
      (await posRoute.POST(new NextRequest('http://localhost:3000/api/pos', { method: 'POST', headers: accHeaders, body: JSON.stringify(makeSaleBody('acc-ok-1')) }))).status,
      201
    );
  });

  await h.runCheck('SMK-14: 30-Day Offline Continuity — SQLite WAL ops/auth, Legacy Local Drain, Multi-Shift Timeline Sync & Cloud-First Guards', async () => {
    const { LocalOfflinePosStore } = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/local-sqlite-store.js'));
    const { drainLegacyLocalDbToOutbox } = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/cloud-failover.js'));
    const inventoryLedger = h.loadSrc('lib/inventory-ledger.ts');
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-30day-offline-'));
    let store1 = null;
    let store2 = null;

    try {
      const freshDb = structuredClone(seedDb);
      const nowMs = Date.now();
      const day1Iso = new Date(nowMs - 29 * 86400000).toISOString();
      const day1SaleIso = new Date(nowMs - 29 * 86400000 + 3600000).toISOString();
      const day1ExpIso = new Date(nowMs - 29 * 86400000 + 7200000).toISOString();
      const day1DropIso = new Date(nowMs - 29 * 86400000 + 9000000).toISOString();
      const day1CloseIso = new Date(nowMs - 29 * 86400000 + 18000000).toISOString();
      const day30OpenIso = new Date(nowMs - 3600000).toISOString();
      const day30SaleIso = new Date(nowMs - 1800000).toISOString();

      freshDb.posShifts = [];
      freshDb.posExpenses = [];
      freshDb.posReturns = [];
      freshDb.orders = [];
      freshDb.settings = { ...(freshDb.settings || {}), managerPin: '8426', maxCashierExpenseWithoutPin: 100 };
      freshDb.staffAccounts = [
        {
          id: 'st-30d-cash',
          username: 'cashier_30d',
          displayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
          role: 'cashier',
          passwordHash: passwordHash.hashPasswordScrypt('Hafsa#30DayPos2026!'),
          active: true,
          isPrimary: true,
          createdAt: day1Iso,
        },
      ];
      const prod = freshDb.products.find((p) => Number(p.stockKg || 0) >= 5 && Array.isArray(p.weights) && p.weights.length > 0);
      assert.ok(prod, 'Need in-stock product for 30-day offline test');
      const wOpt = prod.weights[0];
      const qtyGrams = Number(wOpt.weightGrams || wOpt.grams || 250);
      const unitPrice = Number(wOpt.price);
      const stockBefore = Number(prod.stockKg);
      const pinVerifier = managerPinMod.computeOfflineManagerPinVerifier(freshDb);
      dbStore.saveDb(freshDb);

      // 1. Online login returns salted offlineStaffVerifier (never passwordHash) & GET /api/pos sets no-store
      const loginRes = await loginRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
          body: JSON.stringify({ username: 'cashier_30d', password: 'Hafsa#30DayPos2026!' }),
        })
      );
      assert.equal(loginRes.status, 200);
      const loginData = await loginRes.json();
      assert.ok(loginData.offlineStaffVerifier?.salt && loginData.offlineStaffVerifier?.verifier?.length === 64);
      assert.equal(loginData.passwordHash, undefined);

      const cashierHeaders = {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:3000',
        Host: 'localhost:3000',
        Authorization: `Bearer ${loginData.token}`,
        'x-admin-token': loginData.token,
      };
      const posGetRes = await posRoute.GET(new NextRequest('http://localhost:3000/api/pos', { headers: cashierHeaders }));
      assert.equal(posGetRes.status, 200);
      assert.ok((posGetRes.headers.get('cache-control') || '').includes('no-store'));

      // 2. Persist 30-day offline ops + invoices + salted auth in SQLite WAL (with decoy plaintext secrets) & simulate reboot
      store1 = new LocalOfflinePosStore(path.join(tempDir, 'outbox'));
      store1.saveOfflineAuthEntry({
        username: 'cashier_30d',
        displayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        role: 'cashier',
        salt: loginData.offlineStaffVerifier.salt,
        verifier: loginData.offlineStaffVerifier.verifier,
        password: 'DECOY_PLAIN_PASSWORD',
        passwordHash: 'DECOY_SCRYPT_HASH',
      });

      const shift1Id = 'shift-off-day1-am';
      const shift2Id = 'shift-off-day30-am';
      const opOpen1 = {
        id: shift1Id,
        clientIdempotencyKey: 'idem-30d-open-1',
        opType: 'open_shift',
        createdAt: day1Iso,
        registerId: 'reg-1',
        clientShiftId: shift1Id,
        shiftNumber: 'SHIFT-OFF-D1',
        actorUsername: 'cashier_30d',
        actorDisplayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        employeePassword: 'DECOY_PLAIN_PASSWORD',
        payload: { openingCash: 500, shiftPeriod: 'الوردية الصباحية', employeePassword: 'DECOY_PLAIN_PASSWORD' },
      };
      const invDay1 = {
        id: 'off-30d-inv-1',
        orderNumber: 'POS-30D-01',
        clientIdempotencyKey: 'idem-30d-inv-1',
        shiftId: shift1Id,
        registerId: 'reg-1',
        posOrderType: 'counter_takeaway',
        paymentMethod: 'cod',
        customerName: 'عميل اليوم الأول',
        customerPhone: '01000000000',
        items: [{ productId: prod.id, productName: prod.name, weightLabel: wOpt.label, customWeightGrams: qtyGrams, weightGrams: qtyGrams, roastOption: 'محمص', unitPrice, quantity: 2 }],
        subtotal: unitPrice * 2,
        total: unitPrice * 2,
        createdAt: day1SaleIso,
      };
      const opExp1 = {
        id: 'exp-off-day1-1',
        clientIdempotencyKey: 'idem-30d-exp-1',
        opType: 'add_expense',
        createdAt: day1ExpIso,
        registerId: 'reg-1',
        clientShiftId: shift1Id,
        actorUsername: 'cashier_30d',
        actorDisplayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        offlinePinDigest: pinVerifier.verifier,
        managerPin: '8426',
        payload: { expenseId: 'exp-off-day1-1', title: 'أكياس وتغليف أوفلاين', amount: 150, category: 'packaging', managerPin: '8426' },
      };
      const opDrop1 = {
        id: 'cm-off-day1-1',
        clientIdempotencyKey: 'idem-30d-drop-1',
        opType: 'cash_movement',
        createdAt: day1DropIso,
        registerId: 'reg-1',
        clientShiftId: shift1Id,
        actorUsername: 'cashier_30d',
        actorDisplayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        offlinePinDigest: pinVerifier.verifier,
        payload: { movementId: 'cm-off-day1-1', movementType: 'cash_drop', amount: 100, reason: 'توريد منتصف اليوم' },
      };
      const expectedShift1CloseCash = 500 + unitPrice * 2 - 150 - 100;
      const opClose1 = {
        id: 'close-off-day1',
        clientIdempotencyKey: 'idem-30d-close-1',
        opType: 'close_shift',
        createdAt: day1CloseIso,
        registerId: 'reg-1',
        clientShiftId: shift1Id,
        actorUsername: 'cashier_30d',
        actorDisplayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        payload: { actualCash: expectedShift1CloseCash, floatCarriedForward: 200, notes: 'تقفيل اليوم ١ أوفلاين' },
      };
      const opOpen2 = {
        id: shift2Id,
        clientIdempotencyKey: 'idem-30d-open-30',
        opType: 'open_shift',
        createdAt: day30OpenIso,
        registerId: 'reg-1',
        clientShiftId: shift2Id,
        shiftNumber: 'SHIFT-OFF-D30',
        actorUsername: 'cashier_30d',
        actorDisplayName: 'كاشير اختبار ٣٠ يوم أوفلاين',
        payload: { openingCash: 200, shiftPeriod: 'الوردية الصباحية' },
      };
      const invDay30 = {
        id: 'off-30d-inv-2',
        orderNumber: 'POS-30D-30',
        clientIdempotencyKey: 'idem-30d-inv-30',
        shiftId: shift2Id,
        registerId: 'reg-1',
        posOrderType: 'counter_takeaway',
        paymentMethod: 'cod',
        customerName: 'عميل اليوم الثلاثين',
        customerPhone: '01000000000',
        items: [{ productId: prod.id, productName: prod.name, weightLabel: wOpt.label, customWeightGrams: qtyGrams, weightGrams: qtyGrams, roastOption: 'محمص', unitPrice, quantity: 1 }],
        subtotal: unitPrice,
        total: unitPrice,
        createdAt: day30SaleIso,
      };

      for (const op of [opOpen1, opExp1, opDrop1, opClose1, opOpen2]) store1.enqueueOp(op);
      store1.enqueueInvoice(invDay1);
      store1.enqueueInvoice(invDay30);
      store1.close();
      store1 = null;

      // Reopen after simulated 30-day restarts
      store2 = new LocalOfflinePosStore(path.join(tempDir, 'outbox'));
      const savedOps = store2.listOps();
      const savedInvs = store2.listInvoices();
      const savedAuth = store2.listOfflineAuthEntries();
      assert.equal(savedOps.length, 5);
      assert.equal(savedInvs.length, 2);
      assert.equal(savedAuth.length, 1);
      assert.equal(savedAuth[0].password, undefined, 'Offline auth cache must strip plaintext password');
      assert.equal(savedAuth[0].passwordHash, undefined, 'Offline auth cache must strip scrypt passwordHash');
      assert.equal(savedOps.some((o) => o.employeePassword || o.managerPin || o.payload?.employeePassword || o.payload?.managerPin), false, 'Offline ops must strip all plaintext secrets');

      // 3. Verify live multi-shift offline projection (Day 1 closed -> Day 30 open & active)
      const projected = offlineStateMod.projectOfflineOperationsState({
        baseActiveShift: null,
        baseShifts: [],
        baseExpenses: [],
        baseOrders: [],
        baseReturns: [],
        selectedRegisterId: 'reg-1',
        offlineOps: savedOps,
        offlineInvoices: savedInvs,
        offlineReturns: [],
      });
      assert.equal(projected.effectivePosShifts.length, 2);
      assert.equal(projected.effectiveActiveShift?.id, shift2Id, 'Day 30 shift must be the active open shift');
      assert.equal(projected.effectiveActiveShift?.expectedCashInDrawer, 200 + unitPrice);
      assert.equal(projected.effectiveSuggestedOpeningFloat, 200, 'Float carried forward from Day 1 must carry into Day 30');
      assert.equal(projected.effectivePosExpenses.length, 1);

      // 4. Verify Legacy Local DB Drain rescues old local-mode orders idempotently (zero duplicates on repeat)
      const legacyDbPath = path.join(tempDir, 'legacy-store-db.json');
      fs.writeFileSync(
        legacyDbPath,
        JSON.stringify({
          orders: [
            {
              id: 'ord-legacy-310',
              orderNumber: 'HFS-4ZBJUU',
              orderSource: 'online',
              paymentMethod: 'cod',
              customerName: 'عميل الوضع المحلي القديم',
              customerPhone: '01000000000',
              items: [{ productId: prod.id, productName: prod.name, weightLabel: wOpt.label, customWeightGrams: qtyGrams, weightGrams: qtyGrams, unitPrice, quantity: 1 }],
              subtotal: unitPrice,
              total: unitPrice,
              createdAt: day1SaleIso,
            },
          ],
        })
      );
      let mockCfg = { mode: 'remote' };
      const drain1 = drainLegacyLocalDbToOutbox({
        persistentDbPath: legacyDbPath,
        offlineStore: store2,
        readConfig: () => mockCfg,
        saveConfig: (n) => { mockCfg = n; },
      });
      const drain2 = drainLegacyLocalDbToOutbox({
        persistentDbPath: legacyDbPath,
        offlineStore: store2,
        readConfig: () => mockCfg,
        saveConfig: (n) => { mockCfg = n; },
      });
      assert.equal(drain1.drainedInvoices, 1, 'Legacy local-mode invoice must drain into SQLite outbox');
      assert.equal(drain2.drainedInvoices, 0, 'Repeat legacy drain must be 100% idempotent');

      // 5. Replay 30-day timeline in 2 separate chunks into POST /api/pos (`sync_offline_timeline`)
      const chunk1 = [
        { ...opOpen1, kind: 'open_shift' },
        { kind: 'invoice', clientIdempotencyKey: invDay1.clientIdempotencyKey, createdAt: invDay1.createdAt, payload: invDay1 },
        { ...opExp1, kind: 'add_expense' },
        { ...opDrop1, kind: 'cash_movement' },
      ];
      const chunk2 = [
        { ...opClose1, kind: 'close_shift' },
        { ...opOpen2, kind: 'open_shift' },
        { kind: 'invoice', clientIdempotencyKey: invDay30.clientIdempotencyKey, createdAt: invDay30.createdAt, payload: invDay30 },
      ];

      const postChunk = async (events) => {
        const res = await posRoute.POST(
          new NextRequest('http://localhost:3000/api/pos', {
            method: 'POST',
            headers: cashierHeaders,
            body: JSON.stringify({ action: 'sync_offline_timeline', registerId: 'reg-1', events }),
          })
        );
        return { status: res.status, data: await res.json() };
      };

      const res1 = await postChunk(chunk1);
      assert.equal(res1.status, 200);
      assert.equal(res1.data.syncedCount, 1);
      assert.equal(res1.data.syncedOpsCount, 3);
      assert.equal(res1.data.duplicateCount, 0);

      const res2 = await postChunk(chunk2);
      assert.equal(res2.status, 200);
      assert.equal(res2.data.syncedCount, 1);
      assert.equal(res2.data.syncedOpsCount, 2);
      assert.equal(res2.data.duplicateCount, 0);

      const dbAfterSync = dbStore.getDb();
      assert.equal(dbAfterSync.posShifts.length, 2, 'Both Day 1 and Day 30 shifts must exist in Cloud DB');
      const syncedShift1 = dbAfterSync.posShifts.find((s) => s.id === shift1Id);
      const syncedShift2 = dbAfterSync.posShifts.find((s) => s.id === shift2Id);
      assert.equal(syncedShift1?.status, 'closed', 'Day 1 shift must be closed with original timestamp');
      assert.equal(syncedShift1?.closedAt, day1CloseIso);
      assert.equal(syncedShift2?.status, 'open', 'Day 30 shift must remain open');
      assert.equal(dbAfterSync.posExpenses.length, 1);
      const prodAfter = dbAfterSync.products.find((p) => p.id === prod.id);
      assert.ok(Math.abs(stockBefore - Number(prodAfter.stockKg) - (qtyGrams * 3) / 1000) < 0.001, 'Exact stock must be deducted across 30-day timeline');
      assert.equal(inventoryLedger.verifyInventoryLedgerParity(dbAfterSync).ok, true, 'Inventory ledger parity must hold after 30-day sync');
      for (const j of dbAfterSync.journalEntries || []) {
        assert.ok(Math.abs(Number(j.totalDebit) - Number(j.totalCredit)) < 0.01, `Unbalanced GL entry after 30-day sync: ${j.id}`);
      }

      // Duplicate replay of BOTH chunks MUST produce 100% deduplication & zero drift
      const dup1 = await postChunk(chunk1);
      const dup2 = await postChunk(chunk2);
      assert.equal(dup1.status, 200);
      assert.equal(dup2.status, 200);
      assert.equal(dup1.data.duplicateCount, 4);
      assert.equal(dup2.data.duplicateCount, 3);
      assert.equal(Number(dbStore.getDb().products.find((p) => p.id === prod.id).stockKg), Number(prodAfter.stockKg));
      assert.equal(dbStore.getDb().orders.length, 2);

      // Structural Local-First Hub guard (`v2.0.0`): runtime-config auto-migrates legacy modes -> 'local_hub'
      const runtimeCfgSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/runtime-config.js'), 'utf8');
      assert.ok(runtimeCfgSrc.includes("merged.mode !== 'local_hub'") && runtimeCfgSrc.includes("merged.mode = 'local_hub'"));

      store2.close();
      store2 = null;
    } finally {
      try { store1?.close(); } catch {}
      try { store2?.close(); } catch {}
      try { fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
    }
  });

  await h.runCheck('SMK-15: Operations Kilo Updater — dirty-only 4-weights button activation & complete removal of bulk price edit UI', async () => {
    const kiloHelpers = h.loadSrc('features/operations/kilo-price-updater.helpers.ts');
    const opsStudioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/HafsaOperationsStudio.tsx'), 'utf8');
    const kiloPanelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/operations/KiloPriceUpdaterPanel.tsx'), 'utf8');

    // 1. Bulk price edit section & filters must be completely absent from Operations UI
    assert.equal(opsStudioSrc.includes('bulk_price_update'), false, 'Bulk price update API call must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('تطبيق التعديل الجماعي'), false, 'Bulk price update CTA must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('bulkTargetField'), false, 'Bulk target field filter must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('التعديل الجماعي'), false, 'Bulk edit copy must not remain in HafsaOperationsStudio');
    assert.ok(opsStudioSrc.includes('KiloPriceUpdaterPanel'), 'HafsaOperationsStudio must delegate kilo_updater tab to KiloPriceUpdaterPanel');

    // 2. Button in KiloPriceUpdaterPanel must be disabled unless row is dirty & valid, and ALL weighted products must display at once
    assert.ok(kiloPanelSrc.includes('disabled={isButtonDisabled}'), 'Update 4 weights button must be gated by disabled={isButtonDisabled}');
    assert.ok(kiloPanelSrc.includes('const isButtonDisabled = !rowState.canUpdate || savingProductId !== null;'), 'Button must be disabled by default and re-disabled after save');
    assert.equal(kiloPanelSrc.includes('weightProducts.slice('), false, 'KiloPriceUpdaterPanel must show all weighted products at once without arbitrary slicing');

    // 3. Unit behavior of resolveKiloRowState & updateKiloDraftsMap
    const sampleProd = seedDb.products.find((p) => p.sellingMode !== 'unit' && p.pricePerKg > 0);
    assert.ok(sampleProd, 'Need a weight product in seed DB');

    // Pristine -> disabled by default
    const pristine = kiloHelpers.resolveKiloRowState(sampleProd, undefined);
    assert.equal(pristine.isDirty, false);
    assert.equal(pristine.canUpdate, false);

    // Edit price -> enabled
    let drafts = kiloHelpers.updateKiloDraftsMap({}, sampleProd, 'pricePerKg', String(sampleProd.pricePerKg + 25));
    const editedPrice = kiloHelpers.resolveKiloRowState(sampleProd, drafts[sampleProd.id]);
    assert.equal(editedPrice.isDirty, true);
    assert.equal(editedPrice.canUpdate, true);
    assert.equal(editedPrice.previewPrice, sampleProd.pricePerKg + 25);

    // Revert price back to original -> returns to disabled and cleans draft
    drafts = kiloHelpers.updateKiloDraftsMap(drafts, sampleProd, 'pricePerKg', String(sampleProd.pricePerKg));
    assert.equal(drafts[sampleProd.id], undefined);
    assert.equal(kiloHelpers.resolveKiloRowState(sampleProd, drafts[sampleProd.id]).canUpdate, false);

    // Edit cost -> enabled
    drafts = kiloHelpers.updateKiloDraftsMap({}, sampleProd, 'costPerKg', String((sampleProd.costPerKg ?? 100) + 10));
    assert.equal(kiloHelpers.resolveKiloRowState(sampleProd, drafts[sampleProd.id]).canUpdate, true);

    // Empty or non-positive price -> stays disabled
    const emptyDrafts = kiloHelpers.updateKiloDraftsMap({}, sampleProd, 'pricePerKg', '');
    assert.equal(kiloHelpers.resolveKiloRowState(sampleProd, emptyDrafts[sampleProd.id]).canUpdate, false);
    const zeroDrafts = kiloHelpers.updateKiloDraftsMap({}, sampleProd, 'pricePerKg', '0');
    assert.equal(kiloHelpers.resolveKiloRowState(sampleProd, zeroDrafts[sampleProd.id]).canUpdate, false);

    // After save (saved product updated & draft cleared) -> returns to disabled until edited again
    const savedProd = { ...sampleProd, pricePerKg: sampleProd.pricePerKg + 25 };
    assert.equal(kiloHelpers.resolveKiloRowState(savedProd, undefined).canUpdate, false);
  });

  await h.runCheck('SMK-16: Multi-Column Excel (.xlsx) Exports, Template Round-Trip, Atomic Idempotent DB Catalog Upsert & Offline SQLite Catalog Sync', async () => {
    const excelExport = h.loadSrc('lib/excel-export.ts');
    const excelReader = h.loadSrc('lib/excel-reader.ts');
    const catalogCsv = h.loadSrc('modules/catalog/catalog-csv.ts');
    const catalogTemplate = h.loadSrc('modules/catalog/catalog-template.ts');
    const csvLib = h.loadSrc('lib/csv.ts');
    const storeRoute = h.loadSrc('app/api/store/route.ts');
    const { LocalOfflinePosStore } = requireFromCjs(path.join(h.ROOT_DIR, 'desktop/local-sqlite-store.js'));

    const freshDb = structuredClone(seedDb);
    const adminPass = 'Hafsa#ExcelAdmin2026!';
    freshDb.staffAccounts = [
      {
        id: 'st-xlsx-admin',
        username: 'xlsx_admin',
        displayName: 'مدير اختبار إكسيل',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt(adminPass),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    const untouchedProd = freshDb.products[0];
    const untouchedStockBefore = Number(untouchedProd.stockKg || 0);
    dbStore.saveDb(freshDb);

    // 1. Multi-column RTL .xlsx generation for Orders (must NEVER collapse into 1 column)
    const sampleOrder = {
      id: 'ord-xlsx-1',
      orderNumber: 'ORD-99881',
      createdAt: new Date().toISOString(),
      customerName: 'أحمد محمد',
      customerPhone: '01012345678',
      governorate: 'القاهرة',
      address: 'مدينة نصر، شارع عباس العقاد',
      items: [{ productId: untouchedProd.id, productName: untouchedProd.name, weightLabel: '250 جم', roastOption: 'محمص', quantity: 2, unitPrice: 120 }],
      subtotal: 240,
      shippingCost: 30,
      discountAmount: 0,
      total: 270,
      paymentMethod: 'cod',
      status: 'pending',
    };
    const ordersXlsx = excelExport.csvTextToXlsxUint8Array(csvLib.generateOrdersCsv([sampleOrder]), 'الطلبات', [0, 3, 4]);
    assert.equal(ordersXlsx[0], 0x50);
    assert.equal(ordersXlsx[1], 0x4b);
    const decodedOrders = await excelReader.parseSpreadsheetFileBuffer(ordersXlsx);
    assert.equal(decodedOrders.format, 'xlsx');
    assert.equal(decodedOrders.rows[0].length, csvLib.CSV_ORDER_HEADERS.length, 'Orders Excel export must have all separate columns, never 1 column');
    assert.equal(decodedOrders.rows[1][0], 'ORD-99881');
    assert.equal(decodedOrders.rows[1][3], '01012345678', 'Phone leading zero must be preserved as text');

    // 2. Blank Import Template -> Fill New Products -> Re-import (.xlsx) round-trip
    const templateSheets = catalogTemplate.buildCatalogImportTemplateSheets(freshDb.categories);
    assert.equal(templateSheets.length, 2, 'Template must contain Products sheet + Categories/Guide sheet');
    assert.equal(templateSheets[0].rows[0].length, 15, 'Template must include all 15 basic product columns');

    const filledRows = [
      ...templateSheets[0].rows, // keeps headers + 2 "مثال -" rows to prove auto-skip!
      [
        '6229991112233',
        'شوكولاتة داكنة مستوردة 90 جم',
        freshDb.categories[0].name,
        'قطعة',
        95,
        68,
        35,
        'قطعة',
        'نعم',
        'نعم',
        '6229991112244',
        '',
        'شوكولاتة بلجيكية فاخرة 70%',
        'بلجيكا',
        'جديد',
      ],
      [
        '6229994445566',
        'كاجو جامبو محمص بالملح (استيراد)',
        freshDb.categories[0].name,
        'وزن',
        760,
        590,
        12.5,
        'كجم',
        'نعم',
        'نعم',
        '',
        '88',
        'كاجو فيتنامي نخب أول',
        'فيتنام',
        'تحميص اليوم',
      ],
    ];
    const filledXlsx = excelExport.buildXlsxUint8Array([
      { name: 'تمبلت منتجات جديدة', rows: filledRows, textColumnIndices: [0, 10, 11] },
    ]);
    const decodedCatalog = await excelReader.parseSpreadsheetFileBuffer(filledXlsx);
    assert.equal(decodedCatalog.format, 'xlsx');
    assert.equal(decodedCatalog.rows[0].length, 15, 'Catalog Excel must preserve all 15 separate columns');

    const parsed = catalogCsv.parseCatalogProductsRows(decodedCatalog.rows, freshDb.products, freshDb.categories);
    assert.equal(parsed.skippedSampleCount, 2, 'Sample template rows starting with مثال - must be skipped automatically');
    assert.equal(parsed.createdCount, 2, 'Both newly filled products must be parsed as created');
    const createdUnit = parsed.touchedProducts.find((t) => t.product.barcode === '6229991112233')?.product;
    const createdWeight = parsed.touchedProducts.find((t) => t.product.barcode === '6229994445566')?.product;
    assert.ok(createdUnit && createdWeight, 'Original 13-digit barcodes must survive Excel round-trip intact');
    assert.equal(createdUnit.stockKg, 35);
    assert.equal(createdUnit.unitPrice, 95);
    assert.equal(createdUnit.unitCost, 68);
    assert.deepEqual(createdUnit.additionalBarcodes, ['6229991112244']);
    assert.equal(createdUnit.origin, 'بلجيكا');
    assert.equal(createdUnit.badge, 'جديد');
    assert.equal(createdWeight.sellingMode, 'weight');
    assert.equal(createdWeight.stockKg, 12.5);
    assert.equal(createdWeight.pluCode, 88);

    // 3. Offline SQLite WAL persistence of `catalog_import` op across crash/reopen
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-cat-offline-'));
    let offStore1 = null;
    let offStore2 = null;
    try {
      offStore1 = new LocalOfflinePosStore(tempDir);
      const batchKey = `idem-cat-smk16-${Date.now()}`;
      offStore1.enqueueOp({
        id: batchKey,
        clientIdempotencyKey: batchKey,
        opType: 'catalog_import',
        clientShiftId: 'catalog-import',
        payload: { source: 'excel_import', products: [createdUnit, createdWeight] },
      });
      offStore1.close();
      offStore1 = null;

      offStore2 = new LocalOfflinePosStore(tempDir);
      const persistedOps = offStore2.listOps();
      assert.equal(persistedOps.length, 1);
      assert.equal(persistedOps[0].opType, 'catalog_import');
      assert.equal(persistedOps[0].payload.products.length, 2);

      // 4. Reconnect Upload -> Atomic Idempotent PUT /api/store (`catalogImportBatch`)
      const loginRes = await loginRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username: 'xlsx_admin', password: adminPass }),
        })
      );
      assert.equal(loginRes.status, 200);
      const { token } = await loginRes.json();
      const authHeaders = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

      const uploadBody = JSON.stringify({
        catalogImportBatch: {
          clientIdempotencyKey: batchKey,
          source: 'excel_import',
          products: persistedOps[0].payload.products,
        },
      });
      const uploadRes1 = await storeRoute.PUT(
        new NextRequest('http://localhost:3000/api/store', { method: 'PUT', headers: authHeaders, body: uploadBody })
      );
      assert.equal(uploadRes1.status, 200);

      const dbAfter1 = dbStore.getDb();
      const savedUnit = dbAfter1.products.find((p) => p.barcode === '6229991112233');
      const savedWeight = dbAfter1.products.find((p) => p.barcode === '6229994445566');
      assert.ok(savedUnit && savedWeight, 'Both products must persist in database after upload');
      assert.equal(savedUnit.stockKg, 35);
      assert.equal(savedWeight.stockKg, 12.5);
      assert.equal(
        Number(dbAfter1.products.find((p) => p.id === untouchedProd.id).stockKg),
        untouchedStockBefore,
        'Untouched products must keep their live online stock untouched'
      );
      const openingMovements = (dbAfter1.stockMovements || []).filter(
        (m) => m.movementType === 'opening_balance' && (m.productId === savedUnit.id || m.productId === savedWeight.id)
      );
      assert.equal(openingMovements.length, 2, 'Opening stock movements must be recorded for both imported products');

      // Duplicate replay of SAME clientIdempotencyKey MUST deduplicate cleanly
      const totalProductsAfter1 = dbAfter1.products.length;
      const totalMovementsAfter1 = (dbAfter1.stockMovements || []).length;
      const uploadRes2 = await storeRoute.PUT(
        new NextRequest('http://localhost:3000/api/store', { method: 'PUT', headers: authHeaders, body: uploadBody })
      );
      assert.equal(uploadRes2.status, 200);
      const dbAfter2 = dbStore.getDb();
      assert.equal(dbAfter2.products.length, totalProductsAfter1, 'Retry must not duplicate products');
      assert.equal((dbAfter2.stockMovements || []).length, totalMovementsAfter1, 'Retry must not double opening stock');

      offStore2.removeOps([batchKey]);
      assert.equal(offStore2.listOps().length, 0);
      offStore2.close();
      offStore2 = null;
    } finally {
      try { offStore1?.close(); } catch {}
      try { offStore2?.close(); } catch {}
      try { fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
    }
  });

  await h.runCheck('SMK-17: Storefront & Landing Page Audit — Arabic search, public VIP lookup, SSR /shop, dynamic categories, cart WhatsApp parity & PWA', async () => {
    // 1. Arabic search normalization (أ/إ/آ, ة/ه, ى/ي, tashkeel, Eastern Arabic digits)
    const arabicSearch = h.loadSrc('lib/arabic-search.ts');
    assert.equal(arabicSearch.matchesArabicQuery('اكواب القهوه', 'أكواب القهوة المختصة'), true);
    assert.equal(arabicSearch.matchesArabicQuery('اسبريسو محمص', 'إسبريسو مُحمّص طازج'), true);
    assert.equal(arabicSearch.matchesArabicQuery('عسل سدر 500', 'عسل سدر جبلي ٥٠٠ جم'), true);
    assert.equal(arabicSearch.matchesArabicQuery('فستق حلبي', 'فستق حلبى محمص'), true);
    assert.equal(arabicSearch.matchesArabicQuery('كاجو', 'لوز أمريكي'), false);

    // 2. Shared Cart WhatsApp builder & dynamic lowest governorate shipping fee
    const cartWa = h.loadSrc('lib/cart-whatsapp.ts');
    assert.equal(
      cartWa.getLowestGovernorateShippingFee([
        { id: 'r1', governorate: 'القاهرة', price: 35, estimatedDays: '1-2' },
        { id: 'r2', governorate: 'أسوان', price: 85, estimatedDays: '3' },
      ]),
      35
    );
    const waUrl = cartWa.buildCartWhatsAppUrl({
      whatsappNumber: '01107677672',
      storeName: 'محمصة حفصة',
      currency: 'ج.م',
      netSubtotal: 325,
      appliedCouponCode: 'HAFSA10',
      discountAmount: 25,
      cart: [
        {
          cartItemId: 'box-1',
          productId: 'prod-box-roqan-125',
          productName: 'بوكس روقان — تصميمك الخاص',
          productImage: '/images/products/gift-box.webp',
          weightId: 'roqan_4',
          weightLabel: '4 خانات (~500 جم)',
          roastOption: 'تشكيلة فاخرة',
          unitPrice: 125,
          quantity: 1,
          isPartitionedBox: true,
          boxSlots: [
            {
              slotNumber: 1,
              slotTitle: 'خانة 1',
              productId: 'p1',
              productName: 'فستق حلبي',
              productImage: '/images/products/pistachio.webp',
              roastOption: 'محمص مملح',
            },
          ],
        },
        {
          cartItemId: 'coffee-1',
          productId: 'prod-hafsa-turkish-coffee-1',
          productName: 'توليفة القهوة الخاصة',
          productImage: '/images/products/espresso-beans.webp',
          weightId: 'w-250',
          weightLabel: '250 جم',
          roastOption: 'وسط • محوج',
          unitPrice: 225,
          quantity: 1,
          isCoffeeBlend: true,
          coffeeBlendSpec: {
            roastLevel: 'وسط',
            spicing: 'محوج بالحبهان',
            grindType: 'تركي ناعم',
            weightGrams: 250,
            baristaLabel: 'برازيلي 70% + حبشي 30% • وسط محوج',
          },
        },
      ],
    });
    const decodedWa = decodeURIComponent(waUrl);
    assert.ok(decodedWa.includes('فستق حلبي'), 'WhatsApp cart URL must preserve partitioned box slots');
    assert.ok(decodedWa.includes('برازيلي 70% + حبشي 30%'), 'WhatsApp cart URL must preserve coffee blend baristaLabel');
    assert.ok(decodedWa.includes('HAFSA10'), 'WhatsApp cart URL must preserve applied coupon code');

    // 3. Source invariants for SSR /shop, PWA manifest/SW, dynamic categories, and public VIP lookup
    const swSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'public/sw.js'), 'utf8');
    assert.ok(swSrc.includes('/manifest.webmanifest'), 'sw.js must precache /manifest.webmanifest');
    assert.equal(swSrc.includes('/manifest.json'), false, 'sw.js must not precache broken /manifest.json');

    const manifestSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'public/manifest.webmanifest'), 'utf8');
    assert.equal(manifestSrc.includes('cat-coffee-bar'), false, 'manifest.webmanifest must not link broken cat-coffee-bar');

    const navSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/Navbar.tsx'), 'utf8');
    const footerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/Footer.tsx'), 'utf8');
    assert.equal(navSrc.includes('cat-coffee-bar'), false, 'Navbar must use dynamic online categories instead of hardcoded cat-coffee-bar');
    assert.equal(navSrc.includes('hafsa-sticker-gold.png'), false, 'Navbar must use optimized .webp logo');
    assert.equal(footerSrc.includes('cat-coffee-bar'), false, 'Footer must not hardcode cat-coffee-bar');
    assert.equal(footerSrc.includes('cat-quick-cups'), false, 'Footer must not hardcode cat-quick-cups');

    const shopPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/shop/page.tsx'), 'utf8');
    assert.equal(shopPageSrc.includes("'use client'"), false, '/shop page.tsx must be an SSR Server Component');
    assert.ok(shopPageSrc.includes('ShopCatalogClient') && shopPageSrc.includes('queryStorefrontDirect'), '/shop page.tsx must hydrate ShopCatalogClient on the server via queryStorefrontDirect');

    const storeCtxSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/context/StoreContext.tsx'), 'utf8');
    assert.ok(storeCtxSrc.includes('/api/vip?phone='), 'StoreContext must fetch public VIP balance via /api/vip?phone=');

    const adminCatSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminCategoriesTab.tsx'), 'utf8');
    const sfProductsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontProductsTab.tsx'), 'utf8');
    assert.ok(adminCatSrc.includes('pendingDeleteCategory'), 'AdminCategoriesTab must support safe delete confirmation');
    assert.equal(adminCatSrc.includes('showOnline'), false, 'Category showOnline toggle must live exclusively inside StorefrontProductsTab');
    assert.ok(sfProductsSrc.includes('onToggleCategoryOnline'), 'StorefrontProductsTab must manage category online visibility');

    // 4. Mobile-first 30% font scale, sequential hero video reel, zero explanatory subtitles, and RouteScrollManager
    const layoutSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/layout.tsx'), 'utf8');
    assert.ok(layoutSrc.includes('RouteScrollManager'), 'RootLayout must mount RouteScrollManager to guarantee top-of-page scroll on /checkout transitions');
    const globalsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/globals.css'), 'utf8');
    assert.ok(globalsSrc.includes('font-size: 11.2px'), 'globals.css must apply 30% mobile font scaling (11.2px) on max-width: 767px');
    assert.equal(globalsSrc.includes('scroll-behavior: smooth'), false, 'html root must not set scroll-behavior: smooth which disrupts Next.js route scroll resets');
    const heroSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/home/HeroSection.tsx'), 'utf8');
    assert.ok(heroSrc.includes('HeroVideoReel'), 'HeroSection must render sequential HeroVideoReel');
    assert.equal(heroSrc.includes('heroDescription'), false, 'HeroSection must omit explanatory heroDescription subtitle');
    for (const clip of ['01-nuts.mp4', '02-coffee.mp4', '03-honey.mp4', '04-boxes.mp4']) {
      assert.equal(fs.existsSync(path.join(h.ROOT_DIR, 'public/videos/hero', clip)), true, `Missing sequential hero reel clip: ${clip}`);
    }
  });

  await h.runCheck('SMK-18: ERP Modules E2E — BOM search/guide, Prep/Addons POS & server pricing, Delivery/Employees page & Accounting Hub consolidation', async () => {
    const erpRoute = h.loadSrc('app/api/admin/erp-modules/route.ts');
    const saleItems = h.loadSrc('core/commands/sale-items.helper.ts');
    const accConsts = h.loadSrc('features/accounting/accounting.constants.ts');

    // 1. Seed super_admin & verify save + read for all ERP master collections
    const erpDb = structuredClone(seedDb);
    const nowIso = new Date().toISOString();
    erpDb.staffAccounts = [
      {
        id: 'st-erp-admin',
        username: 'erp_super',
        displayName: 'مدير العمليات',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Erp2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    dbStore.saveDb(erpDb);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'erp_super', password: 'Hafsa#Erp2026!' }),
      })
    );
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${loginJson.token}`,
      'x-admin-token': loginJson.token,
    };

    const saveCol = async (collection, items) => {
      const res = await erpRoute.POST(
        new NextRequest('http://localhost:3000/api/admin/erp-modules', {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({ action: 'save_collection', collection, items }),
        })
      );
      assert.equal(res.status, 200, `save_collection(${collection}) must succeed`);
      return res.json();
    };

    const customPrep = { id: 'pm-test-royal', name: 'تحويج ملكي فاخر بالهيل', groupName: 'التحويج', extraPrice: 20, active: true };
    const customAddon = { id: 'ad-test-box', name: 'تغليف VIP مذهب', extraPrice: 15, extraCost: 6, active: true };
    const customCompany = { id: 'dc-test-1', name: 'شركة سريع للتوصيل', phone: '01099887766', commissionPercent: 12, active: true };
    const customEmp = { id: 'emp-test-1', code: 'EMP-001', name: 'محمود علي', jobTitle: 'باريستا أول', phone: '01122334455', monthlySalary: 5500, active: true };
    const customExpCat = { id: 'ec-test-rent', key: 'custom_rent_test', label: 'إيجار الفرع الشهري', monthlyBudget: 8000, active: true };

    await saveCol('prepMethods', [...(erpDb.prepMethods || []), customPrep]);
    await saveCol('productAddons', [...(erpDb.productAddons || []), customAddon]);
    await saveCol('deliveryCompanies', [...(erpDb.deliveryCompanies || []), customCompany]);
    await saveCol('employees', [customEmp]);
    await saveCol('expenseCategories', [...(erpDb.expenseCategories || []), customExpCat]);

    const getRes = await erpRoute.GET(
      new NextRequest('http://localhost:3000/api/admin/erp-modules', {
        method: 'GET',
        headers: adminHeaders,
      })
    );
    assert.equal(getRes.status, 200);
    const snap = await getRes.json();
    assert.ok(snap.prepMethods.some((m) => m.id === 'pm-test-royal'), 'Saved prep method must persist');
    assert.ok(snap.productAddons.some((a) => a.id === 'ad-test-box'), 'Saved product addon must persist');
    assert.ok(snap.deliveryCompanies.some((c) => c.id === 'dc-test-1' && c.phone === '01099887766'), 'Saved delivery partner must persist');
    assert.ok(snap.employees.some((e) => e.id === 'emp-test-1' && e.phone === '01122334455'), 'Saved employee must persist');
    assert.ok(snap.expenseCategories.some((ec) => ec.key === 'custom_rent_test' && ec.monthlyBudget === 8000), 'Saved expense category must persist');

    // 2. Verify server-side POS valuation charges BOTH paid prepMethod AND paid productAddon
    const updatedDb = dbStore.getDb();
    const weightProd = updatedDb.products.find((p) => p.sellingMode !== 'unit' && p.pricePerKg > 0);
    assert.ok(weightProd, 'Need weight product for valuation check');
    const baseQuarter = Math.round(weightProd.pricePerKg * 0.25);
    const valued = saleItems.resolvePosItemServerValuation(
      updatedDb,
      {
        cartItemId: 'ci-prep-test',
        productId: weightProd.id,
        productName: weightProd.name,
        weightId: 'scale-250',
        weightLabel: '250 جم',
        roastOption: customPrep.name,
        customWeightGrams: 250,
        unitPrice: baseQuarter + customPrep.extraPrice + customAddon.extraPrice,
        quantity: 1,
        selectedAddons: [{ id: customAddon.id, name: customAddon.name, extraPrice: customAddon.extraPrice }],
      },
      false
    );
    assert.equal(valued.error, undefined);
    assert.equal(
      valued.unitPrice,
      baseQuarter + customPrep.extraPrice + customAddon.extraPrice,
      'Server POS valuation must include both paid prepMethod extraPrice and productAddon extraPrice'
    );

    // 3. Verify custom expense category works in add_expense and resolves to Arabic label
    const expRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'add_expense',
          title: 'سداد إيجار شهر مارس',
          amount: 4000,
          category: 'custom_rent_test',
        }),
      })
    );
    assert.equal(expRes.status, 200, 'Recording expense with custom category key must succeed');
    assert.equal(
      accConsts.resolveExpenseCategoryLabel('custom_rent_test', snap.expenseCategories),
      'إيجار الفرع الشهري',
      'Custom expense category key must resolve to its Arabic label'
    );

    // 3b. Verify Accounting Expenses NEVER touch an open POS drawer & Accountant RBAC (record allowed, lock/delete/approve 403)
    const treasuryRoute = h.loadSrc('app/api/admin/treasury/route.ts');
    const supplyRouteAcc = h.loadSrc('app/api/supply-invoices/route.ts');
    const dbForAcc = dbStore.getDb();
    dbForAcc.staffAccounts.push({
      id: 'st-acc-hub-1',
      username: 'acc_hub_tester',
      displayName: 'محاسب الاختبار',
      role: 'accountant',
      passwordHash: passwordHash.hashPasswordScrypt('Hafsa#AccHub2026!'),
      active: true,
      createdAt: new Date().toISOString(),
    });
    dbForAcc.supplyInvoices = [
      {
        id: 'sup-inv-fifo-1',
        invoiceNumber: 'SUP-FIFO-1',
        supplierId: 'sup-fifo',
        supplierName: 'مورد المكسرات المعتمد',
        status: 'approved',
        items: [],
        subtotalAmount: 3000,
        totalAmount: 3000,
        paidAmount: 0,
        remainingAmount: 3000,
        paymentStatus: 'unpaid',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'sup-inv-pending-1',
        invoiceNumber: 'SUP-PEND-1',
        supplierId: 'sup-fifo',
        supplierName: 'مورد المكسرات المعتمد',
        status: 'pending',
        items: [],
        subtotalAmount: 1000,
        totalAmount: 1000,
        createdAt: new Date().toISOString(),
      },
    ];
    dbStore.saveDb(dbForAcc);

    const accLoginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'acc_hub_tester', password: 'Hafsa#AccHub2026!' }),
      })
    );
    assert.equal(accLoginRes.status, 200, 'Accountant login must succeed');
    const accToken = (await accLoginRes.json()).token;
    const accHubHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${accToken}`,
      'x-admin-token': accToken,
    };

    // Open a POS shift with 600 EGP float
    const openShRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ action: 'open_shift', registerId: 'reg-1', openingCash: 600 }),
      })
    );
    assert.equal(openShRes.status, 200);

    // Accountant records 1500 EGP expense from instapay_bank -> open POS shift drawer MUST stay untouched at 600 EGP!
    const accExpRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: accHubHeaders,
        body: JSON.stringify({
          action: 'add_expense',
          sourceScope: 'accounting',
          accountId: 'instapay_bank',
          title: 'فاتورة كهرباء المحمصة',
          amount: 1500,
          category: 'custom_rent_test',
        }),
      })
    );
    assert.equal(accExpRes.status, 200, 'Accountant must record accounting expense from chosen account');
    const accExpJson = await accExpRes.json();
    assert.equal(accExpJson.expense.shiftId, undefined, 'Accounting expense must NEVER attach to open POS shift');
    assert.equal(accExpJson.expense.accountId, 'instapay_bank');
    const openShiftNow = dbStore.getDb().posShifts.find((s) => s.status === 'open');
    assert.equal(openShiftNow.expectedCashInDrawer, 600, 'Open POS shift drawer cash must remain 100% untouched by accounting expenses');

    // Accountant records treasury voucher (201) & FIFO supplier payment (200), but gets 403 on Period Lock, Delete Expense, and Approve Supply
    const accVoucherRes = await treasuryRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/treasury', {
        method: 'POST',
        headers: accHubHeaders,
        body: JSON.stringify({ accountId: 'main_safe', direction: 'in', category: 'owner_deposit', amount: 5000, title: 'تمويل خزينة' }),
      })
    );
    assert.equal(accVoucherRes.status, 200, 'Accountant must be allowed to record treasury vouchers');

    const accSupPayRes = await supplyRouteAcc.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: accHubHeaders,
        body: JSON.stringify({
          action: 'record_supplier_account_payment',
          supplierId: 'sup-fifo',
          amount: 1200,
          accountId: 'main_safe',
        }),
      })
    );
    assert.equal(accSupPayRes.status, 200, 'Accountant must be allowed to record direct supplier payments');
    assert.equal(dbStore.getDb().supplyInvoices.find((i) => i.id === 'sup-inv-fifo-1').remainingAmount, 1800);

    assert.equal(
      (
        await treasuryRoute.POST(
          new NextRequest('http://localhost:3000/api/admin/treasury', {
            method: 'POST',
            headers: accHubHeaders,
            body: JSON.stringify({ action: 'set_accounting_lock_date', accountingLockDate: '2026-01-01' }),
          })
        )
      ).status,
      403,
      'Accountant must get 403 when attempting to lock accounting periods'
    );
    assert.equal(
      (
        await posRoute.POST(
          new NextRequest('http://localhost:3000/api/pos', {
            method: 'POST',
            headers: accHubHeaders,
            body: JSON.stringify({ action: 'delete_expense', expenseId: accExpJson.expense.id }),
          })
        )
      ).status,
      403,
      'Accountant must get 403 when attempting to delete an expense'
    );
    assert.equal(
      (
        await supplyRouteAcc.PATCH(
          new NextRequest('http://localhost:3000/api/supply-invoices', {
            method: 'PATCH',
            headers: accHubHeaders,
            body: JSON.stringify({ invoiceId: 'sup-inv-pending-1', status: 'approved' }),
          })
        )
      ).status,
      403,
      'Accountant must get 403 when attempting to approve a supply invoice'
    );

    // 4. Structural checks for UI navigation & module extraction
    const erpStudioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/ErpMasterModulesStudio.tsx'), 'utf8');
    const bomSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/operations/BomRecipesSection.tsx'), 'utf8');
    const posDirectSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosDirectSalesPage.tsx'), 'utf8');
    const navSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/admin/admin.nav.tsx'), 'utf8');
    const hubSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/AccountingHubWorkspace.tsx'), 'utf8');
    const hrPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/hr-delivery/DeliveryAndEmployeesWorkspace.tsx'), 'utf8');

    assert.equal(erpStudioSrc.includes('hr_delivery'), false, 'HR/Delivery/Expenses tab must be removed from ErpMasterModulesStudio');
    assert.ok(bomSrc.includes('parentSearch') && bomSrc.includes('rawSearch') && bomSrc.includes('recipeSearch'), 'BOM must provide search for sold item, raw ingredient, and saved recipes');
    assert.equal(posDirectSrc.includes('prepMethods.slice(0, 8)'), false, 'POS must not hide prep methods past 8 items');
    assert.ok(navSrc.includes("id: 'supply_invoices'") && navSrc.includes("group: 'inventory'"), 'supply_invoices must live cleanly in the inventory sidebar group, separated from Accounting');
    assert.equal(navSrc.includes("id: 'coupons'"), false, 'coupons must be removed from standalone sidebar nav');
    assert.ok(navSrc.includes("id: 'storefront_cms'") && navSrc.includes("label: 'المتجر الإلكتروني'"), 'Sidebar must expose standalone المتجر الإلكتروني page');
    assert.equal(navSrc.includes("id: 'shipping'"), false, 'shipping must be consolidated under storefront_cms');
    assert.equal(navSrc.includes("id: 'reviews'"), false, 'reviews must be consolidated under offers');
    assert.ok(navSrc.includes("id: 'offers'") && navSrc.includes("label: 'العروض'"), 'Sidebar must expose unified العروض page');
    assert.ok(navSrc.includes("label: 'المحاسبة'"), 'Sidebar must expose unified المحاسبة page');
    assert.ok(navSrc.includes("id: 'hr_delivery'") && navSrc.includes("label: 'شركاء التوصيل والموظفين'"), 'Sidebar must expose dedicated شركاء التوصيل والموظفين page');
    assert.ok(
      hubSrc.includes('ملخص الأرباح والدخل') &&
        hubSrc.includes('الخزينة والحسابات') &&
        hubSrc.includes('المصروفات وبنودها') &&
        hubSrc.includes('حسابات الموردين والذمم') &&
        hubSrc.includes('سجل الورديات وتقارير الإغلاق') &&
        !hubSrc.includes('SupplyInvoicesApprovalModule') &&
        !hubSrc.includes('الكوبونات والعروض'),
      'AccountingHubWorkspace must expose the 5 practical owner accounting tabs and exclude supply_invoices & coupons'
    );
    assert.ok(hrPageSrc.includes('delivery_partners') && hrPageSrc.includes('employees'), 'DeliveryAndEmployeesWorkspace must separate delivery partners and employees into two dedicated tabs');

    // 5. Structural checks for Unified Offers Hub (العروض), Standalone Storefront (المتجر الإلكتروني) & Zero-Duplication
    const offersHubSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/offers/AdminOffersHub.tsx'), 'utf8');
    const opsStudioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/HafsaOperationsStudio.tsx'), 'utf8');
    const prodStorefrontSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductStorefrontTab.tsx'), 'utf8');
    const permsMod = h.loadSrc('lib/permissions.ts');

    const storefrontCmsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/StorefrontCmsWorkspace.tsx'), 'utf8');
    const storefrontProductsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontProductsTab.tsx'), 'utf8');
    const storefrontCheckoutSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontCheckoutPaymentTab.tsx'), 'utf8');
    const shippingTabSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/AdminShippingTab.tsx'), 'utf8');
    const prodBasicSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductBasicTab.tsx'), 'utf8');
    const prodAdvSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductAdvancedTab.tsx'), 'utf8');
    const prodTableSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductsTable.tsx'), 'utf8');
    const prodDrawerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductDetailDrawer.tsx'), 'utf8');

    assert.ok(
      offersHubSrc.includes('OffersBundlesPanel') &&
        offersHubSrc.includes('OffersProductDiscountsPanel') &&
        offersHubSrc.includes('AdminCouponsTab') &&
        offersHubSrc.includes('OffersAdsMarketingPanel') &&
        offersHubSrc.includes('OffersVipClubPanel') &&
        offersHubSrc.includes('AdminReviewsTab'),
      'AdminOffersHub must consolidate bundles, discounts, coupons, ads/marketing, VIP, and reviews'
    );
    assert.equal(offersHubSrc.includes('StorefrontCmsWorkspace'), false, 'StorefrontCmsWorkspace must be separated out of AdminOffersHub into its own standalone section');
    assert.ok(
      storefrontCmsSrc.includes('StorefrontLandingTab') &&
        storefrontCmsSrc.includes('StorefrontThemeTab') &&
        storefrontCmsSrc.includes('StorefrontProductsTab') &&
        storefrontCmsSrc.includes('StorefrontLocalDeliveryTab') &&
        storefrontCmsSrc.includes('StorefrontCheckoutPaymentTab') &&
        storefrontCheckoutSrc.includes('AdminShippingTab'),
      'Standalone StorefrontCmsWorkspace must unify landing, theme, products/categories, local delivery, and checkout/shipping'
    );
    assert.equal(storefrontProductsSrc.includes('allowOutOfStockSale'), false, 'allowOutOfStockSale must not be duplicated inside StorefrontProductsTab (single source in Settings)');
    assert.equal(shippingTabSrc.includes('embeddedInStorefront'), false, 'Dead !embeddedInStorefront duplicate branch must be removed from AdminShippingTab');
    assert.equal(shippingTabSrc.includes('freeShipLocalDraft'), false, 'Duplicate shipping threshold drafts must be removed from AdminShippingTab');
    assert.equal(prodBasicSrc.includes('showOnline'), false, 'showOnline must be removed from AdminProductBasicTab (exclusively in Storefront)');
    assert.equal(prodAdvSrc.includes('editingProduct.slug'), false, 'Storefront URL slug input must be removed from AdminProductAdvancedTab (exclusively in Storefront)');
    assert.equal(prodTableSrc.includes('showOnline'), false, 'Bulk showOnline toggles must be removed from AdminProductsTable (exclusively in Storefront)');
    assert.equal(prodDrawerSrc.includes('showOnline'), false, 'showOnline toggle must be removed from AdminProductDetailDrawer (exclusively in Storefront)');
    assert.equal(opsStudioSrc.includes('partner4_promos'), false, 'partner4_promos must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('vip_cashier'), false, 'vip_cashier must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('qr_codes'), false, 'qr_codes must be removed from HafsaOperationsStudio');
    assert.equal(opsStudioSrc.includes('wesam_marketing'), false, 'wesam_marketing must be removed from HafsaOperationsStudio');
    assert.equal(prodStorefrontSrc.includes('ProductAdStudioEditor'), false, 'ProductAdStudioEditor must be moved exclusively to Offers Hub');
    assert.equal(permsMod.hasRolePermission('accountant', 'offers', seedDb.settings), false, 'Offers Hub must default to Super Admin only (hidden from accountant by default)');
    assert.equal(permsMod.hasRolePermission('super_admin', 'offers', seedDb.settings), true, 'Super Admin must have full access to Offers Hub');
    assert.equal(permsMod.hasRolePermission('accountant', 'storefront_cms', seedDb.settings), false, 'Standalone Storefront CMS must default to Super Admin only');
    assert.equal(permsMod.hasRolePermission('super_admin', 'storefront_cms', seedDb.settings), true, 'Super Admin must have full access to Standalone Storefront CMS');
  });

  await h.runCheck('SMK-19: Admin Settings audit — role credentials scrypt sync + session rotation + polling guard + controlled forms', async () => {
    const storeRoute = h.loadSrc('app/api/store/route.ts');
    const authMod = h.loadSrc('lib/auth.ts');
    const dbMod = h.loadSrc('lib/db.ts');
    const db = dbMod.getDb();

    const adminAcc = db.staffAccounts.find(
      (a) => a.isPrimary && a.role === 'super_admin' && !a.isImmutableSuperAdmin
    );
    assert.ok(adminAcc, 'Primary super_admin account must exist');
    const adminToken = authMod.generateAdminToken(adminAcc.passwordHash, 'super_admin', {
      staffId: adminAcc.id,
      username: adminAcc.username,
      displayName: adminAcc.displayName,
    }).token;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      origin: 'http://localhost:3000',
    };

    // 1. Weak cashier password MUST be rejected (400) without mutating staffAccounts
    const weakRes = await storeRoute.PUT(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          settings: { ...db.settings, cashierPassword: '123' },
        }),
      })
    );
    assert.equal(weakRes.status, 400, 'Weak password in Settings Security tab must be rejected with 400');

    // 2. Strong cashier username & password MUST update staffAccounts with scrypt hash & zero plaintext in db.settings
    const newCashierPass = 'Cashier#2026Safe';
    const okCashierRes = await storeRoute.PUT(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          settings: {
            ...db.settings,
            cashierUsername: 'cashier_pos_audited',
            cashierPassword: newCashierPass,
            requireElectronicPaymentRef: false,
            thermalPaperWidthMm: 58,
          },
        }),
      })
    );
    assert.equal(okCashierRes.status, 200, 'Valid role credentials & settings update must succeed');
    const updatedDb = dbMod.getDb();
    assert.equal(updatedDb.settings.cashierPassword, undefined, 'Plaintext password must NEVER persist in db.settings');
    assert.equal(updatedDb.settings.cashierUsername, 'cashier_pos_audited', 'settings.cashierUsername must sync');
    assert.equal(updatedDb.settings.requireElectronicPaymentRef, false, 'requireElectronicPaymentRef toggle must persist');
    assert.equal(updatedDb.settings.thermalPaperWidthMm, 58, 'thermalPaperWidthMm must persist');
    const updatedCashier = updatedDb.staffAccounts.find((a) => a.isPrimary && a.role === 'cashier');
    assert.ok(updatedCashier, 'Primary cashier account must exist');
    assert.equal(updatedCashier.username, 'cashier_pos_audited', 'Primary cashier username must update in staffAccounts');
    assert.equal(
      authMod.verifyPasswordConstantTime(newCashierPass, updatedCashier.passwordHash),
      true,
      'New cashier password must verify against scrypt hash in staffAccounts'
    );

    // 3. Updating logged-in super_admin password MUST emit x-new-admin-token so session never drops
    const newAdminPass = 'Admin#2026Rotated';
    const selfRotateRes = await storeRoute.PUT(
      new NextRequest('http://localhost:3000/api/store', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          settings: { ...updatedDb.settings, adminPassword: newAdminPass },
        }),
      })
    );
    assert.equal(selfRotateRes.status, 200, 'Self super_admin password rotation via Settings must succeed');
    const rotatedHeader = selfRotateRes.headers.get('x-new-admin-token');
    assert.ok(rotatedHeader && rotatedHeader.length > 20, 'PUT /api/store must emit x-new-admin-token on self credential update');
    assert.equal(
      authMod.verifyAdminToken(rotatedHeader),
      true,
      'Emitted x-new-admin-token must verify immediately against updated passwordHash'
    );

    // 4. UI Structural Guards across Settings & Storefront CMS Reorganization
    const settingsTabSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/AdminSettingsTab.tsx'), 'utf8');
    const branchPanelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/SettingsBranchAndBlueprintPanel.tsx'), 'utf8');
    const paymentPanelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/SettingsPaymentHardwarePanel.tsx'), 'utf8');
    const notifyCfgSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/lib/notification-config.ts'), 'utf8');
    const tgTestSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/api/admin/telegram-test/route.ts'), 'utf8');
    const waTestSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/api/admin/whatsapp-test/route.ts'), 'utf8');
    const desktopUpdSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/SettingsDesktopUpdatesPanel.tsx'), 'utf8');
    const backupPanelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/SettingsBackupPanel.tsx'), 'utf8');
    const themeTabSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontThemeTab.tsx'), 'utf8');
    const localDelivSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontLocalDeliveryTab.tsx'), 'utf8');
    const checkoutPaySrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/StorefrontCheckoutPaymentTab.tsx'), 'utf8');
    const formGuardsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/lib/form-guards.ts'), 'utf8');
    const storeUpdateSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/core/commands/store-update.helper.ts'), 'utf8');

    assert.ok(settingsTabSrc.includes('lastSettingsSigRef'), 'AdminSettingsTab must guard unsaved edits against 20s polling resets');
    assert.ok(settingsTabSrc.includes("id: 'desktop_updates'") && settingsTabSrc.includes('SettingsDesktopUpdatesPanel'), 'Desktop Auto-Update must live in its own dedicated Settings sub-tab');
    assert.equal(settingsTabSrc.includes("id: 'security'"), false, 'Duplicate Security Accounts tab must be removed from Settings (consolidated in Accounts & Permissions)');
    assert.equal(settingsTabSrc.includes('taxActive'), false, 'Brittle taxActive sub-tab guard must be replaced with controlled PaymentHardwareDraft');
    assert.equal(settingsTabSrc.includes('setThemeOverride'), false, 'Unused setThemeOverride prop must be removed from AdminSettingsTab');
    assert.equal(branchPanelSrc.includes('enableVillageBatches'), false, 'enableVillageBatches must be moved out of Settings into StorefrontLocalDeliveryTab');
    assert.ok(desktopUpdSrc.includes('/api/desktop-update'), 'SettingsDesktopUpdatesPanel must expose live manifest check');
    assert.equal(paymentPanelSrc.includes('defaultChecked'), false, 'SettingsPaymentHardwarePanel must be 100% controlled (no stale defaultChecked)');
    assert.equal(paymentPanelSrc.includes('instapayAddress'), false, 'Online payment credentials must be moved out of SettingsPaymentHardwarePanel into Storefront CMS');
    assert.equal(paymentPanelSrc.includes('function parseNonNegNum'), false, 'parseNonNegNum must not be duplicated in SettingsPaymentHardwarePanel');
    assert.equal(localDelivSrc.includes('function parseNonNegNum'), false, 'parseNonNegNum must not be duplicated in StorefrontLocalDeliveryTab');
    assert.equal(checkoutPaySrc.includes('function parseNonNegNum'), false, 'parseNonNegNum must not be duplicated in StorefrontCheckoutPaymentTab');
    assert.ok(formGuardsSrc.includes('export function parseNonNegNum') && formGuardsSrc.includes('export function sanitizeDecimalInput'), 'Single shared parseNonNegNum & sanitizeDecimalInput must live in src/lib/form-guards.ts');
    assert.equal(settingsTabSrc.includes("id: 'telegram'"), false, 'Sensitive Telegram/WhatsApp notification settings must be hidden from Admin UI');
    assert.equal(settingsTabSrc.includes('telegramBotToken'), false, 'AdminSettingsTab must never render or submit notification secrets');
    assert.ok(notifyCfgSrc.includes('LOCKED_NOTIFICATION_SETTINGS_KEYS') && notifyCfgSrc.includes('process.env.TELEGRAM_BOT_TOKEN') && notifyCfgSrc.includes('process.env.WHATSAPP_API_KEY'), 'Notification credentials must resolve strictly from server env vars');
    assert.ok(tgTestSrc.includes('403') && waTestSrc.includes('403'), 'Locked Telegram/WhatsApp test endpoints must reject client credential overrides with 403');
    assert.ok(storeUpdateSrc.includes('LOCKED_NOTIFICATION_SETTINGS_KEYS'), 'store-update.helper must block and purge locked notification keys from DB settings');
    const cmsDraftsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/storefront/cms/useStorefrontCmsDrafts.ts'), 'utf8');
    const cmsWorkspaceSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/StorefrontCmsWorkspace.tsx'), 'utf8');
    assert.ok(themeTabSrc.includes('handleBorderRadiusDraft') && themeTabSrc.includes('onSave') && themeTabSrc.includes('onReset'), 'Border radius toggle in StorefrontThemeTab must update draft with explicit save/reset');
    assert.ok(cmsDraftsSrc.includes('themeConfig: themeDraft') && cmsDraftsSrc.includes('onUpdateStorePayload'), 'StorefrontThemeTab draft changes must persist cleanly via useStorefrontCmsDrafts upon save');
    assert.ok(cmsWorkspaceSrc.includes('StorefrontLivePreviewPane'), 'StorefrontCmsWorkspace must mount StorefrontLivePreviewPane for draft-first testing');
    assert.ok(localDelivSrc.includes('bandarZones') && localDelivSrc.includes('villageZones') && localDelivSrc.includes('deliveryBatches') && localDelivSrc.includes('minOrderVillages') && localDelivSrc.includes('enableVillageBatches'), 'Local delivery geography, batches & enableVillageBatches toggle must live in StorefrontLocalDeliveryTab');
    assert.ok(checkoutPaySrc.includes('instapayAddress') && checkoutPaySrc.includes('vodafoneCashNumber') && checkoutPaySrc.includes('AdminShippingTab'), 'Online payment credentials and 27-governorates shipping table must be unified in StorefrontCheckoutPaymentTab');
    assert.ok(storeUpdateSrc.includes("'bandarZones'") && storeUpdateSrc.includes("'deliveryBatches'") && storeUpdateSrc.includes("'instapayAddress'") && storeUpdateSrc.includes('safePatch.themeConfig'), 'STOREFRONT_CMS_KEYS must allow storefront_cms role to save moved storefront settings');
    assert.ok(backupPanelSrc.includes('inputEl.value = \'\'') && backupPanelSrc.includes('isFullAdmin'), 'SettingsBackupPanel must reset file input and support isFullAdmin');
  });

  await h.runCheck('SMK-20: Invoice & Return Performing-User Tracking — POS/Admin sales, returns, cancellations, supply & reports/exports', async () => {
    const posRoute = h.loadSrc('app/api/pos/route.ts');
    const ordersRoute = h.loadSrc('app/api/orders/route.ts');
    const supplyRoute = h.loadSrc('app/api/supply-invoices/route.ts');
    const authMod = h.loadSrc('lib/auth.ts');
    const dbMod = h.loadSrc('lib/db.ts');
    const csvMod = h.loadSrc('lib/csv.ts');
    const actorMod = h.loadSrc('lib/actor-label.ts');
    const db = dbMod.getDb();

    const adminAcc = db.staffAccounts.find(
      (a) => a.isPrimary && a.role === 'super_admin' && !a.isImmutableSuperAdmin
    );
    assert.ok(adminAcc, 'Primary super_admin account must exist');
    const adminToken = authMod.generateAdminToken(adminAcc.passwordHash, 'super_admin', {
      staffId: adminAcc.id,
      username: adminAcc.username,
      displayName: adminAcc.displayName,
    }).token;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      origin: 'http://localhost:3000',
    };

    // Ensure no leftover open shift owned by adminAcc from earlier test checks
    db.posShifts = (db.posShifts || []).filter(
      (s) => s.registerId !== 'reg-actor' && !(s.status === 'open' && s.cashierId === adminAcc.username)
    );
    dbMod.saveDb(db);
    const openShiftRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-actor',
          openingCash: 500,
          employeeUsername: adminAcc.username,
          employeePassword: 'Admin#2026Rotated',
        }),
      })
    );
    assert.equal(openShiftRes.status, 200, 'Opening shift for actor tracking test must succeed');

    const prod = db.products.find((p) => p.showInPos !== false && p.inStock && (p.weights?.length || 0) > 0);
    assert.ok(prod, 'Test product must exist');
    const w = prod.weights[0];

    // 1. Issue POS invoice -> MUST persist createdByUsername & createdByDisplayName
    const saleRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_invoice',
          registerId: 'reg-actor',
          paymentMethod: 'cod',
          cashTendered: w.price,
          items: [
            {
              cartItemId: `actor-test-${Date.now()}`,
              productId: prod.id,
              productName: prod.name,
              weightId: w.id,
              weightLabel: w.label,
              roastOption: prod.roastOptions?.[0] || 'محمص مملح',
              unitPrice: w.price,
              quantity: 1,
            },
          ],
        }),
      })
    );
    assert.equal(saleRes.status, 201, 'POS invoice creation must succeed');
    const saleOrder = (await saleRes.json()).order;
    assert.equal(saleOrder.createdByUsername, adminAcc.username, 'Order must persist createdByUsername');
    assert.ok(saleOrder.createdByDisplayName, 'Order must persist createdByDisplayName');

    // 2. Process return on that invoice -> MUST persist processedByUsername on returnRecord AND lastReturnedByUsername on Order
    const retRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_return',
          orderId: saleOrder.id,
          registerId: 'reg-actor',
          refundMethod: 'cash',
          reason: 'اختبار تتبع المستخدم القائم بالاسترجاع',
          items: [
            {
              cartItemId: saleOrder.items[0].cartItemId,
              productId: prod.id,
              productName: prod.name,
              returnQty: 1,
              refundAmount: saleOrder.total,
              condition: 'restock',
            },
          ],
        }),
      })
    );
    assert.equal(retRes.status, 201, 'Return creation must succeed');
    const retPayload = await retRes.json();
    assert.equal(retPayload.returnRecord.processedByUsername, adminAcc.username, 'Return record must persist processedByUsername');
    assert.equal(retPayload.order.lastReturnedByUsername, adminAcc.username, 'Parent order must persist lastReturnedByUsername');

    // 3. Cancel an order -> MUST persist cancelledByUsername
    const cancelSaleRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'create_invoice',
          registerId: 'reg-actor',
          paymentMethod: 'cod',
          cashTendered: w.price,
          items: [
            {
              cartItemId: `actor-cancel-${Date.now()}`,
              productId: prod.id,
              productName: prod.name,
              weightId: w.id,
              weightLabel: w.label,
              roastOption: prod.roastOptions?.[0] || 'محمص مملح',
              unitPrice: w.price,
              quantity: 1,
            },
          ],
        }),
      })
    );
    const cancelOrder = (await cancelSaleRes.json()).order;
    const cancelRes = await ordersRoute.PATCH(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ orderId: cancelOrder.id, status: 'cancelled' }),
      })
    );
    assert.equal(cancelRes.status, 200, 'Order cancel must succeed');
    const cancelledOrder = (await cancelRes.json()).order;
    assert.equal(cancelledOrder.cancelledByUsername, adminAcc.username, 'Cancelled order must persist cancelledByUsername');

    // 4. Supply invoice + supply return -> MUST persist createdByUsername & recordedByUsername
    const supRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          supplierName: 'مورد اختبار التتبع',
          autoApprove: true,
          items: [{ productId: prod.id, productName: prod.name, quantityKg: 2, costPerKg: 100 }],
        }),
      })
    );
    assert.equal(supRes.status, 201, 'Supply invoice creation must succeed');
    const createdSup = (await supRes.json()).invoice;
    assert.equal(createdSup.createdByUsername, adminAcc.username, 'Supply invoice must persist createdByUsername');
    assert.equal(createdSup.reviewedByUsername, adminAcc.username, 'Auto-approved supply invoice must persist reviewedByUsername');

    const supRetRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          action: 'create_supply_return',
          invoiceId: createdSup.id,
          reason: 'اختبار تتبع مرتجع التوريد',
          items: [{ productId: prod.id, returnQty: 1 }],
        }),
      })
    );
    assert.equal(supRetRes.status, 200, 'Supply return must succeed');
    const supRetInv = (await supRetRes.json()).invoice;
    assert.equal(supRetInv.supplyReturns[0].recordedByUsername, adminAcc.username, 'Supply return must persist recordedByUsername');

    // 5. CSV Export & UI structural assertions
    const csvOut = csvMod.generateOrdersCsv([retPayload.order, cancelledOrder]);
    assert.ok(csvOut.includes('المستخدم القائم بالفاتورة') && csvOut.includes('المستخدم القائم بالاسترجاع / الإلغاء'), 'Orders export must include creator & return/cancel actor columns');
    assert.ok(csvOut.includes(`@${adminAcc.username}`), 'Orders export rows must include performing username');
    assert.ok(actorMod.getOrderCreatorActor(retPayload.order).formatted.includes(adminAcc.username), 'Actor helper must format creator username');

    const ordersTableSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/orders/AdminOrdersTable.tsx'), 'utf8');
    const drawerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/orders/AdminOrderDetailDrawer.tsx'), 'utf8');
    const reportsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/SimpleCoreReportsPanels.tsx'), 'utf8');
    const posTableSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosInvoicesTablePage.tsx'), 'utf8');
    assert.ok(ordersTableSrc.includes('المستخدم القائم بالعملية') && ordersTableSrc.includes('getOrderReturnOrCancelActor'), 'AdminOrdersTable must display performing user for invoices and returns');
    assert.ok(drawerSrc.includes('getOrderCreatorActor') && drawerSrc.includes('getReturnRecordActor'), 'AdminOrderDetailDrawer must display invoice creator and returner history');
    assert.ok(reportsSrc.includes('getOrderCreatorActor') && reportsSrc.includes('getReturnRecordActor') && reportsSrc.includes('getSupplyReturnActor'), 'Core reports must display performing user for invoices and returns');
    assert.ok(posTableSrc.includes('getOrderCreatorActor') && posTableSrc.includes('getReturnRecordActor'), 'POS invoices & returns ledger must display performing user');
  });

  await h.runCheck('SMK-21: POS Invoice Compact Rows — boxes, promos & long descriptions collapse cleanly in sidebar and truncate on thermal receipts', async () => {
    const displayMod = h.loadSrc('features/pos/pos-invoice-item-display.ts');
    const sidebarSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosActiveInvoiceSidebar.tsx'), 'utf8');
    const receiptSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/receipt/ThermalReceiptDocument.tsx'), 'utf8');

    // 1. 6-slot partitioned box must NOT dump all slot names inline; collapses behind toggle
    const bigBox = {
      cartItemId: 'box-1',
      productId: 'ready-vip-6',
      productName: 'بوكس الملوك VIP الفاخر (6 خانات)',
      weightId: 'vip_6',
      weightLabel: '750 جم (6 خانات)',
      roastOption: 'لوز كاليفورنيا جامبو محمص (بالوزن) + فستق أمريكي جامبو محمص (بالوزن) + كاجو فيتنامي جامبو محمص (بالوزن) + بندق تركي مقشر محمص (بالوزن) + عين جمل أمريكي أنصاف + فول سوداني بالخلطة الفلسطينية',
      unitPrice: 650,
      quantity: 1,
      isPartitionedBox: true,
      partitionedSlots: [
        { slotNumber: 1, productId: 'p1', productName: 'لوز كاليفورنيا جامبو محمص (بالوزن)', slotGrams: 125 },
        { slotNumber: 2, productId: 'p2', productName: 'فستق أمريكي جامبو محمص (بالوزن)', slotGrams: 125 },
        { slotNumber: 3, productId: 'p3', productName: 'كاجو فيتنامي جامبو محمص (بالوزن)', slotGrams: 125 },
        { slotNumber: 4, productId: 'p4', productName: 'بندق تركي مقشر محمص (بالوزن)', slotGrams: 125 },
        { slotNumber: 5, productId: 'p5', productName: 'عين جمل أمريكي أنصاف (بالوزن)', slotGrams: 125 },
        { slotNumber: 6, productId: 'p6', productName: 'فول سوداني بالخلطة الفلسطينية (بالوزن)', slotGrams: 125 },
      ],
    };
    const boxView = displayMod.formatPosInvoiceItemDisplay(bigBox);
    assert.equal(boxView.shortInlineBadge, null, 'Partitioned box must not dump slot names inline');
    assert.equal(boxView.hasExpandableDetails, true);
    assert.equal(boxView.toggleLabel, 'مكونات البوكس (6)');
    assert.equal(boxView.detailLines.length, 6);

    const boxReceipt = displayMod.formatThermalReceiptItemDetail(bigBox, false);
    assert.ok(boxReceipt && boxReceipt.length <= 84, 'Thermal receipt box detail must be capped to stay compact');
    assert.equal(boxReceipt.includes('(بالوزن)'), false, 'Verbose (بالوزن) tags must be stripped on receipt');

    // 2. Short roast option stays inline as compact chip without toggle
    const simpleItem = {
      cartItemId: 'simple-1',
      productId: 'p1',
      productName: 'لوز كاليفورنيا جامبو محمص',
      weightId: 'w-250',
      weightLabel: 'ربع 250 جم',
      roastOption: 'محمص مملح',
      unitPrice: 170,
      quantity: 1,
    };
    const simpleView = displayMod.formatPosInvoiceItemDisplay(simpleItem);
    assert.equal(simpleView.shortInlineBadge, 'محمص مملح');
    assert.equal(simpleView.hasExpandableDetails, false);

    // 3. Long promo subtitle or worker notes collapse behind toggle instead of bloating row
    const promoItem = {
      cartItemId: 'promo-1',
      productId: 'flash-promo-1',
      isFlashPromo: true,
      productName: 'عرض السهرة العائلية',
      weightId: 'promo-box',
      weightLabel: 'وفّر 46 ج.م',
      roastOption: 'بوكس العيلة 6 خانات + ربع كيلو بن وسط محوج مخصوص بالحبهان والمستكة مع تغليف هدايا فاخر',
      unitPrice: 349,
      quantity: 1,
    };
    const promoView = displayMod.formatPosInvoiceItemDisplay(promoItem);
    assert.equal(promoView.shortInlineBadge, null);
    assert.equal(promoView.hasExpandableDetails, true);
    assert.equal(promoView.toggleLabel, 'محتويات العرض');

    // 4. Coffee blend prints ONCE (not duplicated) on thermal receipt
    const coffeeItem = {
      cartItemId: 'coffee-1',
      productId: 'blend-1',
      isCoffeeBlend: true,
      productName: 'التوليفة الملكية',
      weightId: 'coffee-250',
      weightLabel: 'ربع كيلو (250 جم)',
      roastOption: 'تحميص وسط • محوج مخصوص • طحن ناعم',
      coffeeBlendSpec: { baristaLabel: 'تحميص وسط • محوج مخصوص • طحن ناعم' },
      unitPrice: 145,
      quantity: 1,
    };
    const coffeeReceipt = displayMod.formatThermalReceiptItemDetail(coffeeItem, false);
    assert.equal(coffeeReceipt, 'تحميص وسط • محوج مخصوص • طحن ناعم');

    assert.ok(sidebarSrc.includes('formatPosInvoiceItemDisplay') && sidebarSrc.includes('expandedItemKeys'), 'PosActiveInvoiceSidebar must use compact collapsible item display');
    assert.ok(receiptSrc.includes('formatThermalReceiptItemDetail'), 'ThermalReceiptDocument must use deduplicated compact receipt item detail');
  });

  await h.runCheck('SMK-22: Stocktake Unit-Cost/Zero-Delta/Parity Integrity & Compact Dark-Navy Reports Hub', async () => {
    const invAdjRoute = h.loadSrc('app/api/admin/inventory-adjustments/route.ts');
    const ledgerMod = h.loadSrc('lib/inventory-ledger.ts');
    const accMetrics = h.loadSrc('features/accounting/accounting.metrics.ts');

    const stDb = structuredClone(seedDb);
    const nowIso = new Date().toISOString();
    stDb.staffAccounts = [
      {
        id: 'st-stocktake-admin',
        username: 'stocktake_admin',
        displayName: 'مدير المخزون',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Stock2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    stDb.products = [
      {
        ...seedDb.products[0],
        id: 'prod-unit-box-test',
        slug: 'unit-box-test',
        name: 'علبة قهوة مختصة فاخرة',
        sellingMode: 'unit',
        unitLabel: 'علبة',
        unitPrice: 120,
        unitCost: 42,
        pricePerKg: 120,
        costPerKg: 0,
        stockKg: 10,
        inStock: true,
      },
      {
        ...seedDb.products[0],
        id: 'prod-weight-test',
        slug: 'weight-test',
        name: 'بندق محمص اختباري',
        sellingMode: 'weight',
        pricePerKg: 600,
        costPerKg: 400,
        stockKg: 5,
        inStock: true,
      },
    ];
    stDb.stockMovements = [];
    stDb.inventoryAdjustments = [];
    stDb.journalEntries = [];
    dbStore.saveDb(stDb);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'stocktake_admin', password: 'Hafsa#Stock2026!' }),
      })
    );
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${loginJson.token}`,
      'x-admin-token': loginJson.token,
    };

    // 1. Zero-delta single adjustment must be rejected with 400 (no ghost ledger/adjustment row)
    const zeroRes = await invAdjRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/inventory-adjustments', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productId: 'prod-unit-box-test',
          newStockKg: 10,
          reason: 'physical_count_discrepancy',
        }),
      })
    );
    assert.equal(zeroRes.status, 400, 'Zero-delta single adjustment must return 400');

    // 2. Single adjustment on unit product must use unitCost (42) & dynamic unitLabel ('علبة')
    const singleRes = await invAdjRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/inventory-adjustments', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          productId: 'prod-unit-box-test',
          newStockKg: 7,
          reason: 'physical_count_discrepancy',
          notes: 'جرد علب',
        }),
      })
    );
    assert.equal(singleRes.status, 201);
    const singleJson = await singleRes.json();
    assert.equal(singleJson.adjustment.unitCostPerKg, 42, 'Unit product adjustment must use unitCost (WAC)');
    assert.equal(singleJson.adjustment.totalCostImpact, -126, 'Cost impact must be -3 * 42 = -126');
    assert.equal(singleJson.product.stockKg, 7);
    assert.ok(singleJson.message.includes('علبة'), 'Unit product adjustment message must use dynamic unitLabel');

    // 3. Batch count updates both unit + weight products & zeroes out weight stock (inStock -> false)
    const batchRes = await invAdjRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/inventory-adjustments', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'batch_count',
          entries: [
            { productId: 'prod-unit-box-test', newStockKg: 12 },
            { productId: 'prod-weight-test', newStockKg: 0 },
          ],
          notes: 'جرد شهري شامل',
        }),
      })
    );
    assert.equal(batchRes.status, 201);
    const batchJson = await batchRes.json();
    assert.equal(batchJson.updatedCount, 2);
    // +5 * 42 = +210, -5 * 400 = -2000 => net = -1790
    assert.equal(batchJson.netCostImpact, -1790, 'Batch count must compute exact WAC cost impact for both unit and weight items');

    const afterDb = dbStore.getDb();
    const uProd = afterDb.products.find((p) => p.id === 'prod-unit-box-test');
    const wProd = afterDb.products.find((p) => p.id === 'prod-weight-test');
    assert.equal(uProd.stockKg, 12);
    assert.equal(uProd.inStock, true);
    assert.equal(wProd.stockKg, 0);
    assert.equal(wProd.inStock, false, 'Zeroed stocktake item must automatically mark inStock=false');

    const parity = ledgerMod.verifyInventoryLedgerParity(afterDb);
    assert.equal(parity.ok, true, `Stocktake ledger parity must be 100%, got mismatches: ${JSON.stringify(parity.mismatches)}`);
    assert.ok(afterDb.journalEntries.length >= 3, 'Each stocktake adjustment must post balanced double-entry GL');
    for (const je of afterDb.journalEntries) {
      assert.ok(Math.abs(je.totalDebit - je.totalCredit) <= 0.01, `GL entry ${je.entryNumber} must balance`);
    }

    // 4. Shared valuation parity between Products & Accounting + UI governance guards
    const val = accMetrics.computeInventoryValuation(afterDb.products);
    assert.equal(val.totalStockKg, 0, 'Weight stock kg must exclude unit-mode products');
    assert.equal(val.totalUnitStockCount, 12, 'Unit stock count must accurately track 12 boxes');
    assert.equal(val.totalWholesaleValue, 504); // 12 * 42
    assert.equal(val.totalRetailValue, 1440); // 12 * 120
    assert.equal(val.outOfStockCount, 1);

    const productsTabSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductsTab.tsx'), 'utf8');
    const hubViewSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/ReportsHubView.tsx'), 'utf8');
    const shellSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/AccountantShellChrome.tsx'), 'utf8');
    const invRouteSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/api/admin/inventory-adjustments/route.ts'), 'utf8');

    assert.ok(productsTabSrc.includes('computeInventoryValuation'), 'AdminProductsTab must reuse shared computeInventoryValuation for 100% parity with Accounting');
    assert.ok(invRouteSrc.includes("revalidatePath('/', 'layout')"), 'Inventory adjustments API must revalidate storefront paths after stocktake');
    assert.ok(hubViewSrc.includes('bg-[#0F1E3A]') && !hubViewSrc.includes('item.description') && !hubViewSrc.includes('group.subtitle'), 'ReportsHubView must render compact dark-navy closed cards with title only');
    assert.equal(shellSrc.includes('currentTabInfo.description'), false, 'AccountantShellChrome must strip subtitle descriptions under report headings');
  });

  await h.runCheck('SMK-23: Procurement Searchable Product Dropdown & Inline Quick-Add New Product Full Reflection Upon Confirmation', async () => {
    const supplyRoute = h.loadSrc('app/api/supply-invoices/route.ts');
    const ledgerMod = h.loadSrc('lib/inventory-ledger.ts');

    const supDb = structuredClone(seedDb);
    const nowIso = new Date().toISOString();
    supDb.staffAccounts = [
      {
        id: 'st-sup-quick-admin',
        username: 'sup_quick_admin',
        displayName: 'مدير التوريدات',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Supply2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    supDb.supplyInvoices = [];
    supDb.stockMovements = [];
    supDb.inventoryBatches = [];
    supDb.journalEntries = [];
    dbStore.saveDb(supDb);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'sup_quick_admin', password: 'Hafsa#Supply2026!' }),
      })
    );
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${loginJson.token}`,
      'x-admin-token': loginJson.token,
    };

    const initialProductCount = dbStore.getDb().products.length;
    const firstCatId = dbStore.getDb().categories?.[0]?.id || 'nuts';

    // 1. Create PENDING supply invoice with a brand-new weight product (autoApprove: false)
    const pendingRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد المكسرات التجريبي',
          autoApprove: false,
          items: [
            {
              productId: 'new-sup-draft-1',
              productName: 'فستق إيراني ملكي اختباري',
              sellingMode: 'weight',
              quantityKg: 12,
              actualScaleQty: 11.5,
              costPerKg: 500,
              isNewProduct: true,
              newProductSpec: {
                name: 'فستق إيراني ملكي اختباري',
                categoryId: firstCatId,
                sellingMode: 'weight',
                salePrice: 720,
                barcode: '6229988770011',
                showInPos: true,
                showOnline: true,
              },
            },
          ],
        }),
      })
    );
    assert.equal(pendingRes.status, 201, 'Pending supply invoice with new product must succeed');
    const pendingJson = await pendingRes.json();
    assert.equal(pendingJson.invoice.status, 'pending');
    assert.equal(pendingJson.invoice.items[0].isNewProduct, true);
    assert.equal(pendingJson.invoice.totalAmount, 5750, 'Total must bill by actualScaleQty (11.5 * 500)');

    // Must NOT pollute live catalog, stock movements, or GL before confirmation!
    const whilePendingDb = dbStore.getDb();
    assert.equal(whilePendingDb.products.length, initialProductCount, 'Pending invoice must NOT add new product to catalog before confirmation');
    assert.equal(whilePendingDb.stockMovements.length, 0, 'Pending invoice must NOT post stock movements');
    assert.equal(whilePendingDb.journalEntries.length, 0, 'Pending invoice must NOT post GL entries');

    // 2. Confirm / Approve the pending invoice -> Full reflection into catalog, stock, batches, WAC, PLU, GL, audit!
    const approveRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ invoiceId: pendingJson.invoice.id, status: 'approved' }),
      })
    );
    assert.equal(approveRes.status, 200, 'Approving pending invoice with new product must succeed');
    const approveJson = await approveRes.json();
    assert.equal(approveJson.createdProducts?.length, 1, 'Approval must report 1 newly created product');

    const afterApproveDb = dbStore.getDb();
    assert.equal(afterApproveDb.products.length, initialProductCount + 1, 'New product must materialize into db.products on approval');
    const createdWeightProd = afterApproveDb.products.find((p) => p.barcode === '6229988770011');
    assert.ok(createdWeightProd, 'Created weight product must be persisted with its barcode');
    assert.equal(createdWeightProd.name, 'فستق إيراني ملكي اختباري');
    assert.equal(createdWeightProd.sellingMode, 'weight');
    assert.equal(createdWeightProd.pricePerKg, 720);
    assert.equal(createdWeightProd.costPerKg, 500);
    assert.equal(createdWeightProd.lastPurchaseCostPerKg, 500);
    assert.equal(createdWeightProd.stockKg, 11.5, 'Stock must equal actualScaleQty (11.5 kg) without double-counting');
    assert.equal(createdWeightProd.inStock, true);
    assert.equal(createdWeightProd.weights.length, 4, 'Weight product must auto-generate 4 canonical retail weight tiers');
    assert.ok(typeof createdWeightProd.pluCode === 'number' && createdWeightProd.pluCode > 0, 'Weight product must receive a valid Scale PLU code');
    assert.equal(approveJson.invoice.items[0].productId, createdWeightProd.id, 'Invoice item must bind to the real materialized Product.id');
    assert.equal(approveJson.invoice.items[0].createdProductId, createdWeightProd.id);

    const createdBatch = afterApproveDb.inventoryBatches.find((b) => b.productId === createdWeightProd.id);
    assert.ok(createdBatch && createdBatch.remainingQty === 11.5 && createdBatch.unitCost === 500, 'FEFO inventory batch must be created for materialized product');
    const createdMove = afterApproveDb.stockMovements.find((m) => m.productId === createdWeightProd.id && m.movementType === 'supply_in');
    assert.ok(createdMove && createdMove.balanceBefore === 0 && createdMove.balanceAfter === 11.5, 'Immutable supply_in stock movement must transition cleanly 0 -> 11.5');
    assert.equal(afterApproveDb.journalEntries.length, 1, 'Balanced GL journal must post on approval');
    assert.ok(Math.abs(afterApproveDb.journalEntries[0].totalDebit - 5750) <= 0.01 && Math.abs(afterApproveDb.journalEntries[0].totalCredit - 5750) <= 0.01);

    // 3. Duplicate barcode guard (409 Conflict)
    const dupRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد المكسرات التجريبي',
          autoApprove: true,
          items: [
            {
              productId: 'new-sup-dup',
              sellingMode: 'unit',
              unitsCount: 5,
              unitCost: 80,
              isNewProduct: true,
              newProductSpec: {
                name: 'صنف مكرر الباركود',
                sellingMode: 'unit',
                unitLabel: 'علبة',
                salePrice: 120,
                barcode: '6229988770011',
              },
            },
          ],
        }),
      })
    );
    assert.equal(dupRes.status, 409, 'Duplicate barcode on quick-added supply product must return 409 Conflict');

    // 4. Auto-approved supply invoice with a brand-new UNIT product -> Immediate full reflection
    const autoRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد البرطمانات',
          autoApprove: true,
          items: [
            {
              productId: 'new-sup-unit-1',
              sellingMode: 'unit',
              unitLabel: 'برطمان',
              unitsCount: 20,
              unitCost: 110,
              isNewProduct: true,
              newProductSpec: {
                name: 'عسل سدر برطمان اختباري',
                categoryId: firstCatId,
                sellingMode: 'unit',
                unitLabel: 'برطمان',
                salePrice: 180,
                barcode: '6229988770022',
                showInPos: true,
                showOnline: false,
              },
            },
          ],
        }),
      })
    );
    assert.equal(autoRes.status, 201, 'Auto-approved supply invoice with new unit product must succeed');
    const autoJson = await autoRes.json();
    assert.equal(autoJson.createdProducts?.length, 1);

    const afterAutoDb = dbStore.getDb();
    const createdUnitProd = afterAutoDb.products.find((p) => p.barcode === '6229988770022');
    assert.ok(createdUnitProd, 'Auto-approved new unit product must materialize immediately');
    assert.equal(createdUnitProd.sellingMode, 'unit');
    assert.equal(createdUnitProd.unitLabel, 'برطمان');
    assert.equal(createdUnitProd.unitPrice, 180);
    assert.equal(createdUnitProd.unitCost, 110);
    assert.equal(createdUnitProd.stockKg, 20);
    assert.equal(createdUnitProd.showOnline, false);

    // 5. Edit a pending invoice to add a quick new product -> stays unmaterialized until approved
    const existingProd = afterAutoDb.products.find((p) => p.id !== createdWeightProd.id && p.id !== createdUnitProd.id);
    const p2Res = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد التعديل',
          autoApprove: false,
          items: [{ productId: existingProd.id, quantityKg: 2, costPerKg: 200 }],
        }),
      })
    );
    assert.equal(p2Res.status, 201);
    const p2Json = await p2Res.json();

    const editRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          invoiceId: p2Json.invoice.id,
          action: 'edit_invoice',
          items: [
            { productId: existingProd.id, productName: existingProd.name, quantityKg: 2, costPerKg: 200 },
            {
              productId: 'new-sup-edited-1',
              productName: 'كاجو محمص مضاف بالتعديل',
              sellingMode: 'weight',
              quantityKg: 4,
              costPerKg: 450,
              isNewProduct: true,
              newProductSpec: {
                name: 'كاجو محمص مضاف بالتعديل',
                categoryId: firstCatId,
                sellingMode: 'weight',
                salePrice: 650,
              },
            },
          ],
        }),
      })
    );
    assert.equal(editRes.status, 200, 'Editing pending invoice to add a new product must succeed');
    assert.equal(
      dbStore.getDb().products.some((p) => p.name === 'كاجو محمص مضاف بالتعديل'),
      false,
      'Edited pending invoice must not materialize new product before approval'
    );

    const approveP2Res = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ invoiceId: p2Json.invoice.id, status: 'approved' }),
      })
    );
    assert.equal(approveP2Res.status, 200);
    const finalDb = dbStore.getDb();
    const editedNewProd = finalDb.products.find((p) => p.name === 'كاجو محمص مضاف بالتعديل');
    assert.ok(editedNewProd && editedNewProd.stockKg === 4 && editedNewProd.pricePerKg === 650);

    const parity = ledgerMod.verifyInventoryLedgerParity(finalDb);
    assert.equal(parity.ok, true, `Inventory ledger parity must hold 100% after new-product supplies: ${JSON.stringify(parity.mismatches)}`);

    // 6. UI Wiring & Governance Checks across all procurement screens
    const studioSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/InternalProcurementStudio.tsx'), 'utf8');
    const editModalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/SupplyInvoiceEditModal.tsx'), 'utf8');
    const portalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/SupplierIsolationPortal.tsx'), 'utf8');
    const approvalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/SupplyInvoicesApprovalModule.tsx'), 'utf8');
    const routeSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/api/supply-invoices/route.ts'), 'utf8');

    assert.ok(studioSrc.includes('SupplyProductSearchSelect') && studioSrc.includes('QuickNewSupplyProductModal'), 'InternalProcurementStudio must wire searchable dropdown and quick-add modal');
    assert.ok(editModalSrc.includes('SupplyProductSearchSelect') && editModalSrc.includes('QuickNewSupplyProductModal'), 'SupplyInvoiceEditModal must wire searchable dropdown and quick-add modal');
    assert.ok(portalSrc.includes('SupplyProductSearchSelect') && portalSrc.includes('QuickNewSupplyProductModal'), 'SupplierIsolationPortal must wire searchable dropdown and quick-add modal');
    assert.ok(approvalSrc.includes('يُضاف للكتالوج عند الاعتماد') && approvalSrc.includes("broadcastLiveSync('all')"), 'SupplyInvoicesApprovalModule must show new-product pending badge and broadcast full live sync');
    assert.ok(routeSrc.includes("revalidatePath('/', 'layout')"), 'Supply API route must revalidate storefront layout when creating/approving products');
  });

  await h.runCheck('SMK-24: Silent Sticky Offline Bar, Full Admin Offline Mirror & Outbox, and Hybrid Smart Sync (85-90% Bandwidth Savings)', async () => {
    const desktopUpdateRoute = h.loadSrc('app/api/desktop-update/route.ts');
    const cacheMod = h.loadSrc('lib/offline-data-cache.ts');
    const outboxMod = h.loadSrc('lib/admin-offline-outbox.ts');

    // 1. Ultra-lightweight HEAD /api/desktop-update probe returns 200 with zero body
    const headRes = await desktopUpdateRoute.HEAD();
    assert.equal(headRes.status, 200, 'HEAD /api/desktop-update must return 200 OK');
    assert.equal(await headRes.text(), '', 'HEAD /api/desktop-update must return zero-byte body');

    // 2. Sanitized offline mirror preserves ALL operational data while stripping every secret
    const dirtyDb = structuredClone(seedDb);
    dirtyDb.settings = {
      ...(dirtyDb.settings || {}),
      adminPassword: 'SecretPassword123!',
      managerPin: '9999',
      telegramBotToken: '123:ABC',
      desktopBackupSecret: 'backup-secret',
    };
    dirtyDb.vipMembers = [{ id: 'v1', phone: '01012345678', name: 'عميل', pointsBalance: 50, pinHash: 'hash123', totalSpent: 500, ordersCount: 2, createdAt: new Date().toISOString() }];
    dirtyDb.staffAccounts = [{ id: 's1', username: 'admin', role: 'super_admin', passwordHash: 'scrypt$secret', active: true, displayName: 'أدمن', createdAt: new Date().toISOString() }];
    const cleanMirror = cacheMod.sanitizeStoreSnapshotForOfflineCache(dirtyDb);
    assert.equal(cleanMirror.settings.adminPassword, undefined, 'Offline mirror must strip adminPassword');
    assert.equal(cleanMirror.settings.managerPin, undefined, 'Offline mirror must strip managerPin');
    assert.equal(cleanMirror.settings.telegramBotToken, undefined, 'Offline mirror must strip telegramBotToken');
    assert.equal(cleanMirror.settings.desktopBackupSecret, undefined, 'Offline mirror must strip desktopBackupSecret');
    assert.equal(cleanMirror.vipMembers[0].pinHash, undefined, 'Offline mirror must strip VIP pinHash');
    assert.equal(cleanMirror.staffAccounts.length, 0, 'Offline mirror must strip staffAccounts hashes');
    assert.ok(cleanMirror.products.length > 0 && cleanMirror.categories.length > 0, 'Offline mirror must preserve full catalog');

    // 3. Offline Stock Card fallback computes accurate totals from cached stockMovements
    const prod0 = seedDb.products[0];
    const card = cacheMod.buildOfflineStockCardFallback(
      seedDb.products,
      [
        { id: 'm1', productId: prod0.id, productName: prod0.name, warehouseId: 'wh-pos', movementType: 'supply_in', qtyDelta: 5, balanceAfter: 10, unitCostWac: 100, referenceType: 'supply', referenceId: 's1', actorUsername: 'admin', createdAt: new Date().toISOString() },
        { id: 'm2', productId: prod0.id, productName: prod0.name, warehouseId: 'wh-pos', movementType: 'pos_sale_out', qtyDelta: -1.5, balanceAfter: 8.5, unitCostWac: 100, referenceType: 'order', referenceId: 'o1', actorUsername: 'cash', createdAt: new Date().toISOString() },
      ],
      prod0.id
    );
    assert.equal(card.summary.movementsCount, 2);
    assert.equal(card.summary.totalIn, 5);
    assert.equal(card.summary.totalOut, 1.5);
    assert.equal(card.summary.netDelta, 3.5);

    // 4. Hybrid Smart Sync timing invariants & optimistic local store patch
    assert.equal(outboxMod.HYBRID_SYNC_CONFIG.ONLINE_FALLBACK_POLL_MS, 180000);
    assert.equal(outboxMod.HYBRID_SYNC_CONFIG.OFFLINE_UPLOAD_SAFETY_MS, 180000);
    assert.deepEqual([...outboxMod.HYBRID_SYNC_CONFIG.OFFLINE_PROBE_BACKOFF_STEPS_MS], [15000, 30000, 60000, 120000, 180000]);
    const patched = outboxMod.applyOptimisticStorePayloadPatch(cleanMirror, {
      settings: { storeName: 'محمصة حفصة أوفلاين' },
    });
    assert.equal(patched.settings.storeName, 'محمصة حفصة أوفلاين', 'Optimistic patch must reflect offline Admin edits immediately');

    // 5. Structural & Governance guards across UI + Desktop failover
    const layoutSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/layout.tsx'), 'utf8');
    const desktopBarSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/desktop/DesktopStatusBar.tsx'), 'utf8');
    const failoverSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/cloud-failover.js'), 'utf8');
    const adminPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/admin/page.tsx'), 'utf8');
    const posSessionSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/usePosSessionAndSync.ts'), 'utf8');
    const ledgerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/accounting/TrialBalanceAndLedgerPanel.tsx'), 'utf8');
    const auditSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/AuditLogsViewer.tsx'), 'utf8');
    const erpApiSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/hr-delivery/erp-collections.api.ts'), 'utf8');
    const treasuryApiSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/treasury/treasury.api.ts'), 'utf8');
    const staffHookSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/settings/access/useStaffAccountsState.ts'), 'utf8');

    assert.ok(layoutSrc.includes('<OfflineStatusBanner />'), 'RootLayout must mount single persistent OfflineStatusBanner');
    assert.ok(desktopBarSrc.includes('sticky top-0') && desktopBarSrc.includes('OFFLINE_UPLOAD_SAFETY_MS'), 'DesktopStatusBar must be sticky top-0 and use Hybrid Smart Sync');
    assert.ok(failoverSrc.includes('/api/desktop-update') && failoverSrc.includes('DEFAULT_BACKOFF_STEPS_MS') && !failoverSrc.includes('/api/store'), 'Desktop failover monitor must use lightweight HEAD /api/desktop-update backoff instead of polling /api/store');
    assert.ok(adminPageSrc.includes('ONLINE_FALLBACK_POLL_MS') && posSessionSrc.includes('ONLINE_FALLBACK_POLL_MS'), 'Admin and POS must use 3-minute Hybrid Smart Sync fallback poll alongside SSE');
    assert.ok(ledgerSrc.includes('OFFLINE_MIRROR_KEYS') && auditSrc.includes('OFFLINE_MIRROR_KEYS') && erpApiSrc.includes('OFFLINE_MIRROR_KEYS') && treasuryApiSrc.includes('OFFLINE_MIRROR_KEYS') && staffHookSrc.includes('OFFLINE_MIRROR_KEYS'), 'All secondary Admin/Accounting/HR/Audit/Staff views must fall back silently to IndexedDB offline mirror');
  });

  await h.runCheck('SMK-25: Partial Purchase Invoice Return — Exact Inventory Value Deduction (WAC Parity), Targeted Lot Depletion, Multi-Step Returns & Treasury Refund', async () => {
    const supplyRoute = h.loadSrc('app/api/supply-invoices/route.ts');
    const ledgerMod = h.loadSrc('lib/inventory-ledger.ts');
    const accMetrics = h.loadSrc('features/accounting/accounting.metrics.ts');
    const batchMod = h.loadSrc('lib/batch-fefo.ts');

    const retDb = structuredClone(seedDb);
    const nowIso = new Date().toISOString();
    retDb.staffAccounts = [
      {
        id: 'st-part-ret-admin',
        username: 'part_ret_admin',
        displayName: 'مدير المشتريات',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Return2026!'),
        active: true,
        isPrimary: true,
        createdAt: nowIso,
      },
    ];
    retDb.products = [
      {
        ...seedDb.products[0],
        id: 'prod-ret-weight',
        slug: 'ret-weight',
        name: 'فستق حلبي اختبار مرتجع',
        sellingMode: 'weight',
        pricePerKg: 600,
        costPerKg: 300,
        stockKg: 10,
        inStock: true,
      },
      {
        ...seedDb.products[0],
        id: 'prod-ret-unit',
        slug: 'ret-unit',
        name: 'برطمان عسل اختبار مرتجع',
        sellingMode: 'unit',
        unitLabel: 'برطمان',
        unitPrice: 200,
        unitCost: 120,
        pricePerKg: 200,
        costPerKg: 120,
        stockKg: 0,
        inStock: false,
      },
    ];
    retDb.supplyInvoices = [];
    retDb.supplyReturns = [];
    retDb.supplierPayments = [];
    retDb.stockMovements = [];
    retDb.inventoryBatches = [];
    retDb.treasuryTransactions = [];
    retDb.journalEntries = [];

    // Seed older shelf batch (10 kg @ 300 EGP) for prod-ret-weight
    batchMod.createInventoryBatch(retDb, {
      product: retDb.products[0],
      warehouseId: 'wh-pos',
      sourceType: 'supply',
      sourceReferenceId: 'SUP-LEGACY-OLD',
      qty: 10,
      unitCost: 300,
      receivedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    });
    dbStore.saveDb(retDb);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
        body: JSON.stringify({ username: 'part_ret_admin', password: 'Hafsa#Return2026!' }),
      })
    );
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const adminHeaders = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      Authorization: `Bearer ${loginJson.token}`,
      'x-admin-token': loginJson.token,
    };

    // 1. Create auto-approved purchase invoice: 10 kg @ 400 (4,000) + 10 jars @ 120 (1,200) = 5,200 EGP
    const createRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد الجملة للمرتجعات',
          autoApprove: true,
          items: [
            { productId: 'prod-ret-weight', sellingMode: 'weight', quantityKg: 10, costPerKg: 400 },
            { productId: 'prod-ret-unit', sellingMode: 'unit', unitLabel: 'برطمان', unitsCount: 10, unitCost: 120 },
          ],
        }),
      })
    );
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    const invId = createJson.invoice.id;
    const invNum = createJson.invoice.invoiceNumber;

    // Combined inventory before return: prod-ret-weight = 20 kg @ 350 WAC = 7,000 EGP; prod-ret-unit = 10 @ 120 = 1,200 EGP => Total 8,200 EGP
    const beforeRetDb = dbStore.getDb();
    assert.equal(accMetrics.computeInventoryValuation(beforeRetDb.products).totalWholesaleValue, 8200);

    // 2. Partial Return #1: return ONLY 4 kg of prod-ret-weight @ 400 EGP = 1,600 EGP
    const ret1Res = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          invoiceId: invId,
          action: 'create_supply_return',
          items: [{ productId: 'prod-ret-weight', returnQty: 4 }],
          reason: 'رطوبة بجزء من الشحنة',
        }),
      })
    );
    assert.equal(ret1Res.status, 200);
    const ret1Json = await ret1Res.json();
    assert.equal(ret1Json.inventoryValueDeducted, 1600);
    assert.equal(ret1Json.payableReduced, 1600);
    assert.equal(ret1Json.cashRefundFromSupplier, 0);

    const afterRet1Db = dbStore.getDb();
    const wProd1 = afterRet1Db.products.find((p) => p.id === 'prod-ret-weight');
    assert.equal(wProd1.stockKg, 16, 'Partial return must deduct exact 4 kg (20 -> 16)');
    assert.equal(wProd1.costPerKg, 337.5, 'WAC must re-align to (7000 - 1600) / 16 = 337.50 for zero GL-vs-Inventory drift');
    assert.equal(
      accMetrics.computeInventoryValuation(afterRet1Db.products).totalWholesaleValue,
      6600,
      'Total inventory wholesale valuation must drop by exact 1,600 EGP (8,200 -> 6,600)'
    );

    const oldBatch = afterRet1Db.inventoryBatches.find((b) => b.sourceReferenceId === 'SUP-LEGACY-OLD');
    const supBatch = afterRet1Db.inventoryBatches.find((b) => b.sourceReferenceId === invNum && b.productId === 'prod-ret-weight');
    assert.equal(oldBatch.remainingQty, 10, 'Older unrelated batch must remain untouched');
    assert.equal(supBatch.remainingQty, 6, 'Targeted supply invoice lot must deplete first (10 -> 6)');

    const ret1Move = afterRet1Db.stockMovements.find((m) => m.movementType === 'supply_return_out');
    assert.ok(ret1Move && ret1Move.qtyDelta === -4 && ret1Move.unitCostWac === 400 && ret1Move.totalCostValue === -1600, 'Stock movement must record exact -1,600 EGP return cost');
    assert.equal(ret1Json.invoice.returnedAmount, 1600);
    assert.equal(ret1Json.invoice.remainingAmount, 3600);

    // 3. Pay 3,400 EGP to supplier (leaving 200 EGP unpaid), then block over-return (7 kg > 6 kg remaining)
    const payRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ invoiceId: invId, action: 'record_payment', amount: 3400, accountId: 'instapay_bank' }),
      })
    );
    assert.equal(payRes.status, 200);

    const overRetRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          invoiceId: invId,
          action: 'create_supply_return',
          items: [{ productId: 'prod-ret-weight', returnQty: 7 }],
        }),
      })
    );
    assert.equal(overRetRes.status, 400, 'Cumulative return exceeding invoiced quantity must be rejected with 400');

    // 4. Partial Return #2: return 3 jars of prod-ret-unit @ 120 = 360 EGP with refund to instapay_bank
    const ret2Res = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          invoiceId: invId,
          action: 'create_supply_return',
          items: [{ productId: 'prod-ret-unit', returnQty: 3 }],
          refundAccountId: 'instapay_bank',
          reason: 'تسوية برطمانات زائدة',
        }),
      })
    );
    assert.equal(ret2Res.status, 200);
    const ret2Json = await ret2Res.json();
    assert.notEqual(ret2Json.supplyReturn.returnNumber, ret1Json.supplyReturn.returnNumber, 'Sequential return numbers must be globally unique');
    assert.equal(ret2Json.inventoryValueDeducted, 360);
    assert.equal(ret2Json.payableReduced, 200);
    assert.equal(ret2Json.cashRefundFromSupplier, 160);
    assert.equal(ret2Json.supplyReturn.refundAccountId, 'instapay_bank');
    assert.equal(ret2Json.invoice.remainingAmount, 0);
    assert.equal(ret2Json.invoice.returnedAmount, 1960);
    assert.equal(ret2Json.invoice.paidAmount, 3240);

    const finalDb = dbStore.getDb();
    assert.equal(finalDb.products.find((p) => p.id === 'prod-ret-unit').stockKg, 7);
    assert.equal(
      accMetrics.computeInventoryValuation(finalDb.products).totalWholesaleValue,
      6240,
      'Total inventory value must drop by exact 360 EGP (6,600 -> 6,240)'
    );
    const refundTx = finalDb.treasuryTransactions.find(
      (t) => t.direction === 'in' && t.referenceId === ret2Json.supplyReturn.returnNumber
    );
    assert.ok(refundTx && refundTx.accountId === 'instapay_bank' && refundTx.amount === 160, 'Refund must credit chosen instapay_bank treasury account');

    const parity = ledgerMod.verifyInventoryLedgerParity(finalDb);
    assert.equal(parity.ok, true, `Inventory ledger parity must be 100% after sequential partial returns: ${JSON.stringify(parity.mismatches)}`);
    for (const je of finalDb.journalEntries) {
      assert.ok(Math.abs(je.totalDebit - je.totalCredit) <= 0.01, `GL entry ${je.entryNumber} must balance`);
    }

    // 4b. Discounted + Free-Gift Supply Invoice Partial Return -> must use net landedCostFactor (10% discount) & allow returning gift at 0 cost
    const discInvRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          supplierName: 'مورد الخصم والهدايا',
          autoApprove: true,
          discountType: 'percent',
          discountValue: 10,
          items: [
            { productId: 'prod-ret-unit', sellingMode: 'unit', unitLabel: 'برطمان', unitsCount: 10, unitCost: 100 },
            { productId: 'prod-ret-weight', sellingMode: 'weight', quantityKg: 2, costPerKg: 0, isGift: true },
          ],
        }),
      })
    );
    assert.equal(discInvRes.status, 201);
    const discInvJson = await discInvRes.json();
    assert.equal(discInvJson.invoice.totalAmount, 900, '10% discount on 1,000 must yield 900 net total');

    // Return 5 paid jars (5 * 90 net = 450 EGP, NOT 500 gross!) + 1 kg free gift (0 EGP)
    const discRetRes = await supplyRoute.PATCH(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          invoiceId: discInvJson.invoice.id,
          action: 'create_supply_return',
          items: [
            { productId: 'prod-ret-unit', returnQty: 5 },
            { productId: 'prod-ret-weight', returnQty: 1 },
          ],
          reason: 'مرتجع على فاتورة مخصومة مع هدية',
        }),
      })
    );
    assert.equal(discRetRes.status, 200);
    const discRetJson = await discRetRes.json();
    assert.equal(discRetJson.inventoryValueDeducted, 450, 'Partial return on 10%-discounted invoice must deduct net 450 EGP (not gross 500)');
    assert.equal(discRetJson.invoice.remainingAmount, 450, 'Remaining payable must be exact 900 - 450 = 450');

    const postDiscDb = dbStore.getDb();
    assert.equal(ledgerMod.verifyInventoryLedgerParity(postDiscDb).ok, true, 'Ledger parity must remain 100% after discounted + gift return');
    for (const je of postDiscDb.journalEntries) {
      assert.ok(Math.abs(je.totalDebit - je.totalCredit) <= 0.01, `GL entry ${je.entryNumber} must balance`);
    }

    // 5. UI Wiring Checks
    const approvalSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/admin/SupplyInvoicesApprovalModule.tsx'), 'utf8');
    const panelSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/procurement/SupplyPartialReturnPanel.tsx'), 'utf8');
    assert.ok(approvalSrc.includes('SupplyPartialReturnPanel') && approvalSrc.includes('مرتجع جزئي'), 'SupplyInvoicesApprovalModule must expose direct partial return button and mount SupplyPartialReturnPanel');
    assert.ok(panelSrc.includes('إجمالي المبلغ المرتجع المخصوم من المخزون') && panelSrc.includes('refundAccountId'), 'SupplyPartialReturnPanel must preview inventory monetary deduction and allow choosing refund account');
  });

  await h.runCheck('SMK-26: Live Optimistic Offline Projection (Expenses, Supply Invoices, Treasury, Credit) & Replay Idempotency', async () => {
    const projMod = h.loadSrc('lib/admin-offline-projection.ts');
    const outboxMod = h.loadSrc('lib/admin-offline-outbox.ts');
    const commandsMod = h.loadSrc('core/commands/index.ts');
    const dbStore = h.loadSrc('lib/db.ts');
    const ledgerMod = h.loadSrc('lib/inventory-ledger.ts');
    const treasuryMod = h.loadSrc('lib/treasury.ts');

    const baseDb = structuredClone(seedDb);
    const prod0 = baseDb.products[0];
    const startStock = Number(prod0.stockKg || 0);
    const nowIso = new Date().toISOString();

    // 1. Project offline expenses (Admin add/edit/delete + POS drawer op) & safe treasury deduction
    const adminQueue = [
      {
        id: 'adm-1',
        clientIdempotencyKey: 'key-exp-1',
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'add_expense', title: 'أكياس تغليف أوفلاين', amount: 150, category: 'packaging', notes: 'دفعة عاجلة' },
        label: 'تسجيل مصروف',
        createdAt: nowIso,
      },
      {
        id: 'adm-2',
        clientIdempotencyKey: 'key-exp-2',
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'add_expense', title: 'مصروف ملغي', amount: 50, category: 'other' },
        label: 'تسجيل مصروف',
        createdAt: nowIso,
      },
      {
        id: 'adm-3',
        clientIdempotencyKey: 'key-exp-del',
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'delete_expense', expenseId: `${projMod.OFFLINE_EXPENSE_ID_PREFIX}key-exp-2` },
        label: 'حذف مصروف',
        createdAt: nowIso,
      },
      {
        id: 'adm-4',
        clientIdempotencyKey: 'key-exp-edit',
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'edit_expense', expenseId: `${projMod.OFFLINE_EXPENSE_ID_PREFIX}key-exp-1`, title: 'أكياس تغليف معدلة', amount: 175 },
        label: 'تعديل مصروف',
        createdAt: nowIso,
      },
    ];
    const posOps = [
      {
        id: 'op-exp-1',
        clientIdempotencyKey: 'pos-exp-k1',
        opType: 'add_expense',
        createdAt: nowIso,
        queuedAt: nowIso,
        registerId: 'reg-1',
        clientShiftId: 'sh-off-1',
        actorUsername: 'cashier',
        actorDisplayName: 'كاشير',
        payload: { expenseId: 'pos-exp-1', title: 'بنزين دليفري', amount: 80, category: 'delivery_rider' },
        offlinePendingSync: true,
      },
    ];

    const expMerged = projMod.mergeExpensesWithOfflineOutbox(baseDb.posExpenses || [], adminQueue, posOps);
    assert.equal(expMerged.length, (baseDb.posExpenses || []).length + 2, 'Should include edited admin expense + POS op expense and drop deleted one');
    const editedAdminExp = expMerged.find((e) => e.id === `${projMod.OFFLINE_EXPENSE_ID_PREFIX}key-exp-1`);
    assert.ok(editedAdminExp && editedAdminExp.title === 'أكياس تغليف معدلة' && editedAdminExp.amount === 175 && editedAdminExp.offlinePendingSync === true);
    assert.equal(expMerged.some((e) => e.id === `${projMod.OFFLINE_EXPENSE_ID_PREFIX}key-exp-2`), false, 'Deleted offline expense must disappear immediately');

    // 2. Project offline Supply Invoices (pending + autoApprove stock bump + edit + payment + return + approve + delete)
    const supplyQueue = [
      {
        id: 'adm-s1',
        clientIdempotencyKey: 'key-sup-1',
        endpoint: '/api/supply-invoices',
        method: 'POST',
        body: {
          supplierId: 'sup-1',
          supplierName: 'مورد البن الممتاز',
          autoApprove: true,
          notes: 'توريد أوفلاين فوري',
          items: [{ productId: prod0.id, productName: prod0.name, sellingMode: 'weight', quantityKg: 10, costPerKg: 250 }],
        },
        label: 'فاتورة توريد',
        createdAt: nowIso,
      },
      {
        id: 'adm-s2',
        clientIdempotencyKey: 'key-sup-pay',
        endpoint: '/api/supply-invoices',
        method: 'PATCH',
        body: { invoiceId: `${projMod.OFFLINE_SUPPLY_ID_PREFIX}key-sup-1`, action: 'record_payment', amount: 1000, accountId: 'main_safe' },
        label: 'سداد مورد',
        createdAt: nowIso,
      },
      {
        id: 'adm-s3',
        clientIdempotencyKey: 'key-sup-del-target',
        endpoint: '/api/supply-invoices',
        method: 'POST',
        body: {
          supplierName: 'مورد مؤقت',
          autoApprove: false,
          items: [{ productId: prod0.id, productName: prod0.name, sellingMode: 'weight', quantityKg: 2, costPerKg: 200 }],
        },
        label: 'فاتورة مؤقتة',
        createdAt: nowIso,
      },
      {
        id: 'adm-s4',
        clientIdempotencyKey: 'key-sup-del',
        endpoint: `/api/supply-invoices?invoiceId=${projMod.OFFLINE_SUPPLY_ID_PREFIX}key-sup-del-target`,
        method: 'DELETE',
        body: {},
        label: 'حذف فاتورة',
        createdAt: nowIso,
      },
    ];

    const projectedStore = projMod.projectStoreWithAdminOfflineOutbox(baseDb, [...adminQueue, ...supplyQueue], posOps);
    assert.equal(projectedStore.products.find((p) => p.id === prod0.id).stockKg, startStock + 10, 'autoApprove offline supply must project stock increase immediately');
    const offSup = projectedStore.supplyInvoices.find((i) => i.id === `${projMod.OFFLINE_SUPPLY_ID_PREFIX}key-sup-1`);
    assert.ok(offSup && offSup.status === 'approved' && offSup.totalAmount === 2500 && offSup.paidAmount === 1000 && offSup.remainingAmount === 1500 && offSup.offlinePendingSync === true);
    assert.equal(projectedStore.supplyInvoices.some((i) => i.id === `${projMod.OFFLINE_SUPPLY_ID_PREFIX}key-sup-del-target`), false, 'Deleted offline supply invoice must disappear');

    // Draining outbox leaves zero offlinePendingSync leftovers
    const cleanAfterSync = projMod.projectStoreWithAdminOfflineOutbox(baseDb, [], []);
    assert.equal(cleanAfterSync, baseDb, 'Empty outbox must return original snapshot untouched');

    // 3. Project Treasury & Credit Snapshot offline (voucher + transfer + credit collection)
    const { accounts: baseAccs, totalLiquidity: baseLiq } = treasuryMod.calculateTreasuryBalances(baseDb.treasuryTransactions || []);
    const trsSnap = {
      trsData: {
        accounts: baseAccs,
        totalLiquidity: baseLiq,
        accountingLockDate: null,
        transactions: baseDb.treasuryTransactions || [],
      },
      crdData: {
        enableCreditSales: false,
        creditSalesRequireApproval: true,
        totalReceivables: 500,
        customers: [{ id: 'v1', phone: '01012345678', name: 'عميل آجل', creditBalance: 500, creditBalanceDue: 500 }],
      },
    };
    const trsQueue = [
      {
        id: 't1',
        clientIdempotencyKey: 'key-trs-1',
        endpoint: '/api/admin/treasury',
        method: 'POST',
        body: { accountId: 'main_safe', direction: 'in', category: 'owner_deposit', amount: 1000, title: 'إيداع مالك أوفلاين' },
        label: 'سند إيداع',
        createdAt: nowIso,
      },
      {
        id: 't2',
        clientIdempotencyKey: 'key-trs-2',
        endpoint: '/api/admin/treasury',
        method: 'POST',
        body: { action: 'transfer', fromAccountId: 'main_safe', toAccountId: 'instapay_bank', amount: 400, notes: 'تحويل' },
        label: 'تحويل',
        createdAt: nowIso,
      },
      {
        id: 't3',
        clientIdempotencyKey: 'key-crd-1',
        endpoint: '/api/admin/credit',
        method: 'POST',
        body: { phone: '01012345678', amount: 200, accountId: 'main_safe' },
        label: 'تحصيل آجل',
        createdAt: nowIso,
      },
    ];
    const projSnap = projMod.projectTreasurySnapshotWithOfflineOutbox(trsSnap, trsQueue);
    assert.equal(projSnap.trsData.accounts.main_safe.balance, baseAccs.main_safe.balance + 1000 - 400 + 200);
    assert.equal(projSnap.trsData.accounts.instapay_bank.balance, baseAccs.instapay_bank.balance + 400);
    assert.equal(projSnap.trsData.totalLiquidity, baseLiq + 1200);
    assert.equal(projSnap.crdData.totalReceivables, 300);
    assert.equal(projSnap.crdData.customers[0].creditBalance, 300);
    assert.equal(projSnap.crdData.customers[0].creditBalanceDue, 300);

    // 4. Outbox in-place edit & removal helpers (`updatePendingOfflineAdminMutationByTempId` / `removePendingOfflineAdminMutationByTempId`)
    const prevWin = globalThis.window;
    const prevLs = globalThis.localStorage;
    try {
      const storeMap = new Map();
      const mockStorage = {
        getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
        setItem: (k, v) => { storeMap.set(k, String(v)); },
        removeItem: (k) => { storeMap.delete(k); },
      };
      globalThis.localStorage = mockStorage;
      globalThis.window = { dispatchEvent: () => true, localStorage: mockStorage };

      const q1 = outboxMod.enqueueAdminOfflineMutation({
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'add_expense', title: 'مصروف قبل التعديل', amount: 90, category: 'other' },
        label: 'تسجيل مصروف',
      });
      const q2 = outboxMod.enqueueAdminOfflineMutation({
        endpoint: '/api/pos',
        method: 'POST',
        body: { action: 'add_expense', title: 'مصروف سيتم حذفه', amount: 40, category: 'other' },
        label: 'تسجيل مصروف',
      });
      assert.equal(outboxMod.getAdminOfflineOutbox().length, 2);

      const editedOk = outboxMod.updatePendingOfflineAdminMutationByTempId(
        `${projMod.OFFLINE_EXPENSE_ID_PREFIX}${q1.clientIdempotencyKey}`,
        (prev) => ({ ...prev, title: 'مصروف بعد التعديل', amount: 120 })
      );
      assert.equal(editedOk, true);
      const removedOk = outboxMod.removePendingOfflineAdminMutationByTempId(
        `${projMod.OFFLINE_EXPENSE_ID_PREFIX}${q2.clientIdempotencyKey}`
      );
      assert.equal(removedOk, true);
      const finalOutbox = outboxMod.getAdminOfflineOutbox();
      assert.equal(finalOutbox.length, 1);
      assert.equal(finalOutbox[0].body.title, 'مصروف بعد التعديل');
      assert.equal(finalOutbox[0].body.amount, 120);
    } finally {
      globalThis.window = prevWin;
      globalThis.localStorage = prevLs;
    }

    // 5. Server-side replay idempotency via `executeTreasury` & `executeSupply`
    dbStore.saveDb(structuredClone(seedDb));
    const actor = { username: 'admin', displayName: 'المدير العام', role: 'super_admin', canSeeProfits: true };
    const expKey = `idem-exp-${Date.now()}`;
    const rExp1 = await commandsMod.executeTreasury({
      mode: 'pos_expense',
      actor,
      subAction: 'add_expense',
      body: { action: 'add_expense', title: 'مصروف متطابق', amount: 110, category: 'other', clientIdempotencyKey: expKey },
    });
    const rExp2 = await commandsMod.executeTreasury({
      mode: 'pos_expense',
      actor,
      subAction: 'add_expense',
      body: { action: 'add_expense', title: 'مصروف متطابق', amount: 110, category: 'other', clientIdempotencyKey: expKey },
    });
    assert.equal(rExp1.status, 200);
    assert.equal(rExp2.payload.duplicate, true, 'Duplicate expense replay must return duplicate: true without inserting a second expense');

    const trsKey = `idem-trs-${Date.now()}`;
    const rTrs1 = await commandsMod.executeTreasury({
      mode: 'treasury_post',
      actor,
      body: { accountId: 'main_safe', direction: 'in', category: 'owner_deposit', amount: 300, title: 'إيداع مكرر', clientIdempotencyKey: trsKey },
    });
    const rTrs2 = await commandsMod.executeTreasury({
      mode: 'treasury_post',
      actor,
      body: { accountId: 'main_safe', direction: 'in', category: 'owner_deposit', amount: 300, title: 'إيداع مكرر', clientIdempotencyKey: trsKey },
    });
    assert.equal(rTrs1.status, 200);
    assert.equal(rTrs2.payload.duplicate, true, 'Duplicate treasury voucher replay must return duplicate: true');

    const supKey = `idem-sup-${Date.now()}`;
    const supBody = {
      supplierName: 'مورد متطابق',
      autoApprove: true,
      items: [{ productId: prod0.id, productName: prod0.name, sellingMode: 'weight', quantityKg: 3, costPerKg: 200 }],
      clientIdempotencyKey: supKey,
    };
    const rSup1 = await commandsMod.executeSupply({ mode: 'create_supply', actor, body: supBody });
    const rSup2 = await commandsMod.executeSupply({ mode: 'create_supply', actor, body: supBody });
    assert.equal(rSup1.status, 201);
    assert.equal(rSup2.payload.invoice.id, rSup1.payload.invoice.id, 'Duplicate supply replay must return the exact same invoice');

    const afterReplayDb = dbStore.getDb();
    assert.equal(afterReplayDb.posExpenses.filter((e) => e.title === 'مصروف متطابق').length, 1);
    assert.equal(afterReplayDb.treasuryTransactions.filter((t) => t.title === 'إيداع مكرر').length, 1);
    assert.equal(afterReplayDb.supplyInvoices.filter((i) => i.supplierName === 'مورد متطابق').length, 1);
    const parity = ledgerMod.verifyInventoryLedgerParity(afterReplayDb);
    assert.equal(parity.ok, true, `Inventory ledger parity must hold after idempotent replay: ${JSON.stringify(parity.mismatches)}`);
    for (const je of afterReplayDb.journalEntries) {
      assert.ok(Math.abs(je.totalDebit - je.totalCredit) <= 0.01, `GL entry ${je.entryNumber} must balance`);
    }
  });

  await h.runCheck('SMK-27: Unified POS Direct Sales — Boxes & Coffee Blend embedded in category strip, clean 4-tab Top Bar & auto-search switchback', async () => {
    const directSalesSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/components/pos/PosDirectSalesPage.tsx'), 'utf8');
    const workspaceBodySrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/PosWorkspaceBody.tsx'), 'utf8');
    const navMenusSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/PosTopBarNavMenus.tsx'), 'utf8');
    const topBarSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/pos/PosTopBar.tsx'), 'utf8');

    assert.equal(navMenusSrc.includes('<span>البوكسات والبن</span>'), false, 'Top Bar must no longer render the redundant Boxes & Coffee dropdown');
    assert.equal(navMenusSrc.includes("setActivePage('boxes')"), false, 'Top Bar nav must no longer switch directly to boxes outside Direct Sales');
    assert.equal(topBarSrc.includes('openNavMenu'), false, 'PosTopBar must strip legacy openNavMenu dropdown state');
    assert.ok(workspaceBodySrc.includes('boxesViewSlot') && workspaceBodySrc.includes('coffeeViewSlot'), 'PosWorkspaceBody must host Boxes and Coffee Blend inside PosDirectSalesPage slots');
    assert.ok(directSalesSrc.includes("onSelectSalesMode?.('boxes')") && directSalesSrc.includes("onSelectSalesMode?.('coffee_blend')"), 'PosDirectSalesPage category strip must expose direct Boxes and Coffee Blend triggers');
    assert.ok(directSalesSrc.includes("if (nextVal.trim() && !isProductsMode)"), 'Typing in search while inside Boxes or Coffee Blend must auto-return to products results');
    assert.ok(navMenusSrc.includes('فواتير المصروفات') && !navMenusSrc.includes('الوردية والدرج'), 'Top Bar must expose فواتير المصروفات tab and remove legacy الوردية والدرج tab');
    assert.ok(topBarSrc.includes('إغلاق الوردية') && topBarSrc.includes('bg-[#B91C1C]'), 'PosTopBar must include prominent red إغلاق الوردية button');
    const posPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/pos/page.tsx'), 'utf8');
    assert.ok(posPageSrc.includes('const isShiftGateLocked = !session.activeShift;'), 'Entire POS workspace must lock behind Open Shift Gate whenever no shift is open');
    assert.ok(posPageSrc.includes('PosCloseShiftModal'), 'POS page must mount PosCloseShiftModal pop-up');
    const acctHubSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/accounting/AccountingHubWorkspace.tsx'), 'utf8');
    assert.ok(acctHubSrc.includes('سجل الورديات وتقارير الإغلاق') && acctHubSrc.includes('AccountingShiftsArchivePanel'), 'Accounting Portal must host the Shifts & Z-Reports archive sub-tab');
  });

  await h.runCheck('SMK-28: Batch 2 — Unique barcodes & PLUs (1..59), U-POS weight/coffee/unit scale scans, stable Ready Boxes IDs & DB-backed Coffee Blend inventory deduction/reversal', async () => {
    const pricingMod = h.loadSrc('lib/pricing.ts');
    const boxMod = h.loadSrc('lib/box-presets-resolver.ts');
    const coffeeMod = h.loadSrc('lib/pos-coffee-catalog.ts');
    const reversalMod = h.loadSrc('lib/order-reversal.ts');
    const commandsMod = h.loadSrc('core/commands/index.ts');
    const passwordHash = h.loadSrc('lib/password-hash.ts');
    const dbStore = h.loadSrc('lib/db.ts');
    const seedDb = JSON.parse(fs.readFileSync(path.join(h.ROOT_DIR, 'data/store-db.json'), 'utf8'));

    // 1. Zero duplicate barcodes & zero duplicate PLUs in data/store-db.json
    const seenBc = new Map();
    const seenPlu = new Map();
    for (const p of seedDb.products) {
      const codes = [p.barcode, ...(p.additionalBarcodes || []), ...((p.weights || []).map((w) => w.barcode))].filter(Boolean);
      for (const c of codes) {
        assert.equal(seenBc.has(c), false, `Duplicate barcode ${c} between ${seenBc.get(c)} and ${p.id}`);
        seenBc.set(c, p.id);
      }
      if (typeof p.pluCode === 'number') {
        assert.equal(seenPlu.has(p.pluCode), false, `Duplicate PLU ${p.pluCode} between ${seenPlu.get(p.pluCode)} and ${p.id}`);
        seenPlu.set(p.pluCode, p.id);
      }
    }
    const mochiA = pricingMod.parseScaleBarcode('4711931037060', seedDb.products);
    const mochiB = pricingMod.parseScaleBarcode('290009', seedDb.products);
    assert.equal(mochiA?.product.id, 'prod-hf-07a', '4711931037060 must resolve exclusively to Caramel Mochi');
    assert.equal(mochiB?.product.id, 'prod-hf-07b', '290009 must resolve exclusively to Strawberry Mochi');

    // 2. U-POS Scale barcodes (5-digit standard EAN-13 + legacy 4-digit padded + round-trip from calculatePosItemByGrams)
    const cashewProd = seedDb.products.find((p) => p.id === 'prod-b2-02');
    const cof1Prod = seedDb.products.find((p) => p.id === 'prod-cof-01');
    const sidrProd = seedDb.products.find((p) => p.id === 'prod-hf-h1');
    const plu10Prod = seedDb.products.find((p) => p.pluCode === 10);
    const pad5 = (n) => String(n).padStart(5, '0');
    const pad4 = (n) => String(n).padStart(4, '0');

    const scanCashew5 = pricingMod.parseScaleBarcode(`20${pad5(cashewProd.pluCode)}002501`, seedDb.products);
    assert.equal(scanCashew5?.product.id, 'prod-b2-02', 'U-POS 5-digit Cashew weight sticker must map to prod-b2-02');
    assert.equal(scanCashew5?.weightGrams, 250);
    assert.equal(scanCashew5?.calc.unitPrice, Math.round(cashewProd.pricePerKg * 0.25));

    const scanLegacyUncollided4 = pricingMod.parseScaleBarcode(`20${pad4(cashewProd.pluCode)}0025008`, seedDb.products);
    assert.equal(scanLegacyUncollided4?.product.id, 'prod-b2-02', 'Uncollided legacy 4-digit PLU 8 sticker must still resolve to prod-b2-02');
    assert.equal(scanLegacyUncollided4?.weightGrams, 250);

    const scanPlu10 = pricingMod.parseScaleBarcode(`20${pad5(10)}002505`, seedDb.products);
    assert.equal(scanPlu10?.product.id, plu10Prod.id, 'U-POS 5-digit PLU 10 sticker must map to PLU 10 product');
    assert.equal(scanPlu10?.weightGrams, 250);

    const scanCoffee5 = pricingMod.parseScaleBarcode(`20${pad5(cof1Prod.pluCode)}002504`, seedDb.products);
    assert.equal(scanCoffee5?.product.id, 'prod-cof-01', 'U-POS 5-digit coffee sticker must map to prod-cof-01 (Classic Plain)');
    assert.equal(scanCoffee5?.weightGrams, 250);
    assert.equal(scanCoffee5?.calc.unitPrice, Math.round(cof1Prod.pricePerKg * 0.25));

    const generatedCoffeeSticker = pricingMod.calculatePosItemByGrams(cof1Prod, 250);
    const roundTripCoffee = pricingMod.parseScaleBarcode(generatedCoffeeSticker.barcodeLabel, seedDb.products);
    assert.equal(roundTripCoffee?.product.id, 'prod-cof-01', 'POS-generated sticker must round-trip cleanly via 5-digit PLU');
    assert.equal(roundTripCoffee?.weightGrams, 250);

    const scanHoney2Jars = pricingMod.parseScaleBarcode(`29${pad5(sidrProd.pluCode)}000022`, seedDb.products);
    assert.equal(scanHoney2Jars?.product.id, 'prod-hf-h1', 'Prefix 29 5-digit Sidr Honey sticker must map to prod-hf-h1');
    assert.equal(scanHoney2Jars?.quantity, 2, 'Prefix 29 unit sticker with 00002 must yield quantity=2');
    assert.equal(scanHoney2Jars?.calc.unitPrice, sidrProd.unitPrice);

    // 3. Ready Boxes must resolve identically even if catalog array is reversed (zero index dependency)
    const reversedProducts = [...seedDb.products].reverse();
    for (const def of boxMod.POS_READY_BOX_DEFINITIONS) {
      const normalIds = boxMod.resolveReadyBoxProducts(seedDb.products, def.slots).map((p) => p.id);
      const reversedIds = boxMod.resolveReadyBoxProducts(reversedProducts, def.slots).map((p) => p.id);
      assert.deepEqual(normalIds, reversedIds, `Ready box ${def.id} must be invariant to catalog order`);
      for (const id of normalIds) {
        const prod = seedDb.products.find((p) => p.id === id);
        assert.ok(prod && prod.sellingMode !== 'unit' && !prod.categoryId.includes('coffee'), `Box slot ${id} must be weighable non-coffee`);
      }
    }

    // 4. DB-backed Coffee Cards & E2E POS Checkout + Inventory Deduction + Reversal
    const readyCards = coffeeMod.resolvePosReadyCoffeeCards(seedDb.products);
    assert.equal(readyCards.length, 7, 'POS Coffee Blend tab must load all 7 DB coffee blends');
    assert.deepEqual(readyCards.map((c) => c.pricePerKg), [560, 625, 585, 665, 645, 730, 710]);

    const isolatedDb = structuredClone(seedDb);
    isolatedDb.staffAccounts = [
      {
        id: 'st-smk28-admin',
        username: 'smk28_admin',
        displayName: 'مدير اختبار الدفعة الثانية',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Batch2Test!'),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    dbStore.saveDb(isolatedDb);
    const actor = {
      staffId: 'st-smk28-admin',
      username: 'smk28_admin',
      displayName: 'مدير اختبار الدفعة الثانية',
      role: 'super_admin',
      canSeeProfits: true,
    };

    // Server-side duplicate barcode rejection check
    const dupProducts = structuredClone(seedDb.products);
    const targetDup = dupProducts.find((p) => p.id === 'prod-hf-07b');
    targetDup.barcode = '4711931037060';
    let dupRejected = false;
    try {
      await commandsMod.executeStockOps({ mode: 'store_config_update', actor, body: { products: dupProducts } });
    } catch (err) {
      dupRejected = (err?.status === 409 || err?.statusCode === 409) && String(err?.message || '').includes('تعارض باركود');
    }
    assert.equal(dupRejected, true, 'PUT /api/store must reject newly introduced duplicate barcodes with 409');

    // Open shift & sell 1 Ready DB Coffee (250g prod-cof-01 = 135) + 1 Custom Mixed Bag (125g prod-cof-03 + 125g prod-cof-05 + 40/kg = 158)
    await commandsMod.executeShift({
      mode: 'open_shift',
      actor,
      body: {
        cashierName: 'مدير اختبار الدفعة الثانية',
        shiftPeriod: 'الوردية الصباحية',
        openingCash: 500,
        registerId: 'reg-main',
        employeeUsername: 'smk28_admin',
        employeePassword: 'Hafsa#Batch2Test!',
      },
    });
    const prevCof1 = dbStore.getDb().products.find((p) => p.id === 'prod-cof-01').stockKg;
    const prevCof3 = dbStore.getDb().products.find((p) => p.id === 'prod-cof-03').stockKg;
    const prevCof5 = dbStore.getDb().products.find((p) => p.id === 'prod-cof-05').stockKg;

    const cof3Prod = seedDb.products.find((p) => p.id === 'prod-cof-03');
    const cof5Prod = seedDb.products.find((p) => p.id === 'prod-cof-05');
    const expectedCof1Quarter = Math.round(cof1Prod.pricePerKg * 0.25);
    const expectedMixedBag = Math.round(cof3Prod.pricePerKg * 0.125 + cof5Prod.pricePerKg * 0.125 + 40 * 0.25);
    const expectedCoffeeOrderTotal = expectedCof1Quarter + expectedMixedBag;

    const saleRes = await commandsMod.executeSale({
      channel: 'pos_checkout',
      actor,
      body: {
        registerId: 'reg-main',
        paymentMethod: 'cod',
        cashTendered: expectedCoffeeOrderTotal + 50,
        items: [
          {
            cartItemId: 'cof-ready-test',
            productId: 'prod-cof-01',
            productName: 'بن كلاسيك سادة',
            weightId: 'coffee-250',
            weightLabel: 'ربع كيلو (250 جم)',
            roastOption: 'تحميص فاتح • سادة • ناعم تركي',
            unitPrice: expectedCof1Quarter,
            quantity: 1,
            customWeightGrams: 250,
            isCoffeeBlend: true,
            coffeeBlendSpec: {
              roastLevel: 'فاتح',
              spicing: 'سادة',
              grindType: 'ناعم تركي',
              weightGrams: 250,
              baristaLabel: 'تحميص فاتح • سادة • ناعم تركي',
              extraSpicingPerKg: 0,
            },
          },
          {
            cartItemId: 'cof-bag-test',
            productId: 'custom-coffee-blend',
            productName: 'توليفة بن مخصوصة (250 جم)',
            weightId: 'blend-250',
            weightLabel: '250 جم صافي',
            roastOption: 'بن مخصوص سادة (125 جم) + بن اسبشيال سادة (125 جم)',
            unitPrice: expectedMixedBag,
            quantity: 1,
            customWeightGrams: 250,
            isCoffeeBlend: true,
            coffeeBlendSpec: {
              roastLevel: 'فاتح',
              spicing: 'محوج بالحبهان',
              grindType: 'ناعم تركي',
              weightGrams: 250,
              baristaLabel: 'بن مخصوص سادة (125 جم) + بن اسبشيال سادة (125 جم) • محوج بالحبهان',
              components: [
                { productId: 'prod-cof-03', productName: 'بن مخصوص سادة', grams: 125 },
                { productId: 'prod-cof-05', productName: 'بن اسبشيال سادة', grams: 125 },
              ],
              extraSpicingPerKg: 40,
            },
          },
        ],
      },
    });
    assert.equal(saleRes.status, 201);
    assert.equal(
      saleRes.payload.order.total,
      expectedCoffeeOrderTotal,
      `${expectedCof1Quarter} + ${expectedMixedBag} = ${expectedCoffeeOrderTotal} EGP exact DB coffee valuation`
    );

    const afterDb = dbStore.getDb();
    assert.equal(Math.round((prevCof1 - afterDb.products.find((p) => p.id === 'prod-cof-01').stockKg) * 1000) / 1000, 0.25);
    assert.equal(Math.round((prevCof3 - afterDb.products.find((p) => p.id === 'prod-cof-03').stockKg) * 1000) / 1000, 0.125);
    assert.equal(Math.round((prevCof5 - afterDb.products.find((p) => p.id === 'prod-cof-05').stockKg) * 1000) / 1000, 0.125);

    // Order reversal consumption map must mirror exact grams per coffee SKU
    const revMap = reversalMod.computeOrderStockConsumptionKg(afterDb, saleRes.payload.order);
    assert.equal(revMap['prod-cof-01'], 0.25);
    assert.equal(revMap['prod-cof-03'], 0.125);
    assert.equal(revMap['prod-cof-05'], 0.125);
  });

  await h.runCheck('SMK-29: POS partitioned boxes sync with dynamic CMS presets & storefront coffee blender mounts Hafsa ready blends', async () => {
    const pricingMod = h.loadSrc('lib/pricing.ts');
    const dynMod = h.loadSrc('lib/dynamic-storefront.ts');
    const saleItemsMod = h.loadSrc('core/commands/sale-items.helper.ts');
    const barcodeCfgMod = h.loadSrc('lib/barcode-label-config.ts');

    const isolatedDb = structuredClone(seedDb);
    isolatedDb.settings.pageContent = {
      ...(isolatedDb.settings.pageContent || {}),
      partitionedBoxPresets: [
        {
          id: 'roqan_4',
          title: 'بوكس روقان معدل',
          subtitle: 'اختبار ديناميكي',
          badge: 'جديد',
          slotsCount: 4,
          gramsPerSlot: 110,
          basePrice: 315,
          packagingCost: 15,
          minMarginPercent: 20,
        },
      ],
    };

    const resolvedPresets = dynMod.getResolvedPartitionedBoxPresets(isolatedDb.settings);
    assert.equal(resolvedPresets.roqan_4.basePrice, 315);

    const eligibleSlots = isolatedDb.products
      .filter((p) => p.sellingMode !== 'unit' && p.categoryId !== 'cat-coffee-espresso')
      .slice(0, 4);
    assert.equal(eligibleSlots.length, 4);

    // 1. POS UI valuation honors dynamic preset basePrice override
    const posUiVal = pricingMod.calculatePartitionedBoxValuation(
      resolvedPresets.roqan_4,
      eligibleSlots.map((product, idx) => ({ slotNumber: idx + 1, product }))
    );
    assert.ok(posUiVal.finalBoxPriceEgp >= 315, `Expected dynamic basePrice >= 315, got ${posUiVal.finalBoxPriceEgp}`);

    // 2. POS Server checkout valuation mirrors exact POS UI price using db.settings
    const serverVal = saleItemsMod.resolvePosItemServerValuation(isolatedDb, {
      cartItemId: 'pos-dyn-box-1',
      productId: 'box-roqan_4',
      productName: 'بوكس روقان معدل',
      weightId: 'roqan_4',
      weightLabel: '440 جم',
      roastOption: '',
      unitPrice: 125, // stale/tampered price must be overridden by dynamic 315+ floor
      quantity: 1,
      isPartitionedBox: true,
      partitionedBoxSize: 'roqan_4',
      partitionedSlots: posUiVal.slots,
    });
    assert.equal(serverVal.unitPrice, posUiVal.finalBoxPriceEgp, 'POS server valuation must match dynamic CMS preset valuation');

    // 3. Storefront /coffee-blender mounts official Hafsa ready blends strip & barcode label config resolves safely
    const coffeePageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/coffee-blender/page.tsx'), 'utf8');
    assert.ok(coffeePageSrc.includes('HafsaReadyCoffeeBlendsStrip'), '/coffee-blender must render HafsaReadyCoffeeBlendsStrip');
    const resolvedBarcodeCfg = barcodeCfgMod.getResolvedBarcodeLabelConfig(isolatedDb.settings);
    assert.ok(resolvedBarcodeCfg.widthMm >= 25 && resolvedBarcodeCfg.heightMm >= 15);
  });

  await h.runCheck('SMK-30: Zero hijack on U-POS PLUs ending in 0 (10/20/30/40 chickpeas/50), no random index fallback, and safe non-destructive canonical catalog merge', async () => {
    const pricingMod = h.loadSrc('lib/pricing.ts');
    const storeRoute = h.loadSrc('app/api/store/route.ts');

    // 1. All 5 ending-in-zero PLUs at 500g & 1000g must resolve strictly to their 5-digit PLU (NEVER hijacked to PLU 1..5!)
    const scanPlu10_500 = pricingMod.parseScaleBarcode('2000010005007', seedDb.products);
    assert.equal(scanPlu10_500?.product.pluCode, 10, 'PLU 10 at 500g must resolve to PLU 10 (not PLU 1)');
    assert.equal(scanPlu10_500?.weightGrams, 500);

    const scanPlu30_500 = pricingMod.parseScaleBarcode('2000030005005', seedDb.products);
    assert.equal(scanPlu30_500?.product.pluCode, 30, 'PLU 30 at 500g must resolve to PLU 30 (not PLU 3)');
    assert.equal(scanPlu30_500?.weightGrams, 500);

    const scanPlu40_500 = pricingMod.parseScaleBarcode('2000040005004', seedDb.products);
    assert.equal(scanPlu40_500?.product.pluCode, 40, 'PLU 40 at 500g must resolve to PLU 40 (not PLU 4)');
    assert.equal(scanPlu40_500?.weightGrams, 500);

    const scanPlu43_500 = pricingMod.parseScaleBarcode('2000043005001', seedDb.products);
    assert.equal(scanPlu43_500?.product.id, 'prod-b2-22', 'PLU 43 at 500g must resolve strictly to Fancy Coffee Chocolate (prod-b2-22)');
    assert.equal(scanPlu43_500?.weightGrams, 500);

    const scanPlu43_1000 = pricingMod.parseScaleBarcode('2000043010007', seedDb.products);
    assert.equal(scanPlu43_1000?.product.id, 'prod-b2-22', 'PLU 43 at 1000g must resolve strictly to Fancy Coffee Chocolate (prod-b2-22)');
    assert.equal(scanPlu43_1000?.weightGrams, 1000);

    const scanPlu50_500 = pricingMod.parseScaleBarcode('2000050005003', seedDb.products);
    assert.equal(scanPlu50_500?.product.pluCode, 50, 'PLU 50 at 500g must resolve to PLU 50 (not PLU 5)');
    assert.equal(scanPlu50_500?.weightGrams, 500);

    // 2. Unmapped PLU 99 must return null rather than picking a random product by array index
    const scanUnmapped99 = pricingMod.parseScaleBarcode('2000099002504', seedDb.products);
    assert.equal(scanUnmapped99, null, 'Unmapped scale PLU 99 must return null when explicit pluCodes exist');

    // 3. Simulate stale 55-product live Neon DB with active reduced stock & live orders -> run safe canonical merge
    const staleLiveDb = structuredClone(seedDb);
    staleLiveDb.categories = staleLiveDb.categories.filter(
      (c) => c.id !== 'cat-coffee-espresso' && c.id !== 'cat-candy-jelly'
    );
    staleLiveDb.products = staleLiveDb.products
      .filter((p) => !p.id.startsWith('prod-b2-') && !p.id.startsWith('prod-cof-'))
      .map((p) => {
        if (p.id === 'prod-hf-s4') return { ...p, pluCode: 17, barcode: '200017', stockKg: 8.6 };
        if (p.id === 'prod-hf-01') return { ...p, pluCode: 1, barcode: '290001', stockKg: 9 };
        if (p.id === 'prod-hf-07a') return { ...p, name: 'موتشي \uFFFDويال فاميلي', stockKg: 0, inStock: false };
        return p;
      });
    staleLiveDb.settings.allowOutOfStockSale = false;
    staleLiveDb.orders = [
      {
        id: 'live-order-today-1',
        orderNumber: 'POS-LIVE-1',
        customerName: 'عميل اليوم',
        customerPhone: '01000000000',
        governorate: 'بني مزار',
        address: 'الفرع',
        items: [],
        subtotal: 250,
        shippingFee: 0,
        discount: 0,
        total: 250,
        status: 'delivered',
        paymentMethod: 'cash',
        source: 'pos',
        createdAt: new Date().toISOString(),
      },
    ];
    staleLiveDb.staffAccounts = [
      {
        id: 'staff-smk30-admin',
        username: 'smk30_admin',
        displayName: 'مدير المزامنة',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Sync2026!'),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    dbStore.saveDb(staleLiveDb);

    const loginReq = new NextRequest('http://localhost:3000/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Host: 'localhost:3000' },
      body: JSON.stringify({ username: 'smk30_admin', password: 'Hafsa#Sync2026!' }),
    });
    const loginPayload = await (await loginRoute.POST(loginReq)).json();
    assert.ok(loginPayload.token, 'Admin login must return session token');
    const adminToken = loginPayload.token;
    const mergeReq = new NextRequest('http://localhost:3000/api/store', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Origin: 'http://localhost:3000',
        Host: 'localhost:3000',
      },
      body: JSON.stringify({ mergeCanonicalCatalog: true }),
    });
    const mergeRes = await storeRoute.PUT(mergeReq);
    assert.equal(mergeRes.status, 200, 'Safe canonical catalog merge must return 200');
    const mergeBody = await mergeRes.json();
    const expectedUpdatedCount = staleLiveDb.products.length;
    const expectedAddedCount = seedDb.products.length - expectedUpdatedCount;
    assert.equal(mergeBody.canonicalSyncSummary.addedCount, expectedAddedCount, 'Must add all missing Batch-2 & Coffee products');
    assert.equal(mergeBody.canonicalSyncSummary.updatedCount, expectedUpdatedCount, 'Must update metadata on all pre-existing products');

    const afterDb = dbStore.getDb();
    assert.equal(afterDb.products.length, seedDb.products.length, 'Catalog must now contain all canonical products');
    assert.ok(afterDb.products.some((p) => p.id === 'prod-hf-h1-1kg'), 'Catalog must include 1kg Sidr Honey SKU');
    assert.ok(afterDb.products.some((p) => p.id === 'prod-hf-h2-1kg'), 'Catalog must include 1kg Citrus Honey SKU');
    assert.equal(afterDb.categories.length, 6, 'Catalog must now contain all 6 categories');
    assert.equal(afterDb.settings.allowOutOfStockSale, true, 'allowOutOfStockSale must be enabled');
    assert.equal(afterDb.orders.length, 1, 'Live orders must be 100% preserved');
    assert.equal(afterDb.orders[0].id, 'live-order-today-1');

    const syncedChickpeas = afterDb.products.find((p) => p.id === 'prod-hf-s4');
    assert.equal(syncedChickpeas.pluCode, undefined, 'Hidden chickpeas must no longer hold legacy colliding PLU 17');
    assert.equal(syncedChickpeas.showInPos, false);
    assert.equal(syncedChickpeas.stockKg, 8.6, 'Live reduced stock on Chickpeas (8.6 kg) must be preserved');

    const syncedT3 = afterDb.products.find((p) => p.id === 'prod-hf-01');
    assert.equal(syncedT3.pluCode, undefined, 'Unit snack must no longer hold colliding PLU 1');
    assert.equal(syncedT3.stockKg, 9, 'Live reduced stock on T3 (9 pcs) must be preserved');

    const syncedMochi = afterDb.products.find((p) => p.id === 'prod-hf-07a');
    assert.equal(syncedMochi.name.includes('\uFFFD'), false, 'Corrupted Mochi name must be repaired');
    assert.equal(syncedMochi.stockKg, 0, 'Live zero stock on sold-out Mochi must be preserved');
  });

  await h.runCheck('SMK-31: Local-First Desktop Hub (SQLite WAL), Pull-Before-Push Sync, In-Flight Race Guard, Mobile CMS LWW & Auto-Pairing Bootstrap', async () => {
    const sqliteLocal = h.loadSrc('infra/db/sqlite-local.ts');
    const syncHelper = h.loadSrc('core/commands/desktop-sync.helper.ts');
    const inventoryLedger = h.loadSrc('lib/inventory-ledger.ts');
    const journalEngine = h.loadSrc('lib/journal-engine.ts');
    const syncRoute = h.loadSrc('app/api/desktop-sync/route.ts');
    const bootstrapRoute = h.loadSrc('app/api/desktop-sync/bootstrap/route.ts');

    // 1. Durable SQLite WAL persistence across connection close & reopen
    const tmpSqliteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-smk31-sqlite-'));
    const tmpSqlitePath = path.join(tmpSqliteDir, 'hafsa-local.sqlite');
    const prevSqliteFlag = process.env.HAFSA_LOCAL_SQLITE;
    const prevSqlitePath = process.env.HAFSA_SQLITE_PATH;
    try {
      process.env.HAFSA_LOCAL_SQLITE = '1';
      process.env.HAFSA_SQLITE_PATH = tmpSqlitePath;
      sqliteLocal.closeLocalSqliteConnection();

      const snapA = structuredClone(seedDb);
      snapA.settings.storeName = 'محمصة حفصة — محلي WAL';
      const w1 = sqliteLocal.writeLocalSqliteSnapshot(snapA);
      assert.equal(sqliteLocal.getLocalSqliteEngineInfo().engine, 'node_sqlite_wal', 'Local Hub must use real node:sqlite WAL engine (not JSON fallback)');
      assert.equal(w1.revision, 1, 'First SQLite WAL write must advance revision to 1');
      sqliteLocal.updateLocalSyncMeta({ lastPushedRevision: 0, bootstrapCompletedAt: '2026-12-06T12:00:00.000Z' });
      sqliteLocal.recordSyncQuarantine({
        id: 'q-test-1',
        channel: 'push',
        summary: 'اختبار حجر صحي',
        errorMessage: 'خطأ تجريبي 400',
        statusCode: 400,
        payloadPreview: 'test',
        createdAt: '2026-12-06T12:01:00.000Z',
      });

      // Simulate power-off / process restart by closing SQLite handle completely
      sqliteLocal.closeLocalSqliteConnection();
      const readBack = sqliteLocal.readLocalSqliteSnapshot((d) => d, '', () => structuredClone(seedDb));
      assert.equal(readBack.revision, 1);
      assert.equal(readBack.db.settings.storeName, 'محمصة حفصة — محلي WAL');
      const metaAfter = sqliteLocal.readLocalSyncMeta();
      assert.equal(metaAfter.localRevision, 1);
      assert.equal(metaAfter.bootstrapCompletedAt, '2026-12-06T12:00:00.000Z');
      assert.equal(sqliteLocal.listSyncQuarantine().length, 1);
      sqliteLocal.removeSyncQuarantineItem('*');
      assert.equal(sqliteLocal.listSyncQuarantine().length, 0);
      sqliteLocal.closeLocalSqliteConnection();
    } finally {
      if (prevSqliteFlag === undefined) delete process.env.HAFSA_LOCAL_SQLITE;
      else process.env.HAFSA_LOCAL_SQLITE = prevSqliteFlag;
      if (prevSqlitePath === undefined) delete process.env.HAFSA_SQLITE_PATH;
      else process.env.HAFSA_SQLITE_PATH = prevSqlitePath;
      sqliteLocal.closeLocalSqliteConnection();
      try { fs.rmSync(tmpSqliteDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
    }

    // 2. Pull-Before-Push Algebra + Idempotency + In-Flight Race Guard + Mobile CMS Preservation
    const baseDb = structuredClone(seedDb);
    const targetProd = baseDb.products.find((p) => p.sellingMode !== 'unit' && p.weights?.length > 0);
    assert.ok(targetProd, 'Expected weight product for sync reconciliation check');
    targetProd.stockKg = 10;
    targetProd.warehouseStocks = { 'wh-pos': 10 };
    baseDb.orders = [];
    baseDb.journalEntries = [];
    baseDb.stockMovements = [];
    baseDb.settings.cmsUpdatedAt = '2026-12-06T08:00:00.000Z';

    const desktopDb = structuredClone(baseDb);
    const cloudDb = structuredClone(baseDb);

    // Offline on Shop PC: sell 3.000 kg on POS (10 -> 7 kg) + post balanced GL
    const desktopProd = desktopDb.products.find((p) => p.id === targetProd.id);
    inventoryLedger.applyStockMovement(desktopDb, {
      product: desktopProd,
      warehouseId: 'wh-pos',
      movementType: 'pos_sale_out',
      qtyDelta: -3.0,
      referenceType: 'order',
      referenceId: 'POS-OFF-3001',
      actorUsername: 'cash',
    });
    const posOrder = {
      id: 'ord-pos-3001',
      orderNumber: 'POS-OFF-3001',
      orderSource: 'pos',
      customerName: 'عميل محل أوفلاين',
      customerPhone: '01011112222',
      governorate: 'المنيا',
      address: 'الفرع',
      items: [{ productId: targetProd.id, productName: targetProd.name, weightId: 'w-1000', weightLabel: '1 كيلو', customWeightGrams: 1000, roastOption: 'مملح', unitPrice: 300, quantity: 3 }],
      subtotal: 900,
      shippingCost: 0,
      discountAmount: 0,
      total: 900,
      rawCostTotal: 540,
      paymentMethod: 'cod',
      status: 'delivered',
      createdAt: '2026-12-06T10:00:00.000Z',
    };
    desktopDb.orders.unshift(posOrder);
    journalEngine.postSaleOrderJournal(desktopDb, posOrder, 'cash');
    assert.equal(desktopProd.stockKg, 7);

    // Simultaneously on Cloud: 1.000 kg Online Order + Mobile CMS edit
    const cloudProd = cloudDb.products.find((p) => p.id === targetProd.id);
    inventoryLedger.applyStockMovement(cloudDb, {
      product: cloudProd,
      warehouseId: 'wh-pos',
      movementType: 'online_order_out',
      qtyDelta: -1.0,
      referenceType: 'order',
      referenceId: 'HFS-ONL-9001',
      actorUsername: 'storefront',
    });
    cloudDb.orders.unshift({
      id: 'ord-onl-9001',
      orderNumber: 'HFS-ONL-9001',
      orderSource: 'online',
      customerName: 'عميل متجر إلكتروني ١',
      customerPhone: '01099998888',
      governorate: 'المنيا',
      address: 'بني مزار',
      items: [{ cartItemId: 'ci-onl-1', productId: targetProd.id, productName: targetProd.name, productImage: targetProd.image, weightId: 'w-1000', weightLabel: '1 كيلو', customWeightGrams: 1000, roastOption: 'مملح', unitPrice: 300, quantity: 1 }],
      subtotal: 300,
      shippingCost: 20,
      discountAmount: 0,
      total: 320,
      paymentMethod: 'cod',
      status: 'pending',
      createdAt: '2026-12-06T10:05:00.000Z',
    });
    cloudDb.settings.announcementText = 'تعديل شكل المتجر من الموبايل — شحن مجاني';
    cloudDb.settings.cmsUpdatedAt = '2026-12-06T10:10:00.000Z';

    // Step A: PULL from Cloud to Desktop (plus replay idempotency check!)
    const pullPayload = syncHelper.buildCloudPullPayloadForDesktop(cloudDb);
    const pull1 = syncHelper.applyCloudPullToLocalDb(desktopDb, pullPayload);
    assert.equal(pull1.newlyPulledOnlineOrders.length, 1, 'Must pull the new online order onto Desktop');
    assert.equal(pull1.cmsApplied, true, 'Newer Mobile CMS edit must apply onto Desktop');
    assert.equal(desktopDb.settings.announcementText, 'تعديل شكل المتجر من الموبايل — شحن مجاني');
    assert.equal(desktopProd.stockKg, 6, 'Desktop stock must reconcile exactly: 10 - 3 (POS) - 1 (Online) = 6.000 kg');

    const pull2 = syncHelper.applyCloudPullToLocalDb(desktopDb, pullPayload);
    assert.equal(pull2.newlyPulledOnlineOrders.length, 0, 'Duplicate pull replay must NOT duplicate online order');
    assert.equal(desktopProd.stockKg, 6, 'Duplicate pull replay must NOT double-deduct stock');

    // Simulate 500ms Race Condition: a 2nd online order (0.500 kg) arrives on Cloud BEFORE Desktop Push lands!
    cloudDb.orders.unshift({
      id: 'ord-onl-9002-inflight',
      orderNumber: 'HFS-ONL-9002',
      orderSource: 'online',
      customerName: 'عميل سباق لحظي',
      customerPhone: '01077776666',
      governorate: 'المنيا',
      address: 'بني مزار',
      items: [{ cartItemId: 'ci-onl-2', productId: targetProd.id, productName: targetProd.name, productImage: targetProd.image, weightId: 'w-500', weightLabel: '500 جم', customWeightGrams: 500, roastOption: 'مملح', unitPrice: 150, quantity: 1 }],
      subtotal: 150,
      shippingCost: 20,
      discountAmount: 0,
      total: 170,
      paymentMethod: 'cod',
      status: 'pending',
      createdAt: '2026-12-06T10:11:00.000Z',
    });

    // Step B: PUSH Desktop reconciled state to Cloud
    const pushPayload = syncHelper.buildDesktopPushPayload(desktopDb, '2.0.0');
    const pushRes = syncHelper.applyDesktopPushBatchToCloud(cloudDb, pushPayload);
    assert.equal(pushRes.inFlightOnlineOrdersPreserved, 1, 'In-flight Cloud online order must NEVER be overwritten');
    assert.equal(cloudDb.orders.length, 3, 'Cloud must hold POS order + Online #1 + In-flight Online #2');
    const finalCloudProd = cloudDb.products.find((p) => p.id === targetProd.id);
    assert.equal(finalCloudProd.stockKg, 5.5, 'Cloud stock must equal exact 10 - 3 - 1 - 0.5 = 5.500 kg');
    assert.equal(cloudDb.settings.announcementText, 'تعديل شكل المتجر من الموبايل — شحن مجاني');
    assert.ok(cloudDb.settings.lastDesktopSyncAt, 'Cloud must record lastDesktopSyncAt for Mobile Monitor');

    const cloudTrial = journalEngine.buildAccountingStatements(cloudDb.journalEntries, { preset: 'all' });
    const desktopTrial = journalEngine.buildAccountingStatements(desktopDb.journalEntries, { preset: 'all' });
    assert.equal(desktopTrial.trialBalance.isBalanced, true, 'Desktop Trial Balance must stay balanced');
    assert.equal(cloudTrial.trialBalance.isBalanced, true, 'Cloud Trial Balance must stay balanced');

    // 3. API Auth, Auto-Pairing Bootstrap & Structural Local-First / PWA Guards
    const apiDb = structuredClone(seedDb);
    apiDb.settings.desktopBackupSecret = '';
    apiDb.staffAccounts = [
      {
        id: 'st-smk31-admin',
        username: 'smk31_admin',
        displayName: 'مدير التفعيل',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Hafsa#Hub2026!'),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    dbStore.saveDb(apiDb);

    const unauthGet = await syncRoute.GET(new NextRequest('http://localhost:3000/api/desktop-sync'));
    assert.equal(unauthGet.status, 401, 'GET /api/desktop-sync must reject unauthenticated requests');

    const bootRes = await bootstrapRoute.POST(
      new NextRequest('http://localhost:3000/api/desktop-sync/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'smk31_admin', password: 'Hafsa#Hub2026!' }),
      })
    );
    assert.equal(bootRes.status, 200, 'POST /api/desktop-sync/bootstrap must succeed with super_admin credentials');
    const bootData = await bootRes.json();
    assert.ok(bootData.pairingSecret?.startsWith('HFSB-') && bootData.pairingSecret.length >= 24, 'Bootstrap must auto-provision permanent pairing secret');
    assert.ok(Array.isArray(bootData.snapshot?.staffAccounts) && bootData.snapshot.staffAccounts[0]?.passwordHash, 'Bootstrap snapshot must include staff password hashes for immediate offline login');

    const authGet = await syncRoute.GET(
      new NextRequest('http://localhost:3000/api/desktop-sync', {
        headers: { 'x-desktop-sync-secret': bootData.pairingSecret },
      })
    );
    assert.equal(authGet.status, 200, 'GET /api/desktop-sync must authorize with newly paired secret');

    const mainJsSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/main.js'), 'utf8');
    const swSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'public/sw.js'), 'utf8');
    assert.ok(mainJsSrc.includes("HAFSA_LOCAL_SQLITE: '1'") && mainJsSrc.includes("activeConnectionKind = 'local_hub'"), 'desktop/main.js must boot directly in Local-First SQLite WAL Hub mode');
    assert.ok(swSrc.includes("'/admin'") && swSrc.includes("delete('_t')"), 'public/sw.js must precache /admin and strip _t cache buster');

    // Local Hub connectivity guard: loopback server is always reachable, so raw navigator.onLine must never gate POS/Admin flows
    const offlineCacheSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/lib/offline-data-cache.ts'), 'utf8');
    assert.ok(offlineCacheSrc.includes('export function isDesktopLocalHubRuntime') && offlineCacheSrc.includes('if (isDesktopLocalHubRuntime()) return false;'), 'isAppOfflineNow must be Local-Hub aware');
    for (const rel of ['src/features/pos/usePosSessionAndSync.ts', 'src/features/pos/usePosCheckout.ts', 'src/features/pos/usePosOperations.ts', 'src/features/pos/usePosOfflineOutboxSync.ts', 'src/lib/catalog-offline-outbox.ts', 'src/lib/admin-offline-outbox.ts']) {
      const src = fs.readFileSync(path.join(h.ROOT_DIR, rel), 'utf8');
      assert.equal(/navigator\.onLine/.test(src), false, `${rel} must use hub-aware isBrowserNetworkOffline() instead of raw navigator.onLine`);
    }

    // 4. 100% Dynamic User Control: zero resurrected staff accounts, zero re-injected products/expenses, and 1:1 deletion sync to Cloud
    const dynDb = structuredClone(seedDb);
    dynDb.isSeeded = true;
    dynDb.staffAccounts = [
      {
        id: 'custom-owner-1',
        username: 'hafsa_owner',
        displayName: 'المالك الوحيد',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Owner#Dynamic2026!'),
        active: true,
        createdAt: new Date().toISOString(),
      },
    ];
    dynDb.products = [];
    dynDb.categories = [];
    dynDb.expenseCategories = [];
    dynDb.prepMethods = [];
    dbStore.saveDb(dynDb);
    const savedDyn = dbStore.getDb();
    assert.equal(savedDyn.staffAccounts.length, 1, 'Deleted starter/wesam staff accounts must NEVER resurrect');
    assert.equal(savedDyn.staffAccounts[0].username, 'hafsa_owner');
    assert.equal(savedDyn.products.length, 0, 'Emptied product catalog must NEVER be overwritten with static seed items');
    assert.equal(savedDyn.categories.length, 0, 'Emptied categories must NEVER be overwritten with static seed items');
    assert.equal(savedDyn.expenseCategories.length, 0, 'Emptied expenseCategories must stay user-controlled');

    // Explicit deletion (with tombstone) of an invoice or expense on Desktop must delete it on Cloud when pushed
    const syncTypes = h.loadSrc('core/commands/desktop-sync-types.helper.ts');
    syncTypes.recordDeletedSyncIds(desktopDb, 'orders', ['ord-pos-3001'], '2026-12-06T10:11:30.000Z');
    syncTypes.recordDeletedSyncIds(
      desktopDb,
      'posExpenses',
      (desktopDb.posExpenses || []).map((e) => e.id),
      '2026-12-06T10:11:30.000Z'
    );
    desktopDb.orders = desktopDb.orders.filter((o) => o.id !== 'ord-pos-3001');
    desktopDb.posExpenses = [];
    const delPush = syncHelper.buildDesktopPushPayload(desktopDb, '2.0.3', '2026-12-06T10:12:00.000Z');
    syncHelper.applyDesktopPushBatchToCloud(cloudDb, delPush);
    assert.equal(cloudDb.orders.some((o) => o.id === 'ord-pos-3001'), false, 'Deleted Desktop order must be removed from Cloud on sync');
    assert.equal(cloudDb.posExpenses.length, 0, 'Deleted Desktop expenses must reflect 1:1 on Cloud');

    // 5. Mandatory Fresh Login on Every Desktop App Launch (zero lingering cookies/tokens across restarts)
    assert.ok(
      mainJsSrc.includes('LAUNCH_SIGNING_SECRET') &&
        mainJsSrc.includes('clearDesktopAuthCookies') &&
        mainJsSrc.includes('--hafsa-launch-id='),
      'desktop/main.js must rotate LAUNCH_SIGNING_SECRET, clear admin_session cookies, and pass launchSessionId on every boot'
    );
    assert.ok(
      offlineCacheSrc.includes('export function ensureFreshDesktopLaunchSession'),
      'offline-data-cache.ts must purge stale localStorage/sessionStorage auth tokens on new Desktop launchSessionId'
    );
  });

  await h.runCheck('SMK-32: Full Round-Trip Excel (.xlsx) Injection & Disaster-Recovery Restore for Products (QR/Barcode), Purchase Invoices & Sales Invoices', async () => {
    const excelExport = h.loadSrc('lib/excel-export.ts');
    const excelReader = h.loadSrc('lib/excel-reader.ts');
    const catalogTemplate = h.loadSrc('modules/catalog/catalog-template.ts');
    const catalogCsv = h.loadSrc('modules/catalog/catalog-csv.ts');
    const supplyBackup = h.loadSrc('modules/procurement/supply-excel-backup.ts');
    const ordersBackup = h.loadSrc('modules/orders/orders-excel-backup.ts');
    const supplyRoute = h.loadSrc('app/api/supply-invoices/route.ts');

    const freshDb = structuredClone(seedDb);
    const adminPass = 'Hafsa#Restore2026!';
    freshDb.staffAccounts = [
      {
        id: 'st-restore-admin',
        username: 'restore_admin',
        displayName: 'مدير استعادة البيانات',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt(adminPass),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    const sampleProdA = freshDb.products[0];
    const sampleProdB = freshDb.products[1];
    freshDb.orders = [
      {
        id: 'ord-bak-101',
        orderNumber: 'POS-BAK101',
        orderSource: 'pos',
        posOrderType: 'counter_takeaway',
        customerName: 'عميل نسخة احتياطية 1',
        customerPhone: '01099887766',
        governorate: 'المنيا',
        address: 'بني مزار',
        items: [
          {
            cartItemId: 'ci-1',
            productId: sampleProdA.id,
            productName: sampleProdA.name,
            productImage: sampleProdA.image || '',
            weightId: 'w-500',
            weightLabel: '500 جم',
            customWeightGrams: 500,
            roastOption: 'محمص',
            unitPrice: 140,
            quantity: 2,
            rawCostEgp: 195,
          },
          {
            cartItemId: 'ci-2',
            productId: sampleProdB.id,
            productName: sampleProdB.name,
            productImage: sampleProdB.image || '',
            weightId: 'u-1',
            weightLabel: 'قطعة',
            roastOption: '',
            unitPrice: 50,
            quantity: 3,
            rawCostEgp: 105,
          },
        ],
        subtotal: 430,
        shippingCost: 0,
        discountAmount: 10,
        total: 420,
        rawCostTotal: 300,
        netProfitEgp: 120,
        paymentMethod: 'cod',
        status: 'delivered',
        cashierName: 'مدير استعادة البيانات',
        createdAt: '2026-12-07T14:30:00.000Z',
      },
    ];
    dbStore.saveDb(freshDb);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'restore_admin', password: adminPass }),
      })
    );
    assert.equal(loginRes.status, 200);
    const adminToken = (await loginRes.json()).token;
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };

    // 1. Products Full Export (with QR code, ID, image, max stock) -> .xlsx -> Parse round-trip
    const prodSheets = catalogTemplate.buildCatalogExportSheets(freshDb.products, freshDb.categories);
    assert.ok(prodSheets[0].rows[0].includes('رمز QR الممسوح'), 'Full catalog export must include QR code column');
    const prodXlsx = excelExport.buildXlsxUint8Array(prodSheets);
    const decodedProd = await excelReader.parseSpreadsheetFileBuffer(prodXlsx);
    const reparsedProds = catalogCsv.parseCatalogProductsRows(decodedProd.rows, [], freshDb.categories);
    assert.equal(reparsedProds.createdCount, freshDb.products.length, 'All exported products must round-trip cleanly');

    // 2. Sales Invoices 2-Sheet Excel Backup -> Wipe Orders -> Restore without double stock deduction -> Idempotent 2nd upload
    const stockBeforeRestore = dbStore.getDb().products.find((p) => p.id === sampleProdA.id).stockKg;
    const salesSheets = ordersBackup.buildSalesInvoicesBackupSheets(dbStore.getDb().orders, freshDb.products);
    assert.equal(salesSheets.length, 2, 'Sales backup must include Headers sheet + Line Items sheet');
    const salesXlsx = excelExport.buildXlsxUint8Array(salesSheets);

    // Simulate data loss (all orders wiped!)
    const wipedDb = dbStore.getDb();
    wipedDb.orders = [];
    dbStore.saveDb(wipedDb);
    assert.equal(dbStore.getDb().orders.length, 0);

    const parsedSales = await ordersBackup.parseSalesInvoicesBackupBuffer(salesXlsx, freshDb.products);
    assert.equal(parsedSales.orders.length, 1);
    assert.equal(parsedSales.orders[0].items.length, 2, 'Both line items must be reconstructed from Sheet 2');

    const restoreRes1 = await ordersRoute.PATCH(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'import_sales_invoices',
          orders: parsedSales.orders,
          stockMode: 'archive_only',
        }),
      })
    );
    assert.equal(restoreRes1.status, 200);
    const restoreJson1 = await restoreRes1.json();
    assert.equal(restoreJson1.importedCount, 1);
    assert.equal(dbStore.getDb().orders.length, 1);
    assert.equal(dbStore.getDb().orders[0].orderNumber, 'POS-BAK101');
    assert.equal(dbStore.getDb().orders[0].total, 420);
    assert.equal(
      dbStore.getDb().products.find((p) => p.id === sampleProdA.id).stockKg,
      stockBeforeRestore,
      'archive_only restore must NOT double-deduct current physical shelf stock'
    );

    // Re-uploading the exact same Excel backup MUST skip duplicates cleanly
    const restoreRes2 = await ordersRoute.PATCH(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'import_sales_invoices',
          orders: parsedSales.orders,
          stockMode: 'archive_only',
        }),
      })
    );
    assert.equal(restoreRes2.status, 200);
    const restoreJson2 = await restoreRes2.json();
    assert.equal(restoreJson2.importedCount, 0);
    assert.equal(restoreJson2.skippedExistingCount, 1);

    // 3. Separate Purchase Invoices 3-Sheet Excel Backup -> Wipe Supply Invoices -> Batch Inject
    const origSupply = structuredClone(dbStore.getDb().supplyInvoices);
    assert.ok(origSupply.length >= 1);
    const supplySheets = supplyBackup.buildSupplyInvoicesBackupSheets(origSupply, freshDb.products);
    const supplyXlsx = excelExport.buildXlsxUint8Array(supplySheets);
    const parsedSupply = await supplyBackup.parseSupplyInvoicesBackupBuffer(supplyXlsx, freshDb.products);
    assert.equal(parsedSupply.invoices.length, origSupply.length);

    const dbNoSupply = dbStore.getDb();
    dbNoSupply.supplyInvoices = [];
    dbStore.saveDb(dbNoSupply);

    const supImpRes = await supplyRoute.POST(
      new NextRequest('http://localhost:3000/api/supply-invoices', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'import_supply_batch',
          invoices: parsedSupply.invoices,
          stockMode: 'archive_only',
        }),
      })
    );
    assert.equal(supImpRes.status, 200);
    const supImpJson = await supImpRes.json();
    assert.equal(supImpJson.importedCount, origSupply.length);
    assert.equal(dbStore.getDb().supplyInvoices.length, origSupply.length);
  });

  await h.runCheck('SMK-33: Dual Weight + Piece selling (piecesPerKg -> piecePrice & unified stockKg) across POS, Storefront, Returns & 100% Real Product Images Gate', async () => {
    const pricingLib = h.loadSrc('lib/pricing.ts');
    const catalogTemplate = h.loadSrc('modules/catalog/catalog-template.ts');
    const catalogCsv = h.loadSrc('modules/catalog/catalog-csv.ts');
    const excelExport = h.loadSrc('lib/excel-export.ts');
    const excelReader = h.loadSrc('lib/excel-reader.ts');

    // 1. 100% Catalog Real Image & Concise Name Integrity Gate on data/store-db.json
    const nameUpgrades = h.loadSrc('lib/product-name-upgrades.ts');
    const rawSeedJson = JSON.parse(
      fs.readFileSync(path.join(h.ROOT_DIR, 'data/store-db.json'), 'utf8')
    );
    assert.ok(rawSeedJson.products.length >= 125, 'Expected full catalog in data/store-db.json');
    const seenConciseNames = new Set();
    for (const p of rawSeedJson.products) {
      assert.ok(p.name.trim().length >= 3 && p.name.trim().length <= 32, `Product ${p.id} name must be concise (<=32 chars): "${p.name}"`);
      assert.equal(/بالوزن|خامة تحويج|خامات تغليف/.test(p.name), false, `Product ${p.id} name must not contain noisy suffix: "${p.name}"`);
      assert.equal(seenConciseNames.has(p.name.trim()), false, `Duplicate product name: "${p.name}"`);
      seenConciseNames.add(p.name.trim());
    }
    assert.equal(
      nameUpgrades.upgradeLegacyProductName('prod-b2-21', 'شوكولا فانسي حليب روشر بالمكسرات'),
      'شوكولاتة روشر مكسرات'
    );
    assert.equal(
      nameUpgrades.upgradeLegacyProductName('prod-b2-21', 'اسم مخصص من الأدمن'),
      'اسم مخصص من الأدمن',
      'Custom admin name edits must never be overwritten'
    );
    for (const p of rawSeedJson.products) {
      assert.ok(
        typeof p.image === 'string' && p.image.startsWith('/images/products/'),
        `Product ${p.id} (${p.name}) has invalid image path: ${p.image}`
      );
      const diskPath = path.join(h.ROOT_DIR, 'public', p.image.replace(/^\//, ''));
      assert.equal(
        fs.existsSync(diskPath),
        true,
        `Product ${p.id} (${p.name}) image missing on disk: ${p.image}`
      );
      if (p.categoryId === 'cat-choco-candy' || p.categoryId === 'cat-candy-jelly') {
        assert.notEqual(
          p.image,
          '/images/products/royal-mix.webp',
          `Chocolate/Candy product ${p.id} (${p.name}) must not use mixed-nuts placeholder`
        );
      }
    }

    // 2. Dual Weight + Piece Math & Unified stockKg Algebra
    const dualDb = structuredClone(seedDb);
    const adminPass = 'Hafsa#Dual2026!';
    dualDb.staffAccounts = [
      {
        id: 'st-dual-admin',
        username: 'dual_admin',
        displayName: 'وسام',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt(adminPass),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    const chocoIdx = dualDb.products.findIndex((p) => p.id === 'prod-b2-19');
    assert.ok(chocoIdx !== -1, 'Expected prod-b2-19 bulk chocolate in catalog');
    dualDb.products[chocoIdx] = {
      ...dualDb.products[chocoIdx],
      sellingMode: 'weight',
      pricePerKg: 750,
      costPerKg: 550,
      stockKg: 4,
      warehouseStocks: { 'wh-pos': 4 },
      allowPieceSale: true,
      piecesPerKg: 50, // 50 pieces/kg => 15 EGP/piece, 20g/piece, 11 EGP cost/piece
      inStock: true,
      showInPos: true,
      showOnline: true,
      weights: pricingLib.generateWeightsFromKiloPrice(750),
    };
    dualDb.posShifts = [];
    dualDb.orders = [];
    dbStore.saveDb(dualDb);

    const targetChoco = dbStore.getDb().products[chocoIdx];
    assert.equal(pricingLib.hasDualPieceSale(targetChoco), true);
    assert.equal(pricingLib.getCalculatedPiecePrice(targetChoco), 15);
    assert.equal(pricingLib.getPieceWeightGrams(targetChoco), 20);
    assert.equal(pricingLib.getCalculatedPieceCost(targetChoco), 11);

    const resolvedVars = pricingLib.getResolvedProductWeights(targetChoco);
    const pieceVar = resolvedVars.find((w) => w.id === 'w-piece-1');
    assert.ok(pieceVar, 'Dual product must expose w-piece-1 variant');
    assert.equal(pieceVar.price, 15);
    assert.equal(pieceVar.weightGrams, 20);

    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'dual_admin', password: adminPass }),
      })
    );
    assert.equal(loginRes.status, 200);
    const token = (await loginRes.json()).token;
    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    // Open POS Shift
    const shiftRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'open_shift',
          registerId: 'reg-1',
          registerName: 'كاشير 1',
          cashierName: 'وسام',
          openingCash: 500,
        }),
      })
    );
    assert.equal(shiftRes.status, 200);
    const openShiftId = (await shiftRes.json()).activeShift.id;

    // 3. POS Sale combining 5 Pieces (5 * 15 = 75 EGP, 100g) + 250g Weight (188 EGP, 250g) of SAME product!
    const posSaleRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          shiftId: openShiftId,
          registerId: 'reg-1',
          posOrderType: 'counter_takeaway',
          paymentMethod: 'cod',
          cashTendered: 263,
          items: [
            {
              cartItemId: 'ci-dual-piece',
              productId: 'prod-b2-19',
              productName: targetChoco.name,
              weightId: 'w-piece-1',
              weightLabel: 'قطعة واحدة',
              unitPrice: 15,
              quantity: 5,
              customWeightGrams: 20,
            },
            {
              cartItemId: 'ci-dual-weight',
              productId: 'prod-b2-19',
              productName: targetChoco.name,
              weightId: 'w-250',
              weightLabel: 'ربع 250 جم',
              unitPrice: 188,
              quantity: 1,
              customWeightGrams: 250,
            },
          ],
        }),
      })
    );
    assert.equal(posSaleRes.status, 201);
    const posOrder = (await posSaleRes.json()).order;
    assert.equal(posOrder.total, 263, '5 pieces (75) + 250g (188) must equal 263 EGP');
    const afterPosStock = dbStore.getDb().products.find((p) => p.id === 'prod-b2-19').stockKg;
    assert.equal(afterPosStock, 3.65, 'Unified stockKg must drop from 4.000 to 3.650 Kg (100g + 250g)');

    // Partial POS Return of 2 pieces -> restores 2 * 20g = 0.040 Kg (3.650 -> 3.690 Kg)
    const retRes = await posRoute.POST(
      new NextRequest('http://localhost:3000/api/pos', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: 'create_return',
          registerId: 'reg-1',
          orderId: posOrder.id,
          shiftId: openShiftId,
          refundMethod: 'cash_drawer',
          reason: 'إرجاع قطعتين سليمتين',
          items: [
            {
              cartItemId: 'ci-dual-piece',
              productId: 'prod-b2-19',
              returnQty: 2,
              condition: 'restock',
            },
          ],
        }),
      })
    );
    assert.equal(retRes.status, 201);
    const afterRetStock = dbStore.getDb().products.find((p) => p.id === 'prod-b2-19').stockKg;
    assert.equal(afterRetStock, 3.69, 'Returning 2 pieces must restore 0.040 Kg to unified stockKg');

    // 4. Online Storefront Order buying 10 pieces (10 * 15 = 150 EGP, 200g -> 3.690 -> 3.490 Kg)
    const onlineRes = await ordersRoute.POST(
      new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'عميل شوكولاتة بالقطعة',
          customerPhone: '01012345678',
          deliveryMethod: 'store_pickup',
          governorate: 'بني مزار',
          address: 'استلام من الفرع',
          paymentMethod: 'cod',
          items: [
            {
              cartItemId: 'online-piece-10',
              productId: 'prod-b2-19',
              productName: targetChoco.name,
              weightId: 'w-piece-1',
              weightLabel: 'قطعة واحدة',
              unitPrice: 15,
              quantity: 10,
            },
          ],
        }),
      })
    );
    assert.equal(onlineRes.status, 201);
    const onlineOrder = (await onlineRes.json()).order;
    assert.equal(onlineOrder.subtotal, 150);
    const afterOnlineStock = dbStore.getDb().products.find((p) => p.id === 'prod-b2-19').stockKg;
    assert.equal(afterOnlineStock, 3.49, 'Online 10-piece order must deduct 0.200 Kg from unified stockKg');

    // 5. Updating pricePerKg from 750 -> 900 automatically updates piece price to 900 / 50 = 18 EGP
    const updatedChoco = {
      ...dbStore.getDb().products.find((p) => p.id === 'prod-b2-19'),
      pricePerKg: 900,
      weights: pricingLib.generateWeightsFromKiloPrice(900),
    };
    assert.equal(pricingLib.getCalculatedPiecePrice(updatedChoco), 18);

    // 6. Excel Full Export/Import Round-Trip preserves allowPieceSale & piecesPerKg
    const expSheets = catalogTemplate.buildCatalogExportSheets([updatedChoco], dualDb.categories);
    const xlsxBuf = excelExport.buildXlsxUint8Array(expSheets);
    const parsedBuf = await excelReader.parseSpreadsheetFileBuffer(xlsxBuf);
    const roundTripped = catalogCsv.parseCatalogProductsRows(parsedBuf.rows, [], dualDb.categories);
    assert.equal(roundTripped.mergedProducts[0].allowPieceSale, true);
    assert.equal(roundTripped.mergedProducts[0].piecesPerKg, 50);
  });

  await h.runCheck(
    'SMK-34: Canonical 6-Column No-Header Rongta/U-POS Scale Upload (.xlsx) & Automatic PLU + Scale Barcode Parity on New Weight Products',
    async () => {
      const scalePlu = h.loadSrc('lib/scale-plu.ts');
      const pricingLib = h.loadSrc('lib/pricing.ts');
      const excelReader = h.loadSrc('lib/excel-reader.ts');
      const storeRoute = h.loadSrc('app/api/store/route.ts');
      const scaleRoute = h.loadSrc('app/api/admin/scale-plu/route.ts');
      const editorHelpers = h.loadSrc('features/catalog/product-editor.helpers.ts');
      const authMod = h.loadSrc('lib/auth.ts');

      const testDb = structuredClone(seedDb);
      const testPassHash = authMod.hashPasswordScrypt('Hafsa#Scale2026!');
      testDb.staffAccounts = [
        {
          id: 'st-scale-test-admin',
          username: 'scale_admin',
          displayName: 'وسام',
          role: 'super_admin',
          passwordHash: testPassHash,
          active: true,
          isPrimary: true,
          createdAt: new Date().toISOString(),
        },
      ];
      dbStore.saveDb(testDb);

      // 1. Canonical 6-column NO-HEADER rows include all 47 weight items (20 / 90) + all 8 scale-linked piece items (29 / 365) = contiguous 1..55
      const renumberMod = h.loadSrc('lib/scale-renumber.ts');
      const rows = scalePlu.buildScaleUploadRows(testDb.products);
      assert.equal(rows.length, 55, `Expected exact 55 sequential scale rows (47 weight + 8 honey), got ${rows.length}`);
      assert.equal(rows[0].length, 6, 'Scale row must have strictly 6 columns');
      assert.equal(typeof rows[0][0], 'number', 'Row 1 Col A must be numeric PLU (ZERO header row!)');
      assert.equal(rows[0][0], 1, 'First row must start at PLU 1');
      assert.equal(rows[0][1], 1, 'Col B (LFCode) must match PLU 1');
      assert.equal(rows[0][4], 20, 'Weight PLU 1 must use prefix 20');
      assert.equal(rows[0][5], 90, 'Weight PLU 1 must use 90-day shelf life');
      assert.equal(rows[rows.length - 1][0], 55, 'Last row must end cleanly at PLU 55 with zero gaps');

      const honey18 = rows.find((r) => r[0] === 18);
      assert.ok(honey18, 'Honey Sidr 500g PLU 18 (unit with pluCode=18) must be included in unified scale upload file');
      assert.equal(honey18[4], 29, 'Unit PLU 18 must use piece prefix 29');
      assert.equal(honey18[5], 365, 'Unit PLU 18 must use 365-day shelf life');
      assert.equal(
        rows.some((r) => String(r[2]).includes('أكياس تغليف')),
        false,
        'Internal packaging bags (prod-krm-5034) must be excluded from scale upload file'
      );

      // Verify category-grouped sequential renumbering repairs gapped/legacy catalogs deterministically
      const gappedLegacy = testDb.products.map((p) =>
        p.id === 'prod-krm-5034'
          ? { ...p, showInPos: true, pluCode: 110, barcode: '200110' }
          : p.id === 'prod-mix-01-luxury-nuts'
            ? { ...p, pluCode: 111, barcode: '200111' }
            : p
      );
      const renumberedResult = renumberMod.renumberScaleProductsByCategory(gappedLegacy);
      assert.equal(renumberedResult.assignedCount, 55, 'Renumbering must assign exactly 55 contiguous PLUs');
      const renumberedMixNuts = renumberedResult.products.find((p) => p.id === 'prod-mix-01-luxury-nuts');
      assert.equal(renumberedMixNuts.pluCode, 17, 'Mixed Luxury Nuts must group at end of Luxury Nuts (PLU 17)');
      assert.equal(renumberedMixNuts.barcode, '200017');
      const renumberedBags = renumberedResult.products.find((p) => p.id === 'prod-krm-5034');
      assert.equal(renumberedBags.showInPos, false);
      assert.equal(renumberedBags.pluCode, undefined);

      // Zero duplicate PLUs across entire file
      const pluSet = new Set(rows.map((r) => r[0]));
      assert.equal(pluSet.size, rows.length, 'Every exported scale row must have a unique PLU number');

      // 2. Generated OOXML .xlsx binary parses cleanly with 6 columns & NO header row
      const xlsxBytes = await scalePlu.buildScaleUploadXlsxBytes(testDb.products);
      assert.ok(xlsxBytes.length > 2000 && xlsxBytes[0] === 0x50 && xlsxBytes[1] === 0x4b, 'Must be valid PK ZIP .xlsx');
      const parsedXlsx = await excelReader.parseSpreadsheetFileBuffer(xlsxBytes);
      assert.equal(parsedXlsx.rows.length, rows.length, 'XLSX row count must equal exact rows count (no header row)');
      assert.equal(String(parsedXlsx.rows[0][0]), '1');
      assert.equal(String(parsedXlsx.rows[0][4]), '20');

      // 2b. Multi-chunk (>55 KB XML / 300+ items) CompressionStream stress check (guards against Chromium TransformStream backpressure deadlock)
      const stressTemplate = testDb.products.find((p) => p.showInPos !== false && p.sellingMode !== 'unit');
      const largeCatalog = [
        ...testDb.products,
        ...Array.from({ length: 240 }, (_, idx) => ({
          ...stressTemplate,
          id: `prod-stress-${idx + 1}`,
          slug: `stress-scale-item-${idx + 1}`,
          name: `صنف اختبار ضغط الميزان رقم ${idx + 1}`,
          showInPos: true,
          pluCode: undefined,
          barcode: undefined,
          additionalBarcodes: undefined,
          pricePerKg: 250 + idx,
        })),
      ];
      const largeXlsxBytes = await scalePlu.buildScaleUploadXlsxBytes(largeCatalog);
      const parsedLarge = await excelReader.parseSpreadsheetFileBuffer(largeXlsxBytes);
      assert.equal(parsedLarge.rows.length, rows.length + 240, '300+ item multi-chunk DEFLATE .xlsx must compress and parse without backpressure deadlock');

      // 3. Adding a new weight product WITHOUT typing pluCode or barcode auto-assigns first free PLU (56) & barcode "200056"
      const draft = editorHelpers.createBlankProductDraft(testDb.categories, testDb.products);
      assert.equal(draft.pluCode, 56, 'First free PLU slot after contiguous 1..55 must be 56');
      assert.equal(draft.barcode, '200056', 'Blank draft barcode must default to matching scale barcode 200056');

      const uncodedNewWeightProd = {
        ...draft,
        id: 'prod-auto-scale-56',
        slug: 'pistachio-halabi-new-56',
        name: 'فستق حلبي طازج',
        pricePerKg: 1350,
        weights: pricingLib.generateWeightsFromKiloPrice(1350),
        pluCode: undefined,
        barcode: undefined,
      };

      const adminToken = authMod.generateAdminToken(testPassHash, 'super_admin', {
        staffId: 'st-scale-test-admin',
        username: 'scale_admin',
        displayName: 'وسام',
      }).token;
      const putRes = await storeRoute.PUT(
        new NextRequest('http://localhost:3000/api/store', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            products: [uncodedNewWeightProd, ...testDb.products],
          }),
        })
      );
      assert.equal(putRes.status, 200);

      const savedProd = dbStore.getDb().products.find((p) => p.id === 'prod-auto-scale-56');
      assert.equal(savedProd.pluCode, 56, 'Backend catalog sync must auto-assign PLU 56 to uncoded weight product');
      assert.equal(savedProd.barcode, '200056', 'Backend catalog sync must auto-assign scale barcode 200056');

      // New product immediately appears in Scale Upload rows & API download, and POS scanner matches its printed scale ticket!
      const updatedRows = scalePlu.buildScaleUploadRows(dbStore.getDb().products);
      const newRow = updatedRows.find((r) => r[0] === 56);
      assert.deepEqual(newRow, [56, 56, 'فستق حلبي طازج', 1350, 20, 90]);

      const ticket500g = pricingLib.calculatePosItemByGrams(savedProd, 500, 0).barcodeLabel;
      const scanned = pricingLib.parseScaleBarcode(ticket500g, dbStore.getDb().products);
      assert.equal(scanned?.product.id, 'prod-auto-scale-56', 'Printed scale EAN-13 ticket must scan directly to the new product');
      assert.equal(scanned?.weightGrams, 500);
      assert.equal(scanned?.calc.unitPrice, 675);

      const apiRes = await scaleRoute.GET(
        new NextRequest('http://localhost:3000/api/admin/scale-plu', {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      );
      assert.equal(apiRes.status, 200);
      assert.ok(
        (apiRes.headers.get('content-type') || '').includes('spreadsheetml.sheet'),
        'GET /api/admin/scale-plu must serve .xlsx by default'
      );
    }
  );

  await h.runCheck(
    'SMK-35: Standalone Desktop Local Engine — O(1) SQLite Revision Cache, Zero Outbound Cloud Calls & Full Vault Backups (Boot / Shift Close / Shutdown)',
    async () => {
      const os = await import('node:os');
      const { createRequire } = await import('node:module');
      const req = createRequire(import.meta.url);
      const sqliteLocal = h.loadSrc('infra/db/sqlite-local.ts');
      const vaultBackup = h.loadSrc('infra/db/sqlite-vault-backup.ts');
      const dbStore = h.loadSrc('infra/db/store.ts');
      const telegramMod = h.loadSrc('lib/telegram.ts');
      const metaCapiMod = h.loadSrc('lib/meta-capi.ts');
      const backupManager = req(path.join(h.ROOT_DIR, 'desktop/backup-manager.js'));

      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hafsa-standalone-v220-'));
      const sqliteFile = path.join(tmpRoot, 'hafsa-local.sqlite');
      const backupDir = path.join(tmpRoot, 'backups');

      const prevSqliteFlag = process.env.HAFSA_LOCAL_SQLITE;
      const prevSqlitePath = process.env.HAFSA_SQLITE_PATH;
      const prevBackupDir = process.env.HAFSA_BACKUP_DIR;
      const prevDesktopHub = process.env.HAFSA_DESKTOP_HUB;
      const prevLocalOnly = process.env.HAFSA_LOCAL_DB_ONLY;

      try {
        process.env.HAFSA_LOCAL_SQLITE = '1';
        process.env.HAFSA_SQLITE_PATH = sqliteFile;
        process.env.HAFSA_BACKUP_DIR = backupDir;
        process.env.HAFSA_DESKTOP_HUB = '1';
        process.env.HAFSA_LOCAL_DB_ONLY = '1';
        globalThis.__newNutsLocalCleanSnapshot = undefined;
        globalThis.__newNutsLocalSqliteRev = undefined;

        const customDb = structuredClone(seedDb);
        customDb.settings.storeName = 'محمصة حفصة محلي فائق';
        dbStore.saveDb(customDb, { setRevision: 7 });

        assert.equal(sqliteLocal.peekLocalSqliteRevision(), 7, 'peekLocalSqliteRevision must read O(1) integer revision');
        const fastRead = dbStore.getDb();
        assert.equal(fastRead.settings.storeName, 'محمصة حفصة محلي فائق');
        assert.equal(globalThis.__newNutsLocalSqliteRev, 7);

        // Outbound Telegram & Meta CAPI must short-circuit with zero network attempt on Desktop Hub
        const tgRes = await telegramMod.sendRawTelegramMessage('123456789:ABCDEF1234567890_validtoken', '999', 'test');
        assert.equal(tgRes.skipped, true, 'Telegram must be skipped in standalone Desktop mode');
        const capiRes = await metaCapiMod.sendMetaCapiPurchase(
          { ...customDb.settings, metaPixelId: '123456789012', metaCapiAccessToken: 'EAA_test' },
          { id: 'o1', orderNumber: '101', total: 250, items: [], customerName: 'عميل', customerPhone: '01000000000' }
        );
        assert.equal(capiRes.skipped, true, 'Meta CAPI must be skipped in standalone Desktop mode');

        // Full SQLite Vault Backup on Shift Close & Shutdown preserves staff password hashes & catalog
        const shiftVault = vaultBackup.createLocalSqliteVaultBackup('shift_close', backupDir);
        assert.equal(shiftVault.ok, true);
        assert.ok(fs.existsSync(shiftVault.vaultPath), 'Shift close vault .sqlite file must exist');
        assert.ok(fs.existsSync(shiftVault.latestPath), 'hafsa-vault-LATEST.sqlite must exist');

        sqliteLocal.closeLocalSqliteConnection();
        const shutdownVault = backupManager.runDirectSqliteVaultBackupSync({
          backupDir,
          localDbPath: sqliteFile,
          reason: 'shutdown',
        });
        assert.equal(shutdownVault.ok, true);
        assert.ok(shutdownVault.vaultTotalFiles >= 2, 'Both shift_close and shutdown vault snapshots must be retained');
      } finally {
        sqliteLocal.closeLocalSqliteConnection();
        globalThis.__newNutsLocalCleanSnapshot = undefined;
        globalThis.__newNutsLocalSqliteRev = undefined;
        if (prevSqliteFlag === undefined) delete process.env.HAFSA_LOCAL_SQLITE; else process.env.HAFSA_LOCAL_SQLITE = prevSqliteFlag;
        if (prevSqlitePath === undefined) delete process.env.HAFSA_SQLITE_PATH; else process.env.HAFSA_SQLITE_PATH = prevSqlitePath;
        if (prevBackupDir === undefined) delete process.env.HAFSA_BACKUP_DIR; else process.env.HAFSA_BACKUP_DIR = prevBackupDir;
        if (prevDesktopHub === undefined) delete process.env.HAFSA_DESKTOP_HUB; else process.env.HAFSA_DESKTOP_HUB = prevDesktopHub;
        if (prevLocalOnly === undefined) delete process.env.HAFSA_LOCAL_DB_ONLY; else process.env.HAFSA_LOCAL_DB_ONLY = prevLocalOnly;
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    }
  );

  await h.runCheck(
    'SMK-36: Product Detail Page (/product/[slug]) & Admin Detail Drawer Null-Safety Across All 130 Products + Desktop Live Render Guard',
    async () => {
      const seedMod = h.loadSrc('infra/db/seed.ts');
      const slugsMod = h.loadSrc('lib/slugs.ts');
      const pricingMod = h.loadSrc('lib/pricing.ts');

      // 1. Every canonical product in data/store-db.json must have safe arrays/strings and resolve cleanly by slug
      for (const prod of seedDb.products) {
        assert.ok(Array.isArray(prod.roastOptions), `${prod.id} must have array roastOptions`);
        assert.ok(Array.isArray(prod.gallery), `${prod.id} must have array gallery`);
        assert.ok(Array.isArray(prod.reviews), `${prod.id} must have array reviews`);
        assert.ok(typeof prod.slug === 'string' && prod.slug.trim().length > 0, `${prod.id} must have non-empty slug`);
        assert.ok(typeof prod.description === 'string', `${prod.id} must have string description`);
        assert.ok(pricingMod.getResolvedProductWeights(prod).length > 0, `${prod.id} must resolve at least 1 weight/unit variant`);
        const resolved = slugsMod.resolveProductBySlug(prod.slug, seedDb);
        assert.equal(resolved?.id, prod.id, `resolveProductBySlug(${prod.slug}) must resolve back to ${prod.id}`);
      }

      // 2. normalizeDatabase must repair legacy/malformed products missing roastOptions/gallery/reviews/description/slug/rating
      const brokenClone = structuredClone(seedDb);
      brokenClone.products[0] = {
        ...brokenClone.products[0],
        id: 'prod-legacy-malformed-test',
        slug: '',
        roastOptions: undefined,
        gallery: undefined,
        reviews: undefined,
        description: undefined,
        subtitle: undefined,
        origin: undefined,
        rating: undefined,
      };
      const repaired = seedMod.normalizeDatabase(brokenClone);
      const fixedProd = repaired.products.find((p) => p.id === 'prod-legacy-malformed-test');
      assert.ok(Array.isArray(fixedProd.roastOptions), 'normalizeDatabase must coerce undefined roastOptions to []');
      assert.ok(Array.isArray(fixedProd.gallery), 'normalizeDatabase must coerce undefined gallery to []');
      assert.ok(Array.isArray(fixedProd.reviews), 'normalizeDatabase must coerce undefined reviews to []');
      assert.equal(fixedProd.slug, 'prod-legacy-malformed-test', 'normalizeDatabase must default empty slug to product id');
      assert.equal(typeof fixedProd.description, 'string');
      assert.equal(fixedProd.rating, 5);

      // 3. Guard against unsafe .roastOptions access in AdminProductDetailDrawer & desktop live SSR in /product/[slug]/page.tsx
      const drawerSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/features/catalog/AdminProductDetailDrawer.tsx'), 'utf8');
      assert.equal(drawerSrc.includes('detailProd.roastOptions.length'), false, 'AdminProductDetailDrawer must never access detailProd.roastOptions.length unsafely');
      const productPageSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/app/product/[slug]/page.tsx'), 'utf8');
      assert.ok(productPageSrc.includes('HAFSA_DESKTOP_STANDALONE'), '/product/[slug] must skip static pre-rendering for Desktop standalone builds');
      assert.ok(productPageSrc.includes('noStore()'), '/product/[slug] must render live SQLite data via noStore() on Desktop Hub');
      assert.ok(fs.existsSync(path.join(h.ROOT_DIR, 'src/app/product/[slug]/error.tsx')), '/product/[slug] must have a clean Arabic error boundary');
    }
  );

  await h.runCheck(
    'SMK-37: Cloud Postgres Compute & Egress Protection — Direct Storefront Queries, 6h ISR, Settings-Only Manifest & O(1) Version-Gated SSE',
    async () => {
      const readSrc = (rel) => fs.readFileSync(path.join(h.ROOT_DIR, rel), 'utf8');

      // 1. Public Storefront pages & sitemap must NEVER hydrate all 22 tables via getDbAsync() or revalidate every 60s
      for (const rel of [
        'src/app/page.tsx',
        'src/app/shop/page.tsx',
        'src/app/product/[slug]/page.tsx',
        'src/app/sitemap.ts',
      ]) {
        const src = readSrc(rel);
        assert.ok(src.includes('queryStorefrontDirect'), `${rel} must use lightweight queryStorefrontDirect()`);
        assert.equal(src.includes('getDbAsync'), false, `${rel} must not call full 22-table getDbAsync()`);
        assert.equal(/export const revalidate\s*=\s*60\b/.test(src), false, `${rel} must not use 60s ISR revalidation`);
      }

      // 2. Public reviews & desktop-update must use lightweight queries (never full 22-table hydration on GET)
      const reviewsSrc = readSrc('src/app/api/reviews/route.ts');
      assert.ok(reviewsSrc.includes('queryStorefrontDirect'), 'GET /api/reviews must use queryStorefrontDirect()');
      assert.ok(reviewsSrc.includes("revalidatePath('/product/[slug]', 'page')"), 'POST /api/reviews must revalidate product pages');

      const updateSrc = readSrc('src/app/api/desktop-update/route.ts');
      assert.ok(updateSrc.includes('queryStoreSettingsDirect'), 'GET /api/desktop-update must read only store_config via queryStoreSettingsDirect()');
      assert.equal(updateSrc.includes('getDbAsync'), false, 'GET /api/desktop-update must not hydrate all 22 tables');

      // 3. SSE /api/pos/events must use O(1) store_config.version gating (never full getDbAsync inside pollOnce)
      const sseSrc = readSrc('src/app/api/pos/events/route.ts');
      assert.ok(sseSrc.includes('queryLiveEventsDirect'), 'GET /api/pos/events must use O(1) queryLiveEventsDirect()');
      const pollIdx = sseSrc.indexOf('const pollOnce');
      assert.ok(pollIdx !== -1 && !sseSrc.slice(pollIdx).includes('getDbAsync'), 'SSE pollOnce loop must never call full getDbAsync()');

      // 4. Runtime check: queryStoreSettingsDirect & queryLiveEventsDirect work cleanly on local DB
      const catQueries = h.loadSrc('core/queries/catalog.queries.ts');
      const liveQueries = h.loadSrc('core/queries/live-events.query.ts');
      const settings = await catQueries.queryStoreSettingsDirect();
      assert.ok(settings && typeof settings.storeName === 'string', 'queryStoreSettingsDirect must return store settings');
      const liveRes = await liveQueries.queryLiveEventsDirect(null);
      assert.ok(liveRes && liveRes.snapshot && typeof liveRes.snapshot.signature === 'string', 'queryLiveEventsDirect must return snapshot');
    }
  );

  await h.runCheck(
    'SMK-38: Multi-Provider PostgreSQL Driver (Supabase Pooler :6543, VPS/Standard PG & Neon) + Keep-Alive Health Cron',
    async () => {
      const pgDriver = h.loadSrc('infra/db/pg-driver.ts');

      // 1. Auto-detect Supabase (Transaction/Session Pooler & Direct), VPS/Standard PG & Neon accurately
      assert.equal(
        pgDriver.detectPostgresProvider('postgresql://postgres.abc:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true'),
        'supabase',
        'Supabase pooler URL must resolve to supabase provider'
      );
      assert.equal(
        pgDriver.detectPostgresProvider('postgresql://postgres:pass@db.abcdef.supabase.co:5432/postgres'),
        'supabase',
        'Supabase direct URL must resolve to supabase provider'
      );
      assert.equal(
        pgDriver.detectPostgresProvider('postgresql://hafsa:pass@157.90.10.20:5432/hafsa_db'),
        'standard_pg',
        'VPS IP Postgres URL must resolve to standard_pg provider'
      );
      assert.equal(
        pgDriver.detectPostgresProvider('postgresql://user:pass@ep-cool-123-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require'),
        'neon',
        'Neon URL must preserve neon provider'
      );

      // 2. Pool config strips pgbouncer/sslmode, enforces Serverless-safe SSL for Supabase/remote, disables SSL for localhost
      const supaCfg = pgDriver.buildStandardPgPoolConfig(
        'postgresql://postgres.abc:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require'
      );
      assert.equal(supaCfg.connectionString.includes('pgbouncer='), false, 'pgbouncer param must be stripped for node-postgres');
      assert.equal(supaCfg.connectionString.includes('sslmode='), false, 'sslmode param must be stripped so explicit ssl option governs');
      assert.deepEqual(supaCfg.ssl, { rejectUnauthorized: false }, 'Supabase pooler must use TLS without self-signed chain failure');
      assert.equal(supaCfg.allowExitOnIdle, true, 'Serverless pool must enable allowExitOnIdle');

      const localCfg = pgDriver.buildStandardPgPoolConfig('postgresql://postgres:pass@127.0.0.1:5432/hafsa');
      assert.equal(localCfg.ssl, false, 'Localhost Postgres must not force SSL');

      const vpsNoSslCfg = pgDriver.buildStandardPgPoolConfig('postgresql://postgres:pass@157.90.10.20:5432/hafsa?sslmode=disable');
      assert.equal(vpsNoSslCfg.ssl, false, 'Explicit sslmode=disable must disable SSL on VPS');

      // 3. Zero direct @neondatabase/serverless imports left outside pg-driver.ts & client.ts
      for (const rel of [
        'src/infra/db/schema.ts',
        'src/infra/db/hydration.ts',
        'src/infra/db/store.ts',
        'src/infra/db/transaction.ts',
        'src/core/queries/shared.ts',
        'src/core/queries/catalog.queries.ts',
        'src/core/queries/orders.queries.ts',
        'src/core/queries/accounting.queries.ts',
        'src/core/queries/inventory.queries.ts',
        'src/core/queries/live-events.query.ts',
      ]) {
        const src = fs.readFileSync(path.join(h.ROOT_DIR, rel), 'utf8');
        assert.equal(src.includes('@neondatabase/serverless'), false, `${rel} must use unified createSqlClient instead of @neondatabase/serverless directly`);
        assert.ok(src.includes('createSqlClient'), `${rel} must call createSqlClient`);
      }

      // 4. Vercel keep-alive cron + Next.js serverExternalPackages + /api/health?db=1 route
      const vercelCfg = JSON.parse(fs.readFileSync(path.join(h.ROOT_DIR, 'vercel.json'), 'utf8'));
      assert.ok(
        Array.isArray(vercelCfg.crons) && vercelCfg.crons.some((c) => c.path === '/api/health?db=1'),
        'vercel.json must configure /api/health?db=1 cron to prevent Supabase Free 7-day auto-pause'
      );
      const nextCfgSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'next.config.mjs'), 'utf8');
      assert.ok(nextCfgSrc.includes("serverExternalPackages: ['pg', 'pg-native']"), 'next.config.mjs must externalize pg & pg-native');

      const healthRoute = h.loadSrc('app/api/health/route.ts');
      const healthRes = await healthRoute.GET(new NextRequest('http://localhost:3000/api/health?db=1'));
      assert.equal(healthRes.status, 200);
      const healthBody = await healthRes.json();
      assert.equal(healthBody.ok, true);
      assert.equal(healthBody.dbConnected, true);
    }
  );
} finally {
  h.finish();
}
