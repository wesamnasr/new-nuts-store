'use client';

import React from 'react';
import { GripVertical } from 'lucide-react';
import type {
  CartItem,
  Category,
  Order,
  OrderStatus,
  PaymentMethod,
  PosExpense,
  PosReturnItem,
  PosReturnRecord,
  PosShift,
  PrepMethodOption,
  Product,
  ProductAddonOption,
  Promotion,
  StoreFeatureFlags,
  StoreSettings,
} from '@/types/store';
import type { StickerPreviewData } from '@/components/SupermarketReceiptModal';
import PosActiveInvoiceSidebar from '@/components/pos/PosActiveInvoiceSidebar';
import PosDirectSalesPage from '@/components/pos/PosDirectSalesPage';
import PosBoxesPage from '@/components/pos/PosBoxesPage';
import PosCoffeeBlendPage from '@/components/pos/PosCoffeeBlendPage';
import PosInvoicesTablePage from '@/components/pos/PosInvoicesTablePage';
import PosOnlineOrdersPage from '@/components/pos/PosOnlineOrdersPage';
import PosShiftExpensesPage from '@/features/pos/expenses/PosShiftExpensesPage';
import type {
  PosInvoiceSourceFilter,
  PosOnlineDeliveryFilter,
  PosPageId,
  PosPrintMode,
} from './pos.types';

export interface PosWorkspaceBodyProps {
  activePage: PosPageId;
  setActivePage: (p: PosPageId) => void;
  syncPosUrl: (updates: Record<string, string | null>) => void;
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
  settings?: StoreSettings | null;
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
  activeShift: PosShift | null;
  isOnline: boolean;
  posExpenses: PosExpense[];
  posReturns: PosReturnRecord[];
  expenseCategories: Array<{ key: string; label: string }>;
  posLoading: boolean;
  availableRiders: Array<{ id: string; displayName?: string; username?: string }>;
  initialReturnOrder: Order | null;
  setInitialReturnOrder: (o: Order | null) => void;
  invoiceSourceFilter: PosInvoiceSourceFilter;
  setInvoiceSourceFilter: (f: PosInvoiceSourceFilter) => void;
  onlineDeliveryFilter: PosOnlineDeliveryFilter;
  setOnlineDeliveryFilter: (f: PosOnlineDeliveryFilter) => void;
  getPosAuthHeaders?: () => Record<string, string>;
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
      expense?: PosExpense | null;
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
  onAddExpense: (
    title: string,
    amount: number,
    category: string,
    notes?: string
  ) => Promise<{ ok: boolean; error?: string; expense?: PosExpense } | void>;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  onAssignRider: (orderId: string, riderId: string, riderName: string) => Promise<void>;
  onSettleRiderCod: (payload: { orderId?: string; settleAll?: boolean }) => Promise<void>;
}

