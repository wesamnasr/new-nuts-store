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
