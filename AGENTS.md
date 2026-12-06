# Authentication & Role-Based Routing Rules

When building or modifying authentication, login forms, or role-based access control (RBAC) in this workspace (or similar multi-role systems):

1. **No Client-Side Role Selection on Login:**
   - NEVER include a role selector (buttons, tabs, or dropdowns) on any login screen. Users must not choose what role they want to log in as.
   - NEVER display or leak staff usernames (e.g., `admin_hafsa`, `supplier_arafat`, `cashier_pos`, `accountant_fin`), default passwords, or auto-fill credential buttons on the login UI.
   - Login forms must strictly contain only **Username** (`اسم المستخدم`) and **Password** (`كلمة المرور`) inputs.

2. **Credential-Driven Role Resolution & Automatic Routing:**
   - The backend authentication endpoint (`/api/admin/login`) must resolve the authenticated user's role strictly from their verified `(username, password)` pair.
   - Upon successful login (or session verification), automatically redirect the user to the portal permitted for their specialization across the 4 staff roles:
     - **Admin (`super_admin` / `admin`):** `/admin`
     - **Accountant (`accountant`):** `/admin` (unified Admin Dashboard showing the accountant's permitted tabs: `overview`, `accounting_portal`, `orders`, `supply_invoices`, `products`, `operations`, `coupons`)
     - **Cashier (`cashier`):** `/pos`
     - **Procurement & Inventory Officer (`supplier` internal role — NO external supplier login):** `/admin` (internal procurement & supply invoices workspace only; external supplier portal logins are disabled per security policy)
   - If an already-authenticated non-admin user navigates to a route outside their specialization (e.g., `/admin`), automatically redirect them to their permitted portal.

# UX Constitution & Engineering Design Standards

All UI, POS, Storefront, Accounting, and Procurement changes MUST strictly follow [`UX_CONSTITUTION.md`](./UX_CONSTITUTION.md), including:
- Royal Gold (`#D4AF37`) buttons MUST ALWAYS use Deep Espresso (`#231710`) text (NEVER `#FFFFFF`).
- POS cash credit-lock (block checkout when paid < total), 150 EGP VIP prompt, 2-step blind shift close with empty cups counter, out-of-stock muscle-memory preservation, and Manager PIN protection for returns/voids/partner withdrawals.
- 18% minimum profit-margin floor on promotions with automatic suggested safe price.
- External suppliers NEVER have login access; all supply invoices are recorded internally by the Procurement Officer with scale weight variance and >5% price-hike alerts.

---

# System Architecture & Engineering Governance (Permanent Rules)

## 1. Single-Master Dual-Plane Database & Local-First Desktop Hub Rules
- **Cloud Operational Database (`hafsahnuts.com`):** PostgreSQL (Neon Dev/Prod) is the sole Cloud database for the Online Storefront, Customer Orders, Mobile Monitoring (Reports/Sales/Shifts), and Storefront CMS. NEVER rely on silent fallback to local JSON in Vercel production when Postgres reads fail.
- **Shop PC Local-First Desktop Hub (`v2.0.0+`):** On the single Shop PC running Electron Desktop, the local Next.js server (`http://127.0.0.1:3456`) runs authoritatively against durable **`node:sqlite` WAL (`hafsa-local.sqlite`)** (`HAFSA_LOCAL_SQLITE=1`), eliminating origin switching and enabling 100% offline operations (Login, POS, Scale, Printing, Shifts, Supply, Stocktake, Expenses, Accounting).
- **Pull-Before-Push Background Cloud Sync (`desktop/sync-engine.js` + `/api/desktop-sync`):** Synchronizes bidirectionally with Neon PostgreSQL when online — pulling new Online Orders, Reviews, VIP signups & newer Mobile CMS edits (`cmsUpdatedAt`) FIRST, reconciling stock algebraically, and pushing Shop PC sales, catalog, shifts, supply & GL with an In-Flight Cloud Online Order Race Guard.
- **Seed-Only JSON:** `data/store-db.json` is strictly an initial **Seed** file for bootstrapping empty installations.
- **Full-History SQL Reporting:** Historical reports (Trial Balance, General Ledger, Stock Card, Audit Logs, Sales Analytics) MUST query PostgreSQL directly via `src/core/queries/` (SQL aggregations) on Cloud, NEVER bounded in-memory hydration slices (`LIMIT 1500/2000/3000`).

## 2. Unified Financial & Inventory Command Engine (Non-Negotiable)
- **Strict Mutation Prohibition:** No API route (`src/app/api/**`) or UI component may directly mutate `product.stockKg`, treasury balances, general ledger entries, or VIP balances outside `src/core/commands/`.
- **6 Unified Commands:** Every financial or stock-affecting operation across ALL channels (POS, Online Storefront, Upsell, Offline Sync, Returns/Cancellations, Supply Invoices, Roasting/Stocktake Adjustments, Rider COD, Treasury Vouchers, VIP Adjustments, Shift Lifecycle) MUST execute through:
  1. `execute-sale` (POS, Online, Upsell, Offline Sync)
  2. `execute-return` (Full/Partial POS Return, Online Cancellation/Failure)
  3. `execute-supply` (Supply Invoices, Edits, Supplier Payments, WAC, >5% Price-Hike Alert)
  4. `execute-stock-ops` (Stocktake Adjustment, Roasting Batch Shrinkage, Warehouse Transfer)
  5. `execute-treasury` (Expenses, Partner Withdrawals, FIFO Credit Collection, Rider COD Custody, Vouchers, VIP Wallet)
  6. `execute-shift` (Open Shift, Drawer Movement, 2-Step Blind Close, Payment Reclassification)
- **7-Step Atomic Invariant Pipeline (Single SQL Transaction — Full Rollback on Error):**
  1. **Guard:** Auth + RBAC permission + Manager PIN (when required) + Accounting Period Lock (`getAccountingLockError`).
  2. **Idempotency:** Enforce `clientIdempotencyKey` / `idempotency_keys` to eliminate duplicates.
  3. **Authoritative Calculation:** Server-side pricing, tax, WAC cost, and 18% minimum profit-margin floor.
  4. **Inventory & Lots:** Deterministic row-locked (`FOR UPDATE`) stock update + immutable `stock_movements` + FEFO batch & BOM packaging update.
  5. **Treasury & Balances:** Atomic update to cash drawer / bank / wallet / customer credit (FIFO) / supplier payable / rider COD.
  6. **Double-Entry GL:** Automatic balanced Journal Entry (`totalDebit === totalCredit`), including roasting shrinkage & stocktake variance.
  7. **Loyalty & Audit:** VIP wallet update (delivered-only revenue recognition for online orders) + immutable `audit_logs` + single atomic `COMMIT`.

## 3. Clean Modular Monolith Architecture & File Size Governance
- **Strict One-Way Dependency Rule:**
  `app/api & features (UI)` → `core/commands & core/queries` → `core/domain (pure rules, zero UI/HTTP)` → `infra/db & infra/auth & infra/integrations`.
- **File Size Ceiling:** Target `<= 500` lines per file (hard cap `800` lines).
- **No Growing God Files:** NEVER add new features or logic into existing monolithic files (`src/app/admin/page.tsx`, `src/app/pos/page.tsx`, `src/app/api/pos/route.ts`, `AccountantIsolationPortal.tsx`, `AccountsAndPermissionsWorkspace.tsx`, `src/types/store.ts`). Always extract the touched area into its dedicated slice under `src/features/`, `src/core/`, or `src/infra/`.
- **Thin Controllers:** API routes under `src/app/api/` must remain thin controllers (`< 150` lines): validate input, verify auth/CSRF, invoke one command/query from `src/core/`, and return HTTP response.
- **No Dead/Duplicate Portals:** External `/supplier` login portal remains permanently disabled; redirect any legacy `/supplier` route to `/admin`.

## 4. Strict Build, Type-Safety & Verification Gate
- NEVER enable `typescript.ignoreBuildErrors: true` or `eslint.ignoreDuringBuilds: true` in `next.config.mjs` (to be removed permanently in Stage 0).
- Every task MUST pass `npx tsc --noEmit`, `npm run build`, and the canonical test suites before closure.
- Maintain only canonical tests (target 4 organized suites under `tests/` / `npm test`). Never leave throwaway `challenger_*`, `adversarial_*`, or ad-hoc stress scripts in `scripts/`.

## 5. Git Hygiene & Single-Goal Delivery Protocol
- One focused goal per session and per commit; never mix structural refactors with business-logic changes in the same commit.
- Never commit plaintext secrets/passwords, merge conflict markers, temporary `.tmp-*` folders, or unintended edits to `data/store-db.json`.
- Follow [`ARCHITECTURE_PLAN.md`](./ARCHITECTURE_PLAN.md) as the active staged roadmap for pre-launch hardening and modular decomposition.
