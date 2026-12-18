// src/services/api.js
// Local-only data layer for MariaPOS Mobile. Everything is stored on the device.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  DEMO_PRODUCT_IMAGES,
} from './dummyData';
import {
  lineNet, setBusinessMode, localDateKey, parseDateKey, money, setCurrency, round2, round3, qtyLabel,
  itemUnits, isUnlimited, isLowStock, isOutOfStock, isExpired, expiryInfo,
  addDays, daysLate, DEFAULT_PAYMENT_DAYS, getBusinessMode, segmentOf,
} from '../utils/format';
import { paymentsOf, creditPortion, buildPayment } from '../utils/payments';
import { deleteProductImage, installBundledImage } from '../utils/productImages';

const KEYS = {
  products: '@mariapos_products_v1',
  sales: '@mariapos_sales_v1',
  customers: '@mariapos_customers_v1',
  creditBills: '@mariapos_credit_bills_v1',
  repayments: '@mariapos_repayments_v1',
  stockLog: '@mariapos_stock_log_v1',
  settings: '@mariapos_settings_v1',
  parkedCarts: '@mariapos_parked_carts_v1',
  expenses: '@mariapos_expenses_v1',
  printer: 'printer_config',
};
export const STORAGE_PARKED_CARTS = KEYS.parkedCarts;

const PIN_KEY = 'auth_pin';
const NAME_KEY = 'auth_name';

// ── Local Storage Helpers ──
async function getStored(key, fallback = []) {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return Array.isArray(fallback) ? [...fallback] : { ...fallback };
  return JSON.parse(raw);
}

// Throws on failure so a failed write is never reported as a success
async function saveStored(key, data) {
  await AsyncStorage.setItem(key, JSON.stringify(data));
}

// Writes several keys in one call so a sale/refund updates everything or nothing
async function multiSave(entries) {
  await AsyncStorage.multiSet(entries.map(([k, v]) => [k, JSON.stringify(v)]));
}

// Unique even when two records are created in the same millisecond
let idSeq = 0;
const uid = (prefix) => `${prefix}-${Date.now()}-${++idSeq}`;

// Short receipt number ("RCP-123456") from the clock. The last 6 digits repeat every ~17 minutes,
// so when that number is already used it takes more digits until it is unique.
export const uniqueReceiptNo = (prefix, records, now = Date.now()) => {
  const taken = new Set(records.map((r) => r.receipt_no));
  const digits = String(now);
  for (let n = 6; n <= digits.length; n += 1) {
    const no = `${prefix}-${digits.slice(-n)}`;
    if (!taken.has(no)) return no;
  }
  let i = 2;
  while (taken.has(`${prefix}-${digits}-${i}`)) i += 1;
  return `${prefix}-${digits}-${i}`;
};

const num = (v) => parseFloat(v) || 0;
const qtyNum = (v) => round3(parseFloat(v) || 0);
const threshold = (v) => (v === '' || v === undefined || v === null ? 5 : Math.max(0, qtyNum(v)));

// Every saved product goes through this, so its fields are always in the right shape
const cleanProduct = (p) => {
  const weighted = p.sell_by === 'weight';
  const expiry = (p.expiry_date || '').trim();
  if (expiry && !parseDateKey(expiry)) throw new Error('Enter the expiry date as YYYY-MM-DD.');
  const discountType = p.discount_type === 'fixed' ? 'fixed' : 'percent';
  const discountValue = Math.max(0, num(p.discount_value));
  if (discountType === 'percent' && discountValue > 100) throw new Error('Discount cannot exceed 100%.');
  if (discountType === 'fixed' && discountValue > num(p.price)) {
    throw new Error('Fixed discount cannot exceed the selling price.');
  }
  const wholesale = Math.max(0, num(p.wholesale_price));
  if (wholesale > 0 && discountType === 'fixed' && discountValue > wholesale) {
    throw new Error('Fixed discount cannot exceed the wholesale price.');
  }
  const caseSize = weighted || p.case_size === '' || p.case_size == null ? 0 : Number(p.case_size);
  if (!Number.isInteger(caseSize) || caseSize < 0) throw new Error('Pieces per case must be a whole number.');
  // Unlimited-quantity products are never counted, so their stock is kept at 0
  const unlimited = !!p.unlimited_stock;
  const stock = unlimited ? 0 : Math.max(0, qtyNum(p.stock));
  if (!weighted && !Number.isInteger(stock)) {
    throw new Error('Stock must be a whole number for products sold by piece.');
  }
  return {
    ...p,
    sell_by: weighted ? 'weight' : 'unit',
    unit: weighted ? p.unit || 'kg' : 'pcs',
    price: num(p.price),
    wholesale_price: wholesale, // 0 = no wholesale price, retail price is used
    case_size: caseSize >= 2 ? caseSize : 0, // pieces per case; 0 = not sold in cases
    cost: num(p.cost),
    unlimited_stock: unlimited,
    stock,
    low_stock_threshold: threshold(p.low_stock_threshold),
    expiry_date: expiry,
    discount_type: discountType,
    discount_value: discountValue,
    image: p.image || '',
  };
};

// ── Store settings ──
export const DEFAULT_SETTINGS = {
  store_name: 'MariaPOS',
  address: '',
  phone: '',
  footer: 'Thank you!',
  logo: '', // base64 PNG printed at the top of bills
  auto_print: true,
  currency: 'Rs.',
  orientation: 'auto', // 'auto' | 'portrait' | 'landscape'
  business_mode: 'retail', // 'retail' | 'distributor'
  bill_language: 'en', // 'en' | 'si' (Sinhala)
  areas: [], // area / route names the owner manages (distributor mode)
};

