// src/utils/format.js
// Shared money / quantity / discount / date helpers. All day boundaries use the device's local time.

// Currency symbol/code shown next to every amount. Set from Settings and loaded at startup.
let currency = 'Rs.';
export const getCurrency = () => currency;

// ── Business mode ──
// 'retail' = a shop selling to walk-in customers. 'distributor' also turns on cases, wholesale
// prices, credit limits and payment terms, and area tracking. Kept here (like the currency) so every
// screen reads the same value; settingsApi keeps it in sync with the saved setting.
export const BUSINESS_MODES = [
  { key: 'retail', label: 'Retail shop', sub: 'Sell by piece or weight to walk-in customers' },
  { key: 'distributor', label: 'Distributor', sub: 'Cases, wholesale prices, credit limits and areas' },
];
let businessMode = 'retail';
const businessModeListeners = new Set();
export const setBusinessMode = (m) => {
  const next = m === 'distributor' ? 'distributor' : 'retail';
  if (next === businessMode) return;
  businessMode = next;
  businessModeListeners.forEach((fn) => fn(next));
};
export const getBusinessMode = () => businessMode;
// Called with the new mode whenever it changes. Returns an unsubscribe function.
export const onBusinessModeChange = (fn) => {
  businessModeListeners.add(fn);
  return () => businessModeListeners.delete(fn);
};
export const isDistributor = () => businessMode === 'distributor';
// Wholesale prices apply only in distributor mode
// Wholesale prices work in both modes: retail shops can sell to wholesale customers too
export const priceTypeOf = (customer) => (customer?.price_type === 'wholesale' ? 'wholesale' : 'retail');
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
// Each customer belongs to the retail list or the distributor (shops) list. Customers saved
// before the lists were split count as shops when they have shop details.
export const segmentOf = (c) => c?.segment
  || (c?.price_type === 'wholesale' || c?.area || c?.contact_name ? 'distributor' : 'retail');
// Credit limits and payment terms apply to distributor customers (shops) only
export const isShopCustomer = (c) => segmentOf(c) === 'distributor';

// ── Cases ──
// Products sold by piece can also come in cases (case_size pieces each). Stock, prices and
// quantities stay in pieces; cases only change how a quantity is entered and shown.
// Cases are a distributor feature; a retail shop always sells by piece (or weight)
export const caseSize = (item) => {
  if (isWeighted(item) || !isDistributor()) return 0; // cases are a distributor feature
  const n = parseInt(item?.case_size, 10);
  return n >= 2 ? n : 0;
};
export const splitCases = (item, qty = item.qty) => {
  const size = caseSize(item);
  const total = Math.max(0, Math.round(Number(qty) || 0));
  return size ? { cases: Math.floor(total / size), pieces: total % size } : { cases: 0, pieces: total };
};
// "2 cs + 5 pcs" for case products (compact: "2cs+5"), otherwise the same as qtyLabel
export const packLabel = (item, qty = item.qty, compact = false) => {
  if (!caseSize(item)) return qtyLabel(item, qty);
  const { cases, pieces } = splitCases(item, qty);
  if (!cases) return compact ? String(pieces) : `${pieces} pcs`;
  if (!pieces) return compact ? `${cases}cs` : `${cases} cs`;
  return compact ? `${cases}cs+${pieces}` : `${cases} cs + ${pieces} pcs`;
};

// ── Price types ──
// Wholesale customers pay the product's wholesale price; products without one fall back to retail.
export const PRICE_TYPES = [
  { key: 'retail', label: 'Retail' },
  { key: 'wholesale', label: 'Wholesale' },
];
export const retailPrice = (item) => Number(item?.retail_price ?? item?.price) || 0;
export const hasWholesale = (item) => (Number(item?.wholesale_price) || 0) > 0;
// The product (or cart line) priced for 'retail' or 'wholesale'
export const priceFor = (item, priceType = 'retail') => {
  const wholesale = priceType === 'wholesale' && hasWholesale(item);
  return {
    ...item,
    retail_price: retailPrice(item),
    price: wholesale ? Number(item.wholesale_price) : retailPrice(item),
    price_type: wholesale ? 'wholesale' : 'retail',
  };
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

// ── Credit due dates ──
export const DEFAULT_PAYMENT_DAYS = 30;
export const addDays = (d, n) => {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate() + n);
};
// Bills made before due dates existed are due the customer's payment days after the sale
export const dueDateKey = (bill, customer) => bill.due_date
  || localDateKey(addDays(bill.date, Number(customer?.payment_days ?? DEFAULT_PAYMENT_DAYS)));
// Whole days an unpaid bill is past its due date (0 = paid, or not due yet)
export const daysLate = (bill, customer, now = new Date()) => {
  if (!((bill.remaining_amount || 0) > 0.01)) return 0;
  const due = parseDateKey(dueDateKey(bill, customer));
  if (!due) return 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - due) / 86400000));
};

// ── Stock & expiry ──
// Products with unlimited quantity are never counted, capped, or reported as low / out of stock
export const isUnlimited = (p) => !!p?.unlimited_stock;
export const lowThreshold = (p) => Number(p.low_stock_threshold ?? 5);
export const isOutOfStock = (p) => !isUnlimited(p) && (p.stock || 0) <= 0;
export const isLowStock = (p) => !isUnlimited(p) && !isOutOfStock(p) && p.stock <= lowThreshold(p);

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
