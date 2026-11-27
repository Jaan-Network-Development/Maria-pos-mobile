import React, { createContext, useContext, useState } from 'react';
import { lineNet, round2, round3, itemUnits, isWeighted } from '../utils/format';

const CartContext = createContext(null);

const NO_DISCOUNT = { type: 'percent', value: 0 };

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(NO_DISCOUNT); // whole-bill discount

  // Returns false when the stock limit would be passed (nothing was added)
  const addItem = (product, qty = 1) => {
    const existing = items.find((i) => i.id === product.id);
    const nextQty = round3((existing ? existing.qty : 0) + qty);
    if (typeof product.stock === 'number' && nextQty > product.stock) return false;
    setItems((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) {
        return prev.map((i) => (i.id === product.id ? { ...i, qty: round3(i.qty + qty) } : i));
      }
      // The product's own discount applies automatically and can be changed on the line
      return [...prev, {
        ...product,
        qty: round3(qty),
        discount_type: product.discount_type || 'percent',
        discount_value: product.discount_value || 0,
      }];
    });
    return true;
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((i) => i.id !== productId));
  };

  // Returns false when the requested qty was reduced to the stock limit
  const updateQty = (productId, qty) => {
    const item = items.find((i) => i.id === productId);
    if (!item) return true;
    const n = isWeighted(item) ? round3(parseFloat(qty)) : parseInt(qty, 10);
    if (!(n > 0)) { removeItem(productId); return true; }
    const capped = typeof item.stock === 'number' ? Math.min(n, item.stock) : n;
    setItems((prev) => prev.map((i) => (i.id === productId ? { ...i, qty: capped } : i)));
    return capped === n;
  };

  const updateLineDiscount = (productId, type, value) => {
    setItems((prev) => prev.map((i) => {
      if (i.id !== productId) return i;
      const max = type === 'fixed' ? Number(i.price) || 0 : 100;
      return { ...i, discount_type: type, discount_value: Math.min(max, Math.max(0, value || 0)) };
    }));
  };

  // Replace the whole cart at once (used when resuming a parked bill)
  const loadItems = (next, nextDiscount) => {
    setItems(next);
    // Bills parked by an older version stored the bill discount as a plain percentage
    setDiscount(
      typeof nextDiscount === 'number'
        ? { type: 'percent', value: nextDiscount }
        : nextDiscount || NO_DISCOUNT
    );
  };

  const clearCart = () => {
    setItems([]);
    setDiscount(NO_DISCOUNT);
  };

  const subtotal = round2(items.reduce((sum, i) => sum + lineNet(i), 0));
  const discountAmount = round2(
    discount.type === 'fixed'
      ? Math.min(subtotal, discount.value)
      : subtotal * (Math.min(100, discount.value) / 100)
  );
  const total = round2(subtotal - discountAmount);
  const itemCount = items.reduce((s, i) => s + itemUnits(i), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        discount, setDiscount,
        addItem, removeItem, updateQty, updateLineDiscount, loadItems, clearCart,
        subtotal, discountAmount, total, itemCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