// Area names: trimmed, no blanks, no duplicates (ignoring case)
export const cleanAreas = (list) => {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((a) => String(a || '').trim())
    .filter((a) => a && !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
};

export const settingsApi = {
  get: async () => {
    const stored = await getStored(KEYS.settings, {});
    // Builds from before the merge saved the mode as business_type
    if (!stored.business_mode && stored.business_type) stored.business_mode = stored.business_type;
    const settings = { ...DEFAULT_SETTINGS, ...stored };
    settings.business_mode = settings.business_mode === 'distributor' ? 'distributor' : 'retail';
    settings.areas = cleanAreas(settings.areas);
    settings.bill_language = settings.bill_language === 'si' ? 'si' : 'en';
    setCurrency(settings.currency); // keep amount formatting in sync everywhere
    setBusinessMode(settings.business_mode);
    return settings;
  },
  save: async (patch) => {
    const next = { ...(await settingsApi.get()), ...patch };
    next.business_mode = next.business_mode === 'distributor' ? 'distributor' : 'retail';
    next.areas = cleanAreas(next.areas);
    next.bill_language = next.bill_language === 'si' ? 'si' : 'en';
    await saveStored(KEYS.settings, next);
    setCurrency(next.currency);
    setBusinessMode(next.business_mode);
    return next;
  },
};

// ── Auth API (local PIN, stored in the device keychain) ──
export const authApi = {
  isSetup: async () => !!(await SecureStore.getItemAsync(PIN_KEY)),

  setup: async ({ name, pin }) => {
    if (!/^\d{4,6}$/.test(pin || '')) throw new Error('PIN must be 4 to 6 digits.');
    await SecureStore.setItemAsync(PIN_KEY, pin);
    await SecureStore.setItemAsync(NAME_KEY, (name || '').trim() || 'Owner');
  },

  login: async (pin) => {
    const saved = await SecureStore.getItemAsync(PIN_KEY);
    if (!saved || saved !== pin) throw new Error('Incorrect PIN.');
    const name = (await SecureStore.getItemAsync(NAME_KEY)) || 'Owner';
    return {
      token: 'local-session',
      user: { id: 1, username: name, full_name: name, role: 'owner' },
    };
  },

  verifyPin: async (pin) => (await SecureStore.getItemAsync(PIN_KEY)) === pin,

  changePin: async (oldPin, newPin) => {
    if (!(await authApi.verifyPin(oldPin))) throw new Error('Current PIN is incorrect.');
    if (!/^\d{4,6}$/.test(newPin || '')) throw new Error('New PIN must be 4 to 6 digits.');
    await SecureStore.setItemAsync(PIN_KEY, newPin);
  },
};

// ── Data lifecycle ──
export const dataApi = {
  hasData: async () => {
    const keys = await AsyncStorage.multiGet([KEYS.products, KEYS.sales, KEYS.customers]);
    return keys.some(([, v]) => !!v);
  },

  startEmpty: async () => {
    await multiSave([
      [KEYS.products, []],
      [KEYS.customers, []],
      [KEYS.sales, []],
      [KEYS.creditBills, []],
    ]);
  },

  loadDemo: async () => {
    // Give each sample product its bundled photo. A photo that fails to copy is skipped,
    // so the sample data still loads (that product just shows the placeholder).
    const products = await Promise.all(INITIAL_PRODUCTS.map(async (p) => {
      const photo = DEMO_PRODUCT_IMAGES[p.id];
      if (!photo) return p;
      try {
        return { ...p, image: await installBundledImage(photo, `demo-${p.id}.jpg`) };
      } catch (e) {
        console.log(`Sample photo for ${p.id} could not be added:`, e);
        return p;
      }
    }));
    await multiSave([
      [KEYS.products, products],
      [KEYS.customers, []],
      [KEYS.sales, INITIAL_SALES],
      [KEYS.creditBills, []],
    ]);
  },

  // Wipes business data. Store settings, printer config, and the PIN are kept.
  clearAll: async () => {
    await AsyncStorage.multiRemove([
      KEYS.products, KEYS.sales, KEYS.customers, KEYS.creditBills,
      KEYS.repayments, KEYS.stockLog, KEYS.parkedCarts, KEYS.expenses,
    ]);
  },
};

// ── Expenses API ── (rent, electricity, wages, ...)
export const EXPENSE_CATEGORIES = ['Rent', 'Electricity', 'Wages', 'Transport', 'Supplies', 'Other'];

const cleanExpense = (e) => {
  const title = (e.title || '').trim();
  if (!title) throw new Error('Enter what the expense was for.');
  const amount = round2(num(e.amount));
  if (!(amount > 0)) throw new Error('Enter an amount greater than 0.');
  const date = (e.date || '').trim() || localDateKey(new Date());
  if (!parseDateKey(date)) throw new Error('Enter the date as YYYY-MM-DD.');
  return {
    title,
    amount,
    category: EXPENSE_CATEGORIES.includes(e.category) ? e.category : 'Other',
    date,
    note: (e.note || '').trim(),
  };
};

export const expensesApi = {
  // Newest first
  list: async () => {
    const list = await getStored(KEYS.expenses);
    return list.sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
  },

  create: async (data) => {
    const list = await getStored(KEYS.expenses);
    const expense = { ...cleanExpense(data), id: uid('exp'), created_at: new Date().toISOString() };
    list.push(expense);
    await saveStored(KEYS.expenses, list);
    return expense;
  },

  update: async (id, data) => {
    const list = await getStored(KEYS.expenses);
    const idx = list.findIndex((x) => x.id === id);
    if (idx === -1) throw new Error('Expense not found.');
    list[idx] = { ...list[idx], ...cleanExpense(data) };
    await saveStored(KEYS.expenses, list);
    return list[idx];
  },

  remove: async (id) => {
    const list = await getStored(KEYS.expenses);
    await saveStored(KEYS.expenses, list.filter((x) => x.id !== id));
  },
};

// ── Products API ──
const findBarcodeClash = (items, barcode, ownId) => {
  const code = (barcode || '').trim();
  if (!code) return null;
  return items.find((p) => p.id !== ownId && (p.barcode || '').trim() === code) || null;
};

export const productsApi = {
  list: async (search = '', category = '') => {
    let items = await getStored(KEYS.products);

    if (category && category !== 'All') {
      items = items.filter((p) => (p.category || '').toLowerCase() === category.toLowerCase());
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      );
    }

    return items;
  },

  get: async (id) => {
    const items = await getStored(KEYS.products);
    return items.find((p) => p.id === id) || null;
  },

  findByBarcode: async (code) => {
    const c = (code || '').trim();
    if (!c) return null;
    // iOS reports 12-digit UPC-A codes as 13-digit EAN-13 with a leading 0 (and some scanners
    // do the reverse), so treat "0" + UPC-A and the UPC-A itself as the same barcode
    const variants = new Set([c]);
    if (/^0\d{12}$/.test(c)) variants.add(c.slice(1));
    if (/^\d{12}$/.test(c)) variants.add(`0${c}`);
    const items = await getStored(KEYS.products);
    return (
      items.find((p) => variants.has((p.barcode || '').trim())) ||
      items.find((p) => (p.sku || '').trim().toLowerCase() === c.toLowerCase()) ||
      null
    );
  },

  create: async (data) => {
    const items = await getStored(KEYS.products);
    const clash = findBarcodeClash(items, data.barcode);
    if (clash) throw new Error(`Barcode already used by "${clash.name}".`);

    const newProduct = { ...cleanProduct(data), id: uid('prod') };
    items.unshift(newProduct);

    const entries = [[KEYS.products, items]];
    if (newProduct.stock > 0) {
      const log = await getStored(KEYS.stockLog);
      log.unshift({
        id: uid('sl'),
        product_id: newProduct.id,
        product_name: newProduct.name,
        delta: newProduct.stock,
        stock_after: newProduct.stock,
        reason: 'Opening stock',
        at: new Date().toISOString(),
      });
      entries.push([KEYS.stockLog, log]);
    }
    await multiSave(entries);
    return newProduct;
  },

  update: async (id, data) => {
    const items = await getStored(KEYS.products);
    const idx = items.findIndex((p) => p.id === id);
    if (idx === -1) return null;

    const clash = findBarcodeClash(items, data.barcode, id);
    if (clash) throw new Error(`Barcode already used by "${clash.name}".`);

    const prev = items[idx];
    items[idx] = cleanProduct({ ...prev, ...data });
    const unlimited = isUnlimited(items[idx]);

    const entries = [[KEYS.products, items]];
    if (items[idx].stock !== prev.stock) {
      const log = await getStored(KEYS.stockLog);
      log.unshift({
        id: uid('sl'),
        product_id: id,
        product_name: items[idx].name,
        delta: round3(items[idx].stock - prev.stock),
        stock_after: items[idx].stock,
        reason: unlimited ? 'Changed to unlimited quantity' : 'Edited in product form',
        at: new Date().toISOString(),
      });
      entries.push([KEYS.stockLog, log]);
    }
    await multiSave(entries);
    if (prev.image && prev.image !== items[idx].image) deleteProductImage(prev.image);
    return items[idx];
  },

  // Bulk import from CSV rows (see utils/productCsv). Rows are matched to existing products by
  // barcode, or by name when the row has no barcode (same as the desktop app).
  // mode 'skip' keeps existing products, 'update' overwrites them with the row's filled-in cells.
  // dryRun only works out what would happen, for the preview. Everything is saved in one write.
  importRows: async (rows, { mode = 'skip', dryRun = false } = {}) => {
    const items = await getStored(KEYS.products);
    const log = await getStored(KEYS.stockLog);
    const now = new Date().toISOString();
    const lower = (s) => (s || '').trim().toLowerCase();
    const seenBarcodes = new Map(); // barcode -> first row line in this file
    const results = [];
    const counts = { created: 0, updated: 0, skipped: 0, failed: 0 };
    const fail = (row, error) => { counts.failed += 1; results.push({ line: row.line, name: row.name, status: 'error', error }); };

    for (const row of rows) {
      if (row.error) { fail(row, row.error); continue; }
      const data = row.data;
      const barcode = (data.barcode || '').trim();
      if (barcode) {
        if (seenBarcodes.has(barcode)) { fail(row, `Same barcode as row ${seenBarcodes.get(barcode)}.`); continue; }
        seenBarcodes.set(barcode, row.line);
      }
      const existing = barcode
        ? items.find((p) => (p.barcode || '').trim() === barcode)
        : items.find((p) => !(p.barcode || '').trim() && lower(p.name) === lower(data.name));

      if (existing && mode === 'skip') {
        counts.skipped += 1;
        results.push({ line: row.line, name: row.name, status: 'skip' });
        continue;
      }
      try {
        if (existing) {
          const idx = items.indexOf(existing);
          const next = { ...cleanProduct({ ...existing, ...data }), id: existing.id };
          if (next.stock !== existing.stock) {
            log.unshift({
              id: uid('sl'), product_id: existing.id, product_name: next.name,
              delta: round3(next.stock - existing.stock), stock_after: next.stock, reason: 'CSV import', at: now,
            });
          }
          items[idx] = next;
          counts.updated += 1;
          results.push({ line: row.line, name: row.name, status: 'update' });
        } else {
          const created = { ...cleanProduct(data), id: uid('prod') };
          items.unshift(created);
          if (created.stock > 0) {
            log.unshift({
              id: uid('sl'), product_id: created.id, product_name: created.name,
              delta: created.stock, stock_after: created.stock, reason: 'Opening stock (CSV import)', at: now,
            });
          }
          counts.created += 1;
          results.push({ line: row.line, name: row.name, status: 'new' });
        }
      } catch (e) {
        fail(row, e.message);
      }
    }

    if (!dryRun && counts.created + counts.updated > 0) {
      await multiSave([[KEYS.products, items], [KEYS.stockLog, log]]);
    }
    return { ...counts, results };
  },

  remove: async (id) => {
    const all = await getStored(KEYS.products);
    await saveStored(KEYS.products, all.filter((p) => p.id !== id));
    deleteProductImage(all.find((p) => p.id === id)?.image);
    return { success: true };
  },

  // delta > 0 = restock, delta < 0 = write-off / correction
  adjustStock: async (id, delta, reason = '') => {
    const d = qtyNum(delta);
    if (!d) throw new Error('Enter a quantity other than zero.');
    const items = await getStored(KEYS.products);
    const idx = items.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found.');
    if (isUnlimited(items[idx])) throw new Error('This product has unlimited quantity; there is no stock to adjust.');
    if (items[idx].sell_by !== 'weight' && !Number.isInteger(d)) {
      throw new Error('Enter a whole number for products sold by piece.');
    }
    const next = round3(items[idx].stock + d);
    if (next < 0) throw new Error(`Only ${items[idx].stock} in stock; cannot remove ${-d}.`);
    items[idx].stock = next;

    const log = await getStored(KEYS.stockLog);
    log.unshift({
      id: uid('sl'),
      product_id: id,
      product_name: items[idx].name,
      delta: d,
      stock_after: next,
      reason: reason.trim() || (d > 0 ? 'Restock' : 'Stock correction'),
      at: new Date().toISOString(),
    });
    await multiSave([[KEYS.products, items], [KEYS.stockLog, log]]);
    return items[idx];
  },

  stockLog: async (productId) => {
    const log = await getStored(KEYS.stockLog);
    return log.filter((l) => l.product_id === productId).slice(0, 15);
  },

  fullStockLog: async () => getStored(KEYS.stockLog),
};

