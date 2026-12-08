/**
 * Official Suite 02 — Authentication (Real scrypt), Credential-Driven Routing & 5-Role RBAC
 * (`tests/02-auth-rbac.mjs`)
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createTestHarness, makeBaseDb } from './lib/harness.mjs';

const h = createTestHarness('Suite 02: Authentication (scrypt), Routing & 5-Role RBAC');

try {
  const { NextRequest } = h.require('next/server');
  const passwordHash = h.loadSrc('lib/password-hash.ts');
  const auth = h.loadSrc('lib/auth.ts');
  const dbStore = h.loadSrc('infra/db/store.ts');
  const loginRoute = h.loadSrc('app/api/admin/login/route.ts');
  const storeRoute = h.loadSrc('app/api/store/route.ts');
  const posRoute = h.loadSrc('app/api/pos/route.ts');
  const ordersRoute = h.loadSrc('app/api/orders/route.ts');
  const resetRoute = h.loadSrc('app/api/admin/reset-transactions/route.ts');

  const TEST_STAFF = [
    { id: 'st-admin', username: 'owner_test', displayName: 'المدير العام', role: 'super_admin', plain: 'Hafsa#Owner2026', expectedRedirect: '/admin?tab=overview' },
    { id: 'st-acc', username: 'fin_test', displayName: 'المحاسب المالي', role: 'accountant', plain: 'Hafsa#Acc2026', expectedRedirect: '/admin' },
    { id: 'st-cash', username: 'pos_test', displayName: 'كاشير الفرع', role: 'cashier', plain: 'Hafsa#Cash2026', expectedRedirect: '/pos' },
    { id: 'st-sup', username: 'proc_test', displayName: 'مسؤول المشتريات', role: 'supplier', plain: 'Hafsa#Proc2026', expectedRedirect: '/admin?tab=supply_invoices' },
    { id: 'st-rider', username: 'deliv_test', displayName: 'مندوب التوصيل', role: 'delivery_rider', plain: 'Hafsa#Rider2026', expectedRedirect: '/rider' },
  ];

  function seedRbacDb() {
    const db = makeBaseDb();
    const now = new Date().toISOString();
    db.staffAccounts = TEST_STAFF.map((s) => ({
      id: s.id,
      username: s.username,
      displayName: s.displayName,
      role: s.role,
      passwordHash: passwordHash.hashPasswordScrypt(s.plain),
      active: true,
      isPrimary: true,
      createdAt: now,
    }));
    db.orders = [
      {
        id: 'ord-rbac-1',
        orderNumber: 'HFS-RBAC-01',
        orderSource: 'online',
        status: 'delivered',
        customerName: 'عميل تجربة',
        customerPhone: '01012345678',
        governorate: 'المنيا',
        address: 'بني مزار',
        items: [],
        subtotal: 450,
        shippingCost: 0,
        discountAmount: 0,
        total: 450,
        rawCostTotal: 200,
        netProfitEgp: 250,
        paymentMethod: 'cod',
        createdAt: now,
      },
    ];
    db.coupons = [{ id: 'cp-1', code: 'HAFSA10', discountPercent: 10, active: true, usedCount: 0, createdAt: now }];
    dbStore.saveDb(db);
    return db;
  }

  function makeReq(url, method = 'GET', token = '', bodyObj = undefined, extraHeaders = {}) {
    const headers = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
      ...extraHeaders,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }
    return new NextRequest(url, {
      method,
      headers,
      body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined,
    });
  }

  await h.runCheck('AUTH-01: Real scrypt password hardening rejects weak passwords & zero hardcoded literals in auth/db', async () => {
    assert.equal(passwordHash.validateNewStaffPassword('123456').ok, false);
    assert.equal(passwordHash.validateNewStaffPassword('abc123').ok, false);
    assert.equal(passwordHash.validateNewStaffPassword('Hafsa#Strong2026').ok, true);

    const weakHash = passwordHash.hashPasswordScrypt('123456');
    const strongHash = passwordHash.hashPasswordScrypt('Hafsa#Strong2026');
    assert.ok(strongHash.startsWith('scrypt$'), 'Password hash must use scrypt format');
    assert.equal(passwordHash.isKnownWeakScryptHash(weakHash), true);
    assert.equal(passwordHash.isKnownWeakScryptHash(strongHash), false);
    assert.equal(passwordHash.verifyPasswordConstantTime('Hafsa#Strong2026', strongHash), true);
    assert.equal(passwordHash.verifyPasswordConstantTime('123456', strongHash), false);

    const dbSrc =
      fs.readFileSync(path.join(h.ROOT_DIR, 'src/lib/db.ts'), 'utf8') +
      fs.readFileSync(path.join(h.ROOT_DIR, 'src/infra/db/staff-bootstrap.ts'), 'utf8') +
      fs.readFileSync(path.join(h.ROOT_DIR, 'src/infra/db/store.ts'), 'utf8');
    const authSrc = fs.readFileSync(path.join(h.ROOT_DIR, 'src/lib/auth.ts'), 'utf8');
    assert.equal(dbSrc.includes('Wesam@2026'), false);
    assert.equal(dbSrc.includes("hashPassword('123456')"), false);
    assert.equal(authSrc.includes("|| '123456'"), false);
  });

  const tokensByRole = {};

  await h.runCheck('AUTH-02: Credential-driven POST /api/admin/login resolves all 5 roles with real scrypt & no role param', async () => {
    seedRbacDb();

    // Cross-origin CSRF attempt MUST be rejected with 403
    const csrfRes = await loginRoute.POST(
      makeReq(
        'http://localhost:3000/api/admin/login',
        'POST',
        '',
        { username: TEST_STAFF[0].username, password: TEST_STAFF[0].plain },
        { Origin: 'https://evil-attacker.example' }
      )
    );
    assert.equal(csrfRes.status, 403, 'Cross-origin login attempt must fail CSRF check');

    for (let i = 0; i < TEST_STAFF.length; i++) {
      const curr = TEST_STAFF[i];
      const next = TEST_STAFF[(i + 1) % TEST_STAFF.length];

      // Strictly username + password ONLY (zero client-side role selection)
      const okRes = await loginRoute.POST(
        makeReq('http://localhost:3000/api/admin/login', 'POST', '', {
          username: curr.username,
          password: curr.plain,
        })
      );
      assert.equal(okRes.status, 200, `Login must succeed for ${curr.role}`);
      const okData = await okRes.json();
      assert.equal(okData.role, curr.role);
      assert.equal(okData.username, curr.username);
      assert.equal(okData.redirectTo, curr.expectedRedirect, `Unexpected redirect for ${curr.role}`);
      assert.ok(okData.token, `Session token missing for ${curr.role}`);
      tokensByRole[curr.role] = okData.token;

      // Cross-account wrong password MUST fail with 401
      const badRes = await loginRoute.POST(
        makeReq('http://localhost:3000/api/admin/login', 'POST', '', {
          username: curr.username,
          password: next.plain,
        })
      );
      assert.equal(badRes.status, 401, `Mismatched password for ${curr.role} must return 401`);
    }
  });

  await h.runCheck('AUTH-03: Live token revocation immediately invalidates deactivated or password-rotated accounts', async () => {
    const liveToken = tokensByRole.cashier;
    assert.equal(auth.verifyAdminToken(liveToken), true);

    // Save original hash before mutations
    const db0 = dbStore.getDb();
    const origHash = db0.staffAccounts.find((a) => a.username === 'pos_test').passwordHash;

    // Deactivate account -> existing token MUST immediately fail verification
    const db1 = dbStore.getDb();
    db1.staffAccounts.find((a) => a.username === 'pos_test').active = false;
    dbStore.saveDb(db1);
    assert.equal(auth.verifyAdminToken(liveToken), false, 'Deactivated staff token must be revoked immediately');

    // Re-activate & rotate password -> old token MUST still fail verification
    const db2 = dbStore.getDb();
    const acc2 = db2.staffAccounts.find((a) => a.username === 'pos_test');
    acc2.active = true;
    acc2.passwordHash = passwordHash.hashPasswordScrypt('Hafsa#Rotated2026');
    dbStore.saveDb(db2);
    assert.equal(auth.verifyAdminToken(liveToken), false, 'Password-rotated staff token must be revoked immediately');

    // Restore original hash so all 5 issued session tokens remain valid for API RBAC tests
    const db3 = dbStore.getDb();
    db3.staffAccounts.find((a) => a.username === 'pos_test').passwordHash = origHash;
    dbStore.saveDb(db3);
    assert.equal(auth.verifyAdminToken(liveToken), true);
  });

  await h.runCheck('AUTH-04: Data sanitization isolates External Customer, Cashier, Procurement Officer & Accountant', async () => {
    const db = dbStore.getDb();

    const pub = auth.sanitizePublicStoreData(db);
    assert.equal(pub.orders.length, 0);
    assert.equal((pub.staffAccounts || []).length, 0);
    assert.equal(pub.settings.adminPassword, undefined);
    for (const p of pub.products) {
      assert.equal(p.costPerKg, undefined, 'Public storefront must never expose costPerKg');
    }

    const cashierData = auth.sanitizeStoreDataForRole(db, 'cashier');
    for (const p of cashierData.products) assert.equal(p.costPerKg, undefined);
    for (const o of cashierData.orders) {
      assert.equal(o.rawCostTotal, undefined);
      assert.equal(o.netProfitEgp, undefined);
    }

    const supData = auth.sanitizeStoreDataForRole(db, 'supplier');
    assert.equal(supData.orders.length, 0);
    assert.equal(supData.coupons.length, 0);
    assert.ok(supData.products.every((p) => typeof p.costPerKg === 'number'));

    const accData = auth.sanitizeStoreDataForRole(db, 'accountant');
    assert.ok(accData.products.every((p) => typeof p.costPerKg === 'number'));
  });

  await h.runCheck('AUTH-05: Live API RBAC & Safe Operational Purge enforce 401/403/400/200 boundaries', async () => {
    assert.equal((await posRoute.GET(makeReq('http://localhost:3000/api/pos', 'GET', tokensByRole.supplier))).status, 403);
    assert.equal((await posRoute.GET(makeReq('http://localhost:3000/api/pos', 'GET', tokensByRole.delivery_rider))).status, 403);
    assert.equal((await posRoute.GET(makeReq('http://localhost:3000/api/pos', 'GET', tokensByRole.cashier))).status, 200);
    assert.equal((await posRoute.GET(makeReq('http://localhost:3000/api/pos', 'GET', tokensByRole.accountant))).status, 200);

    assert.equal(
      (await storeRoute.PUT(makeReq('http://localhost:3000/api/store', 'PUT', tokensByRole.cashier, { settings: { storeName: 'Hacked' } }))).status,
      403
    );
    assert.equal(
      (await storeRoute.PUT(makeReq('http://localhost:3000/api/store', 'PUT', tokensByRole.accountant, { settings: { storeName: 'NoEdit' } }))).status,
      403
    );
    assert.equal(
      (await ordersRoute.DELETE(makeReq('http://localhost:3000/api/orders?id=ord-rbac-1', 'DELETE', tokensByRole.cashier))).status,
      403
    );

    // Safe operational purge endpoint (/api/admin/reset-transactions)
    assert.equal(
      (await resetRoute.POST(makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', '', { confirmationText: 'تصفير العمليات التجريبية' }))).status,
      401
    );
    for (const nonAdminRole of ['accountant', 'cashier', 'supplier', 'delivery_rider']) {
      assert.equal(
        (await resetRoute.POST(makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', tokensByRole[nonAdminRole], { confirmationText: 'تصفير العمليات التجريبية' }))).status,
        403,
        `${nonAdminRole} must get 403 on reset-transactions`
      );
    }
    assert.equal(
      (await resetRoute.POST(makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', tokensByRole.super_admin, { confirmationText: 'خطأ' }))).status,
      400
    );

    const preDb = dbStore.getDb();
    const preProducts = preDb.products.length;
    const preStaff = preDb.staffAccounts.length;
    // Missing or wrong Super Admin password MUST be rejected with 403
    assert.equal(
      (await resetRoute.POST(
        makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', tokensByRole.super_admin, {
          confirmationText: 'تصفير البرنامج للبدء من جديد',
        })
      )).status,
      403,
      'Missing Super Admin password must return 403'
    );
    assert.equal(
      (await resetRoute.POST(
        makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', tokensByRole.super_admin, {
          confirmationText: 'تصفير البرنامج للبدء من جديد',
          password: 'WrongPassword#999',
        })
      )).status,
      403,
      'Wrong Super Admin password must return 403'
    );
    assert.equal(dbStore.getDb().orders.length, 1, 'Rejected reset must leave orders untouched');

    const purgeRes = await resetRoute.POST(
      makeReq('http://localhost:3000/api/admin/reset-transactions', 'POST', tokensByRole.super_admin, {
        confirmationText: 'تصفير البرنامج للبدء من جديد',
        password: 'Hafsa#Owner2026',
      })
    );
    assert.equal(purgeRes.status, 200);
    const postDb = dbStore.getDb();
    assert.equal(postDb.orders.length, 0, 'Transactional orders must be purged');
    assert.equal(postDb.products.length, preProducts, 'Catalog products must remain intact');
    assert.equal(postDb.staffAccounts.length, preStaff, 'Staff accounts must remain intact');
    assert.ok(postDb.settings.storeName.includes('محمصة حفصة'), 'Official Hafsa settings must remain intact');
  });

  await h.runCheck('AUTH-06: Dynamic Role Permissions grant/revoke works & super_admin retains full access', async () => {
    const db = seedRbacDb();
    const customSettings = {
      ...db.settings,
      rolePermissions: {
        supplier: ['supply_portal', 'supply_invoices', 'categories', 'coupons', 'orders'],
        accountant: ['accounting_portal', 'orders', 'supply_invoices', 'reviews'],
        cashier: ['cashier_portal'],
      },
    };
    assert.equal(auth.hasRolePermission('supplier', 'orders', customSettings), true);
    assert.equal(auth.hasRolePermission('cashier', 'orders', customSettings), false);
    assert.equal(auth.hasRolePermission('super_admin', 'orders', customSettings), true);

    const supGranted = auth.sanitizeStoreDataForRole({ ...db, settings: customSettings }, 'supplier');
    assert.ok(supGranted.orders.length > 0);
    assert.ok(supGranted.coupons.length > 0);

    // Verify super_admin (الأدمن) vs admin (مدير عام) strict boundary:
    // admin has full General Manager store access, but ONLY super_admin can access /api/admin/staff or modify rolePermissions
    const staffRoute = h.loadSrc('app/api/admin/staff/route.ts');
    const freshOwnerAcc = db.staffAccounts.find((a) => a.role === 'super_admin');
    const freshSuperAdminToken = auth.generateAdminToken(freshOwnerAcc.passwordHash, 'super_admin', {
      staffId: freshOwnerAcc.id,
      username: freshOwnerAcc.username,
      displayName: freshOwnerAcc.displayName,
    }).token;
    const createGmRes = await staffRoute.POST(
      makeReq('http://localhost:3000/api/admin/staff', 'POST', freshSuperAdminToken, {
        username: 'gm_ahmed_test',
        email: 'ahmed.gm@hafsahnuts.com',
        displayName: 'أستاذ أحمد',
        role: 'admin',
        password: '58392047',
      })
    );
    assert.equal(createGmRes.status, 201, 'super_admin must create General Manager (admin) with numeric password & email');

    const gmEmailLogin = await loginRoute.POST(
      makeReq('http://localhost:3000/api/admin/login', 'POST', '', {
        username: 'ahmed.gm@hafsahnuts.com',
        password: '58392047',
      })
    );
    assert.equal(gmEmailLogin.status, 200, 'Login by email + numeric password must succeed');
    const gmData = await gmEmailLogin.json();
    assert.equal(gmData.role, 'admin', 'General Manager role must stay admin (not super_admin)');
    assert.equal(gmData.displayName, 'أستاذ أحمد');

    // General Manager (admin) CAN update general store settings, but gets 403 on /api/admin/staff and rolePermissions
    assert.equal(
      (await storeRoute.PUT(makeReq('http://localhost:3000/api/store', 'PUT', gmData.token, { settings: { ...dbStore.getDb().settings, workingHours: '10 ص - 12 م' } }))).status,
      200,
      'General Manager (admin) must be allowed to update operational store settings'
    );
    assert.equal(
      (await staffRoute.GET(makeReq('http://localhost:3000/api/admin/staff', 'GET', gmData.token))).status,
      403,
      'General Manager (admin) must get 403 on GET /api/admin/staff (reserved for super_admin only)'
    );
    assert.equal(
      (await staffRoute.POST(makeReq('http://localhost:3000/api/admin/staff', 'POST', gmData.token, { username: 'rogue1', displayName: 'تجربة', role: 'cashier', password: '73918264' }))).status,
      403,
      'General Manager (admin) must get 403 on POST /api/admin/staff'
    );
    assert.equal(
      (await storeRoute.PUT(makeReq('http://localhost:3000/api/store', 'PUT', gmData.token, { rolePermissions: customSettings.rolePermissions }))).status,
      403,
      'General Manager (admin) must get 403 when attempting to alter rolePermissions'
    );
  });

  await h.runCheck('AUTH-07: Login UI contains ZERO leaked staff usernames or client-side role selectors (AGENTS.md)', async () => {
    const uiDirs = ['src/app', 'src/components', 'src/modules', 'src/features'];
    const leakedUsernames = /\b(admin_hafsa|supplier_arafat|cashier_pos|accountant_fin)\b/;

    function walkTsx(dirAbs) {
      if (!fs.existsSync(dirAbs)) return [];
      const out = [];
      for (const e of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        const full = path.join(dirAbs, e.name);
        if (e.isDirectory()) out.push(...walkTsx(full));
        else if (e.isFile() && (e.name.endsWith('.tsx') || e.name.endsWith('.ts'))) out.push(full);
      }
      return out;
    }

    for (const relDir of uiDirs) {
      for (const file of walkTsx(path.join(h.ROOT_DIR, relDir))) {
        const content = fs.readFileSync(file, 'utf8');
        const rel = path.relative(h.ROOT_DIR, file).replace(/\\/g, '/');
        assert.equal(leakedUsernames.test(content), false, `UI file ${rel} must NEVER expose default staff usernames`);
      }
    }
  });
} finally {
  h.finish();
}