export default function PosWorkspaceBody(p: PosWorkspaceBodyProps) {
  if (p.isSellingPage) {
    return (
      <div
        ref={p.splitContainerRef}
        className={`flex flex-col lg:flex-row gap-2.5 lg:gap-0 items-start w-full max-w-full overflow-x-clip ${
          p.isDraggingSplit ? 'select-none cursor-ew-resize' : ''
        }`}
      >
        <div
          style={{ '--pos-catalog-w': `${p.catalogWidthPct}%` } as React.CSSProperties}
          className="w-full max-w-full lg:shrink-0 lg:grow-0 lg:basis-[calc(var(--pos-catalog-w)-6px)] lg:w-[calc(var(--pos-catalog-w)-6px)] lg:max-w-[calc(var(--pos-catalog-w)-6px)] min-w-0 overflow-x-hidden lg:pl-1.5"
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
            salesMode={
              p.activePage === 'boxes'
                ? 'boxes'
                : p.activePage === 'coffee_blend'
                  ? 'coffee_blend'
                  : 'products'
            }
            onSelectSalesMode={(mode) => {
              if (mode === 'boxes') {
                p.setActivePage('boxes');
                p.syncPosUrl({ posPage: 'boxes', posSub: p.boxTab });
              } else if (mode === 'coffee_blend') {
                p.setActivePage('coffee_blend');
                p.syncPosUrl({ posPage: 'coffee_blend', posSub: p.coffeeTab });
              } else {
                p.setActivePage('direct_sales');
                p.syncPosUrl({ posPage: null, posSub: null });
              }
            }}
            enableCustomBoxes={p.featureFlags.enableCustomBoxes}
            enableCoffeeBlender={p.featureFlags.enableCoffeeBlender}
            boxesLabel={p.featureFlags.boxesModuleLabel || 'البوكسات'}
            coffeeLabel={p.featureFlags.blenderModuleLabel || 'توليف البن'}
            boxesViewSlot={
              <PosBoxesPage
                products={p.products}
                promotions={p.promotions}
                settings={p.settings}
                canSeeProfits={p.canSeeProfits}
                onAddPosItem={p.addPosItem}
                onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
                showToast={p.showToast}
                boxTab={p.boxTab}
                onChangeBoxTab={(t) => {
                  p.setBoxTab(t);
                  p.syncPosUrl({ posPage: 'boxes', posSub: t });
                }}
              />
            }
            coffeeViewSlot={
              <PosCoffeeBlendPage
                products={p.products}
                canSeeProfits={p.canSeeProfits}
                onAddPosItem={p.addPosItem}
                onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
                showToast={p.showToast}
                coffeeTab={p.coffeeTab}
                onChangeCoffeeTab={(t) => {
                  p.setCoffeeTab(t);
                  p.syncPosUrl({ posPage: 'coffee_blend', posSub: t });
                }}
              />
            }
          />
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="سحب لتغيير عرض منطقة المنتجات ومنطقة الفاتورة"
          title="اسحب يميناً أو يساراً لتغيير العرض — انقر مرتين للتوسيط 50/50"
          onPointerDown={(e) => {
            e.preventDefault();
            p.setIsDraggingSplit(true);
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            p.setIsDraggingSplit(true);
          }}
          onDoubleClick={() => p.updateCatalogSplitPct(50)}
          className="hidden lg:flex flex-col items-center justify-center w-3 shrink-0 self-stretch cursor-ew-resize touch-none group z-20"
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
          className={`w-full max-w-full lg:shrink-0 lg:grow-0 lg:basis-[calc(var(--pos-invoice-w)-6px)] lg:w-[calc(var(--pos-invoice-w)-6px)] lg:max-w-[calc(var(--pos-invoice-w)-6px)] min-w-0 overflow-x-hidden lg:pr-1.5 lg:sticky ${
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
          activeShift={p.activeShift}
          posReturns={p.posReturns}
          isOnline={p.isOnline}
          getPosAuthHeaders={p.getPosAuthHeaders}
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

      {p.activePage === 'shift_expenses' && (
        <PosShiftExpensesPage
          activeShift={p.activeShift}
          posExpenses={p.posExpenses}
          expenseCategories={p.expenseCategories}
          currency={p.currency}
          posLoading={p.posLoading}
          onAddExpense={p.onAddExpense}
          onPrintExpenseVoucher={(expense) =>
            p.openPrintPreview('expense', { expense, shift: p.activeShift })
          }
        />
      )}

      {p.activePage === 'online_orders' && (
        <PosOnlineOrdersPage
          onlineQueueOrders={p.onlineQueueOrders}
          onUpdateOrderStatus={p.onUpdateOrderStatus}
          onPrintOrderReceipt={(order) => p.openPrintPreview('receipt', { order, reprint: true })}
          onPrintPrepTicket={(order) => p.openPrintPreview('prep_ticket', { order })}
          onPrintSticker={(sticker) => p.openPrintPreview('sticker', { sticker })}
          onRefresh={() => void p.onRefreshPosData()}
          playCashierBeep={p.playCashierBeep}
          onAssignRider={p.onAssignRider}
          onSettleRiderCod={p.onSettleRiderCod}
          availableRiders={p.availableRiders}
          deliveryFilter={p.onlineDeliveryFilter}
          onChangeDeliveryFilter={p.setOnlineDeliveryFilter}
        />
      )}
    </div>
  );
}
