'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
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
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="lg:hidden bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-right cursor-pointer hover:bg-[#FAF6F0]/70 transition"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#F3ECE1] border border-[#E6DDD0] text-[#9A6836] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="font-cairo text-sm font-black text-[#231710] tabular-nums truncate">
              أصناف السلة ({cart.length}) — {cartSubtotal} {currency}
            </div>
            <div className="text-[11px] font-bold text-[#9A6836]">
              {expanded ? 'إخفاء قائمة الأصناف' : 'اضغط لعرض أو تعديل الأصناف'}
            </div>
          </div>
        </div>
        <span className="w-8 h-8 rounded-lg bg-[#FAF6F0] border border-[#E8E0D5] text-[#231710] flex items-center justify-center shrink-0">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-[#F0EAE0] space-y-2.5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={clearCart}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FDF2F0] text-[#B83B2B] border border-[#F2D6D0] text-xs font-bold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>تفريغ السلة</span>
            </button>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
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
      )}
    </div>
  );
}
