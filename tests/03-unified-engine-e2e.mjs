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
} finally {
  h.finish();
}
