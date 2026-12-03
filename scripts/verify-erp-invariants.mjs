/**
 * Certified Enterprise ERP Invariants Verification Suite
 *
 * Compiles and executes the REAL production TypeScript modules under `src/lib/`
 * and `src/services/` plus `desktop/local-sqlite-store.js` with zero external test deps.
 *
 * Verifies all 6 Enterprise Certified Invariants:
 *  1. Auth & Password Hardening (zero plaintext settings passwords, weak-flagging, no 123456 downgrade)
 *  2. Africa/Cairo Timezone & Certified Revenue Recognition (delivered-only online, VAT/shipping separation)
 *  3. Exact Negative Stock & Immutable Stock Ledger Parity (SUM(qtyDelta) === product.stockKg + clean WAC)
 *  4. Double-Entry Journal, Trial Balance & Balance Sheet Equation (Assets === Liabilities + Equity + Net Income)
 *  5. Multi-Key Idempotency & Offline Sync Price Variance Audit
 *  6. FEFO Batch Freshness (10-day stale shelf detection), BOM Packaging Custody, ETA v1.2 SHA-256 Chain & Desktop WAL Store
 *
 * Usage:
 *   node scripts/verify-erp-invariants.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');

const TMP_BUILD_DIR = fs.mkdtempSync(path.join(ROOT_DIR, '.tmp-erp-inv-'));

/**
 * Compiles needed `src/` TS modules into CommonJS in TMP_BUILD_DIR so we execute
 * the EXACT production code (not mock oracles).
 */
