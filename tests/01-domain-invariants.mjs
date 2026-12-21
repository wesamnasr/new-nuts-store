/**
 * Official Suite 01 — Domain, Accounting, Inventory & DB Invariants
 * (`tests/01-domain-invariants.mjs`)
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTestHarness, makeBaseDb } from './lib/harness.mjs';

const h = createTestHarness('Suite 01: Domain, Accounting, Inventory & DB Invariants');

try {
  const cairoTime = h.loadSrc('lib/cairo-time.ts');
  const inventoryLedger = h.loadSrc('lib/inventory-ledger.ts');
  const batchFefo = h.loadSrc('lib/batch-fefo.ts');
  const packagingCustody = h.loadSrc('lib/packaging-custody.ts');
  const journalEngine = h.loadSrc('lib/journal-engine.ts');
  const financials = h.loadSrc('lib/financials.ts');
  const legacyAliases = h.loadSrc('lib/legacy-aliases.ts');
  const etaEreceipt = h.loadSrc('lib/eta-ereceipt.ts');
  const taxLib = h.loadSrc('lib/tax.ts');
  const pgTargeted = h.loadSrc('lib/pg-targeted-tx.ts');
  const validation = h.loadSrc('lib/validation.ts');
  const reviewsLib = h.loadSrc('lib/reviews.ts');
  const offlineSync = h.loadSrc('core/commands/sale-offline-sync.helper.ts');
  const dbClient = h.loadSrc('infra/db/client.ts');
  const dbSchema = h.loadSrc('infra/db/schema.ts');
  const dbStore = h.loadSrc('infra/db/store.ts');
  const accQueries = h.loadSrc('core/queries/accounting.queries.ts');
  const { LocalOfflinePosStore } = h.require(path.join(h.ROOT_DIR, 'desktop/local-sqlite-store.js'));

  await h.runCheck('DOM-01: Africa/Cairo midnight places 01:15 AM Cairo in Cairo today, not UTC yesterday', async () => {
    const lateUtcTs = '2026-01-15T23:15:00.000Z';
    assert.equal(cairoTime.toCairoDateSlug(lateUtcTs), '2026-01-16');
    assert.equal(
      cairoTime.isTimestampInCairoDateRange(lateUtcTs, { preset: 'custom', startDate: '2026-01-16', endDate: '2026-01-16' }),
      true
    );
    assert.equal(
      cairoTime.isTimestampInCairoDateRange(lateUtcTs, { preset: 'custom', startDate: '2026-01-15', endDate: '2026-01-15' }),
      false
    );
  });

  await h.runCheck('DOM-02: Online revenue realized ONLY on delivered; VAT & shipping excluded from gross margin', async () => {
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
        taxAmount: 70,
        total: 610,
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
    assert.equal(summary.onlineMetrics.orderCount, 1);
    assert.equal(summary.pendingOnlinePipeline.count, 1);
    assert.equal(summary.failedOnlineOrders.count, 1);
    assert.equal(summary.onlineMetrics.taxCollected, 70);
    assert.equal(summary.onlineMetrics.netProductSales, 500);
    assert.equal(summary.onlineMetrics.grossProfit, 300);
  });

  await h.runCheck('DOM-03: Algebraic negative stock (-0.300 kg) nets cleanly on supply receipt with WAC & ledger parity', async () => {
    const db = makeBaseDb();
    const pistachio = db.products.find((p) => p.id === 'prod-pistachio');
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
    assert.equal(pistachio.inStock, false);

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
    assert.equal(pistachio.costPerKg, 420);
    assert.equal(pistachio.inStock, true);
    const parity = inventoryLedger.verifyInventoryLedgerParity(db);
    assert.equal(parity.ok, true);
  });

  await h.runCheck('DOM-04: Double-entry GL rejects unbalanced entries & balances Trial Balance + Balance Sheet', async () => {
    const db = makeBaseDb();
    const now = new Date().toISOString();
    assert.throws(() => {
      journalEngine.postJournalEntry(db, {
        referenceType: 'manual_voucher',
        referenceId: 'BAD-JE',
        description: 'Unbalanced test',
        lines: [{ accountCode: '1110', debit: 500 }, { accountCode: '2110', credit: 400 }],
        postedBy: 'admin',
      });
    }, /غير متوازن/);

    journalEngine.postJournalEntry(db, {
      referenceType: 'manual_voucher',
      referenceId: 'OPEN-CAP',
      description: 'رأس مال افتتاحي',
      lines: [{ accountCode: '1120', debit: 10000 }, { accountCode: '3110', credit: 10000 }],
      postedBy: 'super_admin',
      createdAt: now,
    });
    journalEngine.postSupplyApprovalJournal(
      db,
      { id: 'sup-1', invoiceNumber: 'SUP-001', supplierName: 'مورد', totalAmount: 4200, status: 'approved', items: [], createdAt: now, reviewedAt: now },
      'admin'
    );
    journalEngine.postSupplierPaymentJournal(db, 'SUP-001', 'مورد', 2000, 'main_safe', 'admin', now);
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
      paymentSplits: [{ method: 'cod', amount: 400 }, { method: 'instapay', amount: 300 }],
      status: 'delivered',
      createdAt: now,
    };
    journalEngine.postSaleOrderJournal(db, saleOrder, 'cashier');
    journalEngine.postSaleReturnJournal(
      db,
      saleOrder,
      { id: 'ret-1', returnNumber: 'RET-1', orderId: saleOrder.id, orderNumber: saleOrder.orderNumber, items: [], totalRefundAmount: 114, taxRefundAmount: 14, refundMethod: 'cash_drawer', reason: 'مرتجع', processedBy: 'cashier', createdAt: now },
      40,
      20,
      'cashier'
    );
    journalEngine.postPosExpenseJournal(db, { id: 'exp-1', title: 'مناديل', category: 'packaging', amount: 50, recordedBy: 'cashier', createdAt: now }, true, 'cashier');
    journalEngine.postShiftCloseJournal(db, { id: 'sh-1', shiftNumber: 'SH-1', closedAt: now }, 226, -10, 'cashier');
    journalEngine.postInventoryAdjustmentJournal(
      db,
      { id: 'adj-1', adjustmentNumber: 'ADJ-1', productId: 'prod-pistachio', productName: 'فستق', previousStockKg: 10, newStockKg: 9.75, differenceKg: -0.25, unitCostPerKg: 400, totalCostImpact: -100, reason: 'roasting_shrinkage', reasonLabel: 'هالك تحميص', adjustedBy: 'admin', adjustedByRole: 'admin', createdAt: now },
      'admin'
    );

    const statements = journalEngine.buildAccountingStatements(db.journalEntries, { preset: 'all' });
    assert.equal(statements.trialBalance.entriesCount, 8);
    assert.equal(statements.trialBalance.isBalanced, true);
    assert.equal(statements.balanceSheet.isBalanced, true);
  });

  await h.runCheck('DOM-05: Offline sync deduplicates replays by clientIdempotencyKey & audits price discrepancies', async () => {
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
      total: 350,
      discountAmount: 0,
      items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', weightLabel: '500 جم', customWeightGrams: 500, roastOption: 'مملح', unitPrice: 350, quantity: 1 }],
      createdAt: new Date().toISOString(),
    };

    const first = offlineSync.processOfflineInvoiceSyncBatch({
      db,
      incomingInvoices: [offlineInvoice],
      actorUsername: 'cashier',
      actorDisplayName: 'كاشير',
      actorRole: 'cashier',
      clientIp: '127.0.0.1',
    });
    assert.equal(first.syncedOrders.length, 1);
    assert.equal(first.priceDiscrepanciesLogged, 1);
    assert.equal(pistachio.stockKg, 9.5);
    assert.ok(pgTargeted.lookupIdempotencyKey(db, 'idem-uuid-abc-12345'));

    const replay = offlineSync.processOfflineInvoiceSyncBatch({
      db,
      incomingInvoices: [{ ...offlineInvoice, id: 'off-1-retry', orderNumber: 'POS-OFF-777-DUP' }],
      actorUsername: 'cashier',
      actorDisplayName: 'كاشير',
      actorRole: 'cashier',
      clientIp: '127.0.0.1',
    });
    assert.equal(replay.duplicateCount, 1);
    assert.equal(db.orders.length, 1);
    assert.equal(pistachio.stockKg, 9.5);
  });

  await h.runCheck('DOM-06: FEFO lot consumption detects 12-day stale batch and clears stale flag on depletion', async () => {
    const db = makeBaseDb();
    const pistachio = db.products.find((p) => p.id === 'prod-pistachio');
    const nowMs = Date.now();
    batchFefo.createInventoryBatch(db, { product: pistachio, sourceType: 'supply', sourceReferenceId: 'SUP-OLD', qty: 3.0, unitCost: 390, receivedAt: new Date(nowMs - 12 * 86400000).toISOString() });
    batchFefo.createInventoryBatch(db, { product: pistachio, sourceType: 'supply', sourceReferenceId: 'SUP-FRESH', qty: 10.0, unitCost: 420, receivedAt: new Date(nowMs).toISOString() });

    const before = batchFefo.evaluateProductBatchFreshness(db, pistachio, nowMs, 10);
    assert.equal(before.isStaleOver10Days, true);
    assert.equal(before.staleRemainingQty, 3);

    batchFefo.consumeBatchesFefo(db, pistachio.id, 3.0, 'wh-pos');
    const after = batchFefo.evaluateProductBatchFreshness(db, pistachio, nowMs, 10);
    assert.equal(after.isStaleOver10Days, false);
    assert.equal(after.activeBatchesCount, 1);
  });

  await h.runCheck('DOM-07: BOM-first packaging custody resolves explicit key, BOM recipe & strict none override', async () => {
    const db = makeBaseDb();
    const explicitDrink = db.products.find((p) => p.id === 'prod-turkish-drink');
    const bomDrink = db.products.find((p) => p.id === 'prod-iced-bom');
    const noCupProd = db.products.find((p) => p.id === 'prod-no-cup');
    assert.equal(packagingCustody.classifyCartItemPackaging({ productId: explicitDrink.id, productName: explicitDrink.name, quantity: 2 }, explicitDrink, db.bomRecipes, db.products), 'turkish_cup');
    assert.equal(packagingCustody.classifyCartItemPackaging({ productId: bomDrink.id, productName: bomDrink.name, quantity: 1 }, bomDrink, db.bomRecipes, db.products), 'espresso_cold_cup');
    assert.equal(packagingCustody.classifyCartItemPackaging({ productId: noCupProd.id, productName: 'كوب قهوة تركي معبأ', quantity: 1 }, noCupProd, db.bomRecipes, db.products), null);
  });

  await h.runCheck('DOM-08: ETA e-Receipt v1.2 canonical SHA-256 UUID chaining & official portal QR URL', async () => {
    const db = makeBaseDb();
    const order1 = { id: 'eta-1', orderNumber: 'POS-2026-000101', customerName: 'عميل', customerPhone: '01012345678', items: [{ productId: 'prod-pistachio', productName: 'فستق', customWeightGrams: 500, unitPrice: 450, quantity: 1 }], subtotal: 450, shippingCost: 0, discountAmount: 0, taxAmount: 55.26, total: 450, paymentMethod: 'cod', status: 'delivered', createdAt: '2026-05-10T10:30:00.000Z' };
    const signed1 = etaEreceipt.buildSignedEtaReceiptV12(order1, db.settings, '');
    assert.match(signed1.uuid, /^[a-f0-9]{64}$/);
    order1.etaReceiptUuid = signed1.uuid;
    order1.etaCanonicalHash = signed1.uuid;
    assert.equal(taxLib.buildTaxReceiptQrValue(order1, db.settings), signed1.shareQrUrl);
    const signed2 = etaEreceipt.buildSignedEtaReceiptV12({ ...order1, id: 'eta-2', orderNumber: 'POS-2026-000102' }, db.settings, signed1.uuid);
    assert.equal(signed2.document.header.previousUUID, signed1.uuid);
  });

  await h.runCheck('DOM-09: Legacy alias normalizer & Desktop Crash-Safe Offline Outbox strips sensitive tables', async () => {
    const db = makeBaseDb();
    db.vipMembers.push({ id: 'vip-1', phone: '01012345678', name: 'أحمد', walletBalanceEgp: 75, ordersCount: 2, totalSpent: 500, tier: 'gold', createdAt: new Date().toISOString() });
    legacyAliases.normalizeCanonicalAliasesAcrossDb(db);
    assert.equal(db.vipMembers[0].pointsBalance, 75);
    assert.equal(db.vipMembers[0].customerName, 'أحمد');

    const outboxDir = path.join(h.tmpBuildDir, 'desktop-wal-outbox');
    const store1 = new LocalOfflinePosStore(outboxDir);
    store1.enqueueInvoice({ id: 'off-wal-1', orderNumber: 'POS-WAL-001', clientIdempotencyKey: 'idem-wal-001', total: 250 });
    store1.saveSnapshot({
      products: db.products,
      categories: [],
      orders: [{ id: 'forbidden-order' }],
      staffAccounts: [{ id: 'forbidden-staff', passwordHash: 'secret' }],
      journalEntries: [{ id: 'forbidden-je' }],
      vipMembers: [{ phone: '01000000000', pointsBalance: 50, pinHash: 'scrypt$secret' }],
      settings: { storeName: 'محمصة حفصة', adminPassword: 'plain', managerPin: '9999' },
    });
    store1.close();

    const store2 = new LocalOfflinePosStore(outboxDir);
    assert.equal(store2.listInvoices().length, 1);
    const snap = store2.loadSnapshot();
    assert.equal(snap.readOnlySnapshot, true);
    assert.equal(snap.orders, undefined);
    assert.equal(snap.staffAccounts, undefined);
    assert.equal(snap.journalEntries, undefined);
    assert.equal(snap.vipMembers[0].pinHash, undefined);
    assert.equal(snap.settings.managerPin, undefined);
    store2.close();
  });

  await h.runCheck('DOM-10: Schema DDL parity, <=500-line infra/queries, Cloud No-Silent-Fallback & 3,500+ rows reporting', async () => {
    const schemaSql = fs.readFileSync(path.join(h.ROOT_DIR, 'src/infra/db/schema.sql'), 'utf8');
    assert.ok(schemaSql.includes('CREATE TABLE IF NOT EXISTS schema_migrations'));
    for (const tbl of dbSchema.RELATIONAL_TABLES) {
      assert.ok(schemaSql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing DDL for ${tbl}`);
    }
    for (const dirRel of ['src/infra/db', 'src/core/queries']) {
      const absDir = path.join(h.ROOT_DIR, dirRel);
      for (const fname of fs.readdirSync(absDir)) {
        if (!fname.endsWith('.ts')) continue;
        const lines = fs.readFileSync(path.join(absDir, fname), 'utf8').split(/\r?\n/).length;
        assert.ok(lines <= 500, `${dirRel}/${fname} exceeds 500 lines (${lines})`);
      }
    }

    const prevVercel = process.env.VERCEL;
    try {
      process.env.VERCEL = '1';
      let threwUnavailable = false;
      try {
        await dbStore.getDbAsync();
      } catch (err) {
        threwUnavailable = err instanceof dbClient.PostgresUnavailableError || err?.name === 'PostgresUnavailableError';
      }
      assert.equal(threwUnavailable, true);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }

    const db = makeBaseDb();
    db.products[0].stockKg = 0;
    db.products[0].warehouseStocks = { 'wh-pos': 0 };
    for (let i = 0; i < 3500; i++) {
      inventoryLedger.applyStockMovement(db, { product: db.products[0], warehouseId: 'wh-pos', movementType: i % 2 === 0 ? 'supply_in' : 'pos_sale_out', qtyDelta: i % 2 === 0 ? 1 : -0.5, unitCostWac: 400, referenceType: 'system', referenceId: `S-${i}`, actorUsername: 'stress' });
    }
    assert.equal(inventoryLedger.verifyInventoryLedgerParity(db).ok, true);
    assert.equal(db.products[0].stockKg, 875);
    const agg = accQueries.buildStatementsFromAccountTotals([{ accountCode: '1120', debit: 350000, credit: 0 }, { accountCode: '4110', debit: 0, credit: 350000 }], 3500);
    assert.equal(agg.trialBalance.entriesCount, 3500);
    assert.equal(agg.balanceSheet.isBalanced, true);
  });

  await h.runCheck('DOM-11: Egyptian phone normalization (Eastern Arabic / +20) & weighted product review rating math', async () => {
    const east = validation.validateEgyptianPhone('٠١٠-١٢٣٤-٥٦٧٨');
    assert.equal(east.isValid, true);
    assert.equal(east.normalized, '01012345678');
    const intl = validation.validateEgyptianPhone('+201107677672');
    assert.equal(intl.isValid, true);
    assert.equal(intl.normalized, '01107677672');
    assert.equal(validation.validateEgyptianPhone('01912345678').isValid, false);

    assert.deepEqual(reviewsLib.recalculateProductRating(5, 0, 4), { newRating: 4, newCount: 1 });
    assert.deepEqual(reviewsLib.recalculateProductRating(4.5, 2, 3), { newRating: 4, newCount: 3 });
    assert.throws(() => reviewsLib.recalculateProductRating(5, 1, 6));
  });

  await h.runCheck('DOM-12: Order prep notification formatter (zero-truncation, boxes, coffee blends, WhatsApp/Telegram routing & secret redaction)', async () => {
    const formatter = h.loadSrc('core/domain/order-notification-formatter.ts');
    const waNotify = h.loadSrc('lib/whatsapp-notify.ts');
    const authLib = h.loadSrc('lib/auth.ts');

    const manyItems = Array.from({ length: 12 }, (_, idx) => ({
      cartItemId: `ci-${idx + 1}`,
      productId: `p-${idx + 1}`,
      productName: `صنف تحميص رقم ${idx + 1}`,
      productImage: '',
      weightId: 'w-250',
      weightLabel: 'ربع كيلو 250 جم',
      roastOption: 'محمص مملح',
      unitPrice: 100,
      quantity: 1,
      ...(idx === 0
        ? {
            isPartitionedBox: true,
            partitionedSlots: [
              { slotNumber: 1, productId: 's1', productName: 'كاجو جامبو', productImage: '', roastOption: 'مملح', slotGrams: 125 },
              { slotNumber: 2, productId: 's2', productName: 'لوز أمريكي', productImage: '', roastOption: 'بدون ملح', slotGrams: 125 },
            ],
            workerNotes: 'تقسيم على كيسين',
          }
        : {}),
      ...(idx === 1
        ? {
            isCoffeeBlend: true,
            coffeeBlendSpec: {
              roastLevel: 'وسط',
              spicing: 'محوج مخصوص',
              grindType: 'تركي ناعم',
              weightGrams: 250,
              baristaLabel: 'برازيلي 70% + حبشي 30% • وسط محوج مخصوص • تركي ناعم',
            },
          }
        : {}),
    }));

    const sampleOrder = {
      id: 'ord-notify-1',
      orderNumber: 'HFS-9988',
      customerName: 'أحمد محمد',
      customerPhone: '01012345678',
      customerAltPhone: '01198765432',
      governorate: 'المنيا',
      villageName: 'بني مزار - القيس',
      deliveryMethod: 'villages_scheduled',
      deliveryBatchSlot: 'دورة الساعة 8:00 مساءً',
      fulfillmentHub: 'bani_mazar',
      addressArea: 'القيس — بني مزار',
      addressStreet: 'شارع الجمهورية',
      addressDetails: 'عمارة ١٢ الدور الثالث بجوار المسجد',
      address: 'المنطقة: القيس — بني مزار — الشارع: شارع الجمهورية — عمارة ١٢ الدور الثالث بجوار المسجد',
      notes: 'الاتصال قبل الوصول بربع ساعة',
      items: manyItems,
      subtotal: 1200,
      shippingCost: 25,
      discountAmount: 50,
      couponCode: 'VIP50',
      total: 1175,
      paymentMethod: 'instapay',
      paymentReference: 'ahmed@instapay',
      paymentReceiptImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      status: 'pending',
      createdAt: '2026-12-21T17:00:00.000Z',
    };

    const waText = formatter.formatOrderPrepText(sampleOrder, { storeName: 'محمصة حفصة', currencySymbol: 'ج.م' });
    const tgHtml = formatter.formatOrderPrepTelegramHtml(sampleOrder, { storeName: 'محمصة حفصة', currencySymbol: 'ج.م' });

    for (const out of [waText, tgHtml]) {
      assert.ok(out.includes('HFS-9988'), 'Missing order number');
      assert.ok(out.includes('أحمد محمد'), 'Missing customer name');
      assert.ok(out.includes('01198765432'), 'Missing alt phone');
      assert.ok(out.includes('دورة الساعة 8:00 مساءً'), 'Missing deliveryBatchSlot');
      assert.ok(out.includes('القيس — بني مزار') && out.includes('شارع الجمهورية') && out.includes('عمارة ١٢'), 'Missing structured address fields');
      assert.ok(out.includes('ahmed@instapay'), 'Missing paymentReference');
      assert.ok(out.includes('كاجو جامبو') && out.includes('لوز أمريكي'), 'Missing partitioned box slots');
      assert.ok(out.includes('برازيلي 70% + حبشي 30%'), 'Missing coffee blend spec');
      assert.ok(out.includes('تقسيم على كيسين'), 'Missing workerNotes');
      assert.ok(out.includes('صنف تحميص رقم 12'), 'Items were truncated before item 12!');
    }
    assert.ok(tgHtml.includes('https://wa.me/201012345678'), 'Telegram HTML must include clickable customer WhatsApp link');
    assert.equal(waText.includes('?tab=orders'), false, 'WhatsApp prep text must not expose raw admin URL query clutter');
    assert.ok(waText.startsWith('\u200F'), 'WhatsApp prep text must lock lines to RTL with RLM');

    assert.deepEqual(
      formatter.parseRecipientList('12345, -100999\n12345؛ -100888', '-100999'),
      ['12345', '-100999', '-100888']
    );
    assert.ok(formatter.splitMessageIntoChunks('a\nb\nc\nd', 3).length >= 2);

    assert.deepEqual(waNotify.normalizeWhatsAppRecipient('01107677672'), {
      isGroup: false,
      jid: '201107677672@c.us',
      digits: '201107677672',
    });
    assert.deepEqual(waNotify.normalizeWhatsAppRecipient('120363012345678901@g.us'), {
      isGroup: true,
      jid: '120363012345678901@g.us',
      digits: '120363012345678901@g.us',
    });

    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      assert.equal(waNotify.isSafeOutboundGatewayUrl('http://169.254.169.254/latest').valid, false);
      assert.equal(waNotify.isSafeOutboundGatewayUrl('https://127.0.0.1:8080/hook').valid, false);
      assert.equal(waNotify.isSafeOutboundGatewayUrl('https://hook.eu1.make.com/abc123').valid, true);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }

    const stripped = authLib.stripAllPasswords({
      storeName: 'محمصة حفصة',
      telegramBotToken: '123:secret',
      telegramChatId: '111',
      telegramPrepGroupChatId: '-100222',
      whatsappApiKey: 'wa-secret-token',
      whatsappInstanceId: 'inst-99',
      whatsappApiBaseUrl: 'https://evo.example.com',
      whatsappNotifyRecipients: '201107677672',
      whatsappPrepGroupId: '120363@g.us',
    });
    assert.equal(stripped.telegramBotToken, undefined);
    assert.equal(stripped.telegramPrepGroupChatId, undefined);
    assert.equal(stripped.whatsappApiKey, undefined);
    assert.equal(stripped.whatsappInstanceId, undefined);
    assert.equal(stripped.whatsappApiBaseUrl, undefined);
    assert.equal(stripped.whatsappNotifyRecipients, undefined);
    assert.equal(stripped.whatsappPrepGroupId, undefined);

    const mockDbForRoleStrip = makeBaseDb();
    mockDbForRoleStrip.settings = {
      ...mockDbForRoleStrip.settings,
      telegramBotToken: '123:secret',
      telegramChatId: '111',
      telegramPrepGroupChatId: '-100222',
      whatsappApiKey: 'wa-secret-token',
      whatsappInstanceId: 'inst-99',
      whatsappApiBaseUrl: 'https://evo.example.com',
      whatsappNotifyRecipients: '201107677672',
      whatsappPrepGroupId: '120363@g.us',
    };
    for (const r of ['super_admin', 'admin', 'cashier', 'accountant', 'supplier', 'delivery_rider']) {
      const proj = authLib.sanitizeStoreDataForRole(mockDbForRoleStrip, r);
      assert.equal(proj.settings.telegramBotToken, undefined, `${r} must never receive telegramBotToken`);
      assert.equal(proj.settings.telegramChatId, undefined, `${r} must never receive telegramChatId`);
      assert.equal(proj.settings.whatsappApiKey, undefined, `${r} must never receive whatsappApiKey`);
      assert.equal(proj.settings.whatsappInstanceId, undefined, `${r} must never receive whatsappInstanceId`);
      assert.equal(proj.settings.whatsappPrepGroupId, undefined, `${r} must never receive whatsappPrepGroupId`);
    }
  });
} finally {
  h.finish();
}
