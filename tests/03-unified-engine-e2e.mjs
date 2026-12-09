/**
 * Official Suite 03 — Unified 6-Command Financial/Inventory Engine E2E & Architecture Governance
 * (`tests/03-unified-engine-e2e.mjs`)
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTestHarness, makeBaseDb } from './lib/harness.mjs';

const h = createTestHarness('Suite 03: Unified 6-Command Engine E2E & Governance');

try {
  const inventoryLedger = h.loadSrc('lib/inventory-ledger.ts');
  const journalEngine = h.loadSrc('lib/journal-engine.ts');
  const financials = h.loadSrc('lib/financials.ts');
  const accountingMetrics = h.loadSrc('features/accounting/accounting.metrics.ts');
  const accQueries = h.loadSrc('core/queries/accounting.queries.ts');
  const invQueries = h.loadSrc('core/queries/inventory.queries.ts');
  const shiftHelpers = h.loadSrc('services/pos/shift-helpers.service.ts');
  const dbStore = h.loadSrc('infra/db/store.ts');
  const commands = h.loadSrc('core/commands/index.ts');

  const adminActor = {
    role: 'super_admin',
    username: 'owner_test',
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

  function seedZeroStockCycleDb() {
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
    const passwordHash = h.loadSrc('lib/password-hash.ts');
    baseDb.staffAccounts = [
      {
        id: 'staff-admin',
        username: 'owner_test',
        displayName: 'مدير النظام',
        role: 'super_admin',
        passwordHash: passwordHash.hashPasswordScrypt('Owner#E2E2026!'),
        active: true,
        isPrimary: true,
        createdAt: new Date().toISOString(),
      },
    ];
    baseDb.settings.posWorkMode = 'shift';
    baseDb.settings.enableCreditSales = true;
    baseDb.settings.posRegisters = [{ id: 'reg-1', name: 'كاشير الفرع ١', active: true }];
    baseDb.settings.shippingRates = [{ governorate: 'المنيا', fee: 35, active: true }];
    dbStore.saveDb(baseDb);
    return baseDb;
  }

  await h.runCheck('ENG-01: Zero direct mutations in src/app/api/**, thin controllers (<150 lines) & command modules (<=500 lines)', async () => {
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

    for (const absFile of walkTsFiles(path.join(h.ROOT_DIR, 'src/app/api'))) {
      const content = fs.readFileSync(absFile, 'utf8');
      const rel = path.relative(h.ROOT_DIR, absFile).replace(/\\/g, '/');
      assert.equal(forbiddenMutationRegex.test(content), false, `Forbidden direct mutation inside ${rel}`);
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
      const lines = fs.readFileSync(path.join(h.ROOT_DIR, relRoute), 'utf8').split(/\r?\n/).length;
      assert.ok(lines < 150, `Thin controller violation: ${relRoute} has ${lines} lines`);
    }

    for (const absFile of walkTsFiles(path.join(h.ROOT_DIR, 'src/core/commands'))) {
      const lines = fs.readFileSync(absFile, 'utf8').split(/\r?\n/).length;
      const rel = path.relative(h.ROOT_DIR, absFile).replace(/\\/g, '/');
      assert.ok(lines <= 500, `Command file ceiling violation: ${rel} has ${lines} lines`);
    }
  });

  const onlineBodyTemplate = {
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

  await h.runCheck('ENG-02: Full-day 6-command multi-channel cycle yields 0.000 kg parity & 100% balanced Trial Balance / Balance Sheet', async () => {
    seedZeroStockCycleDb();

    // 1. Opening Capital + Open Shift
    assert.equal(
      (await commands.executeTreasury({
        mode: 'accounting_journal',
        actor: adminActor,
        body: { description: 'رأس مال افتتاحي', lines: [{ accountCode: '1120', debit: 20000, credit: 0 }, { accountCode: '3110', debit: 0, credit: 20000 }] },
      })).status,
      201
    );
    const openRes = await commands.executeShift({
      mode: 'open_shift',
      actor: adminActor,
      body: { registerId: 'reg-1', openingCash: 1000, cupsOpeningCount: 50, employeePassword: 'Owner#E2E2026!' },
    });
    assert.equal(openRes.status, 200);
    const shiftId = openRes.payload.activeShift.id;

    // 2. Supply Create -> Approve -> Partial Supplier Payment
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
    assert.equal((await commands.executeSupply({ mode: 'patch_supply', actor: adminActor, body: { invoiceId: supId, status: 'approved' } })).status, 200);
    assert.equal((await commands.executeSupply({ mode: 'patch_supply', actor: adminActor, body: { invoiceId: supId, action: 'record_payment', amount: 3000, accountId: 'main_safe' } })).status, 200);

    // 3. All 4 Sale Channels (POS split + replay, Online COD + replay, 1-click Upsell + BOM cup, Offline sync + replay)
    const posBody = {
      clientOrderId: 'e2e-pos-idem-001',
      registerId: 'reg-1',
      shiftId,
      customerName: 'عميل آجل معتمد',
      customerPhone: '01099887766',
      paymentMethod: 'split',
      paymentSplits: [{ method: 'cod', amount: 400 }, { method: 'credit', amount: 500 }],
      cashTendered: 400,
      items: [{ productId: 'prod-pistachio', productName: 'فستق أمريكي جامبو', weightId: 'w-500', weightLabel: '500 جم', customWeightGrams: 500, roastOption: 'محمص مملح', unitPrice: 450, quantity: 2 }],
    };
    const posRes1 = await commands.executeSale({ channel: 'pos_checkout', actor: adminActor, body: posBody });
    assert.equal(posRes1.status, 201);
    const posOrder = posRes1.payload.order;
    assert.equal((await commands.executeSale({ channel: 'pos_checkout', actor: adminActor, body: posBody })).payload.deduplicated, true);

    const onlineRes = await commands.executeSale({
      channel: 'online_checkout',
      body: { ...onlineBodyTemplate, clientOrderId: 'e2e-online-idem-001' },
      clientIp: '127.0.0.1',
    });
    assert.equal(onlineRes.status, 201);
    assert.ok(onlineRes.payload.upsellToken);
    const onlineOrder = onlineRes.payload.order;
    assert.equal(
      (await commands.executeSale({ channel: 'online_checkout', body: { ...onlineBodyTemplate, clientOrderId: 'e2e-online-idem-001' }, clientIp: '127.0.0.1' })).payload.deduplicated,
      true
    );

    const cupBefore = dbStore.getDb().products.find((p) => p.id === 'prod-cup-raw').stockKg;
    const upsellRes = await commands.executeSale({
      channel: 'upsell_addition',
      body: { orderNumber: onlineOrder.orderNumber, productId: 'prod-iced-bom', weightId: 'u-1', upsellToken: onlineRes.payload.upsellToken },
      clientIp: '127.0.0.1',
    });
    assert.equal(upsellRes.status, 200);
    assert.equal(dbStore.getDb().products.find((p) => p.id === 'prod-cup-raw').stockKg, cupBefore - 1);

    const offlineInv = {
      id: 'off-e2e-1',
      orderNumber: 'POS-OFF-E2E-1',
      clientIdempotencyKey: 'e2e-offline-idem-001',
      customerName: 'عميل أوفلاين',
      customerPhone: '01022334455',
      paymentMethod: 'cod',
      total: 450,
      discountAmount: 0,
      items: [{ productId: 'prod-pistachio', productName: 'فستق أمريكي جامبو', weightId: 'w-500', weightLabel: '500 جم', customWeightGrams: 500, roastOption: 'محمص مملح', unitPrice: 450, quantity: 1 }],
      createdAt: new Date().toISOString(),
    };
    assert.equal((await commands.executeSale({ channel: 'offline_sync', actor: adminActor, body: { registerId: 'reg-1', shiftId, invoices: [offlineInv] } })).payload.syncedCount, 1);
    assert.equal((await commands.executeSale({ channel: 'offline_sync', actor: adminActor, body: { registerId: 'reg-1', shiftId, invoices: [offlineInv] } })).payload.duplicateCount, 1);

    // 4. Rider Delivery + COD Settle + Petty Expense + FIFO Credit Collect + VIP Manual Credit
    assert.equal((await commands.executeTreasury({ mode: 'rider_order_update', actor: riderActor, body: { orderId: onlineOrder.id, status: 'delivered', cashCollected: upsellRes.payload.order.total, riderPaymentMethod: 'cod' } })).status, 200);
    assert.equal((await commands.executeTreasury({ mode: 'settle_rider_cod', actor: adminActor, body: { orderId: onlineOrder.id, registerId: 'reg-1', shiftId } })).status, 200);
    assert.equal((await commands.executeTreasury({ mode: 'pos_expense', actor: adminActor, subAction: 'add_expense', body: { registerId: 'reg-1', shiftId, title: 'أكياس تغليف', category: 'packaging', amount: 45 } })).status, 200);
    assert.equal((await commands.executeTreasury({ mode: 'customer_credit_collect', actor: adminActor, sourceChannel: 'pos_counter', body: { registerId: 'reg-1', shiftId, phone: '01099887766', amount: 500, paymentMethod: 'cod' } })).status, 200);
    assert.equal((await commands.executeTreasury({ mode: 'vip_wallet_op', actor: adminActor, clientIp: '127.0.0.1', body: { action: 'cashier_sync', syncMode: 'manual_add', phone: '01099887766', amount: 50 } })).status, 200);

    // 5. Roasting Batch + Stocktake Adjustment + Store Raw Overwrite Guards + New Catalog Opening Stock
    assert.equal((await commands.executeStockOps({ mode: 'roasting_batch', actor: adminActor, body: { rawProductId: 'prod-raw-coffee', roastedProductId: 'prod-roasted-coffee', rawInputKg: 10, roastedOutputKg: 8.2, extraRoastingCostEgp: 120, roastLevel: 'وسط' } })).status, 201);
    assert.equal(
      (await commands.executeStockOps({
        mode: 'single_adjustment',
        actor: adminActor,
        body: { productId: 'prod-pistachio', newStockKg: Math.round((dbStore.getDb().products.find((p) => p.id === 'prod-pistachio').stockKg - 0.1) * 1000) / 1000, reason: 'damaged_spoilage', notes: 'تالف فرز' },
      })).status,
      201
    );
    await assert.rejects(() => commands.executeStockOps({ mode: 'store_config_update', actor: adminActor, body: { orders: [] } }), (e) => e?.status === 403);
    await assert.rejects(() => commands.executeStockOps({ mode: 'store_config_update', actor: adminActor, body: { vipMembers: [] } }), (e) => e?.status === 403);
    assert.equal(
      (await commands.executeStockOps({
        mode: 'store_config_update',
        actor: adminActor,
        body: {
          products: [
            ...dbStore.getDb().products,
            { id: 'prod-new-almond', name: 'لوز أمريكي محمص', slug: 'new-almond', categoryId: 'cat-nuts', description: '', image: '/images/products/royal-mix.jpg', pricePerKg: 700, costPerKg: 350, stockKg: 5, inStock: true, roastOptions: ['محمص'], weights: [{ id: 'w-alm-500', label: '500 جم', weightGrams: 500, price: 350 }] },
          ],
        },
      })).status,
      200
    );

    // 6. Partial POS Return + Online Cancel + Blind Shift Close
    assert.equal((await commands.executeReturn({ mode: 'pos_return', actor: adminActor, body: { orderId: posOrder.id, registerId: 'reg-1', shiftId, refundMethod: 'cash_drawer', reason: 'استبدال', items: [{ productId: 'prod-pistachio', returnQty: 1, restock: true }] } })).status, 201);
    const cancelOrd = await commands.executeSale({ channel: 'online_checkout', body: { ...onlineBodyTemplate, clientOrderId: 'e2e-online-cancel-001' }, clientIp: '127.0.0.1' });
    assert.equal((await commands.executeReturn({ mode: 'order_status_transition', actor: adminActor, sourceChannel: 'admin_orders', body: { orderId: cancelOrd.payload.order.id, status: 'cancelled' } })).status, 200);

    const openShift = dbStore.getDb().posShifts.find((s) => s.id === shiftId);
    const expectedCash = shiftHelpers.computeExpectedDrawerCash(openShift);
    assert.equal((await commands.executeShift({ mode: 'close_shift', actor: adminActor, body: { registerId: 'reg-1', shiftId, actualCash: Math.max(0, Math.round((expectedCash - 5) * 100) / 100), floatCarriedForward: 500, cupsActualRemaining: 49 } })).status, 200);

    // Sacred Post-Day Verification
    const finalDb = dbStore.getDb();
    const parity = inventoryLedger.verifyInventoryLedgerParity(finalDb);
    assert.equal(parity.ok, true, `Ledger parity drift: ${JSON.stringify(parity.mismatches)}`);
    assert.ok(parity.checkedProducts >= 5);
    const statements = journalEngine.buildAccountingStatements(finalDb.journalEntries, { preset: 'all' });
    assert.ok(statements.trialBalance.entriesCount >= 12);
    assert.equal(statements.trialBalance.isBalanced, true);
    assert.equal(statements.balanceSheet.isBalanced, true);
  });

  await h.runCheck('ENG-03: Accounting Period Lock (423) blocks all 5 previously vulnerable gaps', async () => {
    const lockableOnline = await commands.executeSale({
      channel: 'online_checkout',
      body: { ...onlineBodyTemplate, clientOrderId: 'e2e-online-lockcheck-001' },
      clientIp: '127.0.0.1',
    });
    assert.equal(lockableOnline.status, 201);

    const db = dbStore.getDb();
    db.settings.accountingLockDate = '2099-12-31';
    dbStore.saveDb(db);

    await assert.rejects(() => commands.executeSale({ channel: 'upsell_addition', body: { orderNumber: lockableOnline.payload.order.orderNumber, productId: 'prod-iced-bom', weightId: 'u-1', upsellToken: lockableOnline.payload.upsellToken }, clientIp: '127.0.0.1' }), (e) => e?.status === 423);
    await assert.rejects(() => commands.executeStockOps({ mode: 'roasting_batch', actor: adminActor, body: { rawProductId: 'prod-raw-coffee', roastedProductId: 'prod-roasted-coffee', rawInputKg: 1, roastedOutputKg: 0.85 } }), (e) => e?.status === 423);
    await assert.rejects(() => commands.executeTreasury({ mode: 'rider_order_update', actor: riderActor, body: { orderId: lockableOnline.payload.order.id, status: 'delivered', cashCollected: lockableOnline.payload.order.total, riderPaymentMethod: 'cod' } }), (e) => e?.status === 423);
    await assert.rejects(() => commands.executeTreasury({ mode: 'vip_wallet_op', actor: adminActor, clientIp: '127.0.0.1', body: { action: 'cashier_sync', syncMode: 'manual_add', phone: '01099887766', amount: 25 } }), (e) => e?.status === 423);
    const editedProds = dbStore.getDb().products.map((p) => (p.id === 'prod-pistachio' ? { ...p, stockKg: (p.stockKg || 0) + 1 } : p));
    await assert.rejects(() => commands.executeStockOps({ mode: 'store_config_update', actor: adminActor, body: { products: editedProds } }), (e) => e?.status === 423);

    // Unlock for subsequent checks
    const unlocked = dbStore.getDb();
    delete unlocked.settings.accountingLockDate;
    dbStore.saveDb(unlocked);
  });

  await h.runCheck('ENG-04: 18% minimum profit-margin floor on Flash Promotions blocks unsafe discounts with suggestedSafePrice', async () => {
    // prod-pistachio costPerKg = 400 -> 500g raw cost = 200 EGP -> 18% safe price = ceil(200 / 0.82) = 244 EGP
    await assert.rejects(
      () =>
        commands.executeStockOps({
          mode: 'store_config_update',
          actor: adminActor,
          body: {
            promotions: [
              { id: 'promo-bad', title: 'عرض خاسر', active: true, promoPrice: 220, items: [{ productId: 'prod-pistachio', weightGrams: 500, quantity: 1 }] },
            ],
          },
        }),
      (err) => err?.status === 400 && err?.payload?.suggestedSafePrice === 244
    );

    const safeRes = await commands.executeStockOps({
      mode: 'store_config_update',
      actor: adminActor,
      body: {
        promotions: [
          { id: 'promo-ok', title: 'عرض آمن', active: true, promoPrice: 260, items: [{ productId: 'prod-pistachio', weightGrams: 500, quantity: 1 }] },
        ],
      },
    });
    assert.equal(safeRes.status, 200);
  });

  await h.runCheck('ENG-05: Treasury voucher PATCH reverses prior GL and re-posts balanced GL on amount edit', async () => {
    const postRes = await commands.executeTreasury({
      mode: 'treasury_post',
      actor: adminActor,
      body: { accountId: 'main_safe', direction: 'out', category: 'general_expense', amount: 150, title: 'فاتورة كهرباء المحمصة' },
    });
    assert.equal(postRes.status, 200);
    const txId = postRes.payload.transaction.id;

    const patchRes = await commands.executeTreasury({
      mode: 'treasury_patch',
      actor: adminActor,
      body: { id: txId, amount: 225, title: 'فاتورة كهرباء المحمصة (معدلة)' },
    });
    assert.equal(patchRes.status, 200);

    const dbAfter = dbStore.getDb();
    const statements = journalEngine.buildAccountingStatements(dbAfter.journalEntries, { preset: 'all' });
    assert.equal(statements.trialBalance.isBalanced, true);
    assert.equal(statements.balanceSheet.isBalanced, true);
  });

  await h.runCheck(
    'ENG-06: Live Reports Integrity across Sales, Returns, Stocktake, Supply, Supply Returns & Manual Stock +/-',
    async () => {
      seedZeroStockCycleDb();

      // Open shift for POS sale & return
      const openRes = await commands.executeShift({
        mode: 'open_shift',
        actor: adminActor,
        body: { registerId: 'reg-1', openingCash: 500, cupsOpeningCount: 20, employeePassword: 'Owner#E2E2026!' },
      });
      assert.equal(openRes.status, 200);
      const shiftId = openRes.payload.activeShift.id;

      // 1. Supply Invoice Create & Auto-Approve (10 kg pistachio @ 400 EGP = 4,000 EGP)
      const supRes = await commands.executeSupply({
        mode: 'create_supply',
        actor: adminActor,
        body: {
          supplierName: 'مورد الاختبار الفوري',
          autoApprove: true,
          items: [{ productId: 'prod-pistachio', quantityKg: 10, costPerKg: 400 }],
        },
      });
      assert.equal(supRes.status, 201);
      const supInvId = supRes.payload.invoice.id;

      const snapAfterSupply = dbStore.getDb();
      const repSupply = financials.calculateFinancialSummary({
        orders: snapAfterSupply.orders,
        products: snapAfterSupply.products,
        posShifts: snapAfterSupply.posShifts,
        posExpenses: snapAfterSupply.posExpenses,
        posReturns: snapAfterSupply.posReturns,
        supplyInvoices: snapAfterSupply.supplyInvoices,
        treasuryTransactions: snapAfterSupply.treasuryTransactions,
        inventoryAdjustments: snapAfterSupply.inventoryAdjustments,
        vipMembers: snapAfterSupply.vipMembers,
      });
      assert.equal(repSupply.supplyFinancials.approvedTotal, 4000);
      assert.equal(repSupply.supplyFinancials.netApprovedTotal, 4000);
      assert.equal(repSupply.supplierPayablesTotal, 4000);
      assert.equal(accountingMetrics.computeInventoryValuation(snapAfterSupply.products).totalStockKg, 10);

      // 2. Supply Return (return 2 kg @ 400 EGP = 800 EGP -> stock becomes 8 kg, net supply 3,200, AP 3,200)
      const supRetRes = await commands.executeSupply({
        mode: 'patch_supply',
        actor: adminActor,
        body: {
          invoiceId: supInvId,
          action: 'create_supply_return',
          items: [{ productId: 'prod-pistachio', returnQty: 2 }],
          reason: 'فرز غير مطابق',
        },
      });
      assert.equal(supRetRes.status, 200);

      const snapAfterSupRet = dbStore.getDb();
      const repSupRet = financials.calculateFinancialSummary({
        orders: snapAfterSupRet.orders,
        products: snapAfterSupRet.products,
        posShifts: snapAfterSupRet.posShifts,
        posExpenses: snapAfterSupRet.posExpenses,
        posReturns: snapAfterSupRet.posReturns,
        supplyInvoices: snapAfterSupRet.supplyInvoices,
        treasuryTransactions: snapAfterSupRet.treasuryTransactions,
        inventoryAdjustments: snapAfterSupRet.inventoryAdjustments,
        vipMembers: snapAfterSupRet.vipMembers,
      });
      assert.equal(repSupRet.supplyFinancials.returnedTotal, 800);
      assert.equal(repSupRet.supplyFinancials.netApprovedTotal, 3200);
      assert.equal(repSupRet.supplierPayablesTotal, 3200);
      assert.equal(accountingMetrics.computeInventoryValuation(snapAfterSupRet.products).totalStockKg, 8);
      const dailyAfterSupRet = accountingMetrics.computeDailyIncomeCards(
        snapAfterSupRet.orders,
        snapAfterSupRet.posExpenses,
        snapAfterSupRet.supplyInvoices,
        snapAfterSupRet.products,
        snapAfterSupRet.treasuryTransactions,
        snapAfterSupRet.inventoryAdjustments
      );
      assert.equal(dailyAfterSupRet[0].supplyApproved, 3200);
      assert.equal(dailyAfterSupRet[0].supplyReturned, 800);

      // 3. POS Sale (2 × 500g = 1 kg @ 450 EGP each = 900 EGP, COGS = 400 EGP, Gross Profit = 500 EGP)
      const saleRes = await commands.executeSale({
        channel: 'pos_checkout',
        actor: adminActor,
        body: {
          clientOrderId: 'eng06-sale-1',
          registerId: 'reg-1',
          shiftId,
          paymentMethod: 'cod',
          cashTendered: 900,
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
        },
      });
      assert.equal(saleRes.status, 201);
      const saleOrderId = saleRes.payload.order.id;

      // 4. POS Partial Return (1 × 500g restock = 450 EGP refund; default 14% inclusive VAT:
      //    Net retained paid = 450 EGP -> Net Revenue excl. VAT = 394.74 EGP, VAT = 55.26 EGP, Net COGS = 200 EGP, Gross Profit = 194.74 EGP, Stock = 7.5 kg)
      const retRes = await commands.executeReturn({
        mode: 'pos_return',
        actor: adminActor,
        body: {
          orderId: saleOrderId,
          registerId: 'reg-1',
          shiftId,
          refundMethod: 'cash',
          reason: 'استرجاع نصف الكمية',
          items: [{ productId: 'prod-pistachio', returnQty: 1, condition: 'restock' }],
        },
      });
      assert.equal(retRes.status, 201);

      const snapAfterRet = dbStore.getDb();
      const repAfterRet = financials.calculateFinancialSummary({
        orders: snapAfterRet.orders,
        products: snapAfterRet.products,
        posShifts: snapAfterRet.posShifts,
        posExpenses: snapAfterRet.posExpenses,
        posReturns: snapAfterRet.posReturns,
        supplyInvoices: snapAfterRet.supplyInvoices,
        treasuryTransactions: snapAfterRet.treasuryTransactions,
        inventoryAdjustments: snapAfterRet.inventoryAdjustments,
        vipMembers: snapAfterRet.vipMembers,
      });
      assert.equal(repAfterRet.totalRevenue, 394.74);
      assert.equal(repAfterRet.taxCollectedTotal, 55.26);
      assert.equal(repAfterRet.posReturnsTotal, 450);
      assert.equal(repAfterRet.grossProfit, 194.74);
      assert.equal(snapAfterRet.products.find((p) => p.id === 'prod-pistachio').stockKg, 7.5);

      const dailyAfterRet = accountingMetrics.computeDailyIncomeCards(
        snapAfterRet.orders,
        snapAfterRet.posExpenses,
        snapAfterRet.supplyInvoices,
        snapAfterRet.products,
        snapAfterRet.treasuryTransactions,
        snapAfterRet.inventoryAdjustments
      );
      assert.equal(dailyAfterRet[0].totalRevenue, 394.74);
      assert.equal(dailyAfterRet[0].netProfit, repAfterRet.netOperatingProfit);

      // 5. Stocktake Adjustment (physical count 7.0 kg -> -0.5 kg shortage = -200 EGP cost impact -> Net Operating Profit = 194.74 - 200 = -5.26)
      const adjRes = await commands.executeStockOps({
        mode: 'single_adjustment',
        actor: adminActor,
        body: {
          productId: 'prod-pistachio',
          newStockKg: 7.0,
          reason: 'physical_count_discrepancy',
          notes: 'جرد دوري فوري',
        },
      });
      assert.equal(adjRes.status, 201);

      const snapAfterAdj = dbStore.getDb();
      const repAfterAdj = financials.calculateFinancialSummary({
        orders: snapAfterAdj.orders,
        products: snapAfterAdj.products,
        posShifts: snapAfterAdj.posShifts,
        posExpenses: snapAfterAdj.posExpenses,
        posReturns: snapAfterAdj.posReturns,
        supplyInvoices: snapAfterAdj.supplyInvoices,
        treasuryTransactions: snapAfterAdj.treasuryTransactions,
        inventoryAdjustments: snapAfterAdj.inventoryAdjustments,
        vipMembers: snapAfterAdj.vipMembers,
      });
      assert.equal(repAfterAdj.inventoryAdjustmentsNetImpact, -200);
      assert.equal(repAfterAdj.operatingExpenses, 200);
      assert.equal(repAfterAdj.netOperatingProfit, -5.26);

      // 6. Manual Product Stock Deduction (-1.0 kg via catalog save -> stock 6.0 kg, -400 EGP impact -> operatingExpenses 600, netProfit -405.26)
      const deductedProds = dbStore
        .getDb()
        .products.map((p) => (p.id === 'prod-pistachio' ? { ...p, stockKg: 6.0 } : p));
      const deductRes = await commands.executeStockOps({
        mode: 'store_config_update',
        actor: adminActor,
        body: { products: deductedProds },
      });
      assert.equal(deductRes.status, 200);
      const snapAfterDeduct = dbStore.getDb();
      assert.equal(snapAfterDeduct.products.find((p) => p.id === 'prod-pistachio').stockKg, 6.0);
      assert.ok(
        snapAfterDeduct.auditLogs.some(
          (l) => l.action === 'inventory_adjustment' && l.summary.includes('خصم مخزون يدوياً')
        )
      );

      // 7. Manual Product Stock Increase (+1.0 kg back to 7.0 kg -> offsets the -400 deduction cleanly back to netProfit = -5.26!)
      const increasedProds = dbStore
        .getDb()
        .products.map((p) => (p.id === 'prod-pistachio' ? { ...p, stockKg: 7.0 } : p));
      const incRes = await commands.executeStockOps({
        mode: 'store_config_update',
        actor: adminActor,
        body: { products: increasedProds },
      });
      assert.equal(incRes.status, 200);

      const finalSnap = dbStore.getDb();
      const finalRep = financials.calculateFinancialSummary({
        orders: finalSnap.orders,
        products: finalSnap.products,
        posShifts: finalSnap.posShifts,
        posExpenses: finalSnap.posExpenses,
        posReturns: finalSnap.posReturns,
        supplyInvoices: finalSnap.supplyInvoices,
        treasuryTransactions: finalSnap.treasuryTransactions,
        inventoryAdjustments: finalSnap.inventoryAdjustments,
        vipMembers: finalSnap.vipMembers,
      });
      assert.equal(finalRep.inventoryAdjustmentsNetImpact, -200);
      assert.equal(finalRep.netOperatingProfit, -5.26);
      assert.ok(
        finalSnap.auditLogs.some(
          (l) => l.action === 'inventory_adjustment' && l.summary.includes('زيادة مخزون يدوياً')
        )
      );

      const finalDaily = accountingMetrics.computeDailyIncomeCards(
        finalSnap.orders,
        finalSnap.posExpenses,
        finalSnap.supplyInvoices,
        finalSnap.products,
        finalSnap.treasuryTransactions,
        finalSnap.inventoryAdjustments
      );
      assert.equal(finalDaily[0].netProfit, finalRep.netOperatingProfit);

      // Direct SQL/Query report verification: Trial Balance + Balance Sheet + Stock Card Parity
      const accReport = await accQueries.queryAccountingReportDirect({ dateFilter: { preset: 'all' } });
      assert.equal(accReport.statements.trialBalance.isBalanced, true);
      assert.equal(accReport.statements.balanceSheet.isBalanced, true);

      const stockCard = await invQueries.queryStockCardDirect({ productId: 'prod-pistachio' });
      assert.equal(stockCard.parity.ok, true);
      assert.equal(stockCard.product.stockKg, 7.0);
      const mvTypes = new Set(stockCard.movements.map((m) => m.movementType));
      assert.ok(mvTypes.has('supply_in'));
      assert.ok(mvTypes.has('supply_return_out'));
      assert.ok(mvTypes.has('pos_sale_out'));
      assert.ok(mvTypes.has('sale_return_in'));
      assert.ok(mvTypes.has('stock_adjustment'));
    }
  );

  await h.runCheck(
    'ENG-07: Daily workflow invariants (VIP split/summary, WhatsApp/phone delivery, multi-register/shift guard, duplicate return lines, cross-shift return, VAT edit, rider shortage/fail/displayName, transfer parity & reversed expense)',
    async () => {
      const riderQueries = h.loadSrc('core/queries/rider.queries.ts');
      const managerPinLib = h.loadSrc('lib/manager-pin.ts');
      const passwordHash = h.loadSrc('lib/password-hash.ts');
      const MANAGER_PIN = '951753';
      const C1_PASS = 'Cash1#Reg2026!';
      const C2_PASS = 'Cash2#Reg2026!';

      const cash1Actor = { role: 'cashier', username: 'cash_1', displayName: 'كاشير أول', staffId: 'staff-c1', clientIp: '127.0.0.1' };
      const cash2Actor = { role: 'cashier', username: 'cash_2', displayName: 'كاشير ثاني', staffId: 'staff-c2', clientIp: '127.0.0.1' };

      const seedRegDb = () => {
        const db = makeBaseDb();
        db.products[0].id = 'prod-pistachio';
        db.products[0].name = 'فستق';
        db.products[0].pricePerKg = 900;
        db.products[0].costPerKg = 400;
        db.products[0].stockKg = 10;
        db.products[0].warehouseStocks = { 'wh-pos': 10, 'wh-main': 0 };
        db.products[0].weights = [
          { id: 'w-250', label: 'ربع 250 جم', weightGrams: 250, price: 225 },
          { id: 'w-500', label: 'نصف 500 جم', weightGrams: 500, price: 450 },
        ];
        db.warehouses = [
          { id: 'wh-pos', name: 'مخزن الفرع', isPosBranch: true, active: true },
          { id: 'wh-main', name: 'المخزن الرئيسي', isPosBranch: false, active: true },
        ];
        db.settings.posWorkMode = 'shift';
        db.settings.enableTax = false;
        db.settings.requireShiftOpenCash = true;
        db.settings.enableDeliveryCod = true;
        db.settings.managerPin = MANAGER_PIN;
        db.settings.managerPinHash = passwordHash.hashPasswordScrypt(MANAGER_PIN);
        db.settings.posRegisters = [
          { id: 'reg-1', name: 'ماكينة 1', active: true },
          { id: 'reg-2', name: 'ماكينة 2', active: true },
        ];
        db.staffAccounts = [
          { id: 'staff-admin', username: 'owner_test', displayName: 'مدير النظام', role: 'super_admin', passwordHash: passwordHash.hashPasswordScrypt('Owner#E2E2026!'), active: true, isPrimary: true, createdAt: new Date().toISOString() },
          { id: 'staff-c1', username: 'cash_1', displayName: 'كاشير أول', role: 'cashier', passwordHash: passwordHash.hashPasswordScrypt(C1_PASS), active: true, createdAt: new Date().toISOString() },
          { id: 'staff-c2', username: 'cash_2', displayName: 'كاشير ثاني', role: 'cashier', passwordHash: passwordHash.hashPasswordScrypt(C2_PASS), active: true, createdAt: new Date().toISOString() },
          { id: 'staff-rider-1', username: 'rider_1', displayName: 'مندوب التوصيل', role: 'delivery_rider', passwordHash: passwordHash.hashPasswordScrypt('Rider#12026!'), active: true, createdAt: new Date().toISOString() },
        ];
        db.vipMembers = [
          { id: 'vip-1', phone: '01099887766', customerName: 'عميل VIP', pointsBalance: 200, walletBalance: 200, walletBalanceEgp: 200, totalSpent: 0, ordersCount: 0, tier: 'gold', joinedAt: new Date().toISOString(), transactions: [], creditTransactions: [] },
        ];
        dbStore.saveDb(db);
        return db;
      };

      const netAcc = (db, code) => {
        let d = 0, c = 0;
        for (const je of db.journalEntries || []) for (const l of je.lines || []) if (l.accountCode === code) { d += Number(l.debit) || 0; c += Number(l.credit) || 0; }
        return Math.round((c - d) * 100) / 100;
      };

      // 1. S014 + S015 + S102 + S093
      seedRegDb();
      const sh1 = (await commands.executeShift({ mode: 'open_shift', actor: cash1Actor, body: { registerId: 'reg-1', openingCash: 500, cupsOpeningCount: 20, employeePassword: C1_PASS } })).payload.activeShift;
      // Split VIP wallet 100 + cash 350 -> GL 4110 must equal 450 (not 550)
      await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sh1.id, paymentMethod: 'split', cashTendered: 350, customerPhone: '01099887766', paymentSplits: [{ method: 'vip_wallet', amount: 100 }, { method: 'cod', amount: 350 }], items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      });
      assert.equal(netAcc(dbStore.getDb(), '4110'), 450);

      // Reversed general_expense must NOT remain in FinancialSummary or DailyIncomeCards (S102)
      const expRes = await commands.executeTreasury({ mode: 'treasury_post', actor: adminActor, body: { direction: 'out', category: 'general_expense', accountId: 'main_safe', amount: 500, title: 'صيانة' } });
      await commands.executeTreasury({ mode: 'treasury_post', actor: adminActor, body: { action: 'reverse_transaction', txId: expRes.payload.transaction.id, reason: 'إلغاء' } });
      const db1 = dbStore.getDb();
      const rep1 = financials.calculateFinancialSummary({ orders: db1.orders, products: db1.products, posShifts: db1.posShifts, posExpenses: db1.posExpenses, posReturns: db1.posReturns, supplyInvoices: db1.supplyInvoices, treasuryTransactions: db1.treasuryTransactions, inventoryAdjustments: db1.inventoryAdjustments, vipMembers: db1.vipMembers });
      const daily1 = accountingMetrics.computeDailyIncomeCards(db1.orders, db1.posExpenses, db1.supplyInvoices, db1.products, db1.treasuryTransactions, db1.inventoryAdjustments);
      assert.equal(rep1.treasuryExpensesTotal, 0);
      assert.equal(daily1[0].expenses, 0);

      // Warehouse transfer creates opening_balance anchor so ledger parity holds (S093)
      await commands.executeStockOps({ mode: 'warehouse_transfer', actor: adminActor, body: { productId: 'prod-pistachio', fromWarehouseId: 'wh-pos', toWarehouseId: 'wh-main', quantityKg: 2 } });
      assert.equal(inventoryLedger.verifyInventoryLedgerParity(dbStore.getDb()).ok, true);

      // 2. Multi-register snapshot (S046), non-owner close guard (S047) & float shortfall modes (S045)
      seedRegDb();
      const reg1Sh = (await commands.executeShift({ mode: 'open_shift', actor: cash1Actor, body: { registerId: 'reg-1', openingCash: 300, cupsOpeningCount: 10, employeePassword: C1_PASS } })).payload.activeShift;
      const reg2Sh = (await commands.executeShift({ mode: 'open_shift', actor: cash2Actor, body: { registerId: 'reg-2', openingCash: 400, cupsOpeningCount: 10, employeePassword: C2_PASS } })).payload.activeShift;
      const snapBoth = accountingMetrics.computeTodaySnapshot([], dbStore.getDb().posShifts);
      assert.equal(snapBoth.drawerCash, 700);
      await assert.rejects(() => commands.executeShift({ mode: 'close_shift', actor: cash1Actor, body: { registerId: 'reg-1', shiftId: 'missing-shift', actualClosingCash: 300, cupsActualRemaining: 10 } }), (e) => e?.status === 404);
      // Per-user parallel shifts: cash2Actor cannot close cash1Actor's shift (403); each cashier closes their own shift
      await assert.rejects(
        () => commands.executeShift({ mode: 'close_shift', actor: cash2Actor, body: { registerId: 'reg-1', shiftId: reg1Sh.id, actualClosingCash: 300, floatCarriedForward: 300, cupsActualRemaining: 10 } }),
        (e) => e?.status === 403
      );
      await commands.executeShift({ mode: 'close_shift', actor: cash1Actor, body: { registerId: 'reg-1', shiftId: reg1Sh.id, actualClosingCash: 300, floatCarriedForward: 300, cupsActualRemaining: 10 } });
      await commands.executeShift({ mode: 'close_shift', actor: cash2Actor, body: { registerId: 'reg-2', shiftId: reg2Sh.id, actualClosingCash: 400, floatCarriedForward: 0, cupsActualRemaining: 10 } });
      await assert.rejects(() => commands.executeShift({ mode: 'open_shift', actor: cash2Actor, body: { registerId: 'reg-1', openingCash: 200, cupsOpeningCount: 10, employeePassword: C2_PASS } }), (e) => e?.status === 403);
      const shortOpen = await commands.executeShift({ mode: 'open_shift', actor: cash2Actor, body: { registerId: 'reg-1', openingCash: 200, floatDifferenceReason: 'opening_shortage', cupsOpeningCount: 10, employeePassword: C2_PASS, managerPin: MANAGER_PIN } });
      await commands.executeShift({ mode: 'close_shift', actor: cash2Actor, body: { registerId: 'reg-1', shiftId: shortOpen.payload.activeShift.id, actualClosingCash: 200, floatCarriedForward: 0, cupsActualRemaining: 10 } });
      assert.equal(netAcc(dbStore.getDb(), '1110'), 0);
      assert.equal(-netAcc(dbStore.getDb(), '5230'), 100);

      // 3. WhatsApp COD + Phone Delivery + Rider Shortage + Delivery Failed + Return Matching + Cross-Shift Return + VAT Full Edit
      seedRegDb();
      const sA = (await commands.executeShift({ mode: 'open_shift', actor: cash1Actor, body: { registerId: 'reg-1', openingCash: 500, cupsOpeningCount: 10, employeePassword: C1_PASS } })).payload.activeShift;
      const waOrd = (await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sA.id, posOrderType: 'whatsapp_online', paymentMethod: 'cod', customerPhone: '01099887766', customerName: 'عميل واتساب', shippingCost: 20, items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      })).payload.order;
      assert.notEqual(waOrd.status, 'delivered');
      assert.equal(financials.isRealizedRevenueOrder(waOrd), false);

      const pdInsta = (await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sA.id, posOrderType: 'phone_delivery', paymentMethod: 'instapay', paymentReference: 'IP-PD-1', shippingCost: 20, items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      })).payload.order;
      const dupSale = (await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sA.id, paymentMethod: 'cod', cashTendered: 675, items: [{ cartItemId: 'l1', productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-250', weightLabel: 'ربع', customWeightGrams: 250, unitPrice: 225, quantity: 1 }, { cartItemId: 'l2', productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', weightLabel: 'نصف', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      })).payload.order;
      // Return line 2 without cartItemId -> matches 500g (450 EGP), NOT 250g (225 EGP) (S051)
      const retDup = await commands.executeReturn({
        mode: 'pos_return', actor: cash1Actor,
        body: { orderId: dupSale.id, registerId: 'reg-1', shiftId: sA.id, refundMethod: 'cash', reason: 'صنف مكرر', offlinePinDigest: managerPinLib.computeOfflineManagerPinVerifier(dbStore.getDb()).verifier, items: [{ productId: 'prod-pistachio', weightGrams: 500, returnQty: 1, condition: 'restock' }] },
      });
      assert.equal(retDup.payload.returnRecord.totalRefundAmount, 450);

      // Assign waOrd by displayName (S071), deliver pdInsta before/after close (S027), fail waOrd (S070)
      await commands.executeReturn({ mode: 'order_status_transition', sourceChannel: 'admin_orders', actor: adminActor, body: { orderId: waOrd.id, riderName: 'مندوب التوصيل' } });
      assert.equal(riderQueries.buildRiderOrdersQueryPayload(dbStore.getDb(), { staffId: 'staff-rider-1', username: 'rider_1', displayName: 'مندوب التوصيل', role: 'delivery_rider' }, new URLSearchParams()).payload.orders.filter((o) => o.id === waOrd.id).length, 1);
      await commands.executeTreasury({ mode: 'rider_order_update', actor: riderActor, body: { orderId: waOrd.id, status: 'delivery_failed', deliveryFailureReason: 'لم يرد' } });
      assert.equal(dbStore.getDb().products[0].stockKg, 9.25);

      await commands.executeShift({ mode: 'close_shift', actor: cash1Actor, body: { registerId: 'reg-1', shiftId: sA.id, actualClosingCash: 725, floatCarriedForward: 0, cupsActualRemaining: 10 } });
      await commands.executeTreasury({ mode: 'rider_order_update', actor: riderActor, body: { orderId: pdInsta.id, status: 'delivered' } });
      assert.equal(dbStore.getDb().treasuryTransactions.filter((t) => t.accountId === 'instapay_bank' && !t.reversed).reduce((s, t) => s + t.amount, 0), 470);

      // Cross-shift cash return keeps today's shift revenue intact (S057) & VAT full edit recalculates taxAmount (S061)
      const sB = (await commands.executeShift({ mode: 'open_shift', actor: cash1Actor, body: { registerId: 'reg-1', openingCash: 500, cupsOpeningCount: 10, employeePassword: C1_PASS } })).payload.activeShift;
      const vatSale = (await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sB.id, paymentMethod: 'cod', cashTendered: 450, taxInclusive: true, taxRatePercent: 14, items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      })).payload.order;
      vatSale.taxAmount = 55.26; vatSale.taxRatePercent = 14; vatSale.taxInclusive = true;
      const dbf = dbStore.getDb(); dbf.orders[0].taxAmount = 55.26; dbf.orders[0].taxRatePercent = 14; dbf.orders[0].taxInclusive = true; dbStore.saveDb(dbf);
      await commands.executeReturn({ mode: 'order_full_edit', actor: adminActor, body: { orderId: vatSale.id, items: [{ productId: 'prod-pistachio', productName: 'فستق', customWeightGrams: 500, unitPrice: 700, quantity: 1 }] } });
      assert.equal(Math.round(dbStore.getDb().orders.find((o) => o.id === vatSale.id).taxAmount * 100) / 100, 85.96);

      await commands.executeReturn({ mode: 'pos_return', actor: cash1Actor, body: { orderId: dupSale.id, registerId: 'reg-1', shiftId: sB.id, refundMethod: 'cash', reason: 'مرتجع وردية قديمة', managerPin: MANAGER_PIN, items: [{ cartItemId: 'l1', productId: 'prod-pistachio', returnQty: 1, condition: 'restock' }] } });
      assert.equal(dbStore.getDb().posShifts.find((s) => s.id === sB.id).totalRevenue, 700);

      // Phone delivery COD custody audit (S073) & shortage clearing 1160 into 5230 (S068)
      const pdCod = (await commands.executeSale({
        channel: 'pos_checkout', actor: cash1Actor,
        body: { registerId: 'reg-1', shiftId: sB.id, posOrderType: 'phone_delivery', paymentMethod: 'cod', shippingCost: 20, items: [{ productId: 'prod-pistachio', productName: 'فستق', weightId: 'w-500', customWeightGrams: 500, unitPrice: 450, quantity: 1 }] },
      })).payload.order;
      assert.equal(financials.isRealizedRevenueOrder(pdCod), false);
      await commands.executeTreasury({ mode: 'rider_order_update', actor: riderActor, body: { orderId: pdCod.id, status: 'delivered', cashCollected: 450, riderNotes: 'إعفاء مصاريف شحن' } });
      const custodyBefore = accountingMetrics.computeRiderCodCustodyAudit(dbStore.getDb().orders, dbStore.getDb().posShifts);
      assert.equal(custodyBefore.unsettledOrdersCount, 1);
      await commands.executeTreasury({ mode: 'settle_rider_cod', actor: cash1Actor, body: { registerId: 'reg-1', shiftId: sB.id, orderId: pdCod.id } });
      const dbEnd = dbStore.getDb();
      assert.equal(netAcc(dbEnd, '1160'), 0);
      assert.equal(-netAcc(dbEnd, '5230'), 20);
    }
  );

  await h.runCheck(
    'ENG-09: Desktop <-> Cloud Bidirectional Expense & Operational Sync, Tombstone Deletions & Non-Destructive Bootstrap',
    async () => {
      const desktopSync = h.loadSrc('core/commands/desktop-sync.helper.ts');
      seedZeroStockCycleDb();

      // 1. Desktop A creates 3 rapid expenses (safe-funded + shift-funded) -> unique IDs & persisted
      const exp1 = (
        await commands.executeTreasury({
          mode: 'pos_expense',
          actor: adminActor,
          subAction: 'add_expense',
          body: { title: 'شاي وضيافة المحل', amount: 35, category: 'other' },
        })
      ).payload.expense;
      const exp2 = (
        await commands.executeTreasury({
          mode: 'pos_expense',
          actor: adminActor,
          subAction: 'add_expense',
          body: { title: 'أكياس تغليف كرافت', amount: 120, category: 'packaging' },
        })
      ).payload.expense;
      const exp3 = (
        await commands.executeTreasury({
          mode: 'pos_expense',
          actor: adminActor,
          subAction: 'add_expense',
          body: { title: 'كهرباء المحمصة', amount: 250, category: 'utilities' },
        })
      ).payload.expense;
      assert.notEqual(exp1.id, exp2.id);
      assert.notEqual(exp2.id, exp3.id);

      const desktopADb = structuredClone(dbStore.getDb());
      assert.equal(desktopADb.posExpenses.length, 3);

      // 2. Cloud ALSO has a Web-Admin expense + Treasury voucher recorded directly on Cloud
      const cloudDb = makeBaseDb();
      cloudDb.products = structuredClone(desktopADb.products);
      cloudDb.posExpenses = [
        {
          id: 'exp-cloud-web-1',
          title: 'صيانة ماكينة تحميص (مسجل من الموبايل)',
          amount: 400,
          category: 'other',
          createdBy: 'admin',
          createdAt: new Date().toISOString(),
        },
      ];
      cloudDb.treasuryTransactions = [
        {
          id: 'trs-cloud-web-1',
          txNumber: 'TR-WEB-001',
          accountId: 'main_safe',
          direction: 'out',
          category: 'general_expense',
          amount: 400,
          title: 'سند خزنة من الويب',
          recordedBy: 'admin',
          createdAt: new Date().toISOString(),
        },
      ];

      // Step 2a: Desktop A Pulls from Cloud FIRST -> gets Cloud's Web-Admin expense & treasury voucher
      const pullPayload = desktopSync.buildCloudPullPayloadForDesktop(cloudDb);
      assert.equal(desktopSync.hasPendingCloudPullChanges(desktopADb, pullPayload), true);
      const pullRes = desktopSync.applyCloudPullToLocalDb(desktopADb, pullPayload);
      assert.ok(pullRes.operationalMergedCount >= 2);
      assert.equal(desktopADb.posExpenses.length, 4, 'Desktop A must have its 3 expenses + 1 Cloud expense');
      assert.ok(desktopADb.treasuryTransactions.some((t) => t.id === 'trs-cloud-web-1'));

      // Step 2b: Desktop A Pushes to Cloud -> Cloud has all 4 expenses!
      const pushPayloadA = desktopSync.buildDesktopPushPayload(desktopADb, '2.0.6', pullPayload.serverNow);
      desktopSync.applyDesktopPushBatchToCloud(cloudDb, pushPayloadA);
      assert.equal(cloudDb.posExpenses.length, 4, 'Cloud must retain all 4 expenses after Desktop A push');

      // 3. Sibling Desktop B (stale, had 0 of those 4 expenses!) forces a Push race BEFORE pulling:
      //    Cloud MUST NOT wipe the 4 expenses!
      const staleDesktopBDb = makeBaseDb();
      staleDesktopBDb.products = structuredClone(cloudDb.products);
      staleDesktopBDb.posExpenses = [];
      const stalePushB = desktopSync.buildDesktopPushPayload(staleDesktopBDb, '2.0.6', '');
      desktopSync.applyDesktopPushBatchToCloud(cloudDb, stalePushB);
      assert.equal(
        cloudDb.posExpenses.length,
        4,
        'Stale sibling Desktop push MUST NEVER delete existing Cloud expenses'
      );

      // 4. Explicit deletion of ONE expense (`exp2`) creates tombstone -> propagates deletion cleanly
      dbStore.saveDb(structuredClone(cloudDb));
      await commands.executeTreasury({
        mode: 'pos_expense',
        actor: adminActor,
        subAction: 'delete_expense',
        body: { expenseId: exp2.id },
      });
      const afterDeleteLocal = dbStore.getDb();
      assert.equal(afterDeleteLocal.posExpenses.length, 3);
      assert.ok(afterDeleteLocal.settings.deletedSyncIds[`posExpenses:${exp2.id}`]);

      const pushWithDelete = desktopSync.buildDesktopPushPayload(afterDeleteLocal, '2.0.6', new Date().toISOString());
      desktopSync.applyDesktopPushBatchToCloud(cloudDb, pushWithDelete);
      assert.equal(cloudDb.posExpenses.length, 3, 'Explicitly deleted expense must be removed on Cloud');
      assert.equal(cloudDb.posExpenses.some((e) => e.id === exp2.id), false);

      // Pulling back into Desktop A also removes `exp2` via tombstone without touching the remaining 3
      const pullAfterDel = desktopSync.buildCloudPullPayloadForDesktop(cloudDb);
      desktopSync.applyCloudPullToLocalDb(desktopADb, pullAfterDel);
      assert.equal(desktopADb.posExpenses.length, 3);
      assert.equal(desktopADb.posExpenses.some((e) => e.id === exp2.id), false);

      // 5. Unpaired Desktop creates 2 offline expenses BEFORE first Cloud Bootstrap (`apply_bootstrap`) ->
      //    Bootstrap MUST preserve & merge the 2 offline expenses instead of wiping them!
      const seedSnapshot = makeBaseDb();
      const unpairedLocalDb = structuredClone(seedSnapshot);
      unpairedLocalDb.posExpenses = [
        {
          id: 'exp-offline-preboot-1',
          title: 'مصروف أوفلاين قبل التفعيل ١',
          amount: 75,
          category: 'other',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'exp-offline-preboot-2',
          title: 'مصروف أوفلاين قبل التفعيل ٢',
          amount: 95,
          category: 'packaging',
          createdAt: new Date().toISOString(),
        },
      ];
      const bootMerge = desktopSync.mergeLocalUnsyncedIntoBootstrapSnapshot({
        cloudSnapshot: cloudDb,
        localDb: unpairedLocalDb,
        localMeta: { localRevision: 2, lastPushedRevision: 0, lastPushAt: '', bootstrapCompletedAt: '' },
        seedDb: seedSnapshot,
      });
      assert.ok(bootMerge.preservedRecordsCount >= 2);
      assert.equal(
        bootMerge.mergedSnapshot.posExpenses.length,
        5,
        'Bootstrap merge must preserve all 3 Cloud expenses + 2 offline pre-bootstrap expenses'
      );
      assert.equal(
        bootMerge.mergedSnapshot.posExpenses.some((e) => e.id === 'exp-offline-preboot-1'),
        true
      );
      assert.equal(
        bootMerge.mergedSnapshot.posExpenses.some((e) => e.id === 'exp-offline-preboot-2'),
        true
      );
    }
  );

  await h.runCheck(
    'ENG-10: Manual-Command-Only Sync, Min Hub Version 426 Guard & Bidirectional Catalog/Staff/Settings Timestamp Sync',
    async () => {
      const desktopSync = h.loadSrc('core/commands/desktop-sync.helper.ts');
      const syncRoute = h.loadSrc('app/api/desktop-sync/route.ts');
      const { NextRequest } = h.require('next/server');
      const syncEngineMod = h.require(path.join(h.ROOT_DIR, 'desktop/sync-engine.js'));

      // 1. Verify Manual-Command-Only Desktop Engine: start() + nudgeLocalMutation() NEVER call Cloud
      const syncEngineSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'desktop/sync-engine.js'), 'utf8');
      assert.equal(
        /reason:\s*'startup'|reason:\s*'poll'|reason:\s*'local_mutation'/.test(syncEngineSrc),
        false,
        'desktop/sync-engine.js must contain ZERO automatic startup, periodic poll, or post-mutation sync triggers'
      );
      const engine = syncEngineMod.createDesktopSyncEngine({
        getLocalBaseUrl: () => '',
        getLocalIpcSecret: () => 'local-secret-test-1234567890',
        getCloudBaseUrl: () => 'http://127.0.0.1:59999',
        getSyncSecret: () => 'HFSB-123456789012345678901234567890',
        getAppVersion: () => '2.1.0',
      });
      engine.start();
      engine.nudgeLocalMutation(50);
      await new Promise((r) => setTimeout(r, 120));
      assert.equal(engine.getState().manualOnly, true);
      assert.equal(engine.getState().totalPushesCompleted, 0);
      engine.stop();

      // 2. Verify Minimum Hub Version Guard (`< 2.1.0` rejected with HTTP 426 on POST /api/desktop-sync)
      const secret = 'HFSB-MANUAL-SYNC-GUARD-2026-SECRET-KEY';
      const baseCloud = makeBaseDb();
      baseCloud.settings.desktopBackupSecret = secret;
      dbStore.saveDb(structuredClone(baseCloud));

      const oldPushPayload = desktopSync.buildDesktopPushPayload(baseCloud, '2.0.5', '');
      const oldPushRes = await syncRoute.POST(
        new NextRequest('http://localhost:3000/api/desktop-sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-desktop-sync-secret': secret,
          },
          body: JSON.stringify(oldPushPayload),
        })
      );
      assert.equal(
        oldPushRes.status,
        426,
        'Old Desktop (< 2.1.0) push must be blocked with 426 Upgrade Required to protect Cloud catalog & staff'
      );
      const oldPushJson = await oldPushRes.json();
      assert.equal(oldPushJson.upgradeRequired, true);

      // 3. Bidirectional Timestamp-Aware Sync for Products (Price + Piece Sale), Staff & RolePermissions
      //    while preserving Shop Desktop's unsynced offline POS stock deduction!
      const tOld = '2026-12-09T10:00:00.000Z';
      const tNewCloud = '2026-12-09T12:00:00.000Z';
      const cloudDb = makeBaseDb();
      cloudDb.settings.desktopBackupSecret = secret;
      cloudDb.settings.settingsUpdatedAt = tNewCloud;
      cloudDb.settings.storeName = 'محمصة حفصة — تحديث أونلاين';
      cloudDb.products[0] = {
        ...cloudDb.products[0],
        pricePerKg: 760,
        allowPieceSale: true,
        piecesPerKg: 80,
        stockKg: 10,
        inStock: true,
        updatedAt: tNewCloud,
      };
      cloudDb.staffAccounts = [
        {
          id: 'st-wesam',
          username: 'wesam',
          displayName: 'وسام',
          role: 'super_admin',
          passwordHash: 'scrypt$test$wesam',
          active: true,
          createdAt: tNewCloud,
          updatedAt: tNewCloud,
        },
      ];

      const localDesktopDb = makeBaseDb();
      localDesktopDb.settings.settingsUpdatedAt = tOld;
      localDesktopDb.settings.storeName = 'محمصة حفصة — قديم';
      localDesktopDb.products[0] = {
        ...localDesktopDb.products[0],
        pricePerKg: 640,
        allowPieceSale: false,
        stockKg: 8.5, // Shop sold 1.5 kg offline before syncing!
        inStock: true,
        updatedAt: tOld,
      };
      localDesktopDb.stockMovements = [
        {
          id: 'mv-local-offline-sale-1',
          productId: localDesktopDb.products[0].id,
          productName: localDesktopDb.products[0].name,
          warehouseId: 'wh-pos',
          movementType: 'pos_sale_out',
          qtyDelta: -1.5,
          stockBefore: 10,
          stockAfter: 8.5,
          unitCost: 400,
          totalCost: 600,
          wacAfter: 400,
          referenceType: 'order',
          referenceId: 'POS-OFF-001',
          actorUsername: 'mostafa',
          createdAt: '2026-12-09T11:30:00.000Z',
        },
      ];

      const pull = desktopSync.buildCloudPullPayloadForDesktop(cloudDb);
      assert.equal(
        desktopSync.hasPendingCloudPullChanges(localDesktopDb, pull, { hadLocalChangesBeforePull: true }),
        true
      );
      desktopSync.applyCloudPullToLocalDb(localDesktopDb, pull, {
        localLastPushAtIso: '2026-12-09T09:00:00.000Z',
        hadLocalChangesBeforePull: true,
      });

      assert.equal(localDesktopDb.products[0].pricePerKg, 760, 'Newer Cloud product price must sync to Desktop');
      assert.equal(localDesktopDb.products[0].allowPieceSale, true, 'Newer Cloud piece-sale toggle must sync to Desktop');
      assert.equal(localDesktopDb.products[0].piecesPerKg, 80, 'Newer Cloud piecesPerKg must sync to Desktop');
      assert.equal(
        localDesktopDb.products[0].stockKg,
        8.5,
        'Desktop offline POS stock deduction (-1.5 kg) must combine algebraically with Cloud stock (10 kg -> 8.5 kg)'
      );
      assert.equal(
        localDesktopDb.staffAccounts.some((s) => s.username === 'wesam'),
        true,
        'Newer Cloud staff accounts must sync to Desktop on manual pull'
      );
      assert.equal(
        localDesktopDb.settings.storeName,
        'محمصة حفصة — تحديث أونلاين',
        'Newer Cloud settingsUpdatedAt must sync to Desktop'
      );

      // Even if a Desktop with older product/settings timestamps pushes directly, Cloud keeps newer Cloud edits + applies Desktop stock movement!
      const stalePushDb = makeBaseDb();
      stalePushDb.settings.settingsUpdatedAt = tOld;
      stalePushDb.settings.storeName = 'اسم قديم من جهاز آخر';
      stalePushDb.products[0] = {
        ...cloudDb.products[0],
        pricePerKg: 500,
        allowPieceSale: false,
        stockKg: 9,
        updatedAt: tOld,
      };
      stalePushDb.stockMovements = [
        {
          id: 'mv-desktop-pos-2',
          productId: cloudDb.products[0].id,
          productName: cloudDb.products[0].name,
          warehouseId: 'wh-pos',
          movementType: 'pos_sale_out',
          qtyDelta: -1,
          stockBefore: 10,
          stockAfter: 9,
          unitCost: 400,
          totalCost: 400,
          wacAfter: 400,
          referenceType: 'order',
          referenceId: 'POS-OFF-002',
          actorUsername: 'mohamed',
          createdAt: '2026-12-09T12:05:00.000Z',
        },
      ];
      const v210Push = desktopSync.buildDesktopPushPayload(stalePushDb, '2.1.0', tOld);
      desktopSync.applyDesktopPushBatchToCloud(cloudDb, v210Push);
      assert.equal(cloudDb.products[0].pricePerKg, 760, 'Older Desktop push must NEVER overwrite newer Cloud product price');
      assert.equal(cloudDb.products[0].allowPieceSale, true, 'Older Desktop push must NEVER overwrite newer Cloud piece sale');
      assert.equal(cloudDb.products[0].stockKg, 9, 'New Desktop POS stock movement (-1 kg) must still apply on Cloud');
      assert.equal(cloudDb.settings.storeName, 'محمصة حفصة — تحديث أونلاين', 'Older Desktop push must NEVER overwrite newer Cloud settings');
    }
  );
} finally {
  h.finish();
}