function compileSrcModulesToTemp(relFiles) {
  const compileSingleSrc = (rel) => {
    const absSrc = path.join(ROOT_DIR, 'src', rel);
    if (!fs.existsSync(absSrc)) return null;
    const outPath = path.join(TMP_BUILD_DIR, rel.replace(/\.tsx?$/, '.js'));
    if (fs.existsSync(outPath)) return outPath;
    const sourceText = fs.readFileSync(absSrc, 'utf8');
    const result = ts.transpileModule(sourceText, {
      fileName: absSrc,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        resolveJsonModule: true,
      },
    });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, result.outputText, 'utf8');
    return outPath;
  };

  for (const rel of relFiles) {
    compileSingleSrc(rel);
  }

  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function patchedResolve(request, parent, isMain, options) {
    if (typeof request === 'string' && request.startsWith('@/')) {
      const sub = request.slice(2);
      const mapped = path.join(TMP_BUILD_DIR, sub);
      for (const candidate of [mapped, `${mapped}.js`, path.join(mapped, 'index.js')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      }
      for (const srcRel of [`${sub}.ts`, `${sub}.tsx`, path.join(sub, 'index.ts')]) {
        const compiled = compileSingleSrc(srcRel);
        if (compiled) return compiled;
      }
    }
    if (
      typeof request === 'string' &&
      (request.startsWith('./') || request.startsWith('../')) &&
      parent?.filename &&
      parent.filename.startsWith(TMP_BUILD_DIR)
    ) {
      if (request.endsWith('data/store-db.json')) {
        return path.join(ROOT_DIR, 'data', 'store-db.json');
      }
      const parentRelDir = path.relative(TMP_BUILD_DIR, path.dirname(parent.filename));
      const targetRel = path.normalize(path.join(parentRelDir, request));
      const mapped = path.join(TMP_BUILD_DIR, targetRel);
      for (const candidate of [mapped, `${mapped}.js`, path.join(mapped, 'index.js')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      }
      for (const srcRel of [`${targetRel}.ts`, `${targetRel}.tsx`, path.join(targetRel, 'index.ts')]) {
        const compiled = compileSingleSrc(srcRel);
        if (compiled) return compiled;
      }
    }
    return origResolve.call(this, request, parent, isMain, options);
  };
}

let passed = 0;
let failed = 0;

async function runCheck(title, fn) {
  const t0 = performance.now();
  try {
    await fn();
    passed++;
    console.log(`  \x1b[32m✓ [PASS]\x1b[0m ${title} (${(performance.now() - t0).toFixed(1)}ms)`);
  } catch (err) {
    failed++;
    console.error(`  \x1b[31m✗ [FAIL]\x1b[0m ${title}`);
    console.error(`    ${err?.stack || err?.message || err}`);
  }
}

function makeBaseDb() {
  return {
    products: [
      {
        id: 'prod-pistachio',
        name: 'فستق أمريكي جامبو',
        slug: 'pistachio',
        categoryId: 'cat-nuts',
        description: '',
        image: '/images/products/royal-mix.jpg',
        pricePerKg: 900,
        costPerKg: 400,
        stockKg: 0.2,
        inStock: true,
        roastOptions: ['محمص مملح'],
        weights: [{ id: 'w-500', label: '500 جم', weightGrams: 500, price: 450 }],
        warehouseStocks: { 'wh-pos': 0.2 },
      },
      {
        id: 'prod-turkish-drink',
        name: 'قهوة سبيشيال حفصة',
        slug: 'special-coffee',
        categoryId: 'cat-drinks',
        description: '',
        image: '/images/products/royal-mix.jpg',
        sellingMode: 'unit',
        unitLabel: 'كوب',
        unitPrice: 40,
        unitCost: 12,
        pricePerKg: 40,
        costPerKg: 12,
        stockKg: 100,
        inStock: true,
        packagingCustodyKey: 'turkish_cup',
        roastOptions: [],
        weights: [{ id: 'u-1', label: 'كوب', weightGrams: 1000, unitsCount: 1, price: 40 }],
        warehouseStocks: { 'wh-pos': 100 },
      },
      {
        id: 'prod-cup-raw',
        name: 'كوب إسبريسو خام',
        slug: 'espresso-cup-raw',
        categoryId: 'cat-raw',
        description: '',
        image: '/images/products/royal-mix.jpg',
        sellingMode: 'unit',
        unitLabel: 'كوب',
        unitPrice: 3,
        unitCost: 2,
        pricePerKg: 3,
        costPerKg: 2,
        stockKg: 500,
        inStock: true,
        packagingCustodyKey: 'espresso_cold_cup',
        roastOptions: [],
        weights: [{ id: 'u-1', label: 'كوب', weightGrams: 1000, unitsCount: 1, price: 3 }],
        warehouseStocks: { 'wh-pos': 500 },
      },
      {
        id: 'prod-iced-bom',
        name: 'مشروب حفصة المثلج الجديد',
        slug: 'hafsa-iced',
        categoryId: 'cat-drinks',
        description: '',
        image: '/images/products/royal-mix.jpg',
        sellingMode: 'unit',
        unitLabel: 'مشروب',
        unitPrice: 65,
        unitCost: 20,
        pricePerKg: 65,
        costPerKg: 20,
        stockKg: 50,
        inStock: true,
        roastOptions: [],
        weights: [{ id: 'u-1', label: 'مشروب', weightGrams: 1000, unitsCount: 1, price: 65 }],
        warehouseStocks: { 'wh-pos': 50 },
      },
      {
        id: 'prod-no-cup',
        name: 'قهوة بن مطحون سائب',
        slug: 'ground-coffee',
        categoryId: 'cat-coffee',
        description: '',
        image: '/images/products/royal-mix.jpg',
        sellingMode: 'unit',
        unitLabel: 'كيس',
        unitPrice: 120,
        unitCost: 70,
        pricePerKg: 120,
        costPerKg: 70,
        stockKg: 30,
        inStock: true,
        packagingCustodyKey: 'none',
        roastOptions: [],
        weights: [{ id: 'u-1', label: 'كيس', weightGrams: 1000, unitsCount: 1, price: 120 }],
        warehouseStocks: { 'wh-pos': 30 },
      },
    ],
    categories: [],
    coupons: [],
    orders: [],
    vipMembers: [],
    posShifts: [],
    posExpenses: [],
    posReturns: [],
    supplyInvoices: [],
    supplierPayments: [],
    supplyReturns: [],
    inventoryAdjustments: [],
    roastingBatches: [],
    treasuryTransactions: [],
    auditLogs: [],
    warehouses: [{ id: 'wh-pos', name: 'فرع بني مزار', isPosBranch: true, active: true }],
    bomRecipes: [
      {
        id: 'bom-1',
        parentProductId: 'prod-iced-bom',
        parentProductName: 'مشروب حفصة المثلج الجديد',
        ingredients: [{ rawProductId: 'prod-cup-raw', rawProductName: 'كوب إسبريسو خام', deductGramsOrUnits: 1, isUnitRaw: true }],
        updatedAt: new Date().toISOString(),
      },
    ],
    stockMovements: [],
    inventoryBatches: [],
    journalEntries: [],
    sequences: {},
    idempotencyKeys: {},
    staffAccounts: [],
    settings: {
      storeName: 'محمصة حفصة للبن والمكسرات',
      cityName: 'بني مزار',
      currency: 'ج.م',
      enableTax: true,
      taxRatePercent: 14,
      taxPricingMode: 'inclusive',
      taxRegistrationNumber: '123-456-789',
      allowOutOfStockSale: true,
    },
  };
}

async function main() {
  // Isolate any DB reads/writes performed by Stage 1/2 modules strictly inside TMP_BUILD_DIR
  // so `data/store-db.json` is NEVER mutated during invariant verification.
  const prevHafsaDbPath = process.env.HAFSA_DB_PATH;
  const prevDatabaseUrl = process.env.DATABASE_URL;
  process.env.HAFSA_DB_PATH = path.join(TMP_BUILD_DIR, 'isolated-invariants-db.json');
  delete process.env.DATABASE_URL;

  console.log('\n====================================================================');
  console.log('  Hafsa Roastery ERP — Certified Enterprise Invariants Verification');
  console.log('====================================================================\n');

  compileSrcModulesToTemp([
    'lib/password-hash.ts',
    'lib/cairo-time.ts',
    'lib/accounting-lock.ts',
    'lib/csv.ts',
    'lib/pricing.ts',
    'lib/validation.ts',
    'lib/security.ts',
    'lib/audit-log.ts',
    'lib/treasury.ts',
    'lib/packaging-custody.ts',
    'lib/inventory-ledger.ts',
    'lib/batch-fefo.ts',
    'lib/accounting-coa.ts',
    'lib/journal-engine.ts',
    'lib/financials.ts',
    'lib/legacy-aliases.ts',
    'lib/eta-ereceipt.ts',
    'lib/tax.ts',
    'lib/pg-targeted-tx.ts',
    'services/pos/shift-helpers.service.ts',
    'services/pos/offline-sync.service.ts',
  ]);

  const passwordHash = require(path.join(TMP_BUILD_DIR, 'lib/password-hash.js'));
  const cairoTime = require(path.join(TMP_BUILD_DIR, 'lib/cairo-time.js'));
  const inventoryLedger = require(path.join(TMP_BUILD_DIR, 'lib/inventory-ledger.js'));
  const batchFefo = require(path.join(TMP_BUILD_DIR, 'lib/batch-fefo.js'));
  const packagingCustody = require(path.join(TMP_BUILD_DIR, 'lib/packaging-custody.js'));
  const journalEngine = require(path.join(TMP_BUILD_DIR, 'lib/journal-engine.js'));
  const financials = require(path.join(TMP_BUILD_DIR, 'lib/financials.js'));
  const legacyAliases = require(path.join(TMP_BUILD_DIR, 'lib/legacy-aliases.js'));
  const etaEreceipt = require(path.join(TMP_BUILD_DIR, 'lib/eta-ereceipt.js'));
  const taxLib = require(path.join(TMP_BUILD_DIR, 'lib/tax.js'));
  const pgTargeted = require(path.join(TMP_BUILD_DIR, 'lib/pg-targeted-tx.js'));
  const offlineSync = require(path.join(TMP_BUILD_DIR, 'services/pos/offline-sync.service.js'));
  const { LocalOfflinePosStore } = require(path.join(ROOT_DIR, 'desktop/local-sqlite-store.js'));

  // ── 1. SECURITY & PASSWORD HARDENING INVARIANTS ────────────────────────────
  await runCheck('INV-1.1: Password hardening rejects weak/short passwords and flags weak hashes', async () => {
    const weakCheck = passwordHash.validateNewStaffPassword('123456');
    assert.equal(weakCheck.ok, false);
    const shortCheck = passwordHash.validateNewStaffPassword('abc123');
    assert.equal(shortCheck.ok, false);
    const strongCheck = passwordHash.validateNewStaffPassword('Hafsa#Strong2026');
    assert.equal(strongCheck.ok, true);

    const hashedWeak = passwordHash.hashPasswordScrypt('123456');
    const hashedStrong = passwordHash.hashPasswordScrypt('Hafsa#Strong2026');
    assert.equal(passwordHash.isKnownWeakScryptHash(hashedWeak), true);
    assert.equal(passwordHash.isKnownWeakScryptHash(hashedStrong), false);
    assert.equal(passwordHash.verifyPasswordConstantTime('Hafsa#Strong2026', hashedStrong), true);
    assert.equal(passwordHash.verifyPasswordConstantTime('123456', hashedStrong), false);
  });

  await runCheck('INV-1.2: No hardcoded Wesam literal password or forced 123456 downgrade in db/auth modules', async () => {
    const dbSrc =
      fs.readFileSync(path.join(ROOT_DIR, 'src/lib/db.ts'), 'utf8') +
      fs.readFileSync(path.join(ROOT_DIR, 'src/infra/db/staff-bootstrap.ts'), 'utf8') +
      fs.readFileSync(path.join(ROOT_DIR, 'src/infra/db/store.ts'), 'utf8');
    const authSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/auth.ts'), 'utf8');
    assert.equal(dbSrc.includes('Wesam@2026'), false, 'db modules must not contain hardcoded Wesam@2026');
    assert.equal(dbSrc.includes("hashPassword('123456')"), false, 'db modules must not force reset to 123456');
    assert.equal(authSrc.includes("|| '123456'"), false, 'auth.ts must not fall back to 123456');
  });

  // ── 2. CAIRO TIMEZONE & CERTIFIED REVENUE RECOGNITION INVARIANTS ───────────
  await runCheck('INV-2.1: Africa/Cairo midnight boundary places 01:15 AM Cairo in Cairo today, not UTC yesterday', async () => {
    // 2026-01-15T23:15:00.000Z is 2026-01-16 01:15 AM in Cairo (UTC+2 in January)
    const lateUtcTs = '2026-01-15T23:15:00.000Z';
    assert.equal(cairoTime.toCairoDateSlug(lateUtcTs), '2026-01-16');
    assert.equal(
      cairoTime.isTimestampInCairoDateRange(lateUtcTs, {
        preset: 'custom',
        startDate: '2026-01-16',
        endDate: '2026-01-16',
      }),
      true
    );
    assert.equal(
      cairoTime.isTimestampInCairoDateRange(lateUtcTs, {
        preset: 'custom',
        startDate: '2026-01-15',
        endDate: '2026-01-15',
      }),
      false
    );
  });

  await runCheck('INV-2.2: Online revenue realized ONLY on delivered; VAT & shipping excluded from product gross margin', async () => {
    const db = makeBaseDb();
    const now = new Date().toISOString();
    const orders = [
      {
        id: 'ord-deliv',
        orderNumber: 'HFS-1001',
        orderSource: 'online',
        status: 'delivered',
        customerName: 'عميل مستلم',
        customerPhone: '01012345678',
        governorate: 'المنيا',
        address: 'بني مزار',
        items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', weightLabel: '500 جم', roastOption: 'مملح', unitPrice: 570, unitCostSnapshot: 200, quantity: 1 }],
        subtotal: 570,
        shippingCost: 40,
        discountAmount: 0,
        taxAmount: 70, // inclusive VAT inside 570 -> net product = 500
        total: 610, // 570 + 40 shipping
        rawCostTotal: 200,
        paymentMethod: 'cod',
        createdAt: now,
      },
      {
        id: 'ord-pending',
        orderNumber: 'HFS-1002',
        orderSource: 'online',
        status: 'shipped',
        customerName: 'عميل بالطريق',
        customerPhone: '01012345679',
        governorate: 'المنيا',
        address: 'بني مزار',
        items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', weightLabel: '500 جم', roastOption: 'مملح', unitPrice: 450, quantity: 1 }],
        subtotal: 450,
        shippingCost: 40,
        discountAmount: 0,
        total: 490,
        rawCostTotal: 200,
        paymentMethod: 'cod',
        createdAt: now,
      },
      {
        id: 'ord-failed',
        orderNumber: 'HFS-1003',
        orderSource: 'online',
        status: 'delivery_failed',
        customerName: 'عميل مرفوض',
        customerPhone: '01012345680',
        governorate: 'المنيا',
        address: 'بني مزار',
        items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', weightLabel: '500 جم', roastOption: 'مملح', unitPrice: 450, quantity: 1 }],
        subtotal: 450,
        shippingCost: 40,
        discountAmount: 0,
        total: 490,
        rawCostTotal: 200,
        paymentMethod: 'cod',
        createdAt: now,
      },
    ];

    const summary = financials.calculateFinancialSummary(
      { orders, products: db.products, posShifts: [], posExpenses: [], posReturns: [], supplyInvoices: [], vipMembers: [], treasuryTransactions: [] },
      { preset: 'all' }
    );

    assert.equal(summary.onlineMetrics.orderCount, 1, 'Only delivered online order counted');
    assert.equal(summary.pendingOnlinePipeline.count, 1, 'Shipped order tracked in pending pipeline');
    assert.equal(summary.pendingOnlinePipeline.totalAmount, 490);
    assert.equal(summary.failedOnlineOrders.count, 1, 'delivery_failed tracked separately');
    assert.equal(summary.failedOnlineOrders.totalAmount, 490);
    // Gross collected = 610, VAT = 70, Shipping = 40 => Net product sales = 500, COGS = 200 => Gross profit = 300!
    assert.equal(summary.onlineMetrics.taxCollected, 70);
    assert.equal(summary.onlineMetrics.netProductSales, 500);
    assert.equal(summary.onlineMetrics.grossProfit, 300);
  });

  // ── 3. EXACT NEGATIVE STOCK & IMMUTABLE LEDGER PARITY ──────────────────────
  await runCheck('INV-3.1: Algebraic negative stock (-0.300 kg) nets cleanly on supply receipt with certified WAC & 100% ledger parity', async () => {
    const db = makeBaseDb();
    const pistachio = db.products.find((p) => p.id === 'prod-pistachio');
    assert.equal(pistachio.stockKg, 0.2);

    // Sell 0.500 kg when only 0.200 kg in stock -> MUST become -0.300 kg (NEVER clamped to 0)
    inventoryLedger.applyStockMovement(db, {
      product: pistachio,
      warehouseId: 'wh-pos',
      movementType: 'pos_sale_out',
      qtyDelta: -0.5,
      referenceType: 'order',
      referenceId: 'POS-NEG-1',
      actorUsername: 'cashier',
    });
    assert.equal(pistachio.stockKg, -0.3);
    assert.equal(pistachio.warehouseStocks['wh-pos'], -0.3);
    assert.equal(pistachio.inStock, false);

    // Supply 10.000 kg at 420 EGP/kg -> MUST net to 9.700 kg and WAC MUST adopt 420.00 cleanly
    inventoryLedger.applyStockMovement(db, {
      product: pistachio,
      warehouseId: 'wh-pos',
      movementType: 'supply_in',
      qtyDelta: 10.0,
      inboundUnitCost: 420,
      referenceType: 'supply_invoice',
      referenceId: 'SUP-2026-000001',
      actorUsername: 'admin',
    });
    assert.equal(pistachio.stockKg, 9.7);
    assert.equal(pistachio.warehouseStocks['wh-pos'], 9.7);
    assert.equal(pistachio.costPerKg, 420);
    assert.equal(pistachio.inStock, true);

    const parity = inventoryLedger.verifyInventoryLedgerParity(db);
    assert.equal(parity.ok, true, `Ledger parity failed: ${JSON.stringify(parity.mismatches)}`);
    assert.equal(parity.checkedProducts, 1);
  });

  // ── 4. DOUBLE-ENTRY ACCOUNTING, TRIAL BALANCE & BALANCE SHEET EQUATION ─────
  await runCheck('INV-4.1: Full retail accounting cycle yields 100% balanced Trial Balance & Balance Sheet', async () => {
    const db = makeBaseDb();
    const now = new Date().toISOString();

    // Reject unbalanced manual voucher
    assert.throws(() => {
      journalEngine.postJournalEntry(db, {
        referenceType: 'manual_voucher',
        referenceId: 'BAD-JE',
        description: 'Unbalanced test',
        lines: [
          { accountCode: '1110', debit: 500 },
          { accountCode: '2110', credit: 400 },
        ],
        postedBy: 'admin',
      });
    }, /غير متوازن/);

    // 1) Opening Capital -> Main Safe 10,000 EGP
    journalEngine.postJournalEntry(db, {
      referenceType: 'manual_voucher',
      referenceId: 'OPEN-CAP',
      description: 'رأس مال افتتاحي',
      lines: [
        { accountCode: '1120', debit: 10000 },
        { accountCode: '3110', credit: 10000 },
      ],
      postedBy: 'super_admin',
      createdAt: now,
    });

    // 2) Supply Approval 4,200 EGP + Partial Supplier Payment 2,000 EGP
    journalEngine.postSupplyApprovalJournal(
      db,
      { id: 'sup-1', invoiceNumber: 'SUP-001', supplierName: 'مورد المكسرات', totalAmount: 4200, status: 'approved', items: [], createdAt: now, reviewedAt: now },
      'admin'
    );
    journalEngine.postSupplierPaymentJournal(db, 'SUP-001', 'مورد المكسرات', 2000, 'main_safe', 'admin', now);

    // 3) POS Split Sale (Cash 400 + InstaPay 300 = 700, VAT 86, COGS 350, VIP cashback 14)
    const saleOrder = {
      id: 'ord-pos-1',
      orderNumber: 'POS-2026-000001',
      orderSource: 'pos',
      customerName: 'عميل نقدي',
      customerPhone: '01000000000',
      governorate: 'المنيا',
      address: 'الفرع',
      items: [],
      subtotal: 700,
      shippingCost: 0,
      discountAmount: 0,
      taxAmount: 86,
      total: 700,
      rawCostTotal: 350,
      vipCashbackEarned: 14,
      vipCashbackAwarded: true,
      vipCashbackPending: false,
      paymentMethod: 'split',
      paymentSplits: [
        { method: 'cod', amount: 400 },
        { method: 'instapay', amount: 300 },
      ],
      status: 'delivered',
      createdAt: now,
    };
    journalEngine.postSaleOrderJournal(db, saleOrder, 'cashier');

    // 4) Partial Return (Refund 114 incl. 14 VAT, 40 restocked COGS, 20 damaged COGS)
    journalEngine.postSaleReturnJournal(
      db,
      saleOrder,
      {
        id: 'ret-1',
        returnNumber: 'RET-2026-000001',
        orderId: saleOrder.id,
        orderNumber: saleOrder.orderNumber,
        items: [],
        totalRefundAmount: 114,
        taxRefundAmount: 14,
        refundMethod: 'cash_drawer',
        reason: 'مرتجع جزئي',
        processedBy: 'cashier',
        createdAt: now,
      },
      40,
      20,
      'cashier'
    );

    // 5) Petty Cash Expense 50 EGP from POS Drawer
    journalEngine.postPosExpenseJournal(
      db,
      { id: 'exp-1', title: 'مناديل وتغليف', category: 'packaging', amount: 50, recordedBy: 'cashier', createdAt: now },
      true,
      'cashier'
    );

    // 6) Shift Close transferring 226 to Safe with -10 shortage
    journalEngine.postShiftCloseJournal(
      db,
      { id: 'sh-1', shiftNumber: 'SH-2026-000001', closedAt: now },
      226,
      -10,
      'cashier'
    );

    // 7) Inventory Shrinkage Adjustment (-100 EGP)
    journalEngine.postInventoryAdjustmentJournal(
      db,
      {
        id: 'adj-1',
        adjustmentNumber: 'ADJ-2026-000001',
        productId: 'prod-pistachio',
        productName: 'فستق',
        previousStockKg: 10,
        newStockKg: 9.75,
        differenceKg: -0.25,
        unitCostPerKg: 400,
        totalCostImpact: -100,
        reason: 'roasting_shrinkage',
        reasonLabel: 'هالك تحميص',
        adjustedBy: 'admin',
        adjustedByRole: 'admin',
        createdAt: now,
      },
      'admin'
    );

    const statements = journalEngine.buildAccountingStatements(db.journalEntries, { preset: 'all' });
    assert.equal(statements.trialBalance.entriesCount, 8);
    assert.equal(statements.trialBalance.isBalanced, true, 'Trial balance must be perfectly balanced');
    assert.equal(
      statements.trialBalance.totalDebit,
      statements.trialBalance.totalCredit,
      'Total Debits must equal Total Credits'
    );
    assert.equal(
      statements.balanceSheet.isBalanced,
      true,
      `Balance sheet equation Assets(${statements.balanceSheet.totalAssets}) === L+E+NI(${statements.balanceSheet.totalLiabilitiesAndEquity}) must hold`
    );
  });

  // ── 5. MULTI-KEY IDEMPOTENCY & OFFLINE SYNC VARIANCE AUDIT ─────────────────
  await runCheck('INV-5.1: Offline sync deduplicates replays by clientIdempotencyKey and audits tampered totals', async () => {
    const db = makeBaseDb();
    const pistachio = db.products.find((p) => p.id === 'prod-pistachio');
    pistachio.stockKg = 10;
    pistachio.warehouseStocks['wh-pos'] = 10;

    const offlineInvoice = {
      id: 'off-1',
      orderNumber: 'POS-OFF-777',
      clientIdempotencyKey: 'idem-uuid-abc-12345',
      customerName: 'عميل طوارئ',
      customerPhone: '01012345678',
      paymentMethod: 'cod',
      total: 350, // Server catalog is 450 -> 100 EGP discrepancy must be audited!
      discountAmount: 0,
      items: [
        {
          productId: 'prod-pistachio',
          productName: 'فستق أمريكي جامبو',
          weightId: 'w-500',
          weightLabel: '500 جم',
          customWeightGrams: 500,
          roastOption: 'محمص مملح',
          unitPrice: 350,
          quantity: 1,
        },
      ],
      createdAt: new Date().toISOString(),
    };

    const makeCtx = () => ({
      db,
      incomingInvoices: [offlineInvoice],
      actorUsername: 'cashier',
      actorDisplayName: 'كاشير الفرع',
      actorRole: 'cashier',
      clientIp: '127.0.0.1',
      resolveValuation: (_db, item) => ({ unitPrice: 450, unitRawCost: 200 }),
      depleteStock: (targetDb, items, _alerts, whId, refId, actor) => {
        for (const it of items) {
          const p = targetDb.products.find((x) => x.id === it.productId);
          if (p) {
            inventoryLedger.applyStockMovement(targetDb, {
              product: p,
              warehouseId: whId || 'wh-pos',
              movementType: 'pos_sale_out',
              qtyDelta: -0.5 * (it.quantity || 1),
              referenceType: 'order',
              referenceId: refId || 'POS',
              actorUsername: actor || 'cashier',
            });
          }
        }
      },
      countCups: () => 0,
    });

    const firstRun = offlineSync.processOfflineInvoiceSyncBatch(makeCtx());
    assert.equal(firstRun.syncedOrders.length, 1);
    assert.equal(firstRun.duplicateCount, 0);
    assert.equal(firstRun.priceDiscrepanciesLogged, 1, 'Tampered offline total must log variance audit');
    assert.equal(db.orders.length, 1);
    assert.equal(pistachio.stockKg, 9.5);
    assert.ok(pgTargeted.lookupIdempotencyKey(db, 'idem-uuid-abc-12345'));

    // Replay the EXACT same invoice (even if orderNumber changed, same clientIdempotencyKey!)
    const replayCtx = makeCtx();
    replayCtx.incomingInvoices = [{ ...offlineInvoice, id: 'off-1-retry', orderNumber: 'POS-OFF-777-DUP' }];
    const secondRun = offlineSync.processOfflineInvoiceSyncBatch(replayCtx);
    assert.equal(secondRun.duplicateCount, 1, 'Idempotency key must block duplicate replay');
    assert.equal(db.orders.length, 1, 'No duplicate order created');
    assert.equal(pistachio.stockKg, 9.5, 'No double stock deduction on replay');
  });

  // ── 6. FEFO BATCHES, BOM PACKAGING CUSTODY, ETA V1.2 & DESKTOP WAL STORE ───
  await runCheck('INV-6.1: FEFO lot consumption detects 12-day stale batch despite fresh delivery today', async () => {
    const db = makeBaseDb();
    const pistachio = db.products.find((p) => p.id === 'prod-pistachio');
    const nowMs = Date.now();
    const twelveDaysAgo = new Date(nowMs - 12 * 24 * 60 * 60 * 1000).toISOString();
    const todayIso = new Date(nowMs).toISOString();

    batchFefo.createInventoryBatch(db, {
      product: pistachio,
      sourceType: 'supply',
      sourceReferenceId: 'SUP-OLD',
      qty: 3.0,
      unitCost: 390,
      receivedAt: twelveDaysAgo,
    });
    batchFefo.createInventoryBatch(db, {
      product: pistachio,
      sourceType: 'supply',
      sourceReferenceId: 'SUP-FRESH',
      qty: 10.0,
      unitCost: 420,
      receivedAt: todayIso,
    });

    // Freshness MUST still flag stale because 3.0 kg from 12 days ago remains on shelf!
    const beforeConsume = batchFefo.evaluateProductBatchFreshness(db, pistachio, nowMs, 10);
    assert.equal(beforeConsume.isStaleOver10Days, true);
    assert.equal(beforeConsume.staleRemainingQty, 3);
    assert.equal(beforeConsume.activeBatchesCount, 2);

    // Deplete 3.0 kg via FEFO -> old lot becomes depleted, only fresh 10 kg remains -> no longer stale!
    const allocations = batchFefo.consumeBatchesFefo(db, pistachio.id, 3.0, 'wh-pos');
    assert.equal(allocations.length, 1);
    assert.equal(allocations[0].consumedQty, 3);
    const afterConsume = batchFefo.evaluateProductBatchFreshness(db, pistachio, nowMs, 10);
    assert.equal(afterConsume.isStaleOver10Days, false);
    assert.equal(afterConsume.staleRemainingQty, 0);
    assert.equal(afterConsume.activeBatchesCount, 1);
  });

  await runCheck('INV-6.2: BOM-first packaging custody resolves explicit key, BOM recipe, and strict none', async () => {
    const db = makeBaseDb();
    const explicitDrink = db.products.find((p) => p.id === 'prod-turkish-drink');
    const bomDrink = db.products.find((p) => p.id === 'prod-iced-bom');
    const noCupProd = db.products.find((p) => p.id === 'prod-no-cup');

    assert.equal(
      packagingCustody.classifyCartItemPackaging(
        { productId: explicitDrink.id, productName: explicitDrink.name, quantity: 2 },
        explicitDrink,
        db.bomRecipes,
        db.products
      ),
      'turkish_cup'
    );
    assert.equal(
      packagingCustody.classifyCartItemPackaging(
        { productId: bomDrink.id, productName: bomDrink.name, quantity: 1 },
        bomDrink,
        db.bomRecipes,
        db.products
      ),
      'espresso_cold_cup'
    );
    assert.equal(
      packagingCustody.classifyCartItemPackaging(
        { productId: noCupProd.id, productName: 'كوب قهوة تركي معبأ', quantity: 1 },
        noCupProd,
        db.bomRecipes,
        db.products
      ),
      null,
      'Explicit packagingCustodyKey="none" must override keyword heuristics'
    );
  });

  await runCheck('INV-6.3: ETA e-Receipt v1.2 canonical SHA-256 UUID chaining & official portal QR URL', async () => {
    const db = makeBaseDb();
    const order1 = {
      id: 'eta-1',
      orderNumber: 'POS-2026-000101',
      customerName: 'عميل ضريبي',
      customerPhone: '01012345678',
      items: [{ productId: 'prod-pistachio', productName: 'فستق', customWeightGrams: 500, unitPrice: 450, quantity: 1 }],
      subtotal: 450,
      shippingCost: 0,
      discountAmount: 0,
      taxAmount: 55.26,
      total: 450,
      paymentMethod: 'cod',
      status: 'delivered',
      createdAt: '2026-05-10T10:30:00.000Z',
    };
    const signed1 = etaEreceipt.buildSignedEtaReceiptV12(order1, db.settings, '');
    assert.match(signed1.uuid, /^[a-f0-9]{64}$/, 'ETA v1.2 UUID must be 64-hex SHA-256');
    assert.ok(signed1.shareQrUrl.startsWith(`https://invoicing.eta.gov.eg/receipts/search/${signed1.uuid}/share/`));

    order1.etaReceiptUuid = signed1.uuid;
    order1.etaCanonicalHash = signed1.uuid;
    const qrVal = taxLib.buildTaxReceiptQrValue(order1, db.settings);
    assert.equal(qrVal, signed1.shareQrUrl);

    const order2 = { ...order1, id: 'eta-2', orderNumber: 'POS-2026-000102' };
    const signed2 = etaEreceipt.buildSignedEtaReceiptV12(order2, db.settings, signed1.uuid);
    assert.notEqual(signed2.uuid, signed1.uuid);
    assert.equal(signed2.document.header.previousUUID, signed1.uuid);
  });

  await runCheck('INV-6.4: Legacy canonical alias normalizer & Desktop Crash-Safe Offline WAL Store persistence', async () => {
    const db = makeBaseDb();
    db.vipMembers.push({
      id: 'vip-1',
      phone: '01012345678',
      name: 'أحمد',
      walletBalanceEgp: 75,
      ordersCount: 2,
      totalSpent: 500,
      tier: 'gold',
      createdAt: new Date().toISOString(),
    });
    legacyAliases.normalizeCanonicalAliasesAcrossDb(db);
    assert.equal(db.vipMembers[0].pointsBalance, 75);
    assert.equal(db.vipMembers[0].walletBalance, 75);
    assert.equal(db.vipMembers[0].customerName, 'أحمد');

    const storeDir = path.join(TMP_BUILD_DIR, 'desktop-wal-test');
    const store1 = new LocalOfflinePosStore(storeDir);
    store1.enqueueInvoice({
      id: 'off-wal-1',
      orderNumber: 'POS-WAL-001',
      clientIdempotencyKey: 'idem-wal-001',
      total: 250,
    });
    store1.saveSnapshot({ products: db.products, categories: [], coupons: [], vipMembers: [], activeShift: null, posRegisters: [] });
    if (store1.db && typeof store1.db.close === 'function') store1.db.close();

    // Reopen fresh instance simulating power-cycle recovery
    const store2 = new LocalOfflinePosStore(storeDir);
    const recovered = store2.listInvoices();
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].clientIdempotencyKey, 'idem-wal-001');
    const snap = store2.loadSnapshot();
    assert.equal(snap.products.length, db.products.length);
    store2.removeInvoices(['idem-wal-001']);
    assert.equal(store2.listInvoices().length, 0);
    store2.close();
  });

  // ── 7. STAGE 1 DATABASE UNIFICATION & FULL-HISTORY REPORTING (>3,000 ROWS) ──
  await runCheck('INV-7.1: Schema DDL parity, <=500-line modular ceiling & strict Cloud No-Silent-Fallback', async () => {
    compileSrcModulesToTemp([
      'infra/db/client.ts',
      'infra/db/schema.ts',
      'infra/db/store.ts',
    ]);
    const dbClient = require(path.join(TMP_BUILD_DIR, 'infra/db/client.js'));
    const dbSchema = require(path.join(TMP_BUILD_DIR, 'infra/db/schema.js'));
    const dbStore = require(path.join(TMP_BUILD_DIR, 'infra/db/store.js'));

    const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'src/infra/db/schema.sql'), 'utf8');
    assert.ok(schemaSql.includes('CREATE TABLE IF NOT EXISTS schema_migrations'), 'schema.sql must define schema_migrations');
    for (const tbl of dbSchema.RELATIONAL_TABLES) {
      assert.ok(
        schemaSql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`),
        `schema.sql must explicitly define relational table ${tbl}`
      );
    }

    // Verify <= 500 line ceiling across all new Stage 1 modules
    for (const dirRel of ['src/infra/db', 'src/core/queries']) {
      const absDir = path.join(ROOT_DIR, dirRel);
      for (const fname of fs.readdirSync(absDir)) {
        if (!fname.endsWith('.ts')) continue;
        const lines = fs.readFileSync(path.join(absDir, fname), 'utf8').split(/\r?\n/).length;
        assert.ok(lines <= 500, `${dirRel}/${fname} exceeds 500-line ceiling (${lines} lines)`);
      }
    }

    // Verify strict Cloud Production guard refuses silent local JSON fallback when DATABASE_URL is missing
    const prevVercel = process.env.VERCEL;
    const prevDbUrl = process.env.DATABASE_URL;
    try {
      process.env.VERCEL = '1';
      delete process.env.DATABASE_URL;
      let threwUnavailable = false;
      try {
        await dbStore.getDbAsync();
      } catch (err) {
        threwUnavailable = err instanceof dbClient.PostgresUnavailableError || err?.name === 'PostgresUnavailableError';
      }
      assert.equal(threwUnavailable, true, 'Cloud runtime without DATABASE_URL must throw PostgresUnavailableError');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    }
  });

  await runCheck('INV-7.2: Full-history reporting over 3,500+ rows (zero 2000/3000 cap) & Desktop Outbox sanitization', async () => {
    compileSrcModulesToTemp([
      'core/queries/shared.ts',
      'core/queries/accounting.queries.ts',
    ]);
    const accQueries = require(path.join(TMP_BUILD_DIR, 'core/queries/accounting.queries.js'));

    // 1. Test 3,500 journal entries & 3,500 stock movements (> old 2000/3000 limits!)
    const db = makeBaseDb();
    const pistachio = db.products[0];
    pistachio.stockKg = 0;
    pistachio.warehouseStocks = { 'wh-pos': 0 };

    for (let i = 0; i < 3500; i++) {
      inventoryLedger.applyStockMovement(db, {
        product: pistachio,
        warehouseId: 'wh-pos',
        movementType: i % 2 === 0 ? 'supply_in' : 'pos_sale_out',
        qtyDelta: i % 2 === 0 ? 1.0 : -0.5,
        unitCostWac: 400,
        referenceType: 'system',
        referenceId: `STRESS-${i}`,
        actorUsername: 'stress',
      });
      journalEngine.postJournalEntry(db, {
        referenceType: 'pos_sale',
        referenceId: `POS-STRESS-${i}`,
        description: `Stress entry #${i}`,
        lines: [
          { accountCode: '1120', debit: 100 },
          { accountCode: '4110', credit: 100 },
        ],
        postedBy: 'stress',
        skipLockCheck: true,
      });
    }

    assert.equal(db.stockMovements.length, 3500);
    assert.equal(db.journalEntries.length, 3500);

    const parity = inventoryLedger.verifyInventoryLedgerParity(db);
    assert.equal(parity.ok, true, '3,500 stock movements must maintain 0.000 kg parity');
    assert.equal(db.products[0].stockKg, 875);

    const aggStatements = accQueries.buildStatementsFromAccountTotals(
      [
        { accountCode: '1120', debit: 350000, credit: 0 },
        { accountCode: '4110', debit: 0, credit: 350000 },
      ],
      3500
    );
    assert.equal(aggStatements.trialBalance.entriesCount, 3500);
    assert.equal(aggStatements.trialBalance.isBalanced, true);
    assert.equal(aggStatements.trialBalance.totalDebit, 350000);
    assert.equal(aggStatements.balanceSheet.isBalanced, true);
    assert.equal(aggStatements.incomeStatement.netIncome, 350000);

    // 2. Verify Desktop Offline Store strictly strips operational tables & secret hashes
    const outboxDir = path.join(TMP_BUILD_DIR, 'desktop-outbox-boundary');
    const outbox = new LocalOfflinePosStore(outboxDir);
    outbox.saveSnapshot({
      products: db.products,
      categories: [],
      orders: [{ id: 'forbidden-order' }],
      staffAccounts: [{ id: 'forbidden-staff', passwordHash: 'secret' }],
      journalEntries: db.journalEntries,
      vipMembers: [{ phone: '01000000000', pointsBalance: 50, pinHash: 'scrypt$secret' }],
      settings: { storeName: 'حفصة', adminPassword: 'plain', managerPin: '9999' },
    });
    const cleanSnap = outbox.loadSnapshot();
    assert.equal(cleanSnap.readOnlySnapshot, true);
    assert.equal(cleanSnap.orders, undefined, 'Offline snapshot must never persist orders');
    assert.equal(cleanSnap.staffAccounts, undefined, 'Offline snapshot must never persist staffAccounts');
    assert.equal(cleanSnap.journalEntries, undefined, 'Offline snapshot must never persist journalEntries');
    assert.equal(cleanSnap.vipMembers[0].pinHash, undefined, 'Offline snapshot must strip VIP pinHash');
    assert.equal(cleanSnap.settings.adminPassword, undefined, 'Offline snapshot must strip settings secrets');
    assert.equal(cleanSnap.settings.managerPin, undefined, 'Offline snapshot must strip managerPin');
    outbox.close();
  });

  // ── 8. STAGE 2 UNIFIED COMMAND ENGINE GOVERNANCE & FULL-DAY E2E INVARIANTS ──
  await runCheck('INV-8.1: Zero direct mutations in src/app/api/**, thin routes (<150 lines) & command modules (<=500 lines)', async () => {
    const forbiddenMutationRegex =
      /applyStockMovement\(|recordTreasuryTransaction\(|postJournalEntry\(|postSaleOrderJournal\(|postSaleReturnJournal\(|postSupplyApprovalJournal\(|postSupplierPaymentJournal\(|postSupplyReturnJournal\(|postTreasuryVoucherJournal\(|postTreasuryTransferJournal\(|postShiftOpenFloatJournal\(|postShiftCloseJournal\(|postCashMovementJournal\(|postPaymentReclassJournal\(|postCreditCollectionJournal\(|postRiderCodSettlementJournal\(|postPosExpenseJournal\(|postInventoryAdjustmentJournal\(|postVipManualAdjustmentJournal\(|reverseJournalEntriesForReference\(|reverseOrderEffects\(|\.stockKg\s*=/;

    function walkTsFiles(dirAbs) {
      const results = [];
      for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, entry.name);
        if (entry.isDirectory()) results.push(...walkTsFiles(full));
        else if (entry.isFile() && entry.name.endsWith('.ts')) results.push(full);
      }
      return results;
    }

    const apiFiles = walkTsFiles(path.join(ROOT_DIR, 'src/app/api'));
    assert.ok(apiFiles.length >= 12, 'Expected API route files under src/app/api');
    for (const absFile of apiFiles) {
      const content = fs.readFileSync(absFile, 'utf8');
      const rel = path.relative(ROOT_DIR, absFile).replace(/\\/g, '/');
      assert.equal(
        forbiddenMutationRegex.test(content),
        false,
        `API route ${rel} contains a forbidden direct financial/inventory mutation outside src/core/commands/`
      );
    }

    const thinRoutes = [
      'src/app/api/pos/route.ts',
      'src/app/api/orders/route.ts',
      'src/app/api/orders/upsell/route.ts',
      'src/app/api/supply-invoices/route.ts',
      'src/app/api/store/route.ts',
      'src/app/api/admin/inventory-adjustments/route.ts',
      'src/app/api/admin/erp-modules/route.ts',
      'src/app/api/admin/treasury/route.ts',
      'src/app/api/admin/credit/route.ts',
      'src/app/api/admin/accounting/route.ts',
      'src/app/api/rider/orders/route.ts',
      'src/app/api/vip/route.ts',
    ];
    for (const relRoute of thinRoutes) {
      const lines = fs.readFileSync(path.join(ROOT_DIR, relRoute), 'utf8').split(/\r?\n/).length;
      assert.ok(lines < 150, `Thin controller violation: ${relRoute} has ${lines} lines (must be < 150)`);
    }

    const commandFiles = walkTsFiles(path.join(ROOT_DIR, 'src/core/commands'));
    assert.ok(commandFiles.length >= 6, 'Expected unified command files under src/core/commands');
    for (const absFile of commandFiles) {
      const lines = fs.readFileSync(absFile, 'utf8').split(/\r?\n/).length;
      const rel = path.relative(ROOT_DIR, absFile).replace(/\\/g, '/');
      assert.ok(lines <= 500, `Command module ceiling violation: ${rel} has ${lines} lines (must be <= 500)`);
    }
  });

  await runCheck('INV-8.2: Full-day 6-command multi-channel cycle yields 0.000 kg parity, balanced GL/BS & 423 Period Locks', async () => {
    compileSrcModulesToTemp([
      'core/commands/index.ts',
      'infra/db/store.ts',
    ]);
    const dbStore = require(path.join(TMP_BUILD_DIR, 'infra/db/store.js'));
    const commands = require(path.join(TMP_BUILD_DIR, 'core/commands/index.js'));

    // Build a clean zero-opening-stock DB so EVERY single gram enters/exits via unified commands
    const baseDb = makeBaseDb();
    for (const p of baseDb.products) {
      p.stockKg = 0;
      p.warehouseStocks = { 'wh-pos': 0 };
      p.inStock = true;
    }
    baseDb.products.push(
      {
        id: 'prod-raw-coffee',
        name: 'بن برازيلي أخضر خام',
        slug: 'raw-coffee',
        categoryId: 'cat-raw',
        description: '',
        image: '/images/products/royal-mix.jpg',
        pricePerKg: 500,
        costPerKg: 300,
        stockKg: 0,
        inStock: true,
        roastOptions: ['خام'],
        weights: [{ id: 'w-raw-1000', label: '1 كجم', weightGrams: 1000, price: 500 }],
        warehouseStocks: { 'wh-pos': 0 },
      },
      {
        id: 'prod-roasted-coffee',
        name: 'بن برازيلي محمص وسط',
        slug: 'roasted-coffee',
        categoryId: 'cat-coffee',
        description: '',
        image: '/images/products/royal-mix.jpg',
        pricePerKg: 680,
        costPerKg: 360,
        stockKg: 0,
        inStock: true,
        roastOptions: ['وسط'],
        weights: [{ id: 'w-rst-500', label: '500 جم', weightGrams: 500, price: 340 }],
        warehouseStocks: { 'wh-pos': 0 },
      }
    );
    baseDb.vipMembers.push({
      phone: '01099887766',
      customerName: 'عميل آجل معتمد',
      pointsBalance: 0,
      walletBalance: 0,
      walletBalanceEgp: 0,
      totalSpent: 0,
      ordersCount: 0,
      tier: 'gold',
      allowCredit: true,
      creditLimit: 2000,
      creditBalanceDue: 0,
      creditBalance: 0,
      joinedAt: new Date().toISOString(),
      transactions: [],
      creditTransactions: [],
    });
    baseDb.settings.posWorkMode = 'daily';
    baseDb.settings.enableCreditSales = true;
    baseDb.settings.posRegisters = [{ id: 'reg-1', name: 'كاشير الفرع ١', active: true }];
    baseDb.settings.shippingRates = [{ governorate: 'المنيا', fee: 35, active: true }];
    dbStore.saveDb(baseDb);

    const adminActor = {
      role: 'super_admin',
      username: 'admin_hafsa',
      displayName: 'مدير النظام',
      staffId: 'staff-admin',
      clientIp: '127.0.0.1',
    };
    const riderActor = {
      role: 'delivery_rider',
      username: 'rider_1',
      displayName: 'مندوب التوصيل',
      staffId: 'staff-rider-1',
      clientIp: '127.0.0.1',
    };

    // 1. Opening Capital Voucher -> Main Safe 20,000 EGP
    const capRes = await commands.executeTreasury({
      mode: 'accounting_journal',
      actor: adminActor,
      body: {
        description: 'رأس مال افتتاحي للاختبار اليومي الشامل',
        lines: [
          { accountCode: '1120', debit: 20000, credit: 0 },
          { accountCode: '3110', debit: 0, credit: 20000 },
        ],
      },
    });
    assert.equal(capRes.status, 201);

    // 2. Open POS Shift (1,000 EGP float from Main Safe)
    const openRes = await commands.executeShift({
      mode: 'open_shift',
      actor: adminActor,
      body: { registerId: 'reg-1', openingCash: 1000, cupsOpeningCount: 50 },
    });
    assert.equal(openRes.status, 200);
    const shiftId = openRes.payload.activeShift.id;

    // 3. Create + Approve Supply Invoice + Partial Payment (3,000 EGP)
    const supCreate = await commands.executeSupply({
      mode: 'create_supply',
      actor: adminActor,
      body: {
        supplierName: 'شركة المكسرات والبن',
        items: [
          { productId: 'prod-pistachio', quantityKg: 20, costPerKg: 400 },
          { productId: 'prod-raw-coffee', quantityKg: 15, costPerKg: 300 },
          { productId: 'prod-cup-raw', unitsCount: 100, unitCost: 2, sellingMode: 'unit' },
          { productId: 'prod-iced-bom', unitsCount: 50, unitCost: 20, sellingMode: 'unit' },
        ],
      },
    });
    assert.equal(supCreate.status, 201);
    const supId = supCreate.payload.invoice.id;

    const supApprove = await commands.executeSupply({
      mode: 'patch_supply',
      actor: adminActor,
      body: { invoiceId: supId, status: 'approved' },
    });
    assert.equal(supApprove.status, 200);

    const supPay = await commands.executeSupply({
      mode: 'patch_supply',
      actor: adminActor,
      body: { invoiceId: supId, action: 'record_payment', amount: 3000, accountId: 'main_safe' },
    });
    assert.equal(supPay.status, 200);

    // 4a. POS Checkout (Split Cash 400 + Credit 500 = 900 EGP) + Idempotent Replay
    const posBody = {
      clientOrderId: 'stage2-pos-idem-001',
      registerId: 'reg-1',
      shiftId,
      customerName: 'عميل آجل معتمد',
      customerPhone: '01099887766',
      paymentMethod: 'split',
      paymentSplits: [
        { method: 'cod', amount: 400 },
        { method: 'credit', amount: 500 },
      ],
      cashTendered: 400,
      items: [
        {
          productId: 'prod-pistachio',
          productName: 'فستق أمريكي جامبو',
          weightId: 'w-500',
          weightLabel: '500 جم',
          customWeightGrams: 500,
          roastOption: 'محمص مملح',
          unitPrice: 450,
          quantity: 2,
        },
      ],
    };
    const posRes1 = await commands.executeSale({ channel: 'pos_checkout', actor: adminActor, body: posBody });
    assert.equal(posRes1.status, 201);
    const posOrder = posRes1.payload.order;
    const posResReplay = await commands.executeSale({ channel: 'pos_checkout', actor: adminActor, body: posBody });
    assert.equal(posResReplay.payload.deduplicated, true, 'POS checkout replay must deduplicate cleanly');

    // 4b. Online Storefront Checkout (COD) + Idempotent Replay
    const onlineBody = {
      clientOrderId: 'stage2-online-idem-001',
      customerName: 'عميل أونلاين',
      customerPhone: '01011223344',
      governorate: 'المنيا',
      address: 'شارع الثورة - بني مزار',
      paymentMethod: 'cod',
      items: [
        {
          productId: 'prod-pistachio',
          productName: 'فستق أمريكي جامبو',
          weightId: 'w-500',
          weightLabel: '500 جم',
          roastOption: 'محمص مملح',
          unitPrice: 450,
          quantity: 1,
        },
      ],
    };
    const onlineRes = await commands.executeSale({
      channel: 'online_checkout',
      body: onlineBody,
      clientIp: '127.0.0.1',
    });
    assert.equal(onlineRes.status, 201);
    assert.ok(onlineRes.payload.upsellToken, 'Online COD order must issue signed upsellToken');
    const onlineOrder = onlineRes.payload.order;
    const onlineReplay = await commands.executeSale({
      channel: 'online_checkout',
      body: onlineBody,
      clientIp: '127.0.0.1',
    });
    assert.equal(onlineReplay.payload.deduplicated, true, 'Online checkout replay must deduplicate cleanly');

    // 4c. 1-Click Upsell Addition (Gap #1: BOM raw cup deduction + audit log!)
    const cupBeforeUpsell = dbStore.getDb().products.find((p) => p.id === 'prod-cup-raw').stockKg;
    const upsellRes = await commands.executeSale({
      channel: 'upsell_addition',
      body: {
        orderNumber: onlineOrder.orderNumber,
        productId: 'prod-iced-bom',
        weightId: 'u-1',
        upsellToken: onlineRes.payload.upsellToken,
      },
      clientIp: '127.0.0.1',
    });
    assert.equal(upsellRes.status, 200);
    const cupAfterUpsell = dbStore.getDb().products.find((p) => p.id === 'prod-cup-raw').stockKg;
    assert.equal(cupAfterUpsell, cupBeforeUpsell - 1, 'Upsell BOM ingredient (raw cup) must be deducted');
    const updatedOnlineTotal = upsellRes.payload.order.total;

    // 4d. Offline Sync Batch + Idempotent Replay
    const offlineInv = {
      id: 'off-s2-1',
      orderNumber: 'POS-OFF-S2-1',
      clientIdempotencyKey: 'stage2-offline-idem-001',
      customerName: 'عميل أوفلاين',
      customerPhone: '01022334455',
      paymentMethod: 'cod',
      total: 450,
      discountAmount: 0,
      items: [
        {
          productId: 'prod-pistachio',
          productName: 'فستق أمريكي جامبو',
          weightId: 'w-500',
          weightLabel: '500 جم',
          customWeightGrams: 500,
          roastOption: 'محمص مملح',
          unitPrice: 450,
          quantity: 1,
        },
      ],
      createdAt: new Date().toISOString(),
    };
    const offRes1 = await commands.executeSale({
      channel: 'offline_sync',
      actor: adminActor,
      body: { registerId: 'reg-1', shiftId, invoices: [offlineInv] },
    });
    assert.equal(offRes1.payload.syncedCount, 1);
    const offRes2 = await commands.executeSale({
      channel: 'offline_sync',
      actor: adminActor,
      body: { registerId: 'reg-1', shiftId, invoices: [offlineInv] },
    });
    assert.equal(offRes2.payload.duplicateCount, 1);

    // 5a. Rider Delivery Realization + COD Settlement (Gap #3)
    const riderDeliv = await commands.executeTreasury({
      mode: 'rider_order_update',
      actor: riderActor,
      body: {
        orderId: onlineOrder.id,
        status: 'delivered',
        cashCollected: updatedOnlineTotal,
        riderPaymentMethod: 'cod',
      },
    });
    assert.equal(riderDeliv.status, 200);

    const riderSettle = await commands.executeTreasury({
      mode: 'settle_rider_cod',
      actor: adminActor,
      body: { orderId: onlineOrder.id, registerId: 'reg-1', shiftId },
    });
    assert.equal(riderSettle.status, 200);

    // 5b. POS Petty Expense (45 EGP) + FIFO Credit Collection (500 EGP) + VIP Manual Bonus (50 EGP, Gap #4)
    const expRes = await commands.executeTreasury({
      mode: 'pos_expense',
      actor: adminActor,
      subAction: 'add_expense',
      body: { registerId: 'reg-1', shiftId, title: 'أكياس تغليف', category: 'packaging', amount: 45 },
    });
    assert.equal(expRes.status, 200);

    const creditRes = await commands.executeTreasury({
      mode: 'customer_credit_collect',
      actor: adminActor,
      sourceChannel: 'pos_counter',
      body: { registerId: 'reg-1', shiftId, phone: '01099887766', amount: 500, paymentMethod: 'cod' },
    });
    assert.equal(creditRes.status, 200);

    const vipRes = await commands.executeTreasury({
      mode: 'vip_wallet_op',
      actor: adminActor,
      clientIp: '127.0.0.1',
      body: { action: 'cashier_sync', syncMode: 'manual_add', phone: '01099887766', amount: 50 },
    });
    assert.equal(vipRes.status, 200);

    // 6. Stock Ops: Roasting Batch with extra cost (Gap #2), Stocktake Adjustment, & Catalog Opening Stock (Gap #5)
    const roastRes = await commands.executeStockOps({
      mode: 'roasting_batch',
      actor: adminActor,
      body: {
        rawProductId: 'prod-raw-coffee',
        roastedProductId: 'prod-roasted-coffee',
        rawInputKg: 10,
        roastedOutputKg: 8.2,
        extraRoastingCostEgp: 120,
        roastLevel: 'وسط',
      },
    });
    assert.equal(roastRes.status, 201);

    const adjRes = await commands.executeStockOps({
      mode: 'single_adjustment',
      actor: adminActor,
      body: {
        productId: 'prod-pistachio',
        newStockKg: Math.round((dbStore.getDb().products.find((p) => p.id === 'prod-pistachio').stockKg - 0.1) * 1000) / 1000,
        reason: 'damaged_spoilage',
        notes: 'تالف فرز يومي',
      },
    });
    assert.equal(adjRes.status, 201);

    // Gap #5: Raw body.orders & body.vipMembers MUST be rejected (403) on store_config_update
    await assert.rejects(
      () =>
        commands.executeStockOps({
          mode: 'store_config_update',
          actor: adminActor,
          body: { orders: [] },
        }),
      (err) => err?.status === 403
    );
    await assert.rejects(
      () =>
        commands.executeStockOps({
          mode: 'store_config_update',
          actor: adminActor,
          body: { vipMembers: [] },
        }),
      (err) => err?.status === 403
    );

    // Gap #5: New catalog product with opening stockKg > 0 creates ledger + opening-equity GL
    const existingProds = dbStore.getDb().products;
    const catSyncRes = await commands.executeStockOps({
      mode: 'store_config_update',
      actor: adminActor,
      body: {
        products: [
          ...existingProds,
          {
            id: 'prod-new-almond',
            name: 'لوز أمريكي محمص',
            slug: 'new-almond',
            categoryId: 'cat-nuts',
            description: '',
            image: '/images/products/royal-mix.jpg',
            pricePerKg: 700,
            costPerKg: 350,
            stockKg: 5,
            inStock: true,
            roastOptions: ['محمص'],
            weights: [{ id: 'w-alm-500', label: '500 جم', weightGrams: 500, price: 350 }],
          },
        ],
      },
    });
    assert.equal(catSyncRes.status, 200);

    // 7. Partial POS Return (restock 1 x 500g pistachio) + Online Order Cancel
    const retRes = await commands.executeReturn({
      mode: 'pos_return',
      actor: adminActor,
      body: {
        orderId: posOrder.id,
        registerId: 'reg-1',
        shiftId,
        refundMethod: 'cash_drawer',
        reason: 'استبدال صنف بالفرع',
        items: [{ productId: 'prod-pistachio', returnQty: 1, restock: true }],
      },
    });
    assert.equal(retRes.status, 201);

    const onlineCancelCreate = await commands.executeSale({
      channel: 'online_checkout',
      body: { ...onlineBody, clientOrderId: 'stage2-online-cancel-001' },
      clientIp: '127.0.0.1',
    });
    assert.equal(onlineCancelCreate.status, 201);
    const cancelRes = await commands.executeReturn({
      mode: 'order_status_transition',
      actor: adminActor,
      sourceChannel: 'admin_orders',
      body: { orderId: onlineCancelCreate.payload.order.id, status: 'cancelled' },
    });
    assert.equal(cancelRes.status, 200);

    // 8. Close POS Shift (with -5 EGP drawer variance)
    const dbBeforeClose = dbStore.getDb();
    const openShiftSnapshot = dbBeforeClose.posShifts.find((s) => s.id === shiftId);
    const shiftHelpers = require(path.join(TMP_BUILD_DIR, 'services/pos/shift-helpers.service.js'));
    const expectedCash = shiftHelpers.computeExpectedDrawerCash(openShiftSnapshot);
    const closeRes = await commands.executeShift({
      mode: 'close_shift',
      actor: adminActor,
      body: {
        registerId: 'reg-1',
        shiftId,
        actualCash: Math.max(0, Math.round((expectedCash - 5) * 100) / 100),
        floatCarriedForward: 500,
        cupsActualRemaining: 49,
      },
    });
    assert.equal(closeRes.status, 200);

    // ── SACRED POST-DAY VERIFICATION: 0.000 kg LEDGER PARITY + BALANCED GL & BALANCE SHEET ──
    const finalDb = dbStore.getDb();
    const parity = inventoryLedger.verifyInventoryLedgerParity(finalDb);
    assert.equal(
      parity.ok,
      true,
      `Stage 2 full-day inventory ledger parity drift detected: ${JSON.stringify(parity.mismatches)}`
    );
    assert.ok(parity.checkedProducts >= 5, `Expected >=5 products in stock ledger, got ${parity.checkedProducts}`);

    const statements = journalEngine.buildAccountingStatements(finalDb.journalEntries, { preset: 'all' });
    assert.ok(statements.trialBalance.entriesCount >= 12, `Expected >=12 GL entries, got ${statements.trialBalance.entriesCount}`);
    assert.equal(
      statements.trialBalance.isBalanced,
      true,
      `Trial Balance out of balance: Dr=${statements.trialBalance.totalDebit} Cr=${statements.trialBalance.totalCredit}`
    );
    assert.equal(
      statements.balanceSheet.isBalanced,
      true,
      `Balance Sheet equation failed: Assets=${statements.balanceSheet.totalAssets} vs L+E+NI=${statements.balanceSheet.totalLiabilitiesAndEquity}`
    );

    // ── ACCOUNTING PERIOD LOCK (423) ENFORCEMENT ACROSS ALL 5 PREVIOUSLY VULNERABLE GAPS ──
    const lockableOnline = await commands.executeSale({
      channel: 'online_checkout',
      body: { ...onlineBody, clientOrderId: 'stage2-online-lockcheck-001' },
      clientIp: '127.0.0.1',
    });
    assert.equal(lockableOnline.status, 201);

    const lockedDb = dbStore.getDb();
    lockedDb.settings.accountingLockDate = '2099-12-31';
    dbStore.saveDb(lockedDb);

    // Gap #1 Lock: Upsell blocked with 423
    await assert.rejects(
      () =>
        commands.executeSale({
          channel: 'upsell_addition',
          body: {
            orderNumber: lockableOnline.payload.order.orderNumber,
            productId: 'prod-iced-bom',
            weightId: 'u-1',
            upsellToken: lockableOnline.payload.upsellToken,
          },
          clientIp: '127.0.0.1',
        }),
      (err) => err?.status === 423
    );

    // Gap #2 Lock: Roasting batch blocked with 423
    await assert.rejects(
      () =>
        commands.executeStockOps({
          mode: 'roasting_batch',
          actor: adminActor,
          body: {
            rawProductId: 'prod-raw-coffee',
            roastedProductId: 'prod-roasted-coffee',
            rawInputKg: 1,
            roastedOutputKg: 0.85,
          },
        }),
      (err) => err?.status === 423
    );

    // Gap #3 Lock: Rider delivery realization blocked with 423
    await assert.rejects(
      () =>
        commands.executeTreasury({
          mode: 'rider_order_update',
          actor: riderActor,
          body: {
            orderId: lockableOnline.payload.order.id,
            status: 'delivered',
            cashCollected: lockableOnline.payload.order.total,
            riderPaymentMethod: 'cod',
          },
        }),
      (err) => err?.status === 423
    );

    // Gap #4 Lock: VIP manual credit blocked with 423
    await assert.rejects(
      () =>
        commands.executeTreasury({
          mode: 'vip_wallet_op',
          actor: adminActor,
          clientIp: '127.0.0.1',
          body: { action: 'cashier_sync', syncMode: 'manual_add', phone: '01099887766', amount: 25 },
        }),
      (err) => err?.status === 423
    );

    // Gap #5 Lock: Store catalog stock edit blocked with 423
    const lockedProds = dbStore.getDb().products.map((p) =>
      p.id === 'prod-pistachio' ? { ...p, stockKg: (p.stockKg || 0) + 1 } : p
    );
    await assert.rejects(
      () =>
        commands.executeStockOps({
          mode: 'store_config_update',
          actor: adminActor,
          body: { products: lockedProds },
        }),
      (err) => err?.status === 423
    );
  });

  if (prevHafsaDbPath === undefined) delete process.env.HAFSA_DB_PATH;
  else process.env.HAFSA_DB_PATH = prevHafsaDbPath;
  if (prevDatabaseUrl !== undefined) process.env.DATABASE_URL = prevDatabaseUrl;

  console.log('\n====================================================================');
  console.log(`  RESULTS: ${passed} passed, ${failed} failed (Engine checks complete)`);
  console.log('====================================================================\n');
  return failed === 0;
}

main()
  .then((ok) => {
    try {
      fs.rmSync(TMP_BUILD_DIR, { recursive: true, force: true });
    } catch {}
    process.exit(ok ? 0 : 1);
  })
  .catch((err) => {
    console.error('Fatal error in verify-erp-invariants:', err);
    try {
      fs.rmSync(TMP_BUILD_DIR, { recursive: true, force: true });
    } catch {}
    process.exit(1);
  });
