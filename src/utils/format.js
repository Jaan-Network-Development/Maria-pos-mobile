// src/utils/format.js
// Shared money / quantity / discount / date helpers. All day boundaries use the device's local time.

// Currency symbol/code shown next to every amount. Set from Settings and loaded at startup.
let currency = 'Rs.';
export const getCurrency = () => currency;
export const setCurrency = (c) => { currency = (c || '').trim() || 'Rs.'; };

export const money = (n, decimals = 2) => `${currency} ${(parseFloat(n) || 0).toFixed(decimals)}`;

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// Quantities keep 3 decimals so weights can be entered to the gram
export const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// ── Units ──
export const WEIGHT_UNITS = ['kg', 'g', 'L'];
export const isWeighted = (item) => item?.sell_by === 'weight';
export const unitOf = (item) => (isWeighted(item) ? item.unit || 'kg' : 'pcs');
// "3" for counted items, "0.750 kg" for weighed ones
export const qtyLabel = (item, qty = item.qty) => {
  if (!isWeighted(item)) return String(round3(qty));
  const unit = unitOf(item);
  return `${unit === 'g' ? round3(qty) : (Number(qty) || 0).toFixed(3)} ${unit}`;
};
export const priceLabel = (item) =>
  `${money(item.price)}${isWeighted(item) ? ` / ${unitOf(item)}` : ''}`;
// A weighed line counts as one item; counted lines count every piece
export const itemUnits = (item, qty = item.qty) => (isWeighted(item) ? (qty > 0 ? 1 : 0) : qty || 0);

// ── Discounts ──
// type 'percent' = % off the line, 'fixed' = amount off each unit (per piece, or per kg/g/L)
export const lineDiscount = (item) => {
  const type = item.discount_type;
  if (type) return { type, value: Number(item.discount_value) || 0 };
  // Older sales and parked bills only stored a percentage
  return { type: 'percent', value: Number(item.itemDiscount ?? item.item_discount) || 0 };
};

export const lineGross = (item) => (parseFloat(item.price) || 0) * (item.qty || 0);

// Net amount of a cart / sale line after its own discount
export const lineNet = (item) => {
  const price = parseFloat(item.price) || 0;
  const { type, value } = lineDiscount(item);
  const unitNet = type === 'fixed'
    ? Math.max(0, price - value)
    : price * (1 - Math.min(100, Math.max(0, value)) / 100);
  return unitNet * (item.qty || 0);
};

export const discountLabel = (item) => {
  const { type, value } = lineDiscount(item);
  if (!value) return '';
  return type === 'fixed'
    ? `${money(value)} off${isWeighted(item) ? ` per ${unitOf(item)}` : ' each'}`
    : `${value}% off`;
};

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

// ── Stock & expiry ──
export const lowThreshold = (p) => Number(p.low_stock_threshold ?? 5);
export const isOutOfStock = (p) => (p.stock || 0) <= 0;
export const isLowStock = (p) => !isOutOfStock(p) && p.stock <= lowThreshold(p);

export const EXPIRY_WARNING_DAYS = 30;

// null when the product has no expiry date. A product is still sellable on its expiry date.
export const expiryInfo = (product, now = new Date()) => {
  const date = parseDateKey(product?.expiry_date);
  if (!date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((date - today) / 86400000);
  const status = days < 0 ? 'expired' : days <= EXPIRY_WARNING_DAYS ? 'soon' : 'ok';
  let label = `Exp ${product.expiry_date}`;
  if (days < 0) label = `Expired ${product.expiry_date}`;
  else if (days === 0) label = 'Expires today';
  else if (status === 'soon') label = `Expires in ${days} day${days === 1 ? '' : 's'}`;
  return { days, status, label };
};
export const isExpired = (p) => expiryInfo(p)?.status === 'expired';

export const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