// ── Customers API ──
// ── Customers (shops) ──
const text = (v) => (v || '').trim();

// Validates and normalises the editable fields of a customer. Retail customers keep only
// name, phone, address and price type: no credit limit or payment terms.
const cleanCustomer = (data, segment) => {
  const name = text(data.name);
  if (!name) throw new Error(segment === 'distributor' ? 'Shop name is required.' : 'Customer name is required.');
  if (segment !== 'distributor') {
    return {
      name,
      contact_name: '',
      phone: text(data.phone),
      address: text(data.address),
      area: '',
      notes: text(data.notes),
      price_type: data.price_type === 'wholesale' ? 'wholesale' : 'retail',
      payment_days: null,
      credit_limit: null,
    };
  }
  const creditLimit = data.credit_limit === '' || data.credit_limit === undefined ? 10000 : num(data.credit_limit);
  if (creditLimit < 0) throw new Error('Credit limit cannot be negative.');
  const days = data.payment_days === '' || data.payment_days === undefined
    ? DEFAULT_PAYMENT_DAYS
    : parseInt(data.payment_days, 10);
  if (!(days >= 0) || days > 365) throw new Error('Payment days must be between 0 and 365.');
  return {
    name,
    contact_name: text(data.contact_name),
    phone: text(data.phone),
    address: text(data.address),
    area: text(data.area),
    notes: text(data.notes),
    price_type: data.price_type === 'wholesale' ? 'wholesale' : 'retail',
    payment_days: days,
    credit_limit: creditLimit,
  };
};

