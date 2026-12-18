import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  lineNet, round2, round3, itemUnits, isWeighted, isUnlimited, priceFor,
} from '../utils/format';

const CartContext = createContext(null);

const NO_DISCOUNT = { type: 'percent', value: 0 };
const DEFAULT_PRICE_TYPE = 'wholesale';

// Unlimited-quantity products are never capped by stock
const hasStockLimit = (product) => !isUnlimited(product) && typeof product.stock === 'number';

// A fixed line discount can never be more than the (possibly lower, wholesale) unit price
const capDiscount = (line) => (
  line.discount_type === 'fixed' && line.discount_value > line.price
    ? { ...line, discount_value: line.price }
    : line
);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(NO_DISCOUNT); // whole-bill discount
  const [customer, setCustomerState] = useState(null); // null = walk-in
  // The bill's price type. Wholesale is the default: a product with a wholesale price is billed at it,
  // and one without falls back to its retail price. The bill's switch can change it to retail.
  const [priceType, setPriceTypeState] = useState(DEFAULT_PRICE_TYPE);
  // The latest values, for repriceCart (which is kept stable so screens can depend on it)
  const customerRef = useRef(null);
  const priceTypeRef = useRef(DEFAULT_PRICE_TYPE);
  useEffect(() => { customerRef.current = customer; }, [customer]);
  useEffect(() => { priceTypeRef.current = priceType; }, [priceType]);

  // Returns false when the stock limit would be passed (nothing was added)
  const addItem = (product, qty = 1) => {
    const existing = items.find((i) => i.id === product.id);
    const nextQty = round3((existing ? existing.qty : 0) + qty);
    if (hasStockLimit(product) && nextQty > product.stock) return false;
    setItems((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) {
        // Refresh the stock fields in case the product was edited while it sat in the cart
        const { stock, unlimited_stock } = product;
        return prev.map((i) =>
          i.id === product.id ? { ...i, stock, unlimited_stock, qty: round3(i.qty + qty) } : i
        );
      }
      // The product's own discount applies automatically and can be changed on the line
      return [...prev, capDiscount({
        ...priceFor(product, priceType),
        qty: round3(qty),
        discount_type: product.discount_type || 'percent',
        discount_value: product.discount_value || 0,
      })];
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
    const capped = hasStockLimit(item) ? Math.min(n, item.stock) : n;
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

  const applyPriceType = (type) => {
    priceTypeRef.current = type;
    setPriceTypeState(type);
    setItems((prev) => prev.map((i) => capDiscount(priceFor(i, type))));
  };

  // Switch the whole bill between retail and wholesale prices
  const setPriceType = (type) => applyPriceType(type === 'wholesale' ? 'wholesale' : 'retail');

  // The customer does not set the prices: the bill's Retail/Wholesale switch does
  const setCustomer = (next) => {
    customerRef.current = next || null;
    setCustomerState(next || null);
  };

  // Prices every line again (the business mode or product prices can change in Settings)
  const repriceCart = useCallback(() => {
    const type = priceTypeRef.current;
    setItems((prev) => prev.map((i) => capDiscount(priceFor(i, type))));
  }, []);

  // Replace the whole cart at once (used when resuming a parked bill)
  const loadItems = (next, nextDiscount, nextCustomer = null, nextPriceType = null) => {
    const type = nextPriceType === 'retail' ? 'retail' : DEFAULT_PRICE_TYPE;
    customerRef.current = nextCustomer;
    priceTypeRef.current = type;
    setPriceTypeState(type);
    setCustomerState(nextCustomer);
    setItems(next.map((i) => capDiscount(priceFor(i, type))));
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
    setCustomerState(null);
    customerRef.current = null;
    priceTypeRef.current = DEFAULT_PRICE_TYPE;
    setPriceTypeState(DEFAULT_PRICE_TYPE);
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
        customer, setCustomer, priceType, setPriceType,
        addItem, removeItem, updateQty, updateLineDiscount, loadItems, clearCart, repriceCart,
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
