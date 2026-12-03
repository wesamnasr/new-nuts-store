'use client';

import React from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import type { CartItem } from '@/types/store';

interface CheckoutMobileCartBarProps {
  cart: CartItem[];
  cartSubtotal: number;
  currency: string;
  clearCart: () => void;
  updateQuantity: (cartItemId: string, qty: number) => void;
  removeFromCart: (cartItemId: string) => void;
}

export default function CheckoutMobileCartBar({
  cart,
  cartSubtotal,
  currency,
  clearCart,
  updateQuantity,
  removeFromCart,
}: CheckoutMobileCartBarProps) {
  return (
    <div className="lg:hidden bg-white rounded-2xl p-4 border border-[#E8E0D5] space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-[#F0EAE0] pb-2.5">
        <div className="font-cairo text-sm font-black text-[#231710] tabular-nums">
          أصناف السلة ({cart.length}) — {cartSubtotal} {currency}
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF2F0] text-[#B83B2B] border border-[#F2D6D0] text-xs font-bold cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>تفريغ السلة</span>
        </button>
      </div>
      <div className="space-y-2 max-h-52 overflow-y-auto">
        {cart.map((item) => (
          <div
            key={item.cartItemId}
            className="flex items-center justify-between gap-2 bg-[#FAF6F0] p-2.5 rounded-xl border border-[#E8E0D5] text-xs"
          >
            <div className="min-w-0 flex-1">
              <div className="font-cairo font-bold text-[#231710] truncate">
                {item.productName}
              </div>
              <div className="text-[11px] text-[#6E5D4F] tabular-nums">
                {item.weightLabel} • {item.unitPrice * item.quantity} {currency}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                aria-label="تقليل الكمية"
                className="w-8 h-8 rounded-lg bg-white border border-[#E8E0D5] flex items-center justify-center text-[#231710] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center font-bold tabular-nums">{item.quantity}</span>
              <button
                type="button"
                onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                aria-label="زيادة الكمية"
                className="w-8 h-8 rounded-lg bg-white border border-[#E8E0D5] flex items-center justify-center text-[#231710] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => removeFromCart(item.cartItemId)}
                aria-label={`حذف ${item.productName}`}
                className="w-8 h-8 rounded-lg text-[#B83B2B] hover:bg-[#FDF2F0] flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
