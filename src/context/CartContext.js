import React, { createContext, useContext, useState } from 'react';
import { isUnlimited } from '../utils/format';

const CartContext = createContext(null);

const hasStockLimit = (product) => !isUnlimited(product) && typeof product.stock === 'number';
const cap = (product, qty) => (hasStockLimit(product) ? Math.min(qty, product.stock) : qty);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);

  // Returns false when the item is already at its stock limit (nothing was added)
  const addItem = (product) => {
    const existing = items.find((i) => i.id === product.id);
    const nextQty = (existing ? existing.qty : 0) + 1;
    if (hasStockLimit(product) && nextQty > product.stock) return false;
    setItems((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) {
        // Refresh the stock fields in case the product was edited while it sat in the cart
        const { stock, unlimited_stock } = product;
        return prev.map((i) =>
          i.id === product.id ? { ...i, stock, unlimited_stock, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { ...product, qty: 1, itemDiscount: 0 }];
    });
    return true;
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((i) => i.id !== productId));
  };

  // Returns false when the requested qty was reduced to the stock limit
  const updateQty = (productId, qty) => {
    const n = parseInt(qty, 10);
    if (isNaN(n) || n <= 0) { removeItem(productId); return true; }
    const item = items.find((i) => i.id === productId);
    const capped = item ? cap(item, n) : n;
    setItems((prev) => prev.map((i) => (i.id === productId ? { ...i, qty: capped } : i)));
    return capped === n;
  };

  const updateItemDiscount = (productId, pct) => {
    setItems((prev) =>
      prev.map((i) => (i.id === productId ? { ...i, itemDiscount: Math.min(100, Math.max(0, pct)) } : i))
    );
  };

  // Replace the whole cart at once (used when resuming a parked bill)
  const loadItems = (next, nextDiscount = 0) => {
    setItems(next);
    setDiscount(nextDiscount);
  };

  const clearCart = () => {
    setItems([]);
    setDiscount(0);
  };

  const subtotal = items.reduce((sum, i) => {
    return sum + i.price * i.qty * (1 - (i.itemDiscount || 0) / 100);
  }, 0);

  const discountAmount = subtotal * (discount / 100);
  const total = subtotal - discountAmount;
  const itemCount = items.reduce((s, i) => s + i.qty, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        discount, setDiscount,
        addItem, removeItem, updateQty, updateItemDiscount, loadItems, clearCart,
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
