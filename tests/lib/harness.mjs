/**
 * Shared Zero-Dependency TypeScript Test Harness (`tests/lib/harness.mjs`)
 *
 * - Transpiles REAL production `src/**` TypeScript modules into an isolated
 *   temporary CommonJS directory so every test executes actual production code.
 * - Redirects `HAFSA_DB_PATH` inside the temporary directory and unsets
 *   `DATABASE_URL` so neither `data/store-db.json` nor Neon Cloud is ever mutated.
 */

import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const require = createRequire(import.meta.url);
const ts = require('typescript');

export function createTestHarness(suiteTitle) {
  const prevHafsaDbPath = process.env.HAFSA_DB_PATH;
  const prevDatabaseUrl = process.env.DATABASE_URL;
  const tmpBuildDir = fs.mkdtempSync(path.join(ROOT_DIR, '.tmp-hafsa-test-'));
  const isolatedDbPath = path.join(tmpBuildDir, 'isolated-test-db.json');

  process.env.HAFSA_DB_PATH = isolatedDbPath;
  delete process.env.DATABASE_URL;

  const compileSingleSrc = (rel) => {
    const cleanRel = rel.replace(/^src[\\/]/, '');
    const absSrc = path.join(ROOT_DIR, 'src', cleanRel);
    if (!fs.existsSync(absSrc)) return null;
    const outPath = path.join(tmpBuildDir, cleanRel.replace(/\.tsx?$/, '.js'));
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

  const origResolve = Module._resolveFilename;
  Module._resolveFilename = function patchedResolve(request, parent, isMain, options) {
    if (typeof request === 'string' && request.startsWith('@/')) {
      const sub = request.slice(2);
      const mapped = path.join(tmpBuildDir, sub);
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
      parent.filename.startsWith(tmpBuildDir)
    ) {
      if (request.endsWith('data/store-db.json')) {
        return path.join(ROOT_DIR, 'data', 'store-db.json');
      }
      const parentRelDir = path.relative(tmpBuildDir, path.dirname(parent.filename));
      const targetRel = path.normalize(path.join(parentRelDir, request));
      const mapped = path.join(tmpBuildDir, targetRel);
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

  let passed = 0;
  let failed = 0;

  console.log('\n====================================================================');
  console.log(`  ${suiteTitle}`);
  console.log('====================================================================');

  function loadSrc(relPath) {
    const outPath = compileSingleSrc(relPath);
    if (!outPath) throw new Error(`Cannot compile missing source module: src/${relPath}`);
    return require(outPath);
  }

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

  function cleanup() {
    Module._resolveFilename = origResolve;
    if (prevHafsaDbPath === undefined) delete process.env.HAFSA_DB_PATH;
    else process.env.HAFSA_DB_PATH = prevHafsaDbPath;
    if (prevDatabaseUrl !== undefined) process.env.DATABASE_URL = prevDatabaseUrl;
    try {
      fs.rmSync(tmpBuildDir, { recursive: true, force: true });
    } catch {}
  }

  function finish() {
    cleanup();
    console.log('--------------------------------------------------------------------');
    console.log(`  Suite Results: ${passed} passed, ${failed} failed`);
    console.log('--------------------------------------------------------------------');
    process.exit(failed === 0 ? 0 : 1);
  }

  return {
    ROOT_DIR,
    tmpBuildDir,
    isolatedDbPath,
    require,
    loadSrc,
    runCheck,
    cleanup,
    finish,
  };
}

export function makeBaseDb() {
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
    categories: [{ id: 'cat-nuts', name: 'مكسرات فاخرة', slug: 'nuts', image: '/images/products/royal-mix.jpg', order: 1 }],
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
        ingredients: [
          { rawProductId: 'prod-cup-raw', rawProductName: 'كوب إسبريسو خام', deductGramsOrUnits: 1, isUnitRaw: true },
        ],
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
