'use client';

import React from 'react';
import { X } from 'lucide-react';
import SupermarketReceiptModal from '@/components/SupermarketReceiptModal';
import InventoryAdjustmentModal from '@/components/admin/InventoryAdjustmentModal';
import RapidBarcodeCatalogModal from '@/modules/catalog/RapidBarcodeCatalogModal';
import AdminCommandPalette from '@/components/admin/AdminCommandPalette';
import type { AdminRole, Category, Order, Product, StoreSettings } from '@/types/store';
import { getProductStockUnitLabel } from '@/lib/pricing';
import { updateUrlQueryParams } from '@/lib/url-sync';
import type { AdminTab } from './admin.constants';
import type { AdminNavItem } from './AdminShellLayout';

interface AdminGlobalModalsProps {
  settings: StoreSettings;
  products: Product[];
  categories: Category[];
  orders: Order[];
  currencySymbol: string;
  currentRole: AdminRole;
  isFullAdmin: boolean;
  saving: boolean;
  canAccessAccounting: boolean;
  navItems: AdminNavItem[];
  selectedInvoiceOrder: Order | null;
  onCloseInvoiceOrder: () => void;
  isInventoryAdjustmentModalOpen: boolean;
  onCloseInventoryAdjustment: () => void;
  isRapidBarcodeModalOpen: boolean;
  rapidBarcodeInitialMode?: 'bind_existing' | 'new_and_csv';
  onCloseRapidBarcode: () => void;
  quickRestockProduct: Product | null;
  quickRestockQty: string;
  onQuickRestockQtyChange: (val: string) => void;
  onCloseQuickRestock: () => void;
  onConfirmQuickRestock: (e: React.FormEvent) => void;
  receiptPreviewOrder: Order | null;
  onCloseReceiptPreview: () => void;
  commandPaletteOpen: boolean;
  onCloseCommandPalette: () => void;
  onSelectTab: (tabId: AdminTab, extra?: Record<string, string | null>) => void;
  onJumpToOrder: (orderNumber: string) => void;
  onJumpToProduct: (productName: string) => void;
  updateStorePayload: (payload: Record<string, unknown>, successMsg: string) => Promise<boolean>;
  saveCatalogImportBatch?: (
    allMergedProducts: Product[],
    touchedProducts: Product[],
    categories: Category[],
    successMsg: string,
    source?: 'excel_import' | 'rapid_barcode' | 'product_edit'
  ) => Promise<boolean>;
  refreshStore: (opts?: { force?: boolean }) => Promise<void>;
}

