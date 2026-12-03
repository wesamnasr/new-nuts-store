'use client';

import React from 'react';
import { GripVertical } from 'lucide-react';
import type {
  Category,
  Order,
  OrderStatus,
  PaymentMethod,
  PosExpense,
  PosRegisterConfig,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  Promotion,
  StoreFeatureFlags,
} from '@/types/store';
import type { StickerPreviewData } from '@/components/SupermarketReceiptModal';
import PosActiveInvoiceSidebar from '@/components/pos/PosActiveInvoiceSidebar';
import PosDirectSalesPage from '@/components/pos/PosDirectSalesPage';
import PosBoxesPage from '@/components/pos/PosBoxesPage';
import PosCoffeeBlendPage from '@/components/pos/PosCoffeeBlendPage';
import PosInvoicesTablePage from '@/components/pos/PosInvoicesTablePage';
import PosShiftSummaryPage from '@/components/pos/PosShiftSummaryPage';
import PosOnlineOrdersPage from '@/components/pos/PosOnlineOrdersPage';
import type {
  PosInvoiceSourceFilter,
  PosOnlineDeliveryFilter,
  PosPageId,
  PosPrintMode,
} from './pos.types';
import type { CartItem } from '@/types/store';

export interface PosWorkspaceBodyProps {
  activePage: PosPageId;
  isSellingPage: boolean;
  isEmbeddedInAdmin: boolean;
  isAdminFocusMode: boolean;
  splitContainerRef: React.RefObject<HTMLDivElement | null>;
  isDraggingSplit: boolean;
  setIsDraggingSplit: (v: boolean) => void;
  catalogWidthPct: number;
  updateCatalogSplitPct: (pct: number) => void;
  products: Product[];
  categories: Category[];
  promotions: Promotion[];
  canSeeProfits: boolean;
  canAddProduct: boolean;
  selectedCategoryId: string;
  setSelectedCategoryId: (id: string) => void;
  featureFlags: StoreFeatureFlags;
  currency: string;
  prepMethods: PrepMethodOption[];
  productAddons: ProductAddonOption[];
  allowOutOfStockSale: boolean;
  boxTab: 'ready' | 'touch_builder';
  setBoxTab: (t: 'ready' | 'touch_builder') => void;
  coffeeTab: 'ready' | 'custom_bag';
  setCoffeeTab: (t: 'ready' | 'custom_bag') => void;
  invoiceSidebarProps: React.ComponentProps<typeof PosActiveInvoiceSidebar>;
  recentPosOrders: Order[];
  onlineQueueOrders: Order[];
  posShifts: PosShift[];
  activeShift: PosShift | null;
  openShifts: PosShift[];
  isOnline: boolean;
  posRegisters: PosRegisterConfig[];
  selectedRegisterId: string;
  onSelectRegisterId: (id: string) => Promise<void>;
  posExpenses: PosExpense[];
  posReturns: PosReturnRecord[];
  blindCloseActive: boolean;
  suggestedOpeningFloat: number;
  maxCashierExpenseWithoutPin: number;
  expenseCategories: Array<{ key: string; label: string }>;
  posLoading: boolean;
  defaultCashierName?: string;
  defaultCashierUsername?: string;
  requireEmployeeCredentials: boolean;
  availableRiders: Array<{ id: string; displayName?: string; username?: string }>;
  initialReturnOrder: Order | null;
  setInitialReturnOrder: (o: Order | null) => void;
  invoiceSourceFilter: PosInvoiceSourceFilter;
  setInvoiceSourceFilter: (f: PosInvoiceSourceFilter) => void;
  onlineDeliveryFilter: PosOnlineDeliveryFilter;
  setOnlineDeliveryFilter: (f: PosOnlineDeliveryFilter) => void;
  addPosItem: (item: CartItem) => void;
  onOpenQuickAddProduct: () => void;
  openPrintPreview: (
    mode: PosPrintMode,
    payload: {
      order?: Order | null;
      reprint?: boolean;
      sticker?: StickerPreviewData | null;
      shift?: PosShift | null;
      ret?: PosReturnRecord | null;
    }
  ) => void;
  onRefreshPosData: () => Promise<void>;
  playCashierBeep: (freq?: number, duration?: number) => void;
  showToast: (title: string, sub?: string) => void;
  onCreateReturn: (payload: {
    orderId: string;
    items: PosReturnItem[];
    refundMethod: PosReturnRecord['refundMethod'];
    reason?: string;
    customerPhone?: string;
    managerPin?: string;
  }) => Promise<PosReturnRecord | null>;
  onCorrectPaymentMethod: (payload: {
    orderId: string;
    newPaymentMethod: PaymentMethod;
    paymentReference?: string;
    managerPin?: string;
  }) => Promise<boolean>;
  onOpenNewShift: (
    cashierName: string,
    shiftPeriod: 'الوردية الصباحية' | 'الوردية المسائية' | 'وردية اليوم الكامل',
    openingCash: number,
    cupsOpeningCount?: number,
    packagingOpeningCounts?: Record<string, number>,
    credentials?: { employeeUsername?: string; employeePassword?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onCloseShift: (
    actualClosingCash: number,
    notes?: string,
    cupsActualRemaining?: number,
    floatCarriedForward?: number,
    packagingActualCounts?: Record<string, number>
  ) => Promise<void>;
  onAddExpense: (title: string, amount: number, category: string) => Promise<void>;
  onCashMovement: (payload: {
    movementType: 'cash_drop' | 'cash_topup';
    amount: number;
    reason: string;
  }) => Promise<void>;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onAssignRider: (orderId: string, riderId: string, riderName: string) => Promise<void>;
  onSettleRiderCod: (payload: { orderId?: string; settleAll?: boolean }) => Promise<void>;
}

export default function PosWorkspaceBody(p: PosWorkspaceBodyProps) {
  if (p.isSellingPage) {
    if (p.activePage === 'direct_sales') {
      return (
        <div
          ref={p.splitContainerRef}
          className={`flex flex-col lg:flex-row gap-2.5 lg:gap-0 items-start ${
            p.isDraggingSplit ? 'select-none cursor-ew-resize' : ''
          }`}
        >
          <div
            style={{ '--pos-catalog-w': `${p.catalogWidthPct}%` } as React.CSSProperties}
            className="w-full lg:w-[var(--pos-catalog-w)] min-w-0 lg:pl-1.5"
          >
            <PosDirectSalesPage
              products={p.products}
              categories={p.categories}
              canSeeProfits={p.canSeeProfits}
              onAddPosItem={p.addPosItem}
              onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
              showToast={p.showToast}
              playCashierBeep={p.playCashierBeep}
              selectedCategoryId={p.selectedCategoryId}
              onSelectCategoryId={p.setSelectedCategoryId}
              enableWeightScale={p.featureFlags.enableWeightScale}
              currencySymbol={p.currency}
              prepMethods={p.prepMethods}
              productAddons={p.productAddons}
              canAddProduct={p.canAddProduct}
              onOpenQuickAddProduct={p.onOpenQuickAddProduct}
              allowOutOfStockSale={p.allowOutOfStockSale}
            />
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="سحب لتغيير عرض منطقة المنتجات ومنطقة الفاتورة"
            title="اسحب لتغيير عرض منطقة المنتجات والفاتورة — انقر مرتين للتوسيط 50/50"
            onMouseDown={(e) => {
              e.preventDefault();
              p.setIsDraggingSplit(true);
            }}
            onDoubleClick={() => p.updateCatalogSplitPct(50)}
            className="hidden lg:flex flex-col items-center justify-center w-3 shrink-0 self-stretch cursor-ew-resize group z-20"
          >
            <div
              className={`sticky top-1/2 -translate-y-1/2 w-2.5 h-20 rounded-full border flex items-center justify-center transition ${
                p.isDraggingSplit
                  ? 'bg-[#231710] text-white border-[#231710] scale-110 shadow'
                  : 'bg-white text-[#8C7A6B] border-[#E0D5C6] group-hover:bg-[#231710] group-hover:text-white group-hover:border-[#231710]'
              }`}
            >
              <GripVertical className="w-3 h-3" />
            </div>
          </div>

          <div
            style={{ '--pos-invoice-w': `${100 - p.catalogWidthPct}%` } as React.CSSProperties}
            className={`w-full lg:w-[var(--pos-invoice-w)] min-w-0 lg:pr-1.5 lg:sticky ${
              p.isEmbeddedInAdmin && !p.isAdminFocusMode ? 'lg:top-[64px]' : 'lg:top-[52px]'
            } z-10`}
          >
            <PosActiveInvoiceSidebar {...p.invoiceSidebarProps} />
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col lg:flex-row gap-3 items-start">
        <div className="flex-1 min-w-0 w-full">
          {p.activePage === 'boxes' && (
            <PosBoxesPage
              products={p.products}
              promotions={p.promotions}
              canSeeProfits={p.canSeeProfits}
              onAddPosItem={p.addPosItem}
              onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
              showToast={p.showToast}
              boxTab={p.boxTab}
              onChangeBoxTab={p.setBoxTab}
            />
          )}
          {p.activePage === 'coffee_blend' && (
            <PosCoffeeBlendPage
              products={p.products}
              canSeeProfits={p.canSeeProfits}
              onAddPosItem={p.addPosItem}
              onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
              showToast={p.showToast}
              coffeeTab={p.coffeeTab}
              onChangeCoffeeTab={p.setCoffeeTab}
            />
          )}
        </div>
        <div
          className={`w-full lg:w-[44%] lg:shrink-0 min-w-0 lg:sticky ${
            p.isEmbeddedInAdmin && !p.isAdminFocusMode ? 'lg:top-[64px]' : 'lg:top-[52px]'
          } z-10`}
        >
          <PosActiveInvoiceSidebar {...p.invoiceSidebarProps} />
        </div>
      </div>
    );
  }

  return (
    <div>
      {p.activePage === 'invoices_table' && (
        <PosInvoicesTablePage
          recentPosOrders={p.recentPosOrders}
          onlineQueueOrders={p.onlineQueueOrders}
          posShifts={p.posShifts}
          activeShift={p.activeShift}
          posReturns={p.posReturns}
          isOnline={p.isOnline}
          canSeeProfits={p.canSeeProfits}
          requireManagerPin={!p.canSeeProfits}
          onReprintOrder={(order) => p.openPrintPreview('receipt', { order, reprint: true })}
          onPrintReturnReceipt={(ret) => p.openPrintPreview('return', { ret })}
          onCreateReturn={p.onCreateReturn}
          onCorrectPaymentMethod={p.onCorrectPaymentMethod}
          initialReturnOrder={p.initialReturnOrder}
          onClearInitialReturnOrder={() => p.setInitialReturnOrder(null)}
          onRefresh={p.onRefreshPosData}
          sourceFilter={p.invoiceSourceFilter}
          onChangeSourceFilter={p.setInvoiceSourceFilter}
        />
      )}

      {p.activePage === 'shift_summary' && (
        <PosShiftSummaryPage
          activeShift={p.activeShift}
          openShifts={p.openShifts}
          posRegisters={p.posRegisters}
          selectedRegisterId={p.selectedRegisterId}
          onSelectRegisterId={p.onSelectRegisterId}
          posShifts={p.posShifts}
          posExpenses={p.posExpenses}
          canSeeProfits={p.canSeeProfits}
          enableBlindShiftClose={p.blindCloseActive}
          suggestedOpeningFloat={p.suggestedOpeningFloat}
          maxCashierExpenseWithoutPin={p.maxCashierExpenseWithoutPin}
          expenseCategories={p.expenseCategories}
          posLoading={p.posLoading}
          defaultCashierName={p.defaultCashierName}
          defaultCashierUsername={p.defaultCashierUsername}
          requireEmployeeCredentials={p.requireEmployeeCredentials}
          onOpenNewShift={p.onOpenNewShift}
          onCloseShift={p.onCloseShift}
          onAddExpense={p.onAddExpense}
          onCashMovement={p.onCashMovement}
          onPrintShiftZReport={(shift) => p.openPrintPreview('zreport', { shift })}
        />
      )}

      {p.activePage === 'online_orders' && (
        <PosOnlineOrdersPage
          onlineQueueOrders={p.onlineQueueOrders}
          onUpdateOrderStatus={p.onUpdateOrderStatus}
          onPrintOrderReceipt={(order) => p.openPrintPreview('receipt', { order, reprint: true })}
          onPrintPrepTicket={(order) => p.openPrintPreview('prep_ticket', { order })}
          onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
          onRefresh={p.onRefreshPosData}
          playCashierBeep={p.playCashierBeep}
          deliveryFilter={p.onlineDeliveryFilter}
          onChangeDeliveryFilter={p.setOnlineDeliveryFilter}
          availableRiders={p.availableRiders}
          onAssignRider={p.onAssignRider}
          onSettleRiderCod={p.onSettleRiderCod}
        />
      )}
    </div>
  );
}