// Pays an amount towards a customer's oldest unpaid credit bills first (changes bills in place).
// Returns what went to each bill: [{ receipt_no, amount, remaining }]
const applyToOldestBills = (bills, customerId, amount) => {
  let left = amount;
  const applied = [];
  bills
    .filter((b) => b.customer_id === customerId && b.remaining_amount > 0)
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .forEach((bill) => {
      if (left <= 0) return;
      const applyNow = Math.min(bill.remaining_amount, left);
      bill.paid_amount = round2(bill.paid_amount + applyNow);
      bill.remaining_amount = round2(bill.remaining_amount - applyNow);
      bill.status = bill.remaining_amount <= 0.01 ? 'paid' : 'partial';
      left = round2(left - applyNow);
      applied.push({ receipt_no: bill.receipt_no, amount: round2(applyNow), remaining: bill.remaining_amount });
    });
  return applied;
};

export const customersApi = {
  // segment 'retail' | 'distributor' lists only that kind of customer; omit it for everyone
  list: async (search = '', segment = '') => {
    let list = await getStored(KEYS.customers);
    if (segment) list = list.filter((c) => segmentOf(c) === segment);
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((c) => [c.name, c.contact_name, c.area, c.phone]
        .some((f) => (f || '').toLowerCase().includes(q)));
    }
    return list;
  },

  get: async (id) => {
    const list = await getStored(KEYS.customers);
    return list.find((c) => c.id === id) || null;
  },

  create: async (data) => {
    const list = await getStored(KEYS.customers);
    // New customers join the list of the current business type
    const segment = data.segment === 'distributor' || data.segment === 'retail' ? data.segment : getBusinessMode();
    const newCust = {
      ...cleanCustomer(data, segment),
      segment,
      id: uid('cust'),
      created_at: new Date().toISOString(),
      credit_balance: 0,
      total_spent: 0,
    };
    list.unshift(newCust);
    await saveStored(KEYS.customers, list);
    return newCust;
  },

  update: async (id, data) => {
    const list = await getStored(KEYS.customers);
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    // Only the editable fields change; balances and totals are kept
    const segment = segmentOf(list[idx]);
    list[idx] = { ...list[idx], ...cleanCustomer({ ...list[idx], ...data }, segment), segment };
    await saveStored(KEYS.customers, list);
    return list[idx];
  },

  remove: async (id) => {
    const list = await getStored(KEYS.customers);
    const cust = list.find((c) => c.id === id);
    if (!cust) throw new Error('Customer not found');
    if ((cust.credit_balance || 0) > 0.009) {
      throw new Error('This customer still owes money. Record the repayment before deleting.');
    }
    await saveStored(KEYS.customers, list.filter((c) => c.id !== id));
    return { success: true };
  },

  allCreditBills: async () => getStored(KEYS.creditBills),

  // { [customerId]: { amount, count, days } } for customers with bills past their due date
  overdueSummary: async (now = new Date()) => {
    const [customers, bills] = await Promise.all([getStored(KEYS.customers), getStored(KEYS.creditBills)]);
    const byId = {};
    bills.forEach((b) => {
      const cust = customers.find((c) => c.id === b.customer_id);
      if (cust && segmentOf(cust) !== 'distributor') return; // retail customers have no due dates
      const late = daysLate(b, cust, now);
      if (!late) return;
      const s = byId[b.customer_id] || (byId[b.customer_id] = { amount: 0, count: 0, days: 0 });
      s.amount = round2(s.amount + b.remaining_amount);
      s.count += 1;
      s.days = Math.max(s.days, late);
    });
    return byId;
  },
  allRepayments: async () => getStored(KEYS.repayments),

  getCreditBills: async (customerId) => {
    const bills = await getStored(KEYS.creditBills);
    return bills.filter((b) => b.customer_id === customerId);
  },

  // Payments the customer made towards their credit, newest first
  getRepayments: async (customerId) => {
    const repayments = await getStored(KEYS.repayments);
    return repayments.filter((r) => r.customer_id === customerId);
  },

  recordRepayment: async ({
    customerId, amount, paymentMethod = 'Cash', reference = '', notes = '', cashier = '',
  }) => {
    const customers = await getStored(KEYS.customers);
    const bills = await getStored(KEYS.creditBills);
    const repayments = await getStored(KEYS.repayments);
    const custIdx = customers.findIndex((c) => c.id === customerId);
    if (custIdx === -1) throw new Error('Customer not found');

    const payAmount = parseFloat(amount);
    if (isNaN(payAmount) || payAmount <= 0) throw new Error('Invalid repayment amount');
    const balance = customers[custIdx].credit_balance || 0;
    if (payAmount > balance + 0.009) {
      throw new Error(`Amount exceeds the outstanding balance (${money(balance)}).`);
    }

    customers[custIdx].credit_balance = Math.max(0, round2(balance - payAmount));

    const applied = applyToOldestBills(bills, customerId, payAmount);

    const repaymentId = uid('pay');
    // Everything the payment receipt needs, so it can be printed again later
    const repayment = {
      id: repaymentId,
      receipt_no: uniqueReceiptNo('PAY', repayments),
      customer_id: customerId,
      customer_name: customers[custIdx].name,
      amount: round2(payAmount),
      method: paymentMethod,
      reference: reference.trim(),
      notes,
      cashier,
      balance_before: round2(balance),
      balance_after: customers[custIdx].credit_balance,
      applied,
      at: new Date().toISOString(),
    };
    repayments.unshift(repayment);

    await multiSave([
      [KEYS.customers, customers],
      [KEYS.creditBills, bills],
      [KEYS.repayments, repayments],
    ]);

    return {
      success: true, updated_balance: customers[custIdx].credit_balance, repayment_id: repaymentId, repayment,
    };
  },
};