export default function AdminGlobalModals({
  settings,
  products,
  categories,
  orders,
  currencySymbol,
  currentRole,
  isFullAdmin,
  saving,
  canAccessAccounting,
  navItems,
  selectedInvoiceOrder,
  onCloseInvoiceOrder,
  isInventoryAdjustmentModalOpen,
  onCloseInventoryAdjustment,
  isRapidBarcodeModalOpen,
  rapidBarcodeInitialMode = 'bind_existing',
  onCloseRapidBarcode,
  quickRestockProduct,
  quickRestockQty,
  onQuickRestockQtyChange,
  onCloseQuickRestock,
  onConfirmQuickRestock,
  receiptPreviewOrder,
  onCloseReceiptPreview,
  commandPaletteOpen,
  onCloseCommandPalette,
  onSelectTab,
  onJumpToOrder,
  onJumpToProduct,
  updateStorePayload,
  saveCatalogImportBatch,
  refreshStore: _refreshStore,
}: AdminGlobalModalsProps) {
  return (
    <>
      {selectedInvoiceOrder && (
        <SupermarketReceiptModal
          order={selectedInvoiceOrder}
          mode="receipt"
          showProfit={isFullAdmin || currentRole === 'accountant'}
          settings={settings}
          onClose={() => {
            onCloseInvoiceOrder();
            updateUrlQueryParams({ invoice: null });
          }}
        />
      )}

      <InventoryAdjustmentModal
        isOpen={isInventoryAdjustmentModalOpen}
        onClose={onCloseInventoryAdjustment}
        products={products}
        currentRole={currentRole}
      />

      <RapidBarcodeCatalogModal
        isOpen={isRapidBarcodeModalOpen}
        onClose={onCloseRapidBarcode}
        products={products}
        categories={categories}
        saving={saving}
        initialMode={rapidBarcodeInitialMode}
        onSaveCatalog={async (nextProducts, toastMsg, touchedProducts) => {
          if (saveCatalogImportBatch && touchedProducts && touchedProducts.length > 0) {
            return await saveCatalogImportBatch(
              nextProducts,
              touchedProducts,
              categories,
              toastMsg,
              rapidBarcodeInitialMode === 'new_and_csv' ? 'excel_import' : 'rapid_barcode'
            );
          }
          return await updateStorePayload({ products: nextProducts }, toastMsg);
        }}
      />

      {quickRestockProduct && (
        <div
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={onCloseQuickRestock}
        >
          <form
            onSubmit={onConfirmQuickRestock}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 border border-slate-200 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="font-cairo font-extrabold text-sm text-slate-900">
                  إعادة توفير الصنف في المخزون
                </h3>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {quickRestockProduct.name}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseQuickRestock}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                الكمية الجديدة المتوفرة ({getProductStockUnitLabel(quickRestockProduct)})
              </label>
              <div className="flex items-center gap-1.5">
                {['5', '10', '25', '50'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onQuickRestockQtyChange(preset)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition tabular-nums ${
                      quickRestockQty === preset
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0.1}
                step="any"
                autoFocus
                required
                value={quickRestockQty}
                onChange={(e) => onQuickRestockQtyChange(e.target.value)}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-300 focus:border-blue-600 rounded-xl px-3 py-2 text-sm font-black tabular-nums outline-none"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onCloseQuickRestock}
                className="flex-1 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'جاري التحديث...' : 'حفظ وإعادة التوفير'}
              </button>
            </div>
          </form>
        </div>
      )}

      {receiptPreviewOrder && receiptPreviewOrder.paymentReceiptImage && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={onCloseReceiptPreview}
        >
          <div
            className="bg-white rounded-2xl border border-[#E8E0D5] max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E8E0D5] flex items-center justify-between bg-[#FAF6F0]">
              <div>
                <h4 className="font-cairo font-bold text-sm text-[#231710]">
                  إيصال التحويل الإلكتروني — طلب #{receiptPreviewOrder.orderNumber}
                </h4>
                <p className="text-[11px] text-[#6B5A4E]">
                  {receiptPreviewOrder.customerName} • الإجمالي: {receiptPreviewOrder.total}{' '}
                  {settings.currencySymbol || 'ج.م'}
                  {receiptPreviewOrder.paymentReference ? ` • مرجع: ${receiptPreviewOrder.paymentReference}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseReceiptPreview}
                className="p-1.5 rounded-xl bg-white border border-[#E8E0D5] text-[#231710] hover:bg-[#231710] hover:text-white cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#18120E] flex items-center justify-center max-h-[75vh] overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={receiptPreviewOrder.paymentReceiptImage}
                alt={`إيصال تحويل طلب #${receiptPreviewOrder.orderNumber}`}
                className="max-w-full max-h-[68vh] object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}

      <AdminCommandPalette
        open={commandPaletteOpen}
        onClose={onCloseCommandPalette}
        navItems={navItems.map((n) => ({ id: n.id, label: n.label }))}
        orders={orders}
        products={products}
        currencySymbol={currencySymbol}
        canAccessAccounting={canAccessAccounting}
        onSelectTab={(tabId, extra) => onSelectTab(tabId as AdminTab, extra)}
        onSelectOrder={(ord) => onJumpToOrder(ord.orderNumber)}
        onSelectProduct={(prod) => onJumpToProduct(prod.name)}
      />
    </>
  );
}
