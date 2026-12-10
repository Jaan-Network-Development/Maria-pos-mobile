// src/utils/format.js
// Shared money / date helpers. All day boundaries use the device's local time.

// Currency symbol/code shown next to every amount. Set from Settings and loaded at startup.
let currency = 'Rs.';
export const getCurrency = () => currency;
export const setCurrency = (c) => { currency = (c || '').trim() || 'Rs.'; };

export const money = (n, decimals = 2) => `${currency} ${(parseFloat(n) || 0).toFixed(decimals)}`;

export const itemDiscountOf = (item) => item.itemDiscount ?? item.item_discount ?? 0;

// Net amount of a cart / sale line after its own discount
export const lineNet = (item) =>
  (parseFloat(item.price) || 0) * (item.qty || 0) * (1 - itemDiscountOf(item) / 100);

// Products with unlimited quantity are never counted, capped, or reported as low / out of stock
export const isUnlimited = (p) => !!p?.unlimited_stock;
export const isOutOfStock = (p) => !isUnlimited(p) && p.stock <= 0;
export const isLowStock = (p) =>
  !isUnlimited(p) && p.stock > 0 && p.stock <= (p.low_stock_threshold || 5);

const pad = (n) => String(n).padStart(2, '0');

// YYYY-MM-DD in local time
export const localDateKey = (d) => {
  const date = d instanceof Date ? d : new Date(d);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Parse a YYYY-MM-DD string as a local date; returns null when invalid
export const parseDateKey = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((s || '').trim());
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return localDateKey(d) === s.trim() ? d : null;
};

export const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