// ── Sales History & Returns API ──
export const salesApi = {
  create: async (data) => {
    if (!Array.isArray(data.items) || data.items.length === 0) throw new Error('Cart is empty.');

    const products = await getStored(KEYS.products);
    const customers = await getStored(KEYS.customers);
    const bills = await getStored(KEYS.creditBills);
    const sales = await getStored(KEYS.sales);

    // Re-check stock and expiry against what is actually stored right now
    for (const cartItem of data.items) {
      if (!(cartItem.qty > 0)) throw new Error(`Enter a quantity for "${cartItem.name}".`);
      const prod = products.find((p) => p.id === cartItem.id);
      if (!prod) continue;
      if (isExpired(prod)) throw new Error(`"${prod.name}" expired on ${prod.expiry_date}.`);
      if (!isUnlimited(prod) && prod.stock < cartItem.qty - 0.0005) {
        throw new Error(
          prod.stock <= 0
            ? `"${prod.name}" is out of stock.`
            : `Only ${qtyLabel(prod, prod.stock)} of "${prod.name}" left in stock.`
        );
      }
    }

    const cIdx = data.customer_id ? customers.findIndex((c) => c.id === data.customer_id) : -1;
    // Validate the payment again here so a bad split can never be stored
    const payment = buildPayment(data.payment_rows || [], data.total, {
      customer: cIdx === -1 ? null : customers[cIdx],
    });
    if (payment.error) throw new Error(payment.error);
    const credit = creditPortion(payment);

    const saleId = uid('sale');
    // A receipt number already on another sale is never reused (refunds and reprints look sales up by it)
    const requested = data.receipt_no || data.receiptNo;
    const receiptNo = requested && !sales.some((s) => s.receipt_no === requested)
      ? requested
      : uniqueReceiptNo('RCP', sales);

    // Snapshot cost on each line so profit stays correct if the product cost changes later.
    // stock_untracked marks lines that took nothing from stock, so a return adds nothing back.
    const items = data.items.map((i) => {
      const prod = products.find((p) => p.id === i.id);
      return {
        ...i,
        cost: prod ? prod.cost || 0 : i.cost || 0,
        // The wholesale price at sale time: the Sinhala bill's profit (ලාභය) is measured from it
        wholesale_price: prod ? prod.wholesale_price || 0 : i.wholesale_price || 0,
        sku: prod?.sku || '',
        stock_untracked: isUnlimited(prod),
      };
    });

    const { payment_rows: _rows, ...saleData } = data;
    const saleRecord = {
      ...saleData,
      ...payment,
      items,
      id: saleId,
      receipt_no: receiptNo,
      created_at: new Date().toISOString(),
      status: 'completed',
    };
    sales.unshift(saleRecord);

    items.forEach((cartItem) => {
      const prod = products.find((p) => p.id === cartItem.id);
      if (prod && !cartItem.stock_untracked) {
        prod.stock = Math.max(0, round3(prod.stock - cartItem.qty));
      }
    });

    if (cIdx !== -1) {
      customers[cIdx].total_spent = (customers[cIdx].total_spent || 0) + data.total;
      saleRecord.previous_balance = round2(customers[cIdx].credit_balance || 0);
      if (credit > 0) {
        customers[cIdx].credit_balance = round2((customers[cIdx].credit_balance || 0) + credit);
        bills.unshift({
          id: uid('cb'),
          customer_id: data.customer_id,
          customer_name: data.customer_name || customers[cIdx].name,
          sale_id: saleId,
          receipt_no: receiptNo,
          date: saleRecord.created_at,
          // Only shops have payment terms, so only their bills get a due date
          ...(segmentOf(customers[cIdx]) === 'distributor' ? {
            payment_days: customers[cIdx].payment_days ?? DEFAULT_PAYMENT_DAYS,
            due_date: localDateKey(addDays(
              saleRecord.created_at, customers[cIdx].payment_days ?? DEFAULT_PAYMENT_DAYS
            )),
          } : {}),
          total_amount: credit,
          paid_amount: 0,
          remaining_amount: credit,
          status: 'pending',
        });
      }
      saleRecord.balance_after = round2(customers[cIdx].credit_balance || 0);
    }

    await multiSave([
      [KEYS.sales, sales],
      [KEYS.products, products],
      [KEYS.customers, customers],
      [KEYS.creditBills, bills],
    ]);

    return { success: true, receipt_no: receiptNo, sale_id: saleId, sale: saleRecord };
  },

  list: async (search = '', filter = 'All') => {
    const sales = await getStored(KEYS.sales);
    let list = [...sales];

    if (filter === 'Today') {
      const today = localDateKey(new Date());
      list = list.filter((s) => s.created_at && localDateKey(s.created_at) === today);
    } else if (filter === 'Credit') {
      list = list.filter((s) => creditPortion(s) > 0);
    } else if (filter === 'Refunded') {
      list = list.filter((s) => s.status === 'refunded' || s.status === 'partially_refunded');
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (s) =>
          (s.receipt_no && s.receipt_no.toLowerCase().includes(q)) ||
          (s.customer_name && s.customer_name.toLowerCase().includes(q)) ||
          (s.payment_method || '').toLowerCase().includes(q) ||
          paymentsOf(s).some((p) => `${p.method} ${p.reference || ''}`.toLowerCase().includes(q))
      );
    }

    return list;
  },

  get: async (id) => {
    const sales = await getStored(KEYS.sales);
    return sales.find((s) => s.id === id || s.receipt_no === id) || null;
  },

  // items: [{ id, qty }] to return. Omit to return everything still outstanding.
  // restock: false writes the goods off (damaged / expired) instead of putting them back in stock.
  // settle: 'balance' takes what is not owed on this bill off the customer's other unpaid bills
  // (recorded as a 'Return' repayment); 'cash' hands it back.
  refund: async (saleId, { reason = 'Customer Return', items, restock = true, settle = 'cash' } = {}) => {
    const sales = await getStored(KEYS.sales);
    const sale = sales.find((s) => s.id === saleId || s.receipt_no === saleId);
    if (!sale) throw new Error('Sale not found');
    if (sale.status === 'refunded') throw new Error('This transaction is already fully refunded.');

    const refundedQty = sale.refunded_qty || {};
    const outstanding = (line) => round3((line.qty || 0) - (refundedQty[line.id] || 0));

    const requested = (items && items.length > 0
      ? items
      : sale.items.map((l) => ({ id: l.id, qty: outstanding(l) }))
    ).filter((r) => r.qty > 0);
    if (requested.length === 0) throw new Error('Select at least one item to return.');

    const ratio = sale.subtotal > 0 ? sale.total / sale.subtotal : 1; // bill-level discount share
    let amount = 0;
    const returned = [];
    for (const r of requested) {
      const line = sale.items.find((l) => l.id === r.id);
      if (!line) throw new Error('Item not found on this sale.');
      const qty = Math.min(r.qty, outstanding(line));
      if (qty <= 0) throw new Error(`"${line.name}" is already returned.`);
      amount += lineNet({ ...line, qty }) * ratio;
      refundedQty[line.id] = round3((refundedQty[line.id] || 0) + qty);
      returned.push({ id: line.id, name: line.name, qty, sell_by: line.sell_by, unit: line.unit });
    }
    const allBack = sale.items.every((l) => outstanding(l) <= 0);
    const unrefunded = round2(sale.total - (sale.refunded_amount || 0));
    // Returning the last items gives back exactly what is left, with no rounding drift
    amount = allBack ? unrefunded : round2(Math.min(amount, unrefunded));

    sale.refunded_qty = refundedQty;
    sale.refunded_amount = round2((sale.refunded_amount || 0) + amount);
    sale.status = allBack ? 'refunded' : 'partially_refunded';
    sale.refund_reason = reason;
    sale.refunded_at = new Date().toISOString();
    sale.refunds = [...(sale.refunds || []), {
      at: sale.refunded_at, reason, amount, items: returned, restocked: restock,
    }];

    const entries = [[KEYS.sales, sales]];
    if (restock) {
      const products = await getStored(KEYS.products);
      returned.forEach((r) => {
        const prod = products.find((p) => p.id === r.id);
        const line = sale.items.find((l) => l.id === r.id);
        if (prod && !isUnlimited(prod) && !line?.stock_untracked) prod.stock = round3(prod.stock + r.qty);
      });
      entries.push([KEYS.products, products]);
    }

    // A return first cancels any unpaid credit from this sale; the rest is handed back
    let creditCancelled = 0;
    let balanceApplied = 0;
    if (sale.customer_id) {
      const customers = await getStored(KEYS.customers);
      const bills = await getStored(KEYS.creditBills);
      const cust = customers.find((c) => c.id === sale.customer_id);
      const bill = bills.find((b) => b.sale_id === sale.id);
      if (bill) {
        creditCancelled = round2(Math.min(bill.remaining_amount, amount));
        bill.total_amount = round2(bill.total_amount - creditCancelled);
        bill.remaining_amount = round2(bill.remaining_amount - creditCancelled);
        bill.status = bill.remaining_amount <= 0.01 ? 'paid' : bill.paid_amount > 0 ? 'partial' : 'pending';
      }
      if (cust) {
        cust.credit_balance = Math.max(0, round2((cust.credit_balance || 0) - creditCancelled));
        cust.total_spent = Math.max(0, round2((cust.total_spent || 0) - amount));

        // The rest of the return value pays off the customer's other bills instead of cash
        const rest = round2(amount - creditCancelled);
        if (settle === 'balance' && rest > 0 && cust.credit_balance > 0.009) {
          balanceApplied = round2(Math.min(rest, cust.credit_balance));
          cust.credit_balance = Math.max(0, round2(cust.credit_balance - balanceApplied));
          applyToOldestBills(bills, cust.id, balanceApplied);
          const repayments = await getStored(KEYS.repayments);
          repayments.unshift({
            id: uid('pay'),
            customer_id: cust.id,
            customer_name: cust.name,
            amount: balanceApplied,
            method: 'Return',
            reference: sale.receipt_no,
            notes: reason,
            at: sale.refunded_at,
          });
          entries.push([KEYS.repayments, repayments]);
        }
      }
      entries.push([KEYS.customers, customers], [KEYS.creditBills, bills]);
    }
    Object.assign(sale.refunds[sale.refunds.length - 1], {
      credit_cancelled: creditCancelled, balance_applied: balanceApplied,
    });

    await multiSave(entries);
    return {
      success: true, sale, amount, creditCancelled, balanceApplied, restocked: restock,
      handBack: round2(amount - creditCancelled - balanceApplied),
    };
  },
};

