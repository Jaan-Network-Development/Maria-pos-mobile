// src/services/api.js
// Complete API & Storage client for MariaPOS Mobile
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  INITIAL_PRODUCTS,
  DUMMY_REPORTS,
  INITIAL_CUSTOMERS,
  INITIAL_SALES,
  INITIAL_CREDIT_BILLS,
  INITIAL_SHIFT,
  INITIAL_EXPENSES,
} from './dummyData';

const BASE_URL = 'https://maria-cloud.jaan.lk/api';

const STORAGE_PRODUCTS_KEY = '@mariapos_products_v1';
const STORAGE_SALES_KEY = '@mariapos_sales_v1';
const STORAGE_CUSTOMERS_KEY = '@mariapos_customers_v1';
const STORAGE_CREDIT_BILLS_KEY = '@mariapos_credit_bills_v1';
const STORAGE_SHIFT_KEY = '@mariapos_shift_v1';
const STORAGE_EXPENSES_KEY = '@mariapos_expenses_v1';

let _authToken = null;

export function setAuthToken(token) {
  _authToken = token;
}

// ── HTTP Request with short timeout ──
async function request(method, path, body = null, timeoutMs = 3500) {
  const headers = {
    'Content-Type': 'application/json',
    ...(_authToken ? { Authorization: `Bearer ${_authToken}` } : {}),
  };

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${BASE_URL}${path}`, { ...options, signal: controller.signal });
    clearTimeout(timer);

    if (res.status === 401) throw new Error('UNAUTHORIZED');
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { msg = (await res.json()).message || msg; } catch (_) {}
      throw new Error(msg);
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

// ── Local Storage Helpers ──
async function getStored(key, initialData) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) return JSON.parse(raw);
    await AsyncStorage.setItem(key, JSON.stringify(initialData));
    return Array.isArray(initialData) ? [...initialData] : { ...initialData };
  } catch {
    return Array.isArray(initialData) ? [...initialData] : { ...initialData };
  }
}

async function saveStored(key, data) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`Failed saving ${key}`, e);
  }
}

// ── Auth API ──
export const authApi = {
  login: async (username, password) => {
    try {
      return await request('POST', '/auth/login', { username, password });
    } catch {
      return {
        token: 'demo-jwt-token-active',
        user: {
          id: 1,
          username: username.trim() || 'admin',
          full_name: username.toLowerCase() === 'admin' ? 'Administrator' : username,
          role: 'admin',
          store_name: 'MariaPOS Store 01',
        },
      };
    }
  },
  logout: async () => {
    try {
      return await request('POST', '/auth/logout');
    } catch {
      return { success: true };
    }
  },
};

// ── Products API ──
export const productsApi = {
  list: async (search = '', category = '') => {
    try {
      const remote = await request('GET', `/products?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`);
      if (Array.isArray(remote) && remote.length > 0) return remote;
      if (remote && Array.isArray(remote.products) && remote.products.length > 0) return remote.products;
    } catch {}

    let items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);

    if (category && category !== 'All') {
      items = items.filter(
        (p) => (p.category || '').toLowerCase() === category.toLowerCase()
      );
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
    try {
      return await request('GET', `/products/${id}`);
    } catch {}
    const items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
    return items.find((p) => p.id === id) || null;
  },

  create: async (data) => {
    try {
      return await request('POST', '/inventory/product', data);
    } catch {}
    const items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
    const newProduct = {
      ...data,
      id: `prod-${Date.now()}`,
      price: parseFloat(data.price) || 0,
      cost: parseFloat(data.cost) || 0,
      stock: parseInt(data.stock) || 0,
      low_stock_threshold: parseInt(data.low_stock_threshold) || 5,
    };
    items.unshift(newProduct);
    await saveStored(STORAGE_PRODUCTS_KEY, items);
    return newProduct;
  },

  update: async (id, data) => {
    try {
      return await request('PUT', `/inventory/product/${id}`, data);
    } catch {}
    const items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
    const idx = items.findIndex((p) => p.id === id);
    if (idx !== -1) {
      items[idx] = {
        ...items[idx],
        ...data,
        price: parseFloat(data.price ?? items[idx].price) || 0,
        cost: parseFloat(data.cost ?? items[idx].cost) || 0,
        stock: parseInt(data.stock ?? items[idx].stock) || 0,
        low_stock_threshold: parseInt(data.low_stock_threshold ?? items[idx].low_stock_threshold) || 5,
      };
      await saveStored(STORAGE_PRODUCTS_KEY, items);
      return items[idx];
    }
    return null;
  },

  remove: async (id) => {
    try {
      return await request('DELETE', `/inventory/product/${id}`);
    } catch {}
    let items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
    items = items.filter((p) => p.id !== id);
    await saveStored(STORAGE_PRODUCTS_KEY, items);
    return { success: true };
  },

  resetDefaults: async () => {
    await saveStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
    return [...INITIAL_PRODUCTS];
  },
};

// ── Customers API ──
export const customersApi = {
  list: async (search = '') => {
    let list = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone && c.phone.includes(q))
      );
    }
    return list;
  },

  get: async (id) => {
    const list = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
    return list.find((c) => c.id === id) || null;
  },

  create: async (data) => {
    const list = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
    const newCust = {
      ...data,
      id: `cust-${Date.now()}`,
      credit_limit: parseFloat(data.credit_limit) || 10000.00,
      credit_balance: 0.00,
      total_spent: 0.00,
    };
    list.unshift(newCust);
    await saveStored(STORAGE_CUSTOMERS_KEY, list);
    return newCust;
  },

  update: async (id, data) => {
    const list = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
    const idx = list.findIndex((c) => c.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...data };
      await saveStored(STORAGE_CUSTOMERS_KEY, list);
      return list[idx];
    }
    return null;
  },

  getCreditBills: async (customerId) => {
    const bills = await getStored(STORAGE_CREDIT_BILLS_KEY, INITIAL_CREDIT_BILLS);
    return bills.filter((b) => b.customer_id === customerId);
  },

  recordRepayment: async ({ customerId, amount, paymentMethod = 'Cash', notes = '' }) => {
    const customers = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
    const bills = await getStored(STORAGE_CREDIT_BILLS_KEY, INITIAL_CREDIT_BILLS);
    const custIdx = customers.findIndex((c) => c.id === customerId);
    if (custIdx === -1) throw new Error('Customer not found');

    const payAmount = parseFloat(amount);
    if (isNaN(payAmount) || payAmount <= 0) throw new Error('Invalid repayment amount');

    // Deduct from customer credit balance
    customers[custIdx].credit_balance = Math.max(0, customers[custIdx].credit_balance - payAmount);
    await saveStored(STORAGE_CUSTOMERS_KEY, customers);

    // Apply towards oldest unpaid credit bills
    let remainingToApply = payAmount;
    for (let bill of bills) {
      if (bill.customer_id === customerId && bill.remaining_amount > 0 && remainingToApply > 0) {
        const applyNow = Math.min(bill.remaining_amount, remainingToApply);
        bill.paid_amount += applyNow;
        bill.remaining_amount -= applyNow;
        bill.status = bill.remaining_amount <= 0.01 ? 'paid' : 'partial';
        remainingToApply -= applyNow;
      }
    }
    await saveStored(STORAGE_CREDIT_BILLS_KEY, bills);

    // If paid by cash, record into active shift
    if (paymentMethod === 'Cash') {
      try {
        await shiftApi.cashIn({
          amount: payAmount,
          reason: `Credit repayment from ${customers[custIdx].name}`,
        });
      } catch (_) {}
    }

    return {
      success: true,
      updated_balance: customers[custIdx].credit_balance,
      repayment_id: `pay-${Date.now()}`,
    };
  },
};

// ── Sales History & Returns API ──
export const salesApi = {
  create: async (data) => {
    const saleId = `sale-${Date.now()}`;
    const receiptNo = data.receiptNo || `REC-${Date.now().toString().slice(-6)}`;
    const saleRecord = {
      ...data,
      id: saleId,
      receipt_no: receiptNo,
      created_at: new Date().toISOString(),
      status: 'completed',
    };

    // 1. Save sale history
    const sales = await getStored(STORAGE_SALES_KEY, INITIAL_SALES);
    sales.unshift(saleRecord);
    await saveStored(STORAGE_SALES_KEY, sales);

    // 2. Deduct product stock
    try {
      const items = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
      if (Array.isArray(data.items)) {
        data.items.forEach((cartItem) => {
          const prod = items.find((p) => p.id === cartItem.id);
          if (prod) {
            prod.stock = Math.max(0, prod.stock - (cartItem.qty || 1));
          }
        });
        await saveStored(STORAGE_PRODUCTS_KEY, items);
      }
    } catch (e) {
      console.warn('Failed updating inventory from sale', e);
    }

    // 3. If credit sale, update customer balance & create credit bill
    if (data.payment_method === 'Credit' && data.customer_id) {
      try {
        const customers = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
        const cIdx = customers.findIndex((c) => c.id === data.customer_id);
        if (cIdx !== -1) {
          customers[cIdx].credit_balance = (customers[cIdx].credit_balance || 0) + data.total;
          customers[cIdx].total_spent = (customers[cIdx].total_spent || 0) + data.total;
          await saveStored(STORAGE_CUSTOMERS_KEY, customers);
        }

        const bills = await getStored(STORAGE_CREDIT_BILLS_KEY, INITIAL_CREDIT_BILLS);
        bills.unshift({
          id: `cb-${Date.now()}`,
          customer_id: data.customer_id,
          customer_name: data.customer_name || 'Customer',
          sale_id: saleId,
          receipt_no: receiptNo,
          date: new Date().toISOString(),
          total_amount: data.total,
          paid_amount: 0.00,
          remaining_amount: data.total,
          status: 'pending',
        });
        await saveStored(STORAGE_CREDIT_BILLS_KEY, bills);
      } catch (e) {
        console.warn('Failed saving credit bill', e);
      }
    } else if (data.customer_id) {
      // Update customer total spend
      try {
        const customers = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
        const cIdx = customers.findIndex((c) => c.id === data.customer_id);
        if (cIdx !== -1) {
          customers[cIdx].total_spent = (customers[cIdx].total_spent || 0) + data.total;
          await saveStored(STORAGE_CUSTOMERS_KEY, customers);
        }
      } catch (_) {}
    }

    // 4. If cash sale, update active shift cash
    if (data.payment_method === 'Cash') {
      try {
        const shift = await shiftApi.getCurrent();
        if (shift && shift.status === 'open') {
          shift.cash_sales = (shift.cash_sales || 0) + data.total;
          await saveStored(STORAGE_SHIFT_KEY, shift);
        }
      } catch (_) {}
    }

    return { success: true, receipt_no: receiptNo, sale_id: saleId };
  },

  list: async (search = '', filter = 'All') => {
    const sales = await getStored(STORAGE_SALES_KEY, INITIAL_SALES);
    let list = [...sales];

    if (filter === 'Today') {
      const todayStr = new Date().toISOString().slice(0, 10);
      list = list.filter((s) => (s.created_at || '').slice(0, 10) === todayStr);
    } else if (filter === 'Credit') {
      list = list.filter((s) => s.payment_method === 'Credit');
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (s) =>
          (s.receipt_no && s.receipt_no.toLowerCase().includes(q)) ||
          (s.customer_name && s.customer_name.toLowerCase().includes(q)) ||
          (s.payment_method && s.payment_method.toLowerCase().includes(q))
      );
    }

    return list;
  },

  get: async (id) => {
    const sales = await getStored(STORAGE_SALES_KEY, INITIAL_SALES);
    return sales.find((s) => s.id === id || s.receipt_no === id) || null;
  },

  refund: async (saleId, { reason = 'Customer Return', items = [] }) => {
    const sales = await getStored(STORAGE_SALES_KEY, INITIAL_SALES);
    const saleIdx = sales.findIndex((s) => s.id === saleId || s.receipt_no === saleId);
    if (saleIdx === -1) throw new Error('Sale not found');

    const targetSale = sales[saleIdx];
    if (targetSale.status === 'refunded') {
      throw new Error('This transaction is already refunded.');
    }

    // 1. Mark sale as refunded
    targetSale.status = 'refunded';
    targetSale.refund_reason = reason;
    targetSale.refunded_at = new Date().toISOString();
    await saveStored(STORAGE_SALES_KEY, sales);

    // 2. Return items back to stock
    try {
      const products = await getStored(STORAGE_PRODUCTS_KEY, INITIAL_PRODUCTS);
      const itemsToRestock = items.length > 0 ? items : targetSale.items;
      itemsToRestock.forEach((i) => {
        const prod = products.find((p) => p.id === i.id || p.name === i.name);
        if (prod) {
          prod.stock += (i.qty || 1);
        }
      });
      await saveStored(STORAGE_PRODUCTS_KEY, products);
    } catch (e) {
      console.warn('Failed restoring inventory on refund', e);
    }

    // 3. If credit sale, reverse credit balance
    if (targetSale.payment_method === 'Credit' && targetSale.customer_id) {
      try {
        const customers = await getStored(STORAGE_CUSTOMERS_KEY, INITIAL_CUSTOMERS);
        const cIdx = customers.findIndex((c) => c.id === targetSale.customer_id);
        if (cIdx !== -1) {
          customers[cIdx].credit_balance = Math.max(0, customers[cIdx].credit_balance - targetSale.total);
          await saveStored(STORAGE_CUSTOMERS_KEY, customers);
        }
      } catch (_) {}
    } else if (targetSale.payment_method === 'Cash') {
      // Record cash out from shift
      try {
        await shiftApi.cashOut({
          amount: targetSale.total,
          reason: `Refund for ${targetSale.receipt_no}: ${reason}`,
        });
      } catch (_) {}
    }

    return { success: true, sale: targetSale };
  },
};

// ── Till & Shift Management API ──
export const shiftApi = {
  getCurrent: async () => {
    return await getStored(STORAGE_SHIFT_KEY, INITIAL_SHIFT);
  },

  openShift: async ({ openingFloat = 5000, cashier = 'Admin' }) => {
    const newShift = {
      id: `shift-${Date.now()}`,
      status: 'open',
      opened_at: new Date().toISOString(),
      closed_at: null,
      cashier,
      opening_float: parseFloat(openingFloat) || 0,
      cash_sales: 0,
      cash_in: 0,
      cash_out: 0,
      cash_in_entries: [],
      cash_out_entries: [],
      closed_summary: null,
    };
    await saveStored(STORAGE_SHIFT_KEY, newShift);
    return newShift;
  },

  cashIn: async ({ amount, reason }) => {
    const shift = await shiftApi.getCurrent();
    if (!shift || shift.status !== 'open') throw new Error('No open shift found. Open a shift first.');

    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) throw new Error('Enter a valid amount');

    shift.cash_in = (shift.cash_in || 0) + amt;
    if (!shift.cash_in_entries) shift.cash_in_entries = [];
    shift.cash_in_entries.unshift({
      id: `cin-${Date.now()}`,
      amount: amt,
      reason: reason || 'Float Top-up',
      timestamp: new Date().toISOString(),
    });

    await saveStored(STORAGE_SHIFT_KEY, shift);
    return shift;
  },

  cashOut: async ({ amount, reason }) => {
    const shift = await shiftApi.getCurrent();
    if (!shift || shift.status !== 'open') throw new Error('No open shift found.');

    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) throw new Error('Enter a valid amount');

    shift.cash_out = (shift.cash_out || 0) + amt;
    if (!shift.cash_out_entries) shift.cash_out_entries = [];
    shift.cash_out_entries.unshift({
      id: `cout-${Date.now()}`,
      amount: amt,
      reason: reason || 'Payout / Expense',
      timestamp: new Date().toISOString(),
    });

    await saveStored(STORAGE_SHIFT_KEY, shift);
    return shift;
  },

  closeShift: async ({ countedCash, notes = '' }) => {
    const shift = await shiftApi.getCurrent();
    if (!shift || shift.status !== 'open') throw new Error('No open shift to close.');

    const actualCount = parseFloat(countedCash) || 0;
    const expected = (shift.opening_float || 0) + (shift.cash_sales || 0) + (shift.cash_in || 0) - (shift.cash_out || 0);
    const variance = actualCount - expected;

    shift.status = 'closed';
    shift.closed_at = new Date().toISOString();
    shift.closed_summary = {
      opening_float: shift.opening_float,
      cash_sales: shift.cash_sales,
      cash_in: shift.cash_in,
      cash_out: shift.cash_out,
      expected_cash: expected,
      actual_counted: actualCount,
      variance, // 0 = balanced, >0 = over, <0 = short
      notes,
    };

    await saveStored(STORAGE_SHIFT_KEY, shift);
    return shift;
  },
};

// ── Expenses API ──
export const expensesApi = {
  list: async () => {
    return await getStored(STORAGE_EXPENSES_KEY, INITIAL_EXPENSES);
  },

  create: async (data) => {
    const expenses = await getStored(STORAGE_EXPENSES_KEY, INITIAL_EXPENSES);
    const amt = parseFloat(data.amount) || 0;
    const newExp = {
      ...data,
      id: `exp-${Date.now()}`,
      amount: amt,
      date: new Date().toISOString(),
    };
    expenses.unshift(newExp);
    await saveStored(STORAGE_EXPENSES_KEY, expenses);

    // If marked as paid from till, record Cash Out in active shift
    if (data.paid_from_till) {
      try {
        await shiftApi.cashOut({
          amount: amt,
          reason: `Expense: ${data.title} (${data.category})`,
        });
      } catch (_) {}
    }

    return newExp;
  },

  remove: async (id) => {
    let expenses = await getStored(STORAGE_EXPENSES_KEY, INITIAL_EXPENSES);
    expenses = expenses.filter((e) => e.id !== id);
    await saveStored(STORAGE_EXPENSES_KEY, expenses);
    return { success: true };
  },
};

// ── Reports API ──
export const reportsApi = {
  daily: async (range = 'Today') => {
    const base = DUMMY_REPORTS[range] || DUMMY_REPORTS.Today;
    const localSales = await getStored(STORAGE_SALES_KEY, INITIAL_SALES);

    const completed = localSales.filter((s) => s.status !== 'refunded');
    const addedRevenue = completed.reduce((acc, s) => acc + (parseFloat(s.total) || 0), 0);
    const total_transactions = base.total_transactions + completed.length;
    const total_revenue = base.total_revenue + addedRevenue;

    return {
      ...base,
      total_revenue,
      total_transactions,
      avg_bill: total_transactions > 0 ? total_revenue / total_transactions : base.avg_bill,
    };
  },

  range: async () => DUMMY_REPORTS['This Week'],
  topProducts: async () => DUMMY_REPORTS.Today.top_products,
};
