/**
 * Unified Financial & Inventory Command Engine Barrel (`src/core/commands/index.ts`)
 *
 * Exports the 6 Canonical Commands + 7-Step Atomic Pipeline:
 *  1. `executeSale`     (POS, Online, Upsell, Offline Outbox Sync)
 *  2. `executeReturn`   (POS Partial/Full Return, Order Cancel/Edit/Delete/Status)
 *  3. `executeSupply`   (Supply Invoice Create/Approve/Edit/Delete, Supplier AP Payment, Purchase Return)
 *  4. `executeStockOps` (Stocktake Adjustment, Batch Count, Roasting Shrinkage, Warehouse Transfer, Catalog Sync)
 *  5. `executeTreasury` (Vouchers, Transfers, Reversals, Period Lock, Expenses, Credit FIFO, Rider COD, VIP Wallet, Manual GL)
 *  6. `executeShift`    (Open Shift, 2-Step Blind Close, Cash Movement, Payment Reclass, Drawer Security)
 */

export {
  CommandError,
  buildCommandActor,
  assertAccountingPeriodOpen,
  assertManagerPinOrAdmin,
  executeAtomicCommand,
  commandErrorToResponse,
  type CommandActor,
  type AtomicCommandOptions,
} from './pipeline';

export { executeSale, type SaleCommand } from './execute-sale';
export { executeReturn, type ReturnCommand } from './execute-return';
export { executeSupply, type SupplyCommand } from './execute-supply';
export {
  executeStockOps,
  ADJUSTMENT_REASON_LABELS,
  syncCatalogProductsStockInTx,
  type StockOpsCommand,
} from './execute-stock-ops';
export { executeTreasury, type TreasuryCommand } from './execute-treasury';
export { executeShift, type ShiftCommand } from './execute-shift';