// ── Reports API (computed from stored sales) ──
const DAY = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function rangeBounds(range, from, to) {
  const now = new Date();
  const today = startOfDay(now);
  if (range === 'All Time') {
    return { start: new Date(2000, 0, 1), end: new Date(today.getTime() + DAY) };
  }
  if (range === 'Today') return { start: today, end: new Date(today.getTime() + DAY) };
  if (range === 'This Week') {
    const monday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
    return { start: monday, end: new Date(monday.getTime() + 7 * DAY) };
  }
  if (range === 'This Month') {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 1),
    };
  }
  const f = parseDateKey(from);
  const t = parseDateKey(to);
  if (!f || !t) throw new Error('Enter dates as YYYY-MM-DD.');
  if (t < f) throw new Error('"To" date is before "From" date.');
  if ((t - f) / DAY > 92) throw new Error('Custom range is limited to 93 days.');
  return { start: f, end: new Date(t.getTime() + DAY) };
}

export const NO_AREA = 'No area';

// Outstanding credit per area (current balances, not period-based), biggest first
const creditByArea = (customers) => {
  const byArea = {};
  customers.forEach((c) => {
    const owed = c.credit_balance || 0;
    if (owed <= 0.009) return;
    const name = (c.area || '').trim() || NO_AREA;
    const row = byArea[name] || (byArea[name] = { area: name, owed: 0, customers: 0 });
    row.owed += owed;
    row.customers += 1;
  });
  return Object.values(byArea).map((a) => ({ ...a, owed: round2(a.owed) })).sort((a, b) => b.owed - a.owed);
};

