import React, { createContext, useContext, useState } from 'react';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [customer, setCustomer] = useState(null);
  const [note, setNote] = useState('');

  const addItem = (product) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.id === product.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { ...product, qty: 1, itemDiscount: 0 }];
    });
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((i) => i.id !== productId));
  };

  const updateQty = (productId, qty) => {
    const n = parseInt(qty, 10);
    if (isNaN(n) || n <= 0) { removeItem(productId); return; }
    setItems((prev) =>
      prev.map((i) => (i.id === productId ? { ...i, qty: n } : i))
    );
  };

  const updateItemDiscount = (productId, pct) => {
    setItems((prev) =>
      prev.map((i) => (i.id === productId ? { ...i, itemDiscount: Math.min(100, Math.max(0, pct)) } : i))
    );
  };

  const clearCart = () => {
    setItems([]);
    setDiscount(0);
    setCustomer(null);
    setNote('');
  };

  const subtotal = items.reduce((sum, i) => {
    const lineTotal = i.price * i.qty;
    return sum + lineTotal * (1 - (i.itemDiscount || 0) / 100);
  }, 0);

  const discountAmount = subtotal * (discount / 100);
  const total = subtotal - discountAmount;
  const itemCount = items.reduce((s, i) => s + i.qty, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        discount, setDiscount,
        customer, setCustomer,
        note, setNote,
        addItem, removeItem, updateQty, updateItemDiscount, clearCart,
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