export const reportsApi = {
  // Customer-wise sales for the period, for one customer list ('retail' | 'distributor').
  // Sales are net of returns. Walk-in sales are added up separately.
  customers: async (range = 'Today', from = '', to = '', segment = 'retail', now = new Date()) => {
    const { start, end } = rangeBounds(range, from, to);
    const inRange = (iso) => {
      const t = new Date(iso).getTime();
      return t >= start.getTime() && t < end.getTime();
    };
    const [sales, customers, bills, repayments] = await Promise.all([
      getStored(KEYS.sales), getStored(KEYS.customers), getStored(KEYS.creditBills), getStored(KEYS.repayments),
    ]);
    const byId = Object.fromEntries(customers.map((c) => [c.id, c]));
    const rows = {};
    const rowFor = (id, name) => {
      if (!rows[id]) {
        const c = byId[id];
        rows[id] = {
          id, name: c?.name || name || 'Deleted customer', area: c?.area || '', bills: 0, sales: 0, credit: 0,
          received: 0, balance: c?.credit_balance || 0, overdue: 0, last_at: null, sales_list: [],
        };
      }
      return rows[id];
    };
    const walkIn = { bills: 0, sales: 0 };

    sales.forEach((s) => {
      if (!s.created_at || !inRange(s.created_at)) return;
      const net = round2((s.total || 0) - (s.refunded_amount || 0));
      const cust = s.customer_id ? byId[s.customer_id] : null;
      if (!s.customer_id) { walkIn.bills += 1; walkIn.sales = round2(walkIn.sales + net); return; }
      if (cust && segmentOf(cust) !== segment) return;
      const r = rowFor(s.customer_id, s.customer_name);
      r.bills += 1;
      r.sales = round2(r.sales + net);
      r.credit = round2(r.credit + creditPortion(s));
      if (!r.last_at || s.created_at > r.last_at) r.last_at = s.created_at;
      r.sales_list.push({
        id: s.id, receipt_no: s.receipt_no, at: s.created_at, total: net,
        refunded: s.refunded_amount || 0, credit: creditPortion(s), method: s.payment_method || 'Cash',
      });
    });

    // Money collected from customers in the period (a 'Return' is not money received)
    repayments.forEach((p) => {
      if (!inRange(p.at) || p.method === 'Return') return;
      const cust = byId[p.customer_id];
      if (cust && segmentOf(cust) !== segment) return;
      if (!cust && !rows[p.customer_id]) return;
      const r = rowFor(p.customer_id, p.customer_name);
      r.received = round2(r.received + p.amount);
    });

    const list = Object.values(rows);
    if (segment === 'distributor') {
      list.forEach((r) => {
        r.overdue = round2(bills
          .filter((b) => b.customer_id === r.id)
          .reduce((t, b) => t + (daysLate(b, byId[r.id], now) ? b.remaining_amount : 0), 0));
      });
    }
    list.forEach((r) => r.sales_list.sort((a, b) => (a.at < b.at ? 1 : -1)));
    list.sort((a, b) => b.sales - a.sales || b.received - a.received);

    const sum = (key) => round2(list.reduce((t, r) => t + r[key], 0));
    return {
      rows: list,
      walk_in: walkIn,
      totals: {
        customers: list.length, bills: list.reduce((t, r) => t + r.bills, 0),
        sales: sum('sales'), credit: sum('credit'), received: sum('received'),
        balance: round2(customers.filter((c) => segmentOf(c) === segment)
          .reduce((t, c) => t + (c.credit_balance || 0), 0)),
        overdue: sum('overdue'),
      },
    };
  },

  summary: async (range = 'Today', from = '', to = '') => {
    const { start, end } = rangeBounds(range, from, to);
    const sales = await getStored(KEYS.sales);
    const products = await getStored(KEYS.products);
    const customers = await getStored(KEYS.customers);
    const areaById = Object.fromEntries(customers.map((c) => [c.id, (c.area || '').trim()]));
    const areaSales = {};

    const costById = Object.fromEntries(products.map((p) => [p.id, p.cost || 0]));
    const inRange = (iso) => {
      const t = new Date(iso).getTime();
      return t >= start.getTime() && t < end.getTime();
    };

    // Chart buckets: hourly for a single day, otherwise one per day
    const hourly = range === 'Today';
    const bucketCount = hourly ? 24 : Math.round((end - start) / DAY);
    const series = new Array(bucketCount).fill(0);

    let revenue = 0, cost = 0, transactions = 0, itemsSold = 0;
    const payments = {};
    const top = {};

    for (const s of sales) {
      if (!s.created_at || !inRange(s.created_at)) continue;
      const ratio = s.subtotal > 0 ? s.total / s.subtotal : 1;
      const rq = s.refunded_qty || {};
      const net = Math.max(0, (s.total || 0) - (s.refunded_amount || 0));
      if (s.status !== 'refunded') transactions += 1;
      revenue += net;
      const areaName = (s.customer_id && areaById[s.customer_id]) || NO_AREA;
      const areaRow = areaSales[areaName] || (areaSales[areaName] = { area: areaName, revenue: 0, bills: 0 });
      areaRow.revenue += net;
      if (s.status !== 'refunded') areaRow.bills += 1;
      const share = s.total > 0 ? net / s.total : 0; // refunds reduce each method evenly
      for (const p of paymentsOf(s)) {
        payments[p.method] = (payments[p.method] || 0) + p.amount * share;
      }

      const created = new Date(s.created_at);
      const bucket = hourly ? created.getHours() : Math.floor((startOfDay(created) - start) / DAY);
      if (bucket >= 0 && bucket < bucketCount) series[bucket] += net;

      for (const l of s.items || []) {
        const qty = round3((l.qty || 0) - (rq[l.id] || 0));
        if (qty <= 0) continue;
        itemsSold += itemUnits(l, qty);
        const lineRevenue = lineNet({ ...l, qty }) * ratio;
        cost += qty * (l.cost ?? costById[l.id] ?? 0);
        const key = l.id || l.name;
        top[key] = top[key] || {
          id: key, name: l.name, sell_by: l.sell_by, unit: l.unit, qty_sold: 0, revenue: 0,
        };
        top[key].qty_sold = round3(top[key].qty_sold + qty);
        top[key].revenue += lineRevenue;
      }
    }

    const labels = series.map((_, i) => {
      if (hourly) return i % 4 === 0 ? `${i}h` : '';
      const d = new Date(start.getTime() + i * DAY);
      if (bucketCount <= 7) return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
      return i % Math.ceil(bucketCount / 6) === 0 ? String(d.getDate()) : '';
    });

    return {
      total_revenue: round2(revenue),
      total_transactions: transactions,
      total_items: itemsSold,
      avg_bill: transactions > 0 ? round2(revenue / transactions) : 0,
      gross_profit: round2(revenue - cost),
      payment_breakdown: Object.fromEntries(Object.entries(payments).map(([k, v]) => [k, round2(v)])),
      top_products: Object.values(top)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10)
        .map((p) => ({ ...p, revenue: round2(p.revenue) })),
      area_sales: Object.values(areaSales)
        .map((a) => ({ ...a, revenue: round2(a.revenue) }))
        .sort((a, b) => b.revenue - a.revenue),
      area_credit: creditByArea(customers),
      series: { labels, data: series.map(round2), unit: hourly ? 'hour' : 'day' },
      low_stock_items: products.filter(isLowStock),
      out_of_stock_items: products.filter(isOutOfStock),
      expiring_items: products
        .filter((p) => ['expired', 'soon'].includes(expiryInfo(p)?.status))
        .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)),
      period_label: `${localDateKey(start)} to ${localDateKey(new Date(end.getTime() - DAY))}`,
    };
  },
};
